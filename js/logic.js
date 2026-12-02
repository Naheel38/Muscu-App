/*
 * Muscu — logique pure (aucun accès au DOM).
 * Utilisable dans le navigateur (window.MuscuLogic) et sous Node (require) pour les tests.
 *
 * Modèle de données utilisé ici :
 *  state.exercises[id] = { id, name, increment, setsCount, unilateral, kneeSensitive,
 *                          warmup, superset, notes, baseline: [{w, r|null}, ...] | null }
 *  state.sessions      = [{ id, name, exerciseIds: [...], kneeCheck, supersetWith: {ssId: partnerId} }]
 *  state.history       = [{ id, date:'YYYY-MM-DD', finishedAt, templateId, templateName, knee, notes,
 *                           entries: [{ exId, exName, replacedFrom, deload, sets: [{w, r} | null] }] }]
 */
(function (root) {
  'use strict';

  var REP_MIN = 6;          // en dessous : on baisse
  var REP_MAX = 9;          // au-dessus : on monte
  var DEFAULT_TARGET = 8;   // objectif quand les reps sont inconnues
  var KNEE_THRESHOLD = 4;   // douleur genou à partir de laquelle on ne monte pas
  var DEFAULT_INC = 2.5;
  var DEFAULT_SETS = 2;

  // ---------- Nombres ----------
  function round2(x) { return Math.round(x * 100) / 100; }
  function incOf(ex) { return ex && ex.increment > 0 ? Number(ex.increment) : DEFAULT_INC; }
  function setsOf(ex) { return ex && ex.setsCount > 0 ? Math.min(6, Math.round(ex.setsCount)) : DEFAULT_SETS; }
  /** Arrondi au multiple le plus proche de l'incrément. */
  function roundTo(w, inc) {
    inc = inc > 0 ? inc : DEFAULT_INC;
    return Math.max(0, round2(Math.round(w / inc + 1e-9) * inc));
  }
  /** Arrondi au multiple inférieur (ou égal) de l'incrément. */
  function floorTo(w, inc) {
    inc = inc > 0 ? inc : DEFAULT_INC;
    return Math.max(0, round2(Math.floor(w / inc + 1e-9) * inc));
  }
  /** Poids d'une série suivante pour un exo sans historique : ~ -10 %, au moins 1 incrément en dessous. */
  function setBelow(prevW, inc) {
    if (prevW == null || prevW <= 0) return 0;
    return Math.max(0, Math.min(roundTo(prevW * 0.9, inc), floorTo(prevW - inc, inc)));
  }
  /** "37.5" -> 37.5 ; "37,5" -> 37.5 ; "" -> null */
  function parseNum(v) {
    if (v == null) return null;
    if (typeof v === 'number') return isFinite(v) ? v : null;
    var s = String(v).trim().replace(',', '.');
    if (!s) return null;
    var n = Number(s);
    return isFinite(n) ? n : null;
  }
  /** 37.5 -> "37,5" ; 40 -> "40" */
  function fmtNum(n) {
    if (n == null || !isFinite(n)) return '?';
    return String(round2(n)).replace('.', ',');
  }

  // ---------- Dates ----------
  var MONTHS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
  var DAYS = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function todayStr(d) {
    d = d || new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
  function parseDate(s) {
    var p = String(s).split('-');
    return Date.UTC(+p[0], +p[1] - 1, +p[2]);
  }
  function daysBetween(a, b) { return Math.round((parseDate(b) - parseDate(a)) / 86400000); }
  function fmtDateShort(s) {
    if (!s) return '';
    var p = String(s).split('-');
    return (+p[2]) + ' ' + MONTHS[+p[1] - 1];
  }
  function fmtDateLong(s) {
    if (!s) return '';
    var d = new Date(parseDate(s));
    var p = String(s).split('-');
    return DAYS[d.getUTCDay()] + ' ' + (+p[2]) + ' ' + MONTHS[+p[1] - 1] + ' ' + p[0];
  }
  function fmtAgo(days) {
    if (days == null) return '';
    if (days <= 0) return "aujourd'hui";
    if (days === 1) return 'hier';
    return 'il y a ' + days + ' jours';
  }

  // ---------- Historique ----------
  function cmpWorkoutDesc(a, b) {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    return (b.finishedAt || 0) - (a.finishedAt || 0);
  }
  function sortedHistory(state) { return (state.history || []).slice().sort(cmpWorkoutDesc); }

  /** Toutes les fois où l'exo a été fait (toutes séances confondues), la plus récente en premier. */
  function exerciseEntries(state, exId, excludeWorkoutId) {
    var out = [];
    sortedHistory(state).forEach(function (w) {
      if (excludeWorkoutId && w.id === excludeWorkoutId) return;
      (w.entries || []).forEach(function (e) {
        if (e.exId === exId) out.push({ date: w.date, workoutId: w.id, sets: e.sets || [], deload: !!e.deload });
      });
    });
    return out;
  }

  function baselineSet(ex, i) {
    var b = ex && ex.baseline && ex.baseline[i];
    if (b && b.w != null) return { w: Number(b.w), r: b.r == null ? null : Number(b.r) };
    return null;
  }

  /** Dernière performance connue de la série i (historique réel, sinon point de départ). */
  function lastSet(state, exId, i) {
    var entries = exerciseEntries(state, exId);
    for (var k = 0; k < entries.length; k++) {
      var s = entries[k].sets[i];
      if (s && s.w != null && s.r != null) return { w: s.w, r: s.r, date: entries[k].date, source: 'history' };
    }
    var b = baselineSet(state.exercises[exId], i);
    if (b) return { w: b.w, r: b.r, date: null, source: 'baseline' };
    return null;
  }

  // ---------- Progression (le cœur) ----------
  /**
   * Suggestion pour aujourd'hui.
   * ctx = { knee: 0-10|null, deload: bool, s1Weight: poids S1 saisi (sert pour un exo sans historique) }
   * Retour : { isNew, kneeLimited, sets: [{ w, target, dir, capped, kneeBlocked, deload, last }] }
   *   dir ∈ 'up' | 'same' | 'down' | 'new'
   */
  function suggest(state, exId, ctx) {
    ctx = ctx || {};
    var ex = state.exercises[exId] || {};
    var inc = incOf(ex);
    var n = setsOf(ex);
    var kneeLimited = !!(ex.kneeSensitive && ctx.knee != null && ctx.knee >= KNEE_THRESHOLD);
    var lasts = [];
    for (var i = 0; i < n; i++) lasts.push(lastSet(state, exId, i));
    var sets = [];

    var hasAny = lasts.some(function (l) { return l != null; });
    if (!hasAny) {
      // Nouvel exo : on demande le poids S1, la S2 est proposée ~ -10 %.
      var s1 = ctx.s1Weight != null ? ctx.s1Weight : null;
      for (i = 0; i < n; i++) {
        var w0 = i === 0 ? s1 : (sets[i - 1].w == null ? null : setBelow(sets[i - 1].w, inc));
        sets.push({ w: w0, target: DEFAULT_TARGET, dir: 'new', capped: false, kneeBlocked: false, deload: false, last: null });
      }
      return { isNew: true, kneeLimited: false, sets: sets };
    }

    for (i = 0; i < n; i++) {
      var l = lasts[i];
      var s = { w: null, target: DEFAULT_TARGET, dir: 'new', capped: false, kneeBlocked: false, deload: false, last: l };
      if (!l) {
        // Série jamais faite alors que d'autres l'ont été.
        if (i > 0 && sets[i - 1].w != null) s.w = setBelow(sets[i - 1].w, inc);
        else {
          var other = lasts.filter(Boolean)[0];
          s.w = roundTo(other.w, inc);
        }
        sets.push(s);
        continue;
      }
      var w, target;
      if (ctx.deload) {
        w = Math.min(roundTo(l.w * 0.9, inc), floorTo(l.w - inc, inc));
        target = l.r != null ? l.r + 1 : DEFAULT_TARGET;
        s.deload = true;
      } else if (l.r == null) {
        w = roundTo(l.w, inc); target = DEFAULT_TARGET;             // reps inconnues -> vise 8
      } else if (l.r > REP_MAX) {
        w = roundTo(l.w + inc, inc); target = REP_MIN;              // > 9 reps -> + 1 incrément
      } else if (l.r >= REP_MIN) {
        w = roundTo(l.w, inc); target = l.r + 1;                    // 6-9 -> même poids, +1 rep
      } else {
        w = roundTo(l.w - inc, inc); target = REP_MIN;              // < 6 -> - 1 incrément
      }
      // Genou douloureux : jamais de hausse de poids sur les exos sensibles.
      if (kneeLimited && w > l.w) {
        w = floorTo(l.w, inc);
        target = l.r != null ? l.r : DEFAULT_TARGET;
        s.kneeBlocked = true;
      }
      // Les séries suivantes ne dépassent jamais le poids proposé en S1.
      if (i > 0 && sets[0].w != null && w > sets[0].w) {
        w = sets[0].w;
        s.capped = true;
        if (l.r == null) target = DEFAULT_TARGET;
        else if (w === l.w) target = kneeLimited ? l.r : l.r + 1;
        else if (w < l.w) target = Math.max(REP_MIN, l.r);
        else target = REP_MIN;
      }
      w = Math.max(0, round2(w));
      s.w = w;
      s.target = target;
      s.dir = s.deload ? 'down' : (w > l.w ? 'up' : (w < l.w ? 'down' : 'same'));
      sets.push(s);
    }
    return { isNew: false, kneeLimited: kneeLimited, sets: sets };
  }

  // ---------- Textes « Dernière fois / Aujourd'hui » ----------
  function fmtSetDone(s) {
    if (!s) return '—';
    return fmtNum(s.w) + ' kg × ' + (s.r == null ? '?' : s.r);
  }
  function lastLine(state, exId) {
    var entries = exerciseEntries(state, exId);
    var ex = state.exercises[exId] || {};
    var n = setsOf(ex);
    var parts = [], i;
    if (entries.length) {
      var e = entries[0];
      for (i = 0; i < n; i++) parts.push('S' + (i + 1) + ' ' + fmtSetDone(e.sets[i]));
      return 'Dernière fois (' + fmtDateShort(e.date) + ') : ' + parts.join(' · ');
    }
    if (ex.baseline && ex.baseline.some(function (b) { return b && b.w != null; })) {
      for (i = 0; i < n; i++) parts.push('S' + (i + 1) + ' ' + fmtSetDone(baselineSet(ex, i)));
      return 'Point de départ : ' + parts.join(' · ');
    }
    return 'Jamais fait';
  }
  function fmtSuggestedSet(s, idx) {
    var label = 'S' + (idx + 1) + ' ';
    if (s.w == null) return label + '? kg (vise ' + s.target + ')';
    var base = label + fmtNum(s.w) + ' kg';
    if (s.deload) return base + ' (−10 %, vise ' + s.target + ')';
    if (s.kneeBlocked) return base + ' (genou : pas de hausse, vise ' + s.target + ')';
    if (s.dir === 'up') return base + ' ↑';
    if (s.dir === 'down') return base + ' ↓ (vise ' + s.target + '+)';
    return base + ' (vise ' + s.target + ')';
  }
  function todayLine(sugg) {
    return "Aujourd'hui : " + sugg.sets.map(fmtSuggestedSet).join(' · ');
  }

  // ---------- Records ----------
  function better(a, b) { // a meilleur que b ? (poids d'abord, puis reps)
    if (!b) return true;
    if (a.w !== b.w) return a.w > b.w;
    var ar = a.r == null ? -1 : a.r, br = b.r == null ? -1 : b.r;
    return ar > br;
  }
  /** Meilleur poids × reps (historique + point de départ). null si rien. */
  function getRecord(state, exId, excludeWorkoutId) {
    var best = null;
    exerciseEntries(state, exId, excludeWorkoutId).forEach(function (e) {
      e.sets.forEach(function (s) {
        if (s && s.w != null && s.r != null && better(s, best)) best = { w: s.w, r: s.r, date: e.date };
      });
    });
    var ex = state.exercises[exId];
    if (ex && ex.baseline) ex.baseline.forEach(function (b) {
      if (b && b.w != null) {
        var c = { w: Number(b.w), r: b.r == null ? null : Number(b.r), date: null };
        if (better(c, best)) best = c;
      }
    });
    return best;
  }
  /** La série bat-elle le record ? (pas de badge si aucun record antérieur) */
  function beatsRecord(set, rec) {
    if (!rec || !set || set.w == null || set.r == null) return false;
    if (set.w > rec.w) return true;
    return set.w === rec.w && rec.r != null && set.r > rec.r;
  }

  // ---------- Stagnation ----------
  /** L'entrée cur a-t-elle progressé par rapport à prev (poids ou reps, sur au moins une série) ? */
  function progressed(cur, prev) {
    var comparable = false;
    var n = Math.max(cur.sets.length, prev.sets.length);
    for (var i = 0; i < n; i++) {
      var c = cur.sets[i], p = prev.sets[i];
      if (!c || !p || c.w == null || p.w == null) continue;
      if (c.w > p.w) return true;
      if (c.w < p.w) { comparable = true; continue; }
      if (p.r == null || c.r == null) continue;  // reps inconnues : série non comparable
      comparable = true;
      if (c.r > p.r) return true;
    }
    return !comparable;
  }
  /** Vrai si l'exo n'a pas progressé pendant 3 séances consécutives. */
  function isStagnant(state, exId, sessions) {
    sessions = sessions || 3;
    var entries = exerciseEntries(state, exId).reverse(); // plus ancien d'abord
    var seq = [];
    var lastDeload = -1;
    entries.forEach(function (e, idx) { if (e.deload) lastDeload = idx; });
    if (lastDeload >= 0) seq = entries.slice(lastDeload);
    else {
      var ex = state.exercises[exId];
      if (ex && ex.baseline && ex.baseline.some(function (b) { return b && b.w != null; })) {
        seq.push({ sets: ex.baseline.map(function (b) { return b && b.w != null ? { w: Number(b.w), r: b.r == null ? null : Number(b.r) } : null; }) });
      }
      seq = seq.concat(entries);
    }
    if (seq.length < sessions + 1) return false;
    for (var k = seq.length - sessions; k < seq.length; k++) {
      if (progressed(seq[k], seq[k - 1])) return false;
    }
    return true;
  }

  // ---------- Rotation ----------
  function nextSession(state, today) {
    today = today || todayStr();
    var sessions = state.sessions || [];
    var hist = sortedHistory(state);
    var last = hist[0] || null;
    var next = sessions[0] || null;
    if (last) {
      var idx = -1;
      for (var i = 0; i < sessions.length; i++) if (sessions[i].id === last.templateId) idx = i;
      if (idx >= 0 && sessions.length) next = sessions[(idx + 1) % sessions.length];
    }
    return { next: next, last: last, daysAgo: last ? daysBetween(last.date, today) : null };
  }
  function lastWorkoutOf(state, templateId, excludeWorkoutId) {
    var hist = sortedHistory(state);
    for (var i = 0; i < hist.length; i++) {
      if (hist[i].templateId === templateId && hist[i].id !== excludeWorkoutId) return hist[i];
    }
    return null;
  }

  // ---------- Volume / échauffement / récap ----------
  function workoutVolume(w) {
    var v = 0;
    (w.entries || []).forEach(function (e) {
      (e.sets || []).forEach(function (s) { if (s && s.w != null && s.r != null) v += s.w * s.r; });
    });
    return round2(v);
  }
  function warmupSets(workW, inc) {
    if (workW == null || workW <= 0) return [];
    var out = [];
    var a = roundTo(workW * 0.5, inc), b = roundTo(workW * 0.75, inc);
    if (a > 0 && a < workW) out.push({ w: a, r: 8, pct: 50 });
    if (b > 0 && b < workW && b !== a) out.push({ w: b, r: 4, pct: 75 });
    return out;
  }
  /** Récap d'une séance terminée (records calculés hors de cette séance). */
  function recap(state, workout) {
    var vol = workoutVolume(workout);
    var prev = lastWorkoutOf(state, workout.templateId, workout.id);
    var prevVol = prev ? workoutVolume(prev) : null;
    var records = [];
    (workout.entries || []).forEach(function (e) {
      var rec = getRecord(state, e.exId, workout.id);
      var best = null;
      (e.sets || []).forEach(function (s) { if (beatsRecord(s, rec) && better(s, best)) best = s; });
      if (best) records.push({ exId: e.exId, name: e.exName, set: best, previous: rec });
    });
    return {
      volume: vol,
      prevVolume: prevVol,
      prevDate: prev ? prev.date : null,
      diff: prevVol != null ? round2(vol - prevVol) : null,
      diffPct: prevVol ? round2((vol - prevVol) / prevVol * 100) : null,
      records: records
    };
  }

  var api = {
    REP_MIN: REP_MIN, REP_MAX: REP_MAX, DEFAULT_TARGET: DEFAULT_TARGET, KNEE_THRESHOLD: KNEE_THRESHOLD,
    round2: round2, roundTo: roundTo, floorTo: floorTo, setBelow: setBelow, incOf: incOf, setsOf: setsOf,
    parseNum: parseNum, fmtNum: fmtNum,
    todayStr: todayStr, daysBetween: daysBetween, fmtDateShort: fmtDateShort, fmtDateLong: fmtDateLong, fmtAgo: fmtAgo,
    sortedHistory: sortedHistory, exerciseEntries: exerciseEntries, lastSet: lastSet,
    suggest: suggest, lastLine: lastLine, todayLine: todayLine, fmtSuggestedSet: fmtSuggestedSet,
    getRecord: getRecord, beatsRecord: beatsRecord, progressed: progressed, isStagnant: isStagnant,
    nextSession: nextSession, lastWorkoutOf: lastWorkoutOf, workoutVolume: workoutVolume,
    warmupSets: warmupSets, recap: recap
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.MuscuLogic = api;
})(typeof window !== 'undefined' ? window : globalThis);
