/*
 * Muscu — programme et données de départ, création / normalisation de l'état.
 */
(function (root) {
  'use strict';

  var SCHEMA_VERSION = 1;

  function ex(id, name, s1w, s1r, s2w, opts) {
    opts = opts || {};
    return {
      id: id,
      name: name,
      increment: 2.5,
      setsCount: 2,
      unilateral: !!opts.unilateral,
      kneeSensitive: !!opts.knee,
      warmup: !!opts.warmup,
      superset: !!opts.superset,
      notes: opts.notes || '',
      // Point de départ (sans date). r: null = reps inconnues -> objectif 8.
      baseline: [{ w: s1w, r: s1r }, { w: s2w, r: null }]
    };
  }

  function defaultExercises() {
    var list = [
      ex('avant-bras', 'Avant-bras', 30, null, 27.5, { superset: true }),
      ex('pec-press', 'Pec press', 40, 8, 35, { warmup: true }),
      ex('tirage-vertical', 'Tirage vertical', 80, 6, 72.5),
      ex('delt-fly', 'Delt fly', 20, 7, 17.5),
      ex('curl-bayesian', 'Curl Bayesian unilatéral', 10, 8, 7.5, { unilateral: true }),
      ex('triceps-pushdown', 'Triceps pushdown', 15, 8, 12.5),
      ex('squat-smith', 'Squat Smith', 80, null, 72.5, { warmup: true, knee: true }),
      ex('leg-extension', 'Leg extension', 30, null, 25, { knee: true, notes: 'Prudence : lésion méniscale.' }),
      ex('leg-curl', 'Leg curl', 30, null, 25, { knee: true, notes: 'Prudence : lésion méniscale.' }),
      ex('adducteurs', 'Adducteurs', 70, 6, 62.5),
      ex('mollets-smith', 'Mollets à la Smith', 80, null, 72.5),
      ex('pec-fly', 'Pec fly', 30, 6, 27.5),
      ex('rowing-coudes-serres', 'Rowing coudes serrés', 80, null, 72.5),
      ex('curl-marteau', 'Curl marteau unilatéral', 12.5, null, 10, { unilateral: true }),
      ex('extension-triceps-overhead', 'Extension triceps au-dessus de la tête unilatérale', 10, null, 7.5, { unilateral: true })
    ];
    var map = {};
    list.forEach(function (e) { map[e.id] = e; });
    return map;
  }

  function defaultSessions() {
    return [
      { id: 'upper', name: 'Upper', kneeCheck: false, supersetWith: {},
        exerciseIds: ['avant-bras', 'pec-press', 'tirage-vertical', 'delt-fly', 'curl-bayesian', 'triceps-pushdown'] },
      { id: 'lower', name: 'Lower', kneeCheck: true, supersetWith: {},
        exerciseIds: ['avant-bras', 'squat-smith', 'leg-extension', 'leg-curl', 'adducteurs', 'mollets-smith'] },
      { id: 'pecs-dos', name: 'Pecs/Dos', kneeCheck: false, supersetWith: {},
        exerciseIds: ['avant-bras', 'pec-press', 'pec-fly', 'tirage-vertical', 'rowing-coudes-serres'] },
      { id: 'bras-epaules', name: 'Bras/Épaules', kneeCheck: false, supersetWith: {},
        exerciseIds: ['avant-bras', 'curl-bayesian', 'curl-marteau', 'triceps-pushdown', 'extension-triceps-overhead', 'delt-fly'] }
    ];
  }

  function defaultSettings() {
    return {
      restSeconds: 120, sound: true, vibrate: true, wakeLock: true,
      weeklyGoal: 3, stepsGoal: 10000,
      profile: { sex: 'h', age: null, height: null, activity: 1.55, goal: 'maintien' },
      nutrition: { mode: 'auto', kcal: null, prot: null, carbs: null, fat: null }
    };
  }
  function defaultBody() { return { weights: [], steps: {}, photos: [] }; }
  function defaultFood() { return { log: {}, custom: [], favorites: [], recent: [] }; }
  function defaultGame() { return { seen: null, level: null }; }
  function obj(x) { return x && typeof x === 'object' && !Array.isArray(x) ? x : {}; }
  function arr(x) { return Array.isArray(x) ? x : []; }

  function createDefaultState() {
    return {
      version: SCHEMA_VERSION,
      settings: defaultSettings(),
      exercises: defaultExercises(),
      sessions: defaultSessions(),
      history: [],
      current: null,
      timer: null,
      body: defaultBody(),
      food: defaultFood(),
      game: defaultGame()
    };
  }

  /** Complète un état chargé/importé avec les champs manquants. Lève une erreur s'il est invalide. */
  function normalizeState(s) {
    if (!s || typeof s !== 'object' || !s.exercises || !Array.isArray(s.sessions)) {
      throw new Error('Fichier invalide : ce n\'est pas une sauvegarde Muscu.');
    }
    var out = {
      version: SCHEMA_VERSION,
      settings: Object.assign(defaultSettings(), s.settings || {}),
      exercises: {},
      sessions: [],
      history: Array.isArray(s.history) ? s.history : [],
      current: s.current || null,
      timer: s.timer || null
    };
    var ds = defaultSettings();
    out.settings.profile = Object.assign(ds.profile, obj(out.settings.profile));
    out.settings.nutrition = Object.assign(ds.nutrition, obj(out.settings.nutrition));
    var b = obj(s.body), f = obj(s.food), g = obj(s.game);
    out.body = { weights: arr(b.weights), steps: obj(b.steps), photos: arr(b.photos) };
    out.food = { log: obj(f.log), custom: arr(f.custom), favorites: arr(f.favorites), recent: arr(f.recent) };
    out.game = { seen: Array.isArray(g.seen) ? g.seen : null, level: g.level || null };
    Object.keys(s.exercises).forEach(function (id) {
      var e = s.exercises[id] || {};
      out.exercises[id] = {
        id: id,
        name: String(e.name || id),
        increment: Number(e.increment) > 0 ? Number(e.increment) : 2.5,
        setsCount: Number(e.setsCount) > 0 ? Math.round(Number(e.setsCount)) : 2,
        unilateral: !!e.unilateral,
        kneeSensitive: !!e.kneeSensitive,
        warmup: !!e.warmup,
        superset: !!e.superset,
        notes: String(e.notes || ''),
        baseline: Array.isArray(e.baseline) ? e.baseline : null
      };
    });
    s.sessions.forEach(function (t) {
      out.sessions.push({
        id: String(t.id),
        name: String(t.name || 'Séance'),
        kneeCheck: !!t.kneeCheck,
        supersetWith: t.supersetWith && typeof t.supersetWith === 'object' ? t.supersetWith : {},
        exerciseIds: (t.exerciseIds || []).filter(function (id) { return out.exercises[id]; })
      });
    });
    out.history.forEach(function (w) { if (!Array.isArray(w.entries)) w.entries = []; });
    return out;
  }

  function uid(prefix) {
    return (prefix || 'id') + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }
  function slugify(name) {
    return String(name).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'exo';
  }

  var api = {
    SCHEMA_VERSION: SCHEMA_VERSION,
    createDefaultState: createDefaultState,
    normalizeState: normalizeState,
    defaultSettings: defaultSettings,
    uid: uid,
    slugify: slugify
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.MuscuData = api;
})(typeof window !== 'undefined' ? window : globalThis);
