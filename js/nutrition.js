/*
 * Muscu — nutrition (logique pure, testable sous Node) :
 * calcul des objectifs (Mifflin-St Jeor), totaux du jour, recherche d'aliments, lecture Open Food Facts.
 */
(function (root) {
  'use strict';

  var ACTIVITY = [
    { v: 1.2, label: 'Sédentaire (bureau, peu de marche)' },
    { v: 1.375, label: 'Léger (muscu 2-3×/sem.)' },
    { v: 1.55, label: 'Modéré (muscu 3-5×/sem.)' },
    { v: 1.725, label: 'Élevé (muscu + métier physique)' }
  ];
  var GOALS = {
    seche: { label: 'Sèche (perdre du gras)', kcal: 0.85, prot: 2.2 },
    maintien: { label: 'Maintien / recomposition', kcal: 1, prot: 2 },
    prise: { label: 'Prise de masse propre', kcal: 1.1, prot: 1.8 }
  };
  var MEALS = [
    { id: 'matin', label: 'Petit-déjeuner', icon: '☕' },
    { id: 'midi', label: 'Déjeuner', icon: '🍽️' },
    { id: 'soir', label: 'Dîner', icon: '🌙' },
    { id: 'snack', label: 'Collations', icon: '🍌' }
  ];

  function r1(x) { return Math.round(x * 10) / 10; }
  function lastWeight(state) {
    var w = (state.body && state.body.weights) || [];
    if (!w.length) return null;
    return w.slice().sort(function (a, b) { return a.date < b.date ? -1 : 1; })[w.length - 1].kg;
  }

  /** Objectifs calculés depuis le profil (null si incomplet). */
  function computeTargets(profile, weightKg) {
    var p = profile || {};
    if (!(weightKg > 0 && p.height > 0 && p.age > 0)) return null;
    var bmr = 10 * weightKg + 6.25 * p.height - 5 * p.age + (p.sex === 'f' ? -161 : 5);
    var act = p.activity > 0 ? p.activity : 1.55;
    var goal = GOALS[p.goal] || GOALS.maintien;
    var kcal = Math.round(bmr * act * goal.kcal / 10) * 10;
    var prot = Math.round(weightKg * goal.prot);
    var fat = Math.round(weightKg * 0.9);
    var carbs = Math.max(0, Math.round((kcal - prot * 4 - fat * 9) / 4));
    return { kcal: kcal, prot: prot, carbs: carbs, fat: fat, bmr: Math.round(bmr), tdee: Math.round(bmr * act) };
  }

  /** Objectifs en vigueur : saisis à la main, sinon calculés, sinon null. */
  function targets(state) {
    var n = (state.settings && state.settings.nutrition) || {};
    if (n.mode === 'manual' && n.kcal > 0) {
      return { kcal: +n.kcal, prot: +n.prot || null, carbs: +n.carbs || null, fat: +n.fat || null, source: 'manual' };
    }
    var t = computeTargets(state.settings && state.settings.profile, lastWeight(state));
    if (t) { t.source = 'auto'; return t; }
    return { kcal: null, prot: null, carbs: null, fat: null, source: 'none' };
  }

  /** Valeurs pour une quantité (g) d'un aliment défini pour 100 g. */
  function forQty(food, grams) {
    var k = (+grams || 0) / 100;
    return { kcal: Math.round((food.kcal || 0) * k), p: r1((food.p || 0) * k), c: r1((food.c || 0) * k), f: r1((food.f || 0) * k) };
  }

  function dayTotals(items) {
    var t = { kcal: 0, p: 0, c: 0, f: 0 };
    (items || []).forEach(function (it) { t.kcal += +it.kcal || 0; t.p += +it.p || 0; t.c += +it.c || 0; t.f += +it.f || 0; });
    t.kcal = Math.round(t.kcal); t.p = r1(t.p); t.c = r1(t.c); t.f = r1(t.f);
    return t;
  }
  function mealTotals(items, meal) { return dayTotals((items || []).filter(function (it) { return it.meal === meal; })); }

  // ---------- Recherche ----------
  function norm(s) {
    return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/œ/g, 'oe').replace(/æ/g, 'ae')
      .replace(/[^a-z0-9]+/g, ' ').trim();
  }
  /** Score de pertinence (0 = pas trouvé). Tous les mots doivent apparaître. */
  function score(name, q) {
    var n = ' ' + norm(name) + ' ', words = norm(q).split(' ').filter(Boolean);
    if (!words.length) return 0;
    var sc = 0;
    for (var i = 0; i < words.length; i++) {
      var w = words[i], plural = w.replace(/s$/, '');
      var pos = n.indexOf(' ' + w);
      if (pos < 0 && plural.length > 2) pos = n.indexOf(' ' + plural);
      if (pos < 0) { if (n.indexOf(w) < 0) return 0; sc += 1; continue; }
      sc += pos === 0 ? 6 : 3;
      if (n.indexOf(' ' + w + ' ') >= 0) sc += 2;
    }
    return sc - n.length / 100;
  }
  function search(list, q, limit) {
    return list.map(function (f) { return { f: f, s: score(f.n + (f.b ? ' ' + f.b : ''), q) }; })
      .filter(function (x) { return x.s > 0; })
      .sort(function (a, b) { return b.s - a.s; })
      .slice(0, limit || 40)
      .map(function (x) { return x.f; });
  }

  // ---------- Open Food Facts ----------
  function num(v) { var n = parseFloat(v); return isFinite(n) ? n : null; }
  /** Produit OFF -> aliment de l'app (pour 100 g). null si pas de calories. */
  function fromOff(p) {
    if (!p) return null;
    var nu = p.nutriments || {};
    var kcal = num(nu['energy-kcal_100g']);
    if (kcal == null && num(nu.energy_100g) != null) kcal = num(nu.energy_100g) / 4.184;
    if (kcal == null) return null;
    var name = String(p.product_name_fr || p.product_name || p.generic_name_fr || '').trim();
    if (!name) return null;
    var portion = num(p.serving_quantity);
    return {
      id: 'off-' + (p.code || p._id || name),
      n: name,
      b: String(p.brands || '').split(',')[0].trim(),
      kcal: Math.round(kcal),
      p: r1(num(nu.proteins_100g) || 0),
      c: r1(num(nu.carbohydrates_100g) || 0),
      f: r1(num(nu.fat_100g) || 0),
      g: portion > 0 && portion < 2000 ? Math.round(portion) : 100,
      u: portion > 0 && portion < 2000 ? '1 portion' : '',
      code: p.code || null,
      src: 'off'
    };
  }
  var OFF_FIELDS = 'code,product_name,product_name_fr,generic_name_fr,brands,nutriments,serving_quantity';
  function offSearchUrl(q) {
    return 'https://world.openfoodfacts.org/cgi/search.pl?search_simple=1&action=process&json=1&page_size=30' +
      '&fields=' + OFF_FIELDS + '&search_terms=' + encodeURIComponent(q);
  }
  function offProductUrl(code) {
    return 'https://world.openfoodfacts.org/api/v2/product/' + encodeURIComponent(code) + '.json?fields=' + OFF_FIELDS;
  }
  function isBarcode(s) { return /^\d{8,14}$/.test(String(s).trim()); }

  var api = {
    ACTIVITY: ACTIVITY, GOALS: GOALS, MEALS: MEALS,
    computeTargets: computeTargets, targets: targets, lastWeight: lastWeight,
    forQty: forQty, dayTotals: dayTotals, mealTotals: mealTotals,
    norm: norm, score: score, search: search,
    fromOff: fromOff, offSearchUrl: offSearchUrl, offProductUrl: offProductUrl, isBarcode: isBarcode
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.MuscuNutrition = api;
})(typeof window !== 'undefined' ? window : globalThis);
