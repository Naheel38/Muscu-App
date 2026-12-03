/*
 * Muscu — gamification (logique pure, testable sous Node) :
 * XP et niveaux, série de semaines, défi de la semaine, trophées.
 * Tout est recalculé à partir des données : rien à « tricher », et ça marche aussi sur le passé.
 */
(function (root) {
  'use strict';
  var L = root.MuscuLogic || (typeof require !== 'undefined' ? require('./logic.js') : null);
  var N = root.MuscuNutrition || (typeof require !== 'undefined' ? require('./nutrition.js') : null);

  var DAY = 86400000;
  function parseDate(s) { var p = String(s).split('-'); return Date.UTC(+p[0], +p[1] - 1, +p[2]); }
  function isoDate(t) { var d = new Date(t); return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0'); }
  /** Lundi de la semaine (clé de semaine). */
  function weekKey(dateStr) { var t = parseDate(dateStr); var dow = (new Date(t).getUTCDay() + 6) % 7; return isoDate(t - dow * DAY); }
  function addWeeks(wk, n) { return isoDate(parseDate(wk) + n * 7 * DAY); }
  function weekIndex(wk) { return Math.round(parseDate(wk) / (7 * DAY)); }
  function weekDays(wk) { var a = []; for (var i = 0; i < 7; i++) a.push(isoDate(parseDate(wk) + i * DAY)); return a; }

  // ---------- Rangs ----------
  var RANKS = [
    [1, 'Recrue'], [3, 'Habitué'], [6, 'Régulier'], [10, 'Costaud'], [15, 'Machine'],
    [20, 'Bête de salle'], [30, 'Titan'], [40, 'Colosse'], [50, 'Légende']
  ];
  function rankFor(level) { var r = RANKS[0][1]; RANKS.forEach(function (x) { if (level >= x[0]) r = x[1]; }); return r; }
  function nextRank(level) { for (var i = 0; i < RANKS.length; i++) if (RANKS[i][0] > level) return { level: RANKS[i][0], name: RANKS[i][1] }; return null; }
  /** XP -> niveau. Le niveau n demande 150 + 50 × (n − 1) XP pour passer au suivant. */
  function levelFromXp(xp) {
    var level = 1, need = 150, rest = xp;
    while (rest >= need) { rest -= need; level++; need = 150 + (level - 1) * 50; }
    return { level: level, into: rest, need: need, rank: rankFor(level), next: nextRank(level) };
  }

  var XP = { set: 10, session: 50, pr: 40, weekGoal: 100, challenge: 150, weigh: 10, photo: 20, proteinDay: 10, stepsDay: 10 };

  // ---------- Statistiques de base ----------
  function better(a, b) { if (!b) return true; if (a.w !== b.w) return a.w > b.w; return (a.r == null ? -1 : a.r) > (b.r == null ? -1 : b.r); }
  function beats(s, rec) { if (!rec || !s) return false; if (s.w > rec.w) return true; return s.w === rec.w && rec.r != null && s.r > rec.r; }

  function computeStats(state, today) {
    today = today || L.todayStr();
    var settings = state.settings || {};
    var goal = settings.weeklyGoal > 0 ? settings.weeklyGoal : 3;
    var workouts = L.sortedHistory(state).slice().reverse(); // plus ancien d'abord
    var s = {
      today: today, weeklyGoal: goal,
      sessions: workouts.length, sets: 0, volume: 0, maxSessionVolume: 0, prs: 0, maxWeight: 0,
      early: false, late: false, sunday: false, comeback: false, kneeSolid: 0, perfectWeek: false,
      forearmSessions: 0, completeSessions: 0, templatesInWeek: 0,
      weeks: {}, // wk -> { sessions, prs, volume, complete, templates:{} }
      weighWeeks: {}, photoWeeks: {}, weighCount: 0, photoCount: 0, inspiCount: 0,
      foodDays: 0, proteinDays: 0, proteinStreak: 0, stepsDays: 0, maxSteps: 0, bestStepsWeek: 0, stepsByWeek: {},
      bodyweight: null, pecPressMax: 0
    };
    var records = {};
    function rec(exId) {
      if (!(exId in records)) {
        var ex = state.exercises[exId], best = null;
        if (ex && ex.baseline) ex.baseline.forEach(function (b) { if (b && b.w != null) { var c = { w: +b.w, r: b.r == null ? null : +b.r }; if (better(c, best)) best = c; } });
        records[exId] = best;
      }
      return records[exId];
    }
    function wkObj(wk) { return s.weeks[wk] || (s.weeks[wk] = { sessions: 0, prs: 0, volume: 0, complete: 0, templates: {} }); }
    var prevDate = null;
    workouts.forEach(function (w) {
      var wk = wkObj(weekKey(w.date));
      wk.sessions++; wk.templates[w.templateId] = 1;
      var vol = L.workoutVolume(w);
      s.volume += vol; wk.volume += vol;
      if (vol > s.maxSessionVolume) s.maxSessionVolume = vol;
      if (prevDate && L.daysBetween(prevDate, w.date) >= 14) s.comeback = true;
      prevDate = w.date;
      if (w.startedAt) {
        var h = new Date(w.startedAt).getHours();
        if (h < 8) s.early = true;
        if (h >= 21) s.late = true;
      }
      if (new Date(parseDate(w.date)).getUTCDay() === 0) s.sunday = true;
      if (w.knee != null && w.knee <= 2) s.kneeSolid++;
      var complete = (w.entries || []).length > 0;
      (w.entries || []).forEach(function (e) {
        var ex = state.exercises[e.exId] || {};
        var n = L.setsOf(ex);
        var done = (e.sets || []).filter(Boolean);
        if (done.length < n) complete = false;
        if (ex.superset && done.length) s.forearmSessions++;
        s.sets += done.length;
        var r = rec(e.exId), bestNew = null;
        done.forEach(function (x) {
          if (x.w > s.maxWeight) s.maxWeight = x.w;
          if (e.exId === 'pec-press' && x.w > s.pecPressMax) s.pecPressMax = x.w;
          if (beats(x, r) && better(x, bestNew)) bestNew = x;
          if (better(x, records[e.exId])) records[e.exId] = { w: x.w, r: x.r };
        });
        if (bestNew) { s.prs++; wk.prs++; }
      });
      if (complete) { s.completeSessions++; wk.complete++; }
    });
    Object.keys(s.weeks).forEach(function (k) {
      if (s.weeks[k].sessions >= 4) s.perfectWeek = true;
      var nt = Object.keys(s.weeks[k].templates).length;
      if (nt > s.templatesInWeek) s.templatesInWeek = nt;
    });

    // Corps
    var body = state.body || {};
    var weights = (body.weights || []).slice().sort(function (a, b) { return a.date < b.date ? -1 : 1; });
    s.weighCount = weights.length;
    weights.forEach(function (x) { s.weighWeeks[weekKey(x.date)] = 1; });
    if (weights.length) s.bodyweight = weights[weights.length - 1].kg;
    (body.photos || []).forEach(function (p) {
      if (p.kind === 'inspi') { s.inspiCount++; return; }
      s.photoCount++; s.photoWeeks[weekKey(p.date)] = 1;
    });

    // Nutrition
    var food = state.food || {};
    var target = N ? N.targets(state).prot : null;
    var days = Object.keys(food.log || {}).filter(function (d) { return (food.log[d] || []).length; }).sort();
    s.foodDays = days.length;
    var protOk = {};
    days.forEach(function (d) {
      if (target && N.dayTotals(food.log[d]).p >= target) { s.proteinDays++; protOk[d] = 1; }
    });
    // meilleure série de jours consécutifs à l'objectif protéines
    var run = 0, best = 0, prev = null;
    Object.keys(protOk).sort().forEach(function (d) {
      run = prev && L.daysBetween(prev, d) === 1 ? run + 1 : 1; prev = d; if (run > best) best = run;
    });
    s.proteinStreak = best;

    // Pas
    var steps = body.steps || {};
    var stepsGoal = settings.stepsGoal > 0 ? settings.stepsGoal : 10000;
    Object.keys(steps).forEach(function (d) {
      var n = +steps[d] || 0;
      if (n > s.maxSteps) s.maxSteps = n;
      if (n >= stepsGoal) s.stepsDays++;
      var wk = weekKey(d);
      s.stepsByWeek[wk] = (s.stepsByWeek[wk] || 0) + n;
    });
    Object.keys(s.stepsByWeek).forEach(function (k) { if (s.stepsByWeek[k] > s.bestStepsWeek) s.bestStepsWeek = s.stepsByWeek[k]; });

    // Série de semaines
    var cur = weekKey(today);
    function met(wk) { return (s.weeks[wk] ? s.weeks[wk].sessions : 0) >= goal; }
    var start = met(cur) ? cur : addWeeks(cur, -1); // la semaine en cours ne casse pas la série
    var streak = 0;
    while (met(start)) { streak++; start = addWeeks(start, -1); }
    s.streak = streak;
    s.thisWeekSessions = s.weeks[cur] ? s.weeks[cur].sessions : 0;
    var wks = Object.keys(s.weeks).sort(), bestStreak = 0, r2 = 0, pw = null;
    wks.forEach(function (k) {
      if (!met(k)) { r2 = 0; pw = null; return; }
      r2 = pw && addWeeks(pw, 1) === k ? r2 + 1 : 1; pw = k; if (r2 > bestStreak) bestStreak = r2;
    });
    s.bestStreak = Math.max(bestStreak, streak);
    s.weeksGoalMet = wks.filter(met).length;
    var ws = Object.keys(s.weighWeeks).sort(), wr = 0, wb = 0, wp = null;
    ws.forEach(function (k) { wr = wp && addWeeks(wp, 1) === k ? wr + 1 : 1; wp = k; if (wr > wb) wb = wr; });
    s.weighStreak = wb;
    s.photoWeekCount = Object.keys(s.photoWeeks).length;
    s.protTarget = target;
    s.stepsGoal = stepsGoal;
    return s;
  }

  // ---------- Défi de la semaine ----------
  var CHALLENGES = [
    { id: 'sessions', icon: '📅', title: function (s) { return 'Fais ' + Math.min(6, s.weeklyGoal + 1) + ' séances cette semaine'; },
      target: function (s) { return Math.min(6, s.weeklyGoal + 1); }, value: function (w) { return w.sessions; } },
    { id: 'prs', icon: '🏆', title: function () { return 'Bats 2 records'; }, target: function () { return 2; }, value: function (w) { return w.prs; } },
    { id: 'volume', icon: '🏋️', title: function () { return 'Dépasse ton volume de la semaine dernière'; },
      target: function (s, w) { return Math.max(1, Math.round(w.prevVolume)); }, value: function (w) { return Math.round(w.volume); }, unit: 'kg' },
    { id: 'protein', icon: '🥩', title: function (s) { return s.protTarget ? 'Atteins ton objectif protéines 4 jours' : 'Note ce que tu manges 4 jours'; },
      target: function () { return 4; }, value: function (w) { return w.protDays; } },
    { id: 'steps', icon: '👟', title: function () { return 'Fais 50 000 pas dans la semaine'; }, target: function () { return 50000; }, value: function (w) { return w.steps; }, unit: 'pas' },
    { id: 'body', icon: '📸', title: function () { return 'Pèse-toi et prends ta photo de la semaine'; }, target: function () { return 2; }, value: function (w) { return (w.weighed ? 1 : 0) + (w.photo ? 1 : 0); } },
    { id: 'complete', icon: '✅', title: function () { return 'Termine 3 séances avec toutes les séries validées'; }, target: function () { return 3; }, value: function (w) { return w.complete; } }
  ];
  function weekData(state, s, wk) {
    var w = s.weeks[wk] || { sessions: 0, prs: 0, volume: 0, complete: 0 };
    var prev = s.weeks[addWeeks(wk, -1)];
    var food = (state.food && state.food.log) || {};
    var protDays = 0;
    weekDays(wk).forEach(function (d) {
      var items = food[d] || [];
      if (!items.length) return;
      if (!s.protTarget || (N && N.dayTotals(items).p >= s.protTarget)) protDays++;
    });
    return {
      sessions: w.sessions, prs: w.prs, volume: w.volume, complete: w.complete,
      prevVolume: prev ? prev.volume : 0, protDays: protDays,
      steps: s.stepsByWeek[wk] || 0, weighed: !!s.weighWeeks[wk], photo: !!s.photoWeeks[wk]
    };
  }
  function challengeFor(state, s, wk) {
    var c = CHALLENGES[((weekIndex(wk) % CHALLENGES.length) + CHALLENGES.length) % CHALLENGES.length];
    var w = weekData(state, s, wk);
    // « Volume » sans semaine précédente : on bascule sur les records
    if (c.id === 'volume' && !w.prevVolume) c = CHALLENGES[1];
    var target = c.target(s, w), value = c.value(w);
    return { id: c.id, icon: c.icon, title: c.title(s), target: target, value: value, unit: c.unit || '', done: value >= target, week: wk };
  }

  // ---------- Trophées ----------
  function T(id, cat, icon, name, desc, get, target) { return { id: id, cat: cat, icon: icon, name: name, desc: desc, get: get, target: target }; }
  var TROPHIES = [
    T('s1', 'Régularité', '🎬', 'Premier pas', 'Termine ta 1re séance', function (s) { return s.sessions; }, 1),
    T('s10', 'Régularité', '🔟', 'Dans le rythme', '10 séances', function (s) { return s.sessions; }, 10),
    T('s25', 'Régularité', '💪', 'Habitué de la salle', '25 séances', function (s) { return s.sessions; }, 25),
    T('s50', 'Régularité', '🥇', 'Demi-centurion', '50 séances', function (s) { return s.sessions; }, 50),
    T('s100', 'Régularité', '💯', 'Centurion', '100 séances', function (s) { return s.sessions; }, 100),
    T('s250', 'Régularité', '👑', 'Pilier de la salle', '250 séances', function (s) { return s.sessions; }, 250),
    T('w2', 'Régularité', '🔥', 'Lancé', '2 semaines d\'affilée à ton objectif', function (s) { return s.bestStreak; }, 2),
    T('w4', 'Régularité', '🔥', 'Un mois sans lâcher', '4 semaines d\'affilée', function (s) { return s.bestStreak; }, 4),
    T('w8', 'Régularité', '🔥', 'Discipline', '8 semaines d\'affilée', function (s) { return s.bestStreak; }, 8),
    T('w12', 'Régularité', '🔥', 'Inarrêtable', '12 semaines d\'affilée', function (s) { return s.bestStreak; }, 12),
    T('w26', 'Régularité', '🌋', 'Six mois de feu', '26 semaines d\'affilée', function (s) { return s.bestStreak; }, 26),
    T('w52', 'Régularité', '☄️', 'Une année entière', '52 semaines d\'affilée', function (s) { return s.bestStreak; }, 52),
    T('perfect', 'Régularité', '⭐', 'Semaine parfaite', '4 séances dans la même semaine', function (s) { return s.perfectWeek ? 1 : 0; }, 1),
    T('rotation', 'Régularité', '🔄', 'Tour complet', 'Les 4 séances différentes dans la même semaine', function (s) { return s.templatesInWeek; }, 4),
    T('pr1', 'Force', '🏆', 'Premier record', 'Bats ton 1er record', function (s) { return s.prs; }, 1),
    T('pr10', 'Force', '🏆', 'Chasseur de records', '10 records battus', function (s) { return s.prs; }, 10),
    T('pr50', 'Force', '🏆', 'Briseur de records', '50 records battus', function (s) { return s.prs; }, 50),
    T('pr100', 'Force', '🏆', 'Collectionneur', '100 records battus', function (s) { return s.prs; }, 100),
    T('club100', 'Force', '💥', 'Club des 100', 'Une série à 100 kg ou plus', function (s) { return s.maxWeight; }, 100),
    T('club150', 'Force', '💥', 'Club des 150', 'Une série à 150 kg ou plus', function (s) { return s.maxWeight; }, 150),
    T('bwpress', 'Force', '⚖️', 'Ton propre poids', 'Pec press à ton poids de corps', function (s) { return s.bodyweight ? Math.min(1, s.pecPressMax / s.bodyweight) : 0; }, 1),
    T('v1', 'Volume', '🚗', 'Une voiture', '1 tonne soulevée au total', function (s) { return s.volume; }, 1000),
    T('v10', 'Volume', '🐘', 'Deux éléphants', '10 tonnes soulevées', function (s) { return s.volume; }, 10000),
    T('v50', 'Volume', '🚚', 'Un semi-remorque', '50 tonnes soulevées', function (s) { return s.volume; }, 50000),
    T('v150', 'Volume', '🐋', 'Une baleine bleue', '150 tonnes soulevées', function (s) { return s.volume; }, 150000),
    T('v500', 'Volume', '✈️', 'Un avion de ligne', '500 tonnes soulevées', function (s) { return s.volume; }, 500000),
    T('big', 'Volume', '🦍', 'Grosse séance', '5 tonnes en une seule séance', function (s) { return s.maxSessionVolume; }, 5000),
    T('early', 'Spéciaux', '🌅', 'Lève-tôt', 'Une séance avant 8 h', function (s) { return s.early ? 1 : 0; }, 1),
    T('late', 'Spéciaux', '🌙', 'Oiseau de nuit', 'Une séance après 21 h', function (s) { return s.late ? 1 : 0; }, 1),
    T('sunday', 'Spéciaux', '⛪', 'Messe du dimanche', 'Une séance un dimanche', function (s) { return s.sunday ? 1 : 0; }, 1),
    T('comeback', 'Spéciaux', '🦅', 'Le retour', 'Reprendre après 2 semaines d\'arrêt', function (s) { return s.comeback ? 1 : 0; }, 1),
    T('knee', 'Spéciaux', '🦵', 'Genou en béton', '5 séances avec un genou à 2/10 ou moins', function (s) { return s.kneeSolid; }, 5),
    T('forearm', 'Spéciaux', '🦾', 'Avant-bras de Popeye', '20 séances d\'avant-bras', function (s) { return s.forearmSessions; }, 20),
    T('complete10', 'Spéciaux', '✅', 'Rien ne dépasse', '10 séances avec toutes les séries validées', function (s) { return s.completeSessions; }, 10),
    T('weigh1', 'Corps', '⚖️', 'Sur la balance', 'Première pesée', function (s) { return s.weighCount; }, 1),
    T('weigh4', 'Corps', '📉', 'Suivi sérieux', 'Pesé 4 semaines d\'affilée', function (s) { return s.weighStreak; }, 4),
    T('weigh12', 'Corps', '📊', 'Scientifique', 'Pesé 12 semaines d\'affilée', function (s) { return s.weighStreak; }, 12),
    T('photo1', 'Corps', '📸', 'Point de départ', 'Première photo de suivi', function (s) { return s.photoCount; }, 1),
    T('photo12', 'Corps', '🎞️', 'Transformation', 'Photos sur 12 semaines différentes', function (s) { return s.photoWeekCount; }, 12),
    T('inspi', 'Corps', '🖼️', 'Mur de motivation', 'Ajoute 3 photos d\'inspiration', function (s) { return s.inspiCount; }, 3),
    T('food1', 'Nutrition', '🍽️', 'À table', 'Note ton 1er repas', function (s) { return s.foodDays; }, 1),
    T('food30', 'Nutrition', '📒', 'Carnet tenu', '30 jours de repas notés', function (s) { return s.foodDays; }, 30),
    T('prot7', 'Nutrition', '🥩', 'Protéiné', 'Objectif protéines 7 jours d\'affilée', function (s) { return s.proteinStreak; }, 7),
    T('prot30', 'Nutrition', '🥚', 'Machine à protéines', 'Objectif protéines 30 jours au total', function (s) { return s.proteinDays; }, 30),
    T('steps10', 'Pas', '👟', 'Marcheur', '10 000 pas en une journée', function (s) { return s.maxSteps; }, 10000),
    T('steps20', 'Pas', '🏃', 'Globe-trotteur', '20 000 pas en une journée', function (s) { return s.maxSteps; }, 20000),
    T('steps70', 'Pas', '🗺️', 'Semaine active', '70 000 pas en une semaine', function (s) { return s.bestStepsWeek; }, 70000),
    T('stepsGoal30', 'Pas', '🎯', 'Objectif tenu', 'Objectif de pas atteint 30 jours', function (s) { return s.stepsDays; }, 30)
  ];

  function trophyStatus(s) {
    return TROPHIES.map(function (t) {
      var v = t.get(s) || 0;
      return { id: t.id, cat: t.cat, icon: t.icon, name: t.name, desc: t.desc, value: v, target: t.target, unlocked: v >= t.target };
    });
  }

  /** Tout ce qu'il faut pour l'affichage. */
  function summary(state, today) {
    var s = computeStats(state, today);
    var challenges = 0;
    var firstWeek = Object.keys(s.weeks).concat(Object.keys(s.weighWeeks), Object.keys(s.photoWeeks), Object.keys(s.stepsByWeek)).sort()[0];
    var curWk = weekKey(s.today);
    if (firstWeek) {
      for (var wk = firstWeek; wk < curWk; wk = addWeeks(wk, 1)) if (challengeFor(state, s, wk).done) challenges++;
    }
    var current = challengeFor(state, s, curWk);
    if (current.done) challenges++;
    var xp = s.sets * XP.set + s.sessions * XP.session + s.prs * XP.pr + s.weeksGoalMet * XP.weekGoal +
      challenges * XP.challenge + Object.keys(s.weighWeeks).length * XP.weigh + s.photoWeekCount * XP.photo +
      s.proteinDays * XP.proteinDay + s.stepsDays * XP.stepsDay;
    var trophies = trophyStatus(s);
    return {
      stats: s, xp: xp, level: levelFromXp(xp), challenge: current, challengesDone: challenges,
      trophies: trophies, unlocked: trophies.filter(function (t) { return t.unlocked; }).map(function (t) { return t.id; })
    };
  }

  var api = {
    XP: XP, RANKS: RANKS, TROPHIES: TROPHIES, CHALLENGES: CHALLENGES,
    weekKey: weekKey, addWeeks: addWeeks, weekDays: weekDays, levelFromXp: levelFromXp, rankFor: rankFor,
    computeStats: computeStats, challengeFor: challengeFor, trophyStatus: trophyStatus, summary: summary
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.MuscuGame = api;
})(typeof window !== 'undefined' ? window : globalThis);
