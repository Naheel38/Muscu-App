/*
 * Muscu — onglet Nutrition : journal du jour, compteur kcal / macros, recherche (base intégrée,
 * aliments perso, Open Food Facts), scan de code-barres, objectifs.
 */
(function () {
  'use strict';
  var M = window.Muscu, L = window.MuscuLogic, N = window.MuscuNutrition, FOODS = window.MuscuFoods || [];
  var esc = M.esc;
  var ui = { day: null, meal: 'midi', q: '', online: null, onlineQ: '', onlineBusy: false, listTab: 'recent', cur: null, editIdx: null };

  function st() { return M.state(); }
  function food() { return st().food; }
  function day() { return ui.day || L.todayStr(); }
  function items(d) { return food().log[d || day()] || []; }
  function r1(x) { return Math.round(x * 10) / 10; }
  function g1(x) { return L.fmtNum(r1(x)); }
  function defaultMeal() { var h = new Date().getHours(); return h < 11 ? 'matin' : h < 15 ? 'midi' : h < 18 ? 'snack' : 'soir'; }
  function mealLabel(id) { for (var i = 0; i < N.MEALS.length; i++) if (N.MEALS[i].id === id) return N.MEALS[i].label; return id; }
  function addDays(d, n) { return L.todayStr(new Date(new Date(d + 'T12:00:00').getTime() + n * 86400000)); }
  function snapshot(f) { return { id: f.id, n: f.n, b: f.b || '', kcal: f.kcal, p: f.p, c: f.c, f: f.f, g: f.g || 100, u: f.u || '', code: f.code || null, src: f.src || 'base' }; }
  function isFav(id) { return food().favorites.some(function (f) { return f.id === id; }); }
  function allLocal() { return food().custom.concat(FOODS); }

  // =====================================================================
  // Vue principale
  // =====================================================================
  M.titles.nutrition = 'Nutrition';
  M.views.nutrition = function () {
    var d = day(), today = L.todayStr(), list = items(d), tot = N.dayTotals(list), t = N.targets(st());
    var label = d === today ? 'Aujourd\'hui' : d === addDays(today, -1) ? 'Hier' : L.fmtDateLong(d);
    var h = '<div class="day-nav"><button class="icon-btn" data-action="food-day" data-d="-1" aria-label="Jour précédent">‹</button>' +
      '<div class="grow">' + esc(label) + '</div>' +
      '<button class="icon-btn" data-action="food-day" data-d="1" aria-label="Jour suivant"' + (d >= today ? ' disabled' : '') + '>›</button></div>';

    // Résumé
    h += '<div class="card food-sum"><div class="row">' + kcalRing(tot.kcal, t.kcal) + '<div class="grow macros">' +
      macro('Protéines', tot.p, t.prot, 'p') + macro('Glucides', tot.c, t.carbs, 'c') + macro('Lipides', tot.f, t.fat, 'f') + '</div></div>';
    if (!t.kcal) h += '<button class="btn small block" data-action="food-targets" style="margin-top:10px">🎯 Calculer mes objectifs</button>';
    else {
      var rest = t.kcal - tot.kcal;
      h += '<div class="row small muted" style="margin-top:8px"><span>' + (rest >= 0 ? 'Reste <b class="hl">' + rest + ' kcal</b>' : '<b class="down">' + (-rest) + ' kcal</b> au-dessus') +
        '</span><span class="spacer"></span><button class="link" data-action="food-targets">Objectifs</button></div>';
    }
    h += '</div>';

    // Repas
    N.MEALS.forEach(function (m) {
      var mi = [];
      list.forEach(function (it, idx) { if (it.meal === m.id) mi.push([it, idx]); });
      var mt = N.mealTotals(list, m.id);
      h += '<div class="card meal"><div class="meal-head"><span class="meal-icon">' + m.icon + '</span><b class="grow">' + m.label + '</b>' +
        '<span class="meal-kcal">' + (mt.kcal ? mt.kcal + ' kcal' : '') + '</span>' +
        '<button class="icon-btn add" data-action="food-add" data-meal="' + m.id + '" aria-label="Ajouter au ' + esc(m.label) + '">＋</button></div>';
      mi.forEach(function (x) {
        var it = x[0];
        h += '<button class="food-row" data-action="food-item" data-idx="' + x[1] + '"><div class="grow"><div class="fn">' + esc(it.n) + '</div>' +
          '<div class="fs">' + (it.g ? Math.round(it.g) + ' g' : 'saisie rapide') + ' · P ' + g1(it.p) + ' g</div></div><div class="fk">' + Math.round(it.kcal) + '</div></button>';
      });
      if (!mi.length) {
        var y = (food().log[addDays(d, -1)] || []).filter(function (it) { return it.meal === m.id; });
        if (y.length) h += '<button class="link small" data-action="food-copy" data-meal="' + m.id + '">↺ Reprendre le ' + m.label.toLowerCase() + ' d\'hier (' + N.dayTotals(y).kcal + ' kcal)</button>';
      }
      h += '</div>';
    });
    h += '<p class="small muted center">Base intégrée de ' + FOODS.length + ' aliments et plats (valeurs moyennes) + recherche Open Food Facts et scan de code-barres (connexion nécessaire).</p>';
    return h;
  };

  function kcalRing(v, t) {
    var r = 46, c = 2 * Math.PI * r, p = t ? Math.min(1, v / t) : 0, over = t && v > t;
    return '<svg class="ring big" viewBox="0 0 110 110" aria-hidden="true"><circle cx="55" cy="55" r="' + r + '" class="bg"/>' +
      (p > 0 ? '<circle cx="55" cy="55" r="' + r + '" class="fg' + (over ? ' over' : '') + '" stroke-dasharray="' + (c * p).toFixed(1) + ' ' + c.toFixed(1) + '"/>' : '') +
      '<text x="55" y="56" text-anchor="middle" class="big-n">' + v + '</text>' +
      '<text x="55" y="74" text-anchor="middle" class="sub">' + (t ? '/ ' + t + ' kcal' : 'kcal') + '</text></svg>';
  }
  function macro(label, v, t, cls) {
    return '<div class="macro ' + cls + '"><div class="row"><span>' + label + '</span><span class="spacer"></span><b>' + Math.round(v) + '</b><span class="muted">' + (t ? ' / ' + t : '') + ' g</span></div>' +
      '<div class="xpbar thin"><i style="width:' + (t ? Math.min(100, v / t * 100) : 0).toFixed(1) + '%"></i></div></div>';
  }

  // =====================================================================
  // Ajout : recherche
  // =====================================================================
  function openAdd(meal) {
    ui.meal = meal || defaultMeal(); ui.q = ''; ui.online = null; ui.onlineQ = '';
    M.openSheet('<h2>' + esc(mealLabel(ui.meal)) + '</h2>' +
      '<div class="search-row"><input type="search" id="food-q" placeholder="Rechercher : poulet, skyr, couscous…" autocomplete="off" enterkeyhint="search"></div>' +
      '<div class="row add-tools"><button class="btn small grow" data-action="scan-open">▥ Scanner</button>' +
      '<button class="btn small grow" data-action="food-quick">⚡ Rapide</button>' +
      '<button class="btn small grow" data-action="food-create">＋ Créer</button></div>' +
      '<div id="food-results"></div>');
    renderResults();
    setTimeout(function () { var q = document.getElementById('food-q'); if (q && !/iPhone|iPad/.test(navigator.userAgent)) q.focus(); }, 50);
  }
  function rowHtml(f) {
    return '<div class="res-row"><button class="grow res-main" data-action="food-pick" data-fid="' + esc(f.id) + '">' +
      '<div class="fn">' + esc(f.n) + (f.b ? ' <span class="muted">· ' + esc(f.b) + '</span>' : '') + '</div>' +
      '<div class="fs">' + f.kcal + ' kcal · P ' + g1(f.p) + ' · G ' + g1(f.c) + ' · L ' + g1(f.f) + ' <span class="muted">/100 g</span>' +
      (f.src === 'off' ? ' <span class="tag">OFF</span>' : f.src === 'custom' ? ' <span class="tag">perso</span>' : '') + '</div></button>' +
      '<button class="star' + (isFav(f.id) ? ' on' : '') + '" data-action="food-fav" data-fid="' + esc(f.id) + '" aria-label="Favori">★</button></div>';
  }
  var lastShown = {};
  function remember(list) { list.forEach(function (f) { lastShown[f.id] = f; }); }
  function renderResults() {
    var box = document.getElementById('food-results');
    if (!box) return;
    var q = ui.q.trim(), h = '';
    if (!q) {
      var fd = food();
      h += '<div class="seg mini" style="margin:12px 0 4px">' +
        ['recent', 'fav', 'perso'].map(function (k) {
          return '<button data-action="food-tab" data-tab="' + k + '"' + (ui.listTab === k ? ' class="active"' : '') + '>' + { recent: 'Récents', fav: 'Favoris', perso: 'Mes aliments' }[k] + '</button>';
        }).join('') + '</div>';
      var list = ui.listTab === 'fav' ? fd.favorites : ui.listTab === 'perso' ? fd.custom : fd.recent;
      remember(list);
      if (list.length) h += list.map(rowHtml).join('');
      else h += '<p class="small muted">' + ({ recent: 'Les aliments que tu ajoutes apparaîtront ici.', fav: 'Touche ★ sur un aliment pour le garder ici.', perso: 'Crée tes propres aliments ou recettes avec « ＋ Créer ».' })[ui.listTab] + '</p>';
    } else {
      if (N.isBarcode(q)) h += '<button class="btn small block" data-action="scan-code" data-code="' + esc(q) + '">Chercher le code-barres ' + esc(q) + '</button>';
      var local = N.search(allLocal().concat(food().recent.filter(function (f) { return f.src === 'off'; })), q, 30);
      var seen = {};
      local = local.filter(function (f) { if (seen[f.id]) return false; seen[f.id] = 1; return true; });
      remember(local);
      h += local.map(rowHtml).join('');
      if (!local.length) h += '<p class="small muted">Rien dans la base intégrée.</p>';
      h += '<div class="online-block">';
      if (ui.online && ui.onlineQ === q) {
        remember(ui.online);
        h += '<div class="res-head">Open Food Facts</div>' + (ui.online.length ? ui.online.map(rowHtml).join('') : '<p class="small muted">Aucun produit trouvé en ligne.</p>');
      } else {
        h += '<button class="btn small block" data-action="food-online"' + (ui.onlineBusy ? ' disabled' : '') + '>' +
          (ui.onlineBusy ? 'Recherche…' : '🔎 Chercher « ' + esc(q) + ' » dans les produits du commerce') + '</button>';
      }
      h += '</div>';
    }
    box.innerHTML = h;
  }
  function fetchJson(url) {
    var attempt = function () {
      return fetch(url, { headers: { Accept: 'application/json' } }).then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      });
    };
    return attempt().catch(function () { return new Promise(function (res) { setTimeout(res, 900); }).then(attempt); });
  }
  function searchOnline() {
    var q = ui.q.trim();
    if (!q) return;
    if (!navigator.onLine) { M.toast('Pas de connexion internet'); return; }
    ui.onlineBusy = true; renderResults();
    fetchJson(N.offSearchUrl(q)).then(function (data) {
      var seen = {};
      ui.online = (data.products || []).map(N.fromOff).filter(function (f) {
        if (!f || seen[f.id]) return false; seen[f.id] = 1; return true;
      });
      ui.onlineQ = q;
    }).catch(function () {
      M.toast('Open Food Facts ne répond pas, réessaie', 3000);
    }).then(function () { ui.onlineBusy = false; renderResults(); });
  }

  // =====================================================================
  // Quantité
  // =====================================================================
  function openQty(f, editIdx) {
    ui.cur = f; ui.editIdx = editIdx == null ? null : editIdx;
    var it = editIdx != null ? items()[editIdx] : null;
    var grams = it ? it.g : (f.g || 100);
    if (it) ui.meal = it.meal;
    var portions = [];
    if (f.u && f.g && f.g !== 100) portions.push([f.g, f.u + ' (' + f.g + ' g)'], [f.g * 2, '× 2']);
    portions.push([100, '100 g']);
    if (f.g === 100 && f.u) portions[portions.length - 1][1] = f.u + ' (100 g)';
    var h = '<h2>' + esc(f.n) + '</h2>' + (f.b ? '<p class="muted small">' + esc(f.b) + '</p>' : '') +
      '<p class="small muted">Pour 100 g : ' + f.kcal + ' kcal · P ' + g1(f.p) + ' g · G ' + g1(f.c) + ' g · L ' + g1(f.f) + ' g</p>' +
      '<div class="chips portions">' + portions.map(function (p) { return '<button class="chip" data-action="qty-set" data-g="' + p[0] + '">' + esc(p[1]) + '</button>'; }).join('') + '</div>' +
      '<div class="row" style="margin-top:12px"><div class="num-field grow"><input id="qty-g" type="text" inputmode="decimal" value="' + L.fmtNum(Math.round(grams)) + '"><span class="unit">grammes</span></div></div>' +
      '<div id="qty-preview" class="qty-preview"></div>' +
      '<div class="seg mini" style="margin-top:12px">' + N.MEALS.map(function (m) {
        return '<button data-action="qty-meal" data-meal="' + m.id + '"' + (ui.meal === m.id ? ' class="active"' : '') + '>' + m.icon + ' ' + m.label.replace('Petit-déjeuner', 'P\'tit déj') + '</button>';
      }).join('') + '</div>' +
      '<div class="sheet-actions"><button class="btn primary block" data-action="qty-ok">' + (it ? 'Enregistrer' : 'Ajouter') + '</button>' +
      (it ? '<button class="btn danger block" data-action="item-del">Supprimer</button>' : '<button class="btn ghost block" data-action="food-back">Retour</button>') + '</div>';
    M.openSheet(h);
    preview();
  }
  function qtyVal() { var el = document.getElementById('qty-g'); return el ? L.parseNum(el.value) : null; }
  function preview() {
    var el = document.getElementById('qty-preview');
    if (!el || !ui.cur) return;
    var g = qtyVal() || 0, v = N.forQty(ui.cur, g);
    el.innerHTML = '<div><b>' + v.kcal + '</b><span>kcal</span></div><div><b>' + g1(v.p) + '</b><span>prot.</span></div>' +
      '<div><b>' + g1(v.c) + '</b><span>gluc.</span></div><div><b>' + g1(v.f) + '</b><span>lip.</span></div>';
  }
  function addRecent(f) {
    var fd = food();
    fd.recent = [snapshot(f)].concat(fd.recent.filter(function (x) { return x.id !== f.id; })).slice(0, 40);
  }
  function confirmQty() {
    var g = qtyVal();
    if (!(g > 0 && g < 5000)) { M.toast('Quantité en grammes'); return; }
    var f = ui.cur, v = N.forQty(f, g), d = day();
    var it = { fid: f.id, n: f.n + (f.b ? ' (' + f.b + ')' : ''), g: r1(g), kcal: v.kcal, p: v.p, c: v.c, f: v.f, meal: ui.meal,
      per: [f.kcal, f.p, f.c, f.f], t: Date.now() };
    var log = food().log;
    log[d] = log[d] || [];
    if (ui.editIdx != null) { it.t = log[d][ui.editIdx].t; it.n = log[d][ui.editIdx].n; log[d][ui.editIdx] = it; }
    else { log[d].push(it); addRecent(f); }
    M.save(); M.closeSheet(); M.render();
    M.toast((ui.editIdx != null ? 'Modifié' : '+ ' + v.kcal + ' kcal') + ' ✔');
  }
  function openItem(idx) {
    var it = items()[idx];
    if (!it) return;
    if (!it.per) { // saisie rapide
      ui.editIdx = idx;
      M.openSheet('<h2>' + esc(it.n) + '</h2><p class="muted">' + it.kcal + ' kcal · P ' + g1(it.p) + ' g · ' + esc(mealLabel(it.meal)) + '</p>' +
        '<div class="sheet-actions"><button class="btn danger block" data-action="item-del">Supprimer</button>' +
        '<button class="btn block" data-action="close-sheet">Fermer</button></div>');
      return;
    }
    openQty({ id: it.fid, n: it.n, kcal: it.per[0], p: it.per[1], c: it.per[2], f: it.per[3], g: it.g, u: '' }, idx);
  }

  // =====================================================================
  // Saisie rapide, création, objectifs
  // =====================================================================
  function openQuick() {
    M.openSheet('<h2>Saisie rapide</h2><p class="small muted">Pour un repas dont tu connais juste les calories (resto, étiquette…).</p>' +
      '<label class="field"><span>Nom</span><input type="text" id="qk-n" placeholder="Ex. Resto midi"></label>' +
      '<div class="row" style="gap:10px"><label class="field grow"><span>Kcal</span><input type="text" inputmode="numeric" id="qk-k"></label>' +
      '<label class="field grow"><span>Protéines (g)</span><input type="text" inputmode="decimal" id="qk-p"></label></div>' +
      '<div class="row" style="gap:10px"><label class="field grow"><span>Glucides (g)</span><input type="text" inputmode="decimal" id="qk-c"></label>' +
      '<label class="field grow"><span>Lipides (g)</span><input type="text" inputmode="decimal" id="qk-f"></label></div>' +
      '<div class="sheet-actions"><button class="btn primary block" data-action="quick-ok">Ajouter au ' + esc(mealLabel(ui.meal).toLowerCase()) + '</button>' +
      '<button class="btn ghost block" data-action="food-back">Retour</button></div>');
  }
  function val(id) { var el = document.getElementById(id); return el ? L.parseNum(el.value) : null; }
  function quickOk() {
    var k = val('qk-k');
    if (!(k >= 0)) { M.toast('Indique les kcal'); return; }
    var d = day(), log = food().log;
    log[d] = log[d] || [];
    log[d].push({ fid: null, n: (document.getElementById('qk-n').value.trim() || 'Saisie rapide'), g: null, kcal: Math.round(k),
      p: r1(val('qk-p') || 0), c: r1(val('qk-c') || 0), f: r1(val('qk-f') || 0), meal: ui.meal, t: Date.now() });
    M.save(); M.closeSheet(); M.render(); M.toast('+ ' + Math.round(k) + ' kcal ✔');
  }
  function openCreate(code) {
    M.openSheet('<h2>Nouvel aliment</h2><p class="small muted">Valeurs pour 100 g (regarde l\'étiquette). Pour une recette maison, mets les valeurs d\'une portion et la portion = 100 g.</p>' +
      '<label class="field"><span>Nom</span><input type="text" id="cr-n" placeholder="Ex. Galette protéinée maison"></label>' +
      '<div class="row" style="gap:10px"><label class="field grow"><span>Kcal / 100 g</span><input type="text" inputmode="numeric" id="cr-k"></label>' +
      '<label class="field grow"><span>Protéines</span><input type="text" inputmode="decimal" id="cr-p"></label></div>' +
      '<div class="row" style="gap:10px"><label class="field grow"><span>Glucides</span><input type="text" inputmode="decimal" id="cr-c"></label>' +
      '<label class="field grow"><span>Lipides</span><input type="text" inputmode="decimal" id="cr-f"></label></div>' +
      '<label class="field"><span>Portion habituelle (g)</span><input type="text" inputmode="numeric" id="cr-g" value="100"></label>' +
      (code ? '<input type="hidden" id="cr-code" value="' + esc(code) + '"><p class="small muted">Code-barres : ' + esc(code) + '</p>' : '') +
      '<div class="sheet-actions"><button class="btn primary block" data-action="create-ok">Créer et ajouter</button>' +
      '<button class="btn ghost block" data-action="food-back">Retour</button></div>');
  }
  function createOk() {
    var n = document.getElementById('cr-n').value.trim(), k = val('cr-k');
    if (!n || !(k >= 0)) { M.toast('Nom et kcal obligatoires'); return; }
    var codeEl = document.getElementById('cr-code');
    var f = { id: 'c-' + Date.now().toString(36), n: n, kcal: Math.round(k), p: r1(val('cr-p') || 0), c: r1(val('cr-c') || 0), f: r1(val('cr-f') || 0),
      g: Math.round(val('cr-g') || 100), u: (val('cr-g') && val('cr-g') !== 100) ? '1 portion' : '', code: codeEl ? codeEl.value : null, src: 'custom' };
    food().custom.unshift(f);
    M.save();
    openQty(f);
  }

  function openTargets() {
    var s = st().settings, p = s.profile, n = s.nutrition, lw = N.lastWeight(st());
    var manual = n.mode === 'manual';
    var h = '<h2>Objectifs</h2><div class="seg">' +
      '<button data-action="tg-mode" data-mode="auto"' + (!manual ? ' class="active"' : '') + '>Calcul auto</button>' +
      '<button data-action="tg-mode" data-mode="manual"' + (manual ? ' class="active"' : '') + '>Je les connais</button></div>';
    if (!manual) {
      h += '<div class="seg mini" style="margin-top:12px"><button data-action="tg-sex" data-v="h"' + (p.sex !== 'f' ? ' class="active"' : '') + '>Homme</button>' +
        '<button data-action="tg-sex" data-v="f"' + (p.sex === 'f' ? ' class="active"' : '') + '>Femme</button></div>' +
        '<div class="row" style="gap:10px"><label class="field grow"><span>Âge</span><input type="text" inputmode="numeric" data-tg="age" value="' + (p.age || '') + '"></label>' +
        '<label class="field grow"><span>Taille (cm)</span><input type="text" inputmode="numeric" data-tg="height" value="' + (p.height || '') + '"></label>' +
        '<label class="field grow"><span>Poids (kg)</span><input type="text" inputmode="decimal" data-tg="weight" value="' + (lw ? L.fmtNum(lw) : '') + '"></label></div>' +
        '<label class="field"><span>Activité</span><select data-tg="activity">' + N.ACTIVITY.map(function (a) {
          return '<option value="' + a.v + '"' + (+p.activity === a.v ? ' selected' : '') + '>' + esc(a.label) + '</option>';
        }).join('') + '</select></label>' +
        '<label class="field"><span>Objectif</span><select data-tg="goal">' + Object.keys(N.GOALS).map(function (k) {
          return '<option value="' + k + '"' + (p.goal === k ? ' selected' : '') + '>' + esc(N.GOALS[k].label) + '</option>';
        }).join('') + '</select></label><div id="tg-result" class="qty-preview"></div>' +
        '<p class="small muted">Formule de Mifflin-St Jeor × activité. Protéines ~2 g/kg, lipides ~0,9 g/kg, le reste en glucides. C\'est un point de départ : ajuste selon l\'évolution de ton poids sur 2-3 semaines. Le poids suit ta dernière pesée.</p>';
    } else {
      h += '<div class="row" style="gap:10px;margin-top:6px"><label class="field grow"><span>Kcal / jour</span><input type="text" inputmode="numeric" data-tm="kcal" value="' + (n.kcal || '') + '"></label>' +
        '<label class="field grow"><span>Protéines (g)</span><input type="text" inputmode="numeric" data-tm="prot" value="' + (n.prot || '') + '"></label></div>' +
        '<div class="row" style="gap:10px"><label class="field grow"><span>Glucides (g)</span><input type="text" inputmode="numeric" data-tm="carbs" value="' + (n.carbs || '') + '"></label>' +
        '<label class="field grow"><span>Lipides (g)</span><input type="text" inputmode="numeric" data-tm="fat" value="' + (n.fat || '') + '"></label></div>';
    }
    h += '<div class="sheet-actions"><button class="btn primary block" data-action="tg-ok">Enregistrer</button></div>';
    M.openSheet(h);
    tgPreview();
  }
  function tgRead() {
    var s = st().settings, p = s.profile;
    Array.prototype.forEach.call(M.$sheet.querySelectorAll('[data-tg]'), function (el) {
      var k = el.dataset.tg;
      if (k === 'goal') p.goal = el.value;
      else if (k === 'activity') p.activity = +el.value;
      else if (k !== 'weight') p[k] = L.parseNum(el.value) || null;
    });
    Array.prototype.forEach.call(M.$sheet.querySelectorAll('[data-tm]'), function (el) { s.nutrition[el.dataset.tm] = L.parseNum(el.value) || null; });
    var w = M.$sheet.querySelector('[data-tg="weight"]');
    return w ? L.parseNum(w.value) : N.lastWeight(st());
  }
  function tgPreview() {
    var el = document.getElementById('tg-result');
    if (!el) return;
    var w = tgRead(), t = N.computeTargets(st().settings.profile, w);
    el.innerHTML = t ? '<div><b>' + t.kcal + '</b><span>kcal</span></div><div><b>' + t.prot + '</b><span>prot.</span></div><div><b>' + t.carbs + '</b><span>gluc.</span></div><div><b>' + t.fat + '</b><span>lip.</span></div>'
      : '<p class="small muted" style="grid-column:1/-1">Remplis âge, taille et poids.</p>';
  }
  function tgOk() {
    var w = tgRead(), s = st();
    if (s.settings.nutrition.mode !== 'manual' && w >= 25 && w <= 350) {
      var lw = N.lastWeight(s);
      if (lw == null || Math.abs(lw - w) >= 0.05) {
        var today = L.todayStr();
        s.body.weights = s.body.weights.filter(function (x) { return x.date !== today; });
        s.body.weights.push({ date: today, kg: Math.round(w * 10) / 10 });
      }
    }
    M.save(); M.closeSheet(); M.render(); M.toast('Objectifs enregistrés ✔');
  }

  // =====================================================================
  // Scan de code-barres
  // =====================================================================
  var scan = { stream: null, timer: null, busy: false, zx: null };
  function stopScan() {
    clearTimeout(scan.timer); scan.timer = null;
    if (scan.stream) { scan.stream.getTracks().forEach(function (t) { t.stop(); }); scan.stream = null; }
  }
  M.sheetClosed.push(stopScan);
  function loadZxing() {
    if (window.ZXing) return Promise.resolve(window.ZXing);
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = 'vendor/zxing.min.js';
      s.onload = function () { resolve(window.ZXing); };
      s.onerror = function () { reject(new Error('Lecteur de code-barres indisponible (hors ligne ?)')); };
      document.head.appendChild(s);
    });
  }
  function makeDetector() {
    if ('BarcodeDetector' in window) {
      try {
        var bd = new window.BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e'] });
        return Promise.resolve(function (video) {
          return bd.detect(video).then(function (r) { return r && r[0] ? r[0].rawValue : null; });
        });
      } catch (e) { /* on passe à ZXing */ }
    }
    return loadZxing().then(function (Z) {
      var hints = new Map();
      hints.set(Z.DecodeHintType.POSSIBLE_FORMATS, [Z.BarcodeFormat.EAN_13, Z.BarcodeFormat.EAN_8, Z.BarcodeFormat.UPC_A, Z.BarcodeFormat.UPC_E]);
      hints.set(Z.DecodeHintType.TRY_HARDER, true);
      var reader = new Z.MultiFormatReader();
      reader.setHints(hints);
      var canvas = document.createElement('canvas'), ctx = canvas.getContext('2d', { willReadFrequently: true });
      return function (video) {
        // bande centrale de l'image (là où est le viseur)
        var vw = video.videoWidth, vh = video.videoHeight, cw = Math.min(vw, 960), k = cw / vw, ch = Math.round(vh * 0.45 * k);
        canvas.width = cw; canvas.height = ch;
        ctx.drawImage(video, 0, vh * 0.275, vw, vh * 0.45, 0, 0, cw, ch);
        try {
          var res = reader.decodeWithState(new Z.BinaryBitmap(new Z.HybridBinarizer(new Z.HTMLCanvasElementLuminanceSource(canvas))));
          return Promise.resolve(res ? res.getText() : null);
        } catch (e) { return Promise.resolve(null); }
      };
    });
  }
  function openScan() {
    M.openSheet('<h2>Scanner</h2><div class="cam scan"><video id="scan-video" playsinline muted autoplay></video><div class="scan-line"></div></div>' +
      '<p class="small muted" id="scan-msg">Vise le code-barres du produit.</p>' +
      '<div class="row" style="gap:8px"><input type="text" inputmode="numeric" id="scan-manual" placeholder="Ou tape le code (13 chiffres)">' +
      '<button class="btn" data-action="scan-manual-go">OK</button></div>' +
      '<div class="sheet-actions"><button class="btn ghost block" data-action="food-back">Retour</button></div>');
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { scanMsg('Caméra indisponible : tape le code.'); return; }
    var detectP = makeDetector();
    navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false })
      .then(function (s) {
        scan.stream = s;
        var v = document.getElementById('scan-video');
        if (!v) { stopScan(); return; }
        v.srcObject = s;
        var pr = v.play(); if (pr && pr.catch) pr.catch(function () { /* */ });
        return detectP.then(function (detect) { loop(v, detect); });
      }).catch(function (e) { scanMsg((e && e.message && /code-barres/.test(e.message)) ? e.message : 'Caméra refusée : tape le code à la main.'); });
  }
  function scanMsg(t) { var el = document.getElementById('scan-msg'); if (el) el.textContent = t; }
  function loop(v, detect) {
    if (!scan.stream) return;
    if (!v.videoWidth) { scan.timer = setTimeout(function () { loop(v, detect); }, 200); return; }
    detect(v).then(function (code) {
      if (!scan.stream) return;
      if (code && N.isBarcode(code)) {
        if (navigator.vibrate) { try { navigator.vibrate(80); } catch (e) { /* */ } }
        stopScan();
        lookup(code);
      } else scan.timer = setTimeout(function () { loop(v, detect); }, 250);
    }).catch(function () { scan.timer = setTimeout(function () { loop(v, detect); }, 400); });
  }
  function lookup(code) {
    code = String(code).trim();
    var local = allLocal().concat(food().recent, food().favorites).filter(function (f) { return f.code === code; })[0];
    if (local) { openQty(local); return; }
    if (!navigator.onLine) { M.toast('Hors connexion : impossible de chercher ce produit', 3000); openCreate(code); return; }
    scanMsg('Recherche du produit ' + code + '…');
    M.toast('Recherche du produit…', 4000);
    fetchJson(N.offProductUrl(code)).then(function (data) {
      var f = data && data.status !== 0 ? N.fromOff(data.product || null) : null;
      if (f) { f.code = code; openQty(f); }
      else { M.toast('Produit inconnu : crée-le (valeurs sur l\'étiquette)', 3500); openCreate(code); }
    }).catch(function () { M.toast('Open Food Facts ne répond pas', 3000); openCreate(code); });
  }

  // =====================================================================
  // Événements
  // =====================================================================
  Object.assign(M.actions, {
    'food-day': function (el, d) {
      var nd = addDays(day(), +d.d);
      if (nd > L.todayStr()) return;
      ui.day = nd === L.todayStr() ? null : nd;
      M.render();
    },
    'food-add': function (el, d) { openAdd(d.meal); },
    'food-tab': function (el, d) { ui.listTab = d.tab; renderResults(); },
    'food-online': searchOnline,
    'food-pick': function (el, d) {
      var f = lastShown[d.fid] || allLocal().filter(function (x) { return x.id === d.fid; })[0];
      if (f) openQty(f);
    },
    'food-fav': function (el, d) {
      var fd = food(), f = lastShown[d.fid];
      if (isFav(d.fid)) fd.favorites = fd.favorites.filter(function (x) { return x.id !== d.fid; });
      else if (f) fd.favorites.unshift(snapshot(f));
      M.save(); renderResults();
    },
    'food-back': function () { stopScan(); openAdd(ui.meal); var q = document.getElementById('food-q'); if (q) q.value = ui.q; renderResults(); },
    'food-item': function (el, d) { openItem(+d.idx); },
    'food-copy': function (el, d) {
      var d0 = day(), y = (food().log[addDays(d0, -1)] || []).filter(function (it) { return it.meal === d.meal; });
      var log = food().log;
      log[d0] = (log[d0] || []).concat(y.map(function (it) { return Object.assign({}, it, { t: Date.now() }); }));
      M.save(); M.render(); M.toast('Repas repris ✔');
    },
    'food-quick': openQuick,
    'quick-ok': quickOk,
    'food-create': function () { openCreate(null); },
    'create-ok': createOk,
    'food-targets': openTargets,
    'tg-mode': function (el, d) { tgRead(); st().settings.nutrition.mode = d.mode; openTargets(); },
    'tg-sex': function (el, d) { tgRead(); st().settings.profile.sex = d.v; openTargets(); },
    'tg-ok': tgOk,
    'qty-set': function (el, d) { var i = document.getElementById('qty-g'); if (i) { i.value = L.fmtNum(+d.g); preview(); } },
    'qty-meal': function (el, d) {
      ui.meal = d.meal;
      Array.prototype.forEach.call(el.parentNode.children, function (b) { b.classList.toggle('active', b === el); });
    },
    'qty-ok': confirmQty,
    'item-del': function () {
      var d0 = day(), log = food().log;
      if (ui.editIdx == null || !log[d0]) return;
      log[d0].splice(ui.editIdx, 1);
      if (!log[d0].length) delete log[d0];
      M.save(); M.closeSheet(); M.render(); M.toast('Supprimé');
    },
    'scan-open': openScan,
    'scan-code': function (el, d) { lookup(d.code); },
    'scan-manual-go': function () {
      var v = (document.getElementById('scan-manual').value || '').replace(/\D/g, '');
      if (!N.isBarcode(v)) { M.toast('Un code-barres fait 8 à 14 chiffres'); return; }
      stopScan(); lookup(v);
    }
  });
  var searchTimer = null;
  M.onInput.push(function (t) {
    if (t.id === 'food-q') {
      ui.q = t.value;
      clearTimeout(searchTimer);
      searchTimer = setTimeout(renderResults, 120);
    } else if (t.id === 'qty-g') preview();
    else if (t.dataset.tg) tgPreview();
  });
  M.onChange.push(function (t) { if (t.dataset.tg) tgPreview(); });
  document.addEventListener('keydown', function (ev) {
    if (ev.key !== 'Enter') return;
    var id = ev.target.id;
    if (id === 'food-q') { ev.preventDefault(); if (N.isBarcode(ui.q.trim())) lookup(ui.q.trim()); else if (ui.q.trim()) searchOnline(); ev.target.blur(); }
    else if (id === 'qty-g') { ev.preventDefault(); confirmQty(); }
    else if (id === 'scan-manual') { ev.preventDefault(); M.actions['scan-manual-go'](); }
  });
  M.onReset = (function (prev) { return function () { if (prev) prev(); ui.day = null; }; })(M.onReset);

  // Carte d'accueil : rappel nutrition du jour
  M.homeCards.push(function () {
    var t = N.targets(st()), tot = N.dayTotals(items(L.todayStr()));
    if (!t.kcal && !tot.kcal) return '';
    return '<button class="card mini-food" data-action="goto" data-tab="nutrition"><span class="mf-k">Aujourd\'hui</span>' +
      '<span><b>' + tot.kcal + '</b>' + (t.kcal ? ' / ' + t.kcal : '') + ' kcal</span><span><b>' + Math.round(tot.p) + '</b>' + (t.prot ? ' / ' + t.prot : '') + ' g prot.</span><span class="chev">›</span></button>';
  });
})();
