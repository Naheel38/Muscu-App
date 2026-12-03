/*
 * Muscu — interface. Tout est local : l'état complet est sauvegardé dans localStorage
 * à chaque modification (séance en cours comprise).
 */
(function () {
  'use strict';

  var L = window.MuscuLogic;
  var D = window.MuscuData;
  var STORE_KEY = 'muscu.state.v1';
  var APP_VERSION = '2.0.0';

  var state = load();
  var ui = { tab: 'seance', sub: { progres: 'trophees', plus: 'programme' }, progressEx: null, recap: null, chartSel: null };
  // Modules d'interface supplémentaires (nutrition, corps, trophées) : ils s'enregistrent ici.
  var M = window.Muscu = { views: {}, titles: {}, actions: {}, onInput: [], onChange: [], afterSave: [], homeCards: [], rendered: [], sheetClosed: [] };

  var $view = document.getElementById('view');
  var $title = document.getElementById('title');
  var $tabbar = document.getElementById('tabbar');
  var $timer = document.getElementById('timer');
  var $timerTime = document.getElementById('timer-time');
  var $sheet = document.getElementById('sheet');
  var $backdrop = document.getElementById('sheet-backdrop');
  var $toast = document.getElementById('toast');

  // =====================================================================
  // Stockage
  // =====================================================================
  function load() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (raw) return D.normalizeState(JSON.parse(raw));
    } catch (e) { console.error('Chargement impossible', e); }
    return D.createDefaultState();
  }
  var afterSaveTimer = null;
  function save() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); }
    catch (e) { toast('⚠️ Sauvegarde impossible : ' + e.message); }
    clearTimeout(afterSaveTimer);
    afterSaveTimer = setTimeout(function () { M.afterSave.forEach(function (f) { try { f(); } catch (e) { console.error(e); } }); }, 350);
  }

  // =====================================================================
  // Utilitaires
  // =====================================================================
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  var kg = L.fmtNum;
  /** Évite les retours à la ligne entre un nombre et son unité (« 40 kg × 8 »). */
  /** Ligne « Libellé : S1 … · S2 … » affichée en libellé + pastilles. classes[k] = classe de la pastille k. */
  function linesHtml(text, classes) {
    var cut = text.indexOf(' : ');
    if (cut < 0) return '<span class="lbl">' + esc(text) + '</span>';
    var parts = text.slice(cut + 3).split(' · ');
    return '<span class="lbl">' + esc(text.slice(0, cut)) + '</span><span class="sep"> : </span><span class="chips">' +
      parts.map(function (p, k) {
        return (k ? '<span class="sep"> · </span>' : '') + '<span class="chip ' + ((classes && classes[k]) || '') + '">' + nb(p) + '</span>';
      }).join('') + '</span>';
  }
  function todayHtml(sugg) {
    return linesHtml(L.todayLine(sugg), sugg.sets.map(function (s) {
      return s.kneeBlocked ? 'knee' : (s.dir === 'up' ? 'up' : (s.dir === 'down' ? 'down' : ''));
    }));
  }
  function nb(text) { return esc(text).replace(/ (kg|×|%)/g, '&nbsp;$1').replace(/× /g, '×&nbsp;').replace(/(S\d) /g, '$1&nbsp;'); }
  function exById(id) { return state.exercises[id]; }
  function exName(id, fallback) { var e = exById(id); return e ? e.name : (fallback || '(exo supprimé)'); }
  function tplById(id) { for (var i = 0; i < state.sessions.length; i++) if (state.sessions[i].id === id) return state.sessions[i]; return null; }
  function fmtTime(sec) { sec = Math.max(0, sec); return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0'); }
  function fmtVol(v) { return Math.round(v).toLocaleString('fr-FR') + ' kg'; }

  var toastTimer = null;
  function toast(msg, ms) {
    $toast.textContent = msg;
    $toast.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { $toast.classList.add('hidden'); }, ms || 2600);
  }

  function openSheet(html) {
    $sheet.innerHTML = '<div class="grab"></div>' + html;
    $sheet.classList.remove('hidden');
    $backdrop.classList.remove('hidden');
    $sheet.scrollTop = 0;
  }
  function closeSheet() {
    if (M.sheetClosed) M.sheetClosed.forEach(function (f) { try { f(); } catch (e) { /* */ } });
    $sheet.classList.add('hidden');
    $backdrop.classList.add('hidden');
    $sheet.innerHTML = '';
  }
  $backdrop.addEventListener('click', closeSheet);

  function uniqueExId(name) {
    var base = D.slugify(name), id = base, n = 2;
    while (state.exercises[id]) id = base + '-' + (n++);
    return id;
  }
  function createExercise(name, from) {
    var id = uniqueExId(name);
    from = from || {};
    state.exercises[id] = {
      id: id, name: name,
      increment: from.increment || 2.5,
      setsCount: from.setsCount || 2,
      unilateral: from.unilateral != null ? !!from.unilateral : /unilat/i.test(name),
      kneeSensitive: !!from.kneeSensitive,
      warmup: !!from.warmup,
      superset: !!from.superset,
      notes: from.notes || '',
      baseline: null
    };
    return id;
  }

  // =====================================================================
  // Séance en cours : helpers
  // =====================================================================
  function newSets(exId) {
    var n = L.setsOf(exById(exId)), a = [];
    for (var i = 0; i < n; i++) a.push({ w: null, r: null, done: false });
    return a;
  }
  function ctxFor(e) {
    var cur = state.current;
    return { knee: cur ? cur.knee : null, deload: !!e.deload, s1Weight: e.sets[0] ? e.sets[0].w : null };
  }
  function isSS(e) { var ex = exById(e.slot) || exById(e.exId); return !!(ex && ex.superset); }
  function idxBySlot(slot) {
    var cur = state.current;
    for (var i = 0; i < cur.entries.length; i++) if (cur.entries[i].slot === slot) return i;
    return -1;
  }
  /** Index des exos liés en superset avec l'entrée i. */
  function linkedIdxs(i) {
    var cur = state.current, e = cur.entries[i], out = [];
    if (isSS(e)) {
      var p = idxBySlot(cur.supersetWith[e.slot]);
      if (p >= 0 && !isSS(cur.entries[p])) out.push(p);
    } else {
      cur.entries.forEach(function (o, j) {
        if (j !== i && isSS(o) && cur.supersetWith[o.slot] === e.slot) out.push(j);
      });
    }
    return out;
  }
  /** Groupes d'affichage : chaque exo, avec son superset collé dessous. */
  function sessionGroups() {
    var cur = state.current, attached = {}, paired = {};
    cur.entries.forEach(function (e, i) {
      if (!isSS(e)) return;
      var p = idxBySlot(cur.supersetWith[e.slot]);
      if (p >= 0 && !isSS(cur.entries[p])) { (attached[p] = attached[p] || []).push(i); paired[i] = true; }
    });
    var groups = [];
    cur.entries.forEach(function (e, i) { if (!paired[i]) groups.push([i].concat(attached[i] || [])); });
    return groups;
  }
  function displayedWeight(e, k, sugg) {
    var s = e.sets[k];
    if (s && s.w != null) return s.w;
    return sugg.sets[k] ? sugg.sets[k].w : null;
  }

  function startSession(tplId) {
    var t = tplById(tplId);
    if (!t) return;
    if (!t.exerciseIds.length) { toast('Cette séance ne contient aucun exo (onglet Programme).'); return; }
    state.current = {
      id: D.uid('w'), templateId: t.id, templateName: t.name, date: L.todayStr(), startedAt: Date.now(),
      knee: null, notes: '', supersetWith: Object.assign({}, t.supersetWith || {}),
      entries: t.exerciseIds.map(function (id) {
        return { slot: id, exId: id, replacedFrom: null, deload: false, stagDismissed: false, sets: newSets(id), warmupDone: [] };
      })
    };
    ui.recap = null;
    save();
    requestWakeLock();
    render();
    window.scrollTo(0, 0);
  }

  function discardSession() {
    state.current = null;
    stopTimer();
    save();
    releaseWakeLock();
    render();
    window.scrollTo(0, 0);
  }

  function finishSession() {
    var cur = state.current;
    var entries = [];
    cur.entries.forEach(function (e) {
      var sugg = L.suggest(state, e.exId, ctxFor(e));
      var sets = e.sets.map(function (s, k) {
        if (s.done && s.w != null && s.r != null) return { w: s.w, r: s.r };
        if (s.r != null) { // reps saisies mais série non validée : on la garde
          var w = displayedWeight(e, k, sugg);
          if (w != null) return { w: w, r: s.r };
        }
        return null;
      });
      while (sets.length && sets[sets.length - 1] == null) sets.pop();
      if (sets.length) {
        entries.push({
          exId: e.exId, exName: exName(e.exId),
          replacedFrom: e.replacedFrom || null,
          replacedFromName: e.replacedFrom ? exName(e.replacedFrom) : null,
          deload: !!e.deload, sets: sets
        });
      }
    });
    if (!entries.length) {
      if (confirm('Aucune série enregistrée. Abandonner la séance ?')) discardSession();
      return;
    }
    var workout = {
      id: cur.id, date: cur.date || L.todayStr(), startedAt: cur.startedAt, finishedAt: Date.now(),
      templateId: cur.templateId, templateName: cur.templateName, knee: cur.knee, notes: cur.notes || '',
      entries: entries
    };
    var rc = L.recap(state, workout);
    state.history.push(workout);
    state.current = null;
    stopTimer();
    save();
    releaseWakeLock();
    ui.recap = { workoutId: workout.id, data: rc };
    render();
    window.scrollTo(0, 0);
  }

  // =====================================================================
  // Minuteur de repos
  // =====================================================================
  var timerInterval = null, timerAlerted = false;
  function startTimer(sec) {
    sec = sec || state.settings.restSeconds || 120;
    state.timer = { endAt: Date.now() + sec * 1000 };
    timerAlerted = false;
    save();
    runTimer();
  }
  function runTimer() {
    clearInterval(timerInterval);
    if (!state.timer) { $timer.classList.add('hidden'); document.body.classList.remove('timer-on'); return; }
    $timer.classList.remove('hidden');
    document.body.classList.add('timer-on');
    tick();
    timerInterval = setInterval(tick, 250);
  }
  function tick() {
    if (!state.timer) return;
    var rem = Math.ceil((state.timer.endAt - Date.now()) / 1000);
    if (rem > 0) {
      $timerTime.textContent = fmtTime(rem);
      $timer.classList.remove('finished');
    } else {
      $timerTime.textContent = 'Go !';
      $timer.classList.add('finished');
      if (!timerAlerted) { timerAlerted = true; alertEnd(); }
      if (rem < -90) stopTimer();
    }
  }
  function stopTimer() {
    state.timer = null;
    clearInterval(timerInterval);
    $timer.classList.add('hidden');
    $timer.classList.remove('finished');
    document.body.classList.remove('timer-on');
    save();
  }

  var actx = null;
  function unlockAudio() {
    try {
      if (!actx) {
        var AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        actx = new AC();
      }
      if (actx.state === 'suspended') actx.resume();
      var b = actx.createBuffer(1, 1, 22050), src = actx.createBufferSource();
      src.buffer = b; src.connect(actx.destination); src.start(0);
    } catch (e) { /* audio indisponible */ }
  }
  function beep() {
    if (!actx) unlockAudio();
    if (!actx) return;
    var t = actx.currentTime;
    [0, 0.35, 0.7].forEach(function (d) {
      var o = actx.createOscillator(), g = actx.createGain();
      o.type = 'sine'; o.frequency.value = 880;
      g.gain.setValueAtTime(0.0001, t + d);
      g.gain.exponentialRampToValueAtTime(0.5, t + d + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.28);
      o.connect(g); g.connect(actx.destination);
      o.start(t + d); o.stop(t + d + 0.3);
    });
  }
  function alertEnd() {
    if (state.settings.vibrate && navigator.vibrate) { try { navigator.vibrate([400, 200, 400, 200, 400]); } catch (e) { /* */ } }
    if (state.settings.sound) beep();
  }

  // Garder l'écran allumé pendant la séance
  var wakeLock = null;
  function requestWakeLock() {
    if (!state.settings.wakeLock || !state.current || !('wakeLock' in navigator) || wakeLock) return;
    navigator.wakeLock.request('screen').then(function (wl) {
      wakeLock = wl;
      wl.addEventListener('release', function () { wakeLock = null; });
    }).catch(function () { /* refusé : pas grave */ });
  }
  function releaseWakeLock() { if (wakeLock) { wakeLock.release(); wakeLock = null; } }
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') { requestWakeLock(); if (state.timer) tick(); }
  });

  // =====================================================================
  // Rendu
  // =====================================================================
  var TITLES = { seance: 'Séance', progres: 'Progrès', plus: 'Plus' };
  // Sous-onglets : [id, libellé]
  var SUBS = {
    progres: [['trophees', 'Trophées'], ['exos', 'Exos'], ['historique', 'Historique']],
    plus: [['programme', 'Programme'], ['reglages', 'Réglages']]
  };
  // Anciens noms d'onglets -> onglet + sous-onglet
  var ALIASES = { historique: ['progres', 'historique'], exos: ['progres', 'exos'], trophees: ['progres', 'trophees'],
    programme: ['plus', 'programme'], reglages: ['plus', 'reglages'] };
  function setTab(name, keepScroll) {
    var al = ALIASES[name];
    if (al) { ui.tab = al[0]; ui.sub[al[0]] = al[1]; } else ui.tab = name;
    ui.chartSel = null;
    closeSheet();
    render();
    if (!keepScroll) window.scrollTo(0, 0);
  }
  function subTabs(tab) {
    return '<div class="seg" role="tablist">' + SUBS[tab].map(function (x) {
      return '<button role="tab" data-action="sub" data-tab="' + tab + '" data-sub="' + x[0] + '"' + (ui.sub[tab] === x[0] ? ' class="active" aria-selected="true"' : '') + '>' + x[1] + '</button>';
    }).join('') + '</div>';
  }
  function render() {
    Array.prototype.forEach.call($tabbar.querySelectorAll('button'), function (b) {
      b.classList.toggle('active', b.dataset.tab === ui.tab);
    });
    var html, title = TITLES[ui.tab] || M.titles[ui.tab] || 'Muscu';
    switch (ui.tab) {
      case 'progres':
        html = subTabs('progres') + (ui.sub.progres === 'historique' ? viewHistory()
          : ui.sub.progres === 'exos' ? viewProgress() : (M.views.trophees ? M.views.trophees() : ''));
        break;
      case 'plus':
        html = subTabs('plus') + (ui.sub.plus === 'reglages' ? viewSettings() : viewProgram());
        break;
      case 'seance':
        html = state.current ? viewSession() : (ui.recap ? viewRecap() : viewHome());
        if (state.current) title = state.current.templateName;
        break;
      default:
        html = M.views[ui.tab] ? M.views[ui.tab]() : '';
    }
    $title.textContent = title;
    $view.innerHTML = html;
    M.rendered.forEach(function (f) { try { f(ui.tab); } catch (e) { console.error(e); } });
  }

  // ---------- Accueil ----------
  function viewHome() {
    var ns = L.nextSession(state);
    var h = '';
    if (!ns.next) {
      return '<div class="card"><p>Aucune séance dans le programme.</p>' +
        '<button class="btn primary block" data-action="goto" data-tab="programme">Créer une séance</button></div>';
    }
    var lastTxt = ns.last
      ? 'Dernière séance : <b>' + esc(ns.last.templateName) + '</b>, ' + L.fmtAgo(ns.daysAgo) +
        ' <span class="muted">(' + L.fmtDateShort(ns.last.date) + ')</span>'
      : 'Aucune séance enregistrée pour l\'instant.';
    h += '<div class="card hero"><div class="hazard"></div><div class="hero-body">' +
      '<div class="label">Prochaine séance</div>' +
      '<div class="name">' + esc(ns.next.name) + '</div>' +
      '<p class="muted">' + lastTxt + '</p>' +
      '<div class="plan">' + ns.next.exerciseIds.map(function (id) { return '<span>' + esc(exName(id)) + '</span>'; }).join('') + '</div>' +
      '<button class="btn primary big block" data-action="start" data-tpl="' + esc(ns.next.id) + '" style="margin-top:16px">Commencer ' + esc(ns.next.name) + '</button>' +
      '</div></div>';
    M.homeCards.forEach(function (f) { h += f() || ''; });
    h += '<h3>Ou choisir une autre séance</h3><div class="choice-list">';
    state.sessions.forEach(function (t) {
      if (t.id === ns.next.id) return;
      var lw = L.lastWorkoutOf(state, t.id);
      h += '<button class="choice" data-action="start" data-tpl="' + esc(t.id) + '"><b>' + esc(t.name) + '</b>' +
        '<span class="muted small">' + (lw ? L.fmtAgo(L.daysBetween(lw.date, L.todayStr())) : 'jamais faite') + '</span></button>';
    });
    h += '</div>';
    return h;
  }

  // ---------- Séance en cours ----------
  function viewSession() {
    var cur = state.current;
    var tpl = tplById(cur.templateId);
    var h = '<div class="card session-head">' +
      '<div class="row"><div class="name">' + esc(cur.templateName) + '</div><span class="spacer"></span>' +
      '<button class="btn small ghost" data-action="abandon" data-msg="change">Changer</button></div>' +
      '<label class="field"><span>Date</span><input type="date" data-field="date" value="' + esc(cur.date) + '"></label>';
    if ((tpl && tpl.kneeCheck) || cur.knee != null) {
      h += '<div><b>Douleur au genou</b> <span class="muted small">(0 = aucune, 10 = max)</span><div class="knee-grid">';
      for (var v = 0; v <= 10; v++) {
        h += '<button data-action="knee" data-v="' + v + '" class="' + (cur.knee === v ? 'sel ' : '') + (v >= L.KNEE_THRESHOLD ? 'hi' : '') + '">' + v + '</button>';
      }
      h += '</div></div>';
      if (cur.knee != null && cur.knee >= L.KNEE_THRESHOLD) {
        h += '<div class="notice bad">Genou ' + cur.knee + '/10 : <b>amplitude sans douleur, tempo contrôlé.</b> Pas de hausse de poids sur les exos sensibles du genou.</div>';
      }
    }
    h += '</div>';

    var groups = sessionGroups();
    var warmIdx = -1;
    groups.some(function (g) {
      return g.some(function (i) {
        var ex = exById(cur.entries[i].exId);
        if (ex && ex.warmup && !isSS(cur.entries[i])) { warmIdx = i; return true; }
        return false;
      });
    });
    var num = 0;
    groups.forEach(function (g) {
      if (g.length === 1) h += exCard(g[0], g[0] === warmIdx, ++num);
      else {
        h += '<div class="superset-group"><div class="superset-tag">⚡ Superset · repos après les deux</div>';
        g.forEach(function (i) { h += exCard(i, i === warmIdx, ++num); });
        h += '</div>';
      }
    });

    h += '<label class="field"><span>Notes de séance (sensations, douleur…)</span>' +
      '<textarea data-field="session-notes" rows="3">' + esc(cur.notes) + '</textarea></label>';
    h += '<div class="session-actions">' +
      '<button class="btn primary big block" data-action="finish">Terminer la séance</button>' +
      '<button class="btn danger block" data-action="abandon">Abandonner la séance</button></div>';
    return h;
  }

  function exCard(i, withWarmup, num) {
    var cur = state.current, e = cur.entries[i];
    var ex = exById(e.exId) || { name: '(exo supprimé)' };
    var sugg = L.suggest(state, e.exId, ctxFor(e));
    var rec = L.getRecord(state, e.exId);
    var allDone = e.sets.length && e.sets.every(function (s) { return s.done; });
    var h = '<div class="card ex-card' + (allDone ? ' complete' : '') + '" data-card="' + i + '">';
    h += '<div class="ex-head"><span class="ex-num">' + String(num || i + 1).padStart(2, '0') + '</span><div class="ex-name">' + esc(ex.name) + '</div>' +
      '<button class="icon-btn" data-action="ex-menu" data-e="' + i + '" aria-label="Options">⋯</button></div>';

    var badges = allDone ? '<span class="badge done">✓ Fait</span>' : '';
    if (e.replacedFrom) badges += '<span class="badge warn">Remplace ' + esc(exName(e.replacedFrom)) + ' (cette séance)</span>';
    if (ex.unilateral) badges += '<span class="badge">Unilatéral · kg/côté · reps côté faible</span>';
    if (isSS(e)) badges += '<span class="badge">Superset</span>';
    if (badges) h += '<div>' + badges + '</div>';

    h += '<div class="ex-lines"><div class="last">' + linesHtml(L.lastLine(state, e.exId)) + '</div>' +
      '<div class="today" data-today="' + i + '">' + todayHtml(sugg) + '</div></div>';

    if (sugg.isNew && (e.sets[0].w == null)) {
      h += '<div class="notice warn">Nouvel exo : indique ton <b>poids de départ en S1</b>, la S2 sera proposée à ~−10 %.</div>';
    }
    if (sugg.kneeLimited) {
      h += '<div class="notice bad">Genou ≥ ' + L.KNEE_THRESHOLD + ' : amplitude sans douleur, tempo contrôlé. Pas de hausse de poids.</div>';
    }
    if (e.deload) {
      h += '<div class="notice good">Décharge cette séance : −10 %, puis on remonte. ' +
        '<button class="btn small ghost" data-action="undo-deload" data-e="' + i + '">Annuler</button></div>';
    } else if (!sugg.isNew && !e.stagDismissed && L.isStagnant(state, e.exId)) {
      h += '<div class="notice warn"><b>Stagnation :</b> aucun progrès (ni poids ni reps) depuis 3 séances.' +
        '<div class="row wrap" style="margin-top:8px">' +
        '<button class="btn small" data-action="stag-deload" data-e="' + i + '">−10 % et remonter</button>' +
        '<button class="btn small" data-action="stag-variant" data-e="' + i + '">Changer de variante</button>' +
        '<button class="btn small ghost" data-action="stag-dismiss" data-e="' + i + '">Ignorer</button></div></div>';
    }
    if (ex.notes) h += '<div class="ex-notes">📝 ' + esc(ex.notes) + '</div>';
    if (withWarmup) h += '<div class="warmup" data-warmup="' + i + '">' + warmupInner(i, sugg) + '</div>';

    e.sets.forEach(function (s, k) { h += setRow(i, k, e, sugg, rec); });

    h += '<div class="ex-foot">🏆 Record <b>' +
      (rec ? kg(rec.w) + '&nbsp;kg × ' + (rec.r == null ? '?' : rec.r) + '</b>' + (rec.date ? ' ' + L.fmtDateShort(rec.date) : ' départ') : '—</b>') + '</div>';

    if (isSS(e)) {
      var opts = '<option value="">— Seul (pas de superset) —</option>';
      cur.entries.forEach(function (o) {
        if (isSS(o)) return;
        opts += '<option value="' + esc(o.slot) + '"' + (cur.supersetWith[e.slot] === o.slot ? ' selected' : '') + '>' + esc(exName(o.exId)) + '</option>';
      });
      h += '<label class="field ss-select"><span>Enchaîner avec</span><select data-ss="' + i + '">' + opts + '</select></label>';
    }
    h += '</div>';
    return h;
  }

  function warmupInner(i, sugg) {
    var e = state.current.entries[i];
    var ex = exById(e.exId);
    var w = displayedWeight(e, 0, sugg);
    var sets = L.warmupSets(w, L.incOf(ex));
    if (!sets.length) return '<div class="warmup-title">Échauffement</div><div class="small muted">Indique le poids de S1 pour voir l\'échauffement.</div>';
    var h = '<div class="warmup-title">Échauffement (hors historique)</div>';
    sets.forEach(function (s, j) {
      h += '<label class="warmup-row"><input type="checkbox" data-wu="' + i + '-' + j + '"' + (e.warmupDone && e.warmupDone[j] ? ' checked' : '') + '>' +
        '<span>~' + s.pct + ' % · <b>' + kg(s.w) + ' kg × ' + s.r + '</b></span></label>';
    });
    return h;
  }

  function setRow(i, k, e, sugg, rec) {
    var s = e.sets[k], sg = sugg.sets[k] || {};
    var w = displayedWeight(e, k, sugg);
    var meta = '';
    if (s.done && L.beatsRecord({ w: s.w, r: s.r }, rec)) meta = '<span class="badge gold">🏆 Record battu !</span>';
    return '<div class="set-row' + (s.done ? ' done' : '') + '">' +
      '<div class="set-label">S' + (k + 1) + '</div>' +
      '<div class="num-field"><input class="in-w" data-e="' + i + '" data-s="' + k + '" type="text" inputmode="decimal" autocomplete="off" ' +
      'value="' + (w != null ? kg(w) : '') + '" placeholder="?" aria-label="Poids série ' + (k + 1) + '"><span class="unit">kg</span></div>' +
      '<div class="x">×</div>' +
      '<div class="num-field"><input class="in-r" data-e="' + i + '" data-s="' + k + '" type="text" inputmode="numeric" pattern="[0-9]*" autocomplete="off" ' +
      'value="' + (s.r != null ? s.r : '') + '" placeholder="' + (sg.target != null ? sg.target : '') + '" aria-label="Reps série ' + (k + 1) + '"><span class="unit">reps</span></div>' +
      '<button class="btn-check" data-action="toggle-set" data-e="' + i + '" data-s="' + k + '" aria-label="Valider la série ' + (k + 1) + '">✓</button>' +
      '<div class="set-meta">' + meta + '</div>' +
      '</div>';
  }

  /** Mise à jour légère (sans re-rendu) quand on tape un poids. */
  function refreshDerived(i) {
    var e = state.current.entries[i];
    var sugg = L.suggest(state, e.exId, ctxFor(e));
    var t = $view.querySelector('[data-today="' + i + '"]');
    if (t) t.innerHTML = todayHtml(sugg);
    e.sets.forEach(function (s, k) {
      var inp = $view.querySelector('.in-w[data-e="' + i + '"][data-s="' + k + '"]');
      if (inp && s.w == null && document.activeElement !== inp) inp.value = sugg.sets[k] && sugg.sets[k].w != null ? kg(sugg.sets[k].w) : '';
      var rinp = $view.querySelector('.in-r[data-e="' + i + '"][data-s="' + k + '"]');
      if (rinp && sugg.sets[k]) rinp.placeholder = sugg.sets[k].target;
    });
    var wu = $view.querySelector('[data-warmup="' + i + '"]');
    if (wu) wu.innerHTML = warmupInner(i, sugg);
  }

  function toggleSet(i, k) {
    unlockAudio();
    var cur = state.current, e = cur.entries[i], s = e.sets[k];
    if (s.done) { s.done = false; save(); render(); return; }
    var wInp = $view.querySelector('.in-w[data-e="' + i + '"][data-s="' + k + '"]');
    var rInp = $view.querySelector('.in-r[data-e="' + i + '"][data-s="' + k + '"]');
    var w = L.parseNum(wInp.value);
    var r = parseInt(rInp.value, 10);
    if (w == null || w < 0) { toast('Indique le poids'); wInp.focus(); return; }
    if (!(r >= 0)) { toast('Indique le nombre de reps'); rInp.focus(); return; }
    var rec = L.getRecord(state, e.exId);
    s.w = w; s.r = r; s.done = true;
    save();
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    var waitPartner = linkedIdxs(i).some(function (j) {
      var o = cur.entries[j].sets[k];
      return o && !o.done;
    });
    if (!waitPartner) startTimer();
    render();
    if (L.beatsRecord({ w: w, r: r }, rec)) toast('🏆 Nouveau record ! ' + kg(w) + ' kg × ' + r, 3500);
    else if (waitPartner) toast('⚡ Enchaîne le superset');
  }

  // ---------- Récap ----------
  function viewRecap() {
    var rc = ui.recap.data;
    var w = null;
    state.history.forEach(function (x) { if (x.id === ui.recap.workoutId) w = x; });
    if (!w) { ui.recap = null; return viewHome(); }
    var h = '<div class="card hero"><div class="hazard"></div><div class="hero-body"><div class="label">Séance terminée 💪</div><div class="name">' + esc(w.templateName) + '</div>' +
      '<p class="muted">' + L.fmtDateLong(w.date) + '</p></div></div>';
    h += '<div class="stat"><div><div class="k">Volume total</div><div class="v">' + fmtVol(rc.volume) + '</div></div>';
    if (rc.prevVolume != null) {
      var cls = rc.diff > 0 ? 'up' : (rc.diff < 0 ? 'down' : '');
      h += '<div><div class="k">vs ' + L.fmtDateShort(rc.prevDate) + ' (' + fmtVol(rc.prevVolume) + ')</div><div class="v ' + cls + '">' +
        (rc.diff > 0 ? '+' : '') + Math.round(rc.diff).toLocaleString('fr-FR') + ' kg' +
        (rc.diffPct != null ? ' <span class="small">(' + (rc.diffPct > 0 ? '+' : '') + kg(Math.round(rc.diffPct * 10) / 10) + ' %)</span>' : '') + '</div></div>';
    } else {
      h += '<div><div class="k">Dernière fois</div><div class="v small">1re fois</div></div>';
    }
    h += '</div>';
    h += '<h3>Records battus</h3>';
    if (rc.records.length) {
      rc.records.forEach(function (r) {
        h += '<div class="list-item pr-row"><span class="trophy">PR</span><div class="grow"><div class="title">' + esc(exName(r.exId, r.name)) + '</div>' +
          '<div class="sub">' + kg(r.set.w) + ' kg × ' + r.set.r + (r.previous ? ' (avant : ' + kg(r.previous.w) + ' kg × ' + (r.previous.r == null ? '?' : r.previous.r) + ')' : '') + '</div></div></div>';
      });
    } else h += '<p class="muted">Pas de record cette fois. La régularité paie !</p>';
    h += '<h3>Détail</h3>' + workoutDetailTable(w);
    h += '<div class="session-actions"><button class="btn primary big block" data-action="close-recap">OK</button></div>';
    return h;
  }

  function workoutDetailTable(w) {
    var h = '<table class="data"><tbody>';
    w.entries.forEach(function (e) {
      h += '<tr><td><b>' + esc(exName(e.exId, e.exName)) + '</b>' +
        (e.replacedFrom ? '<div class="small muted">remplace ' + esc(exName(e.replacedFrom, e.replacedFromName)) + '</div>' : '') +
        (e.deload ? '<div class="small muted">décharge −10 %</div>' : '') + '</td><td>' +
        e.sets.map(function (s, k) { return s ? 'S' + (k + 1) + ' ' + kg(s.w) + ' × ' + s.r : ''; }).filter(Boolean).join('<br>') +
        '</td></tr>';
    });
    return h + '</tbody></table>';
  }

  // ---------- Historique ----------
  function viewHistory() {
    var hist = L.sortedHistory(state);
    if (!hist.length) return '<div class="card"><p>Aucune séance enregistrée.</p><p class="muted small">Les séances terminées apparaîtront ici.</p></div>';
    var h = '';
    hist.forEach(function (w) {
      var dp = L.fmtDateShort(w.date).split(' ');
      h += '<button class="list-item" data-action="open-workout" data-id="' + esc(w.id) + '">' +
        '<div class="date-block"><div class="d">' + esc(dp[0]) + '</div><div class="m">' + esc(dp[1] || '') + '</div></div><div class="grow">' +
        '<div class="title">' + esc(w.templateName) + '</div><div class="sub">' + L.fmtDateLong(w.date) + '</div>' +
        '<div class="sub">' + w.entries.length + ' exos · ' + fmtVol(L.workoutVolume(w)) +
        (w.knee != null ? ' · genou ' + w.knee + '/10' : '') + '</div></div><span class="chev">›</span></button>';
    });
    return h;
  }
  function openWorkout(id) {
    var w = null;
    state.history.forEach(function (x) { if (x.id === id) w = x; });
    if (!w) return;
    var h = '<h2>' + esc(w.templateName) + '</h2><p class="muted">' + L.fmtDateLong(w.date) + ' · ' + fmtVol(L.workoutVolume(w)) +
      (w.knee != null ? ' · genou ' + w.knee + '/10' : '') + '</p>' + workoutDetailTable(w);
    if (w.notes) h += '<h3>Notes</h3><p style="white-space:pre-wrap">' + esc(w.notes) + '</p>';
    h += '<div class="sheet-actions"><button class="btn block" data-action="close-sheet">Fermer</button>' +
      '<button class="btn danger block" data-action="delete-workout" data-id="' + esc(w.id) + '">Supprimer cette séance</button></div>';
    openSheet(h);
  }

  // ---------- Progrès ----------
  function viewProgress() {
    var ids = Object.keys(state.exercises).sort(function (a, b) { return exName(a).localeCompare(exName(b), 'fr'); });
    if (!ids.length) return '<div class="card"><p>Aucun exercice.</p></div>';
    if (!ui.progressEx || !state.exercises[ui.progressEx]) {
      var first = state.sessions[0] && state.sessions[0].exerciseIds.filter(function (id) { return !(exById(id) || {}).superset; })[0];
      ui.progressEx = first || ids[0];
    }
    var id = ui.progressEx, ex = exById(id);
    var opts = ids.map(function (x) {
      var n = L.exerciseEntries(state, x).length;
      return '<option value="' + esc(x) + '"' + (x === id ? ' selected' : '') + '>' + esc(exName(x)) + (n ? ' (' + n + ')' : '') + '</option>';
    }).join('');
    var h = '<label class="field"><span>Exercice</span><select data-field="progress-ex">' + opts + '</select></label>';

    var entries = L.exerciseEntries(state, id); // récent d'abord
    var rec = L.getRecord(state, id);
    var pts = entries.slice().reverse().filter(function (e) { return e.sets[0]; })
      .map(function (e) { return { date: e.date, w: e.sets[0].w, r: e.sets[0].r }; });
    h += '<div class="stat">' +
      '<div><div class="k">Record (poids × reps)</div><div class="v">' + (rec ? kg(rec.w) + ' × ' + (rec.r == null ? '?' : rec.r) : '—') + '</div>' +
      '<div class="small muted">' + (rec ? (rec.date ? L.fmtDateShort(rec.date) : 'point de départ') : '') + '</div></div>' +
      '<div><div class="k">Séances</div><div class="v">' + entries.length + '</div>' +
      '<div class="small muted">' + (pts.length >= 2 ? progressDelta(pts) : '') + '</div></div></div>';
    if (L.isStagnant(state, id)) h += '<div class="notice warn">Stagnation depuis 3 séances : pense à changer de variante ou à faire −10 % et remonter.</div>';

    h += '<div class="card"><b>Poids de la S1 dans le temps</b>';
    if (pts.length >= 2) {
      var sel = ui.chartSel != null && ui.chartSel < pts.length ? ui.chartSel : pts.length - 1;
      h += chartSvg(pts, sel, L.incOf(ex)) + '<div class="chart-info" id="chart-info">' + chartInfo(pts[sel]) + '</div>';
    } else if (pts.length === 1) {
      h += '<p class="muted">Une seule séance pour l\'instant : ' + chartInfo(pts[0]) + '. La courbe apparaîtra dès la 2e.</p>';
    } else {
      h += '<p class="muted">Pas encore de séance enregistrée pour cet exo.</p>';
    }
    h += '</div>';

    h += '<h3>Toutes les séances</h3><table class="data"><thead><tr><th>Date</th>';
    var n = L.setsOf(ex);
    for (var k = 0; k < n; k++) h += '<th>S' + (k + 1) + '</th>';
    h += '</tr></thead><tbody>';
    entries.forEach(function (e) {
      h += '<tr><td>' + L.fmtDateShort(e.date) + '</td>';
      for (var k2 = 0; k2 < n; k2++) { var s = e.sets[k2]; h += '<td>' + (s ? kg(s.w) + ' × ' + s.r : '—') + '</td>'; }
      h += '</tr>';
    });
    if (ex && ex.baseline) {
      h += '<tr><td class="muted">Départ</td>';
      for (var k3 = 0; k3 < n; k3++) { var b = ex.baseline[k3]; h += '<td class="muted">' + (b && b.w != null ? kg(b.w) + ' × ' + (b.r == null ? '?' : b.r) : '—') + '</td>'; }
      h += '</tr>';
    }
    h += '</tbody></table>';
    return h;
  }
  function progressDelta(pts) {
    var d = L.round2(pts[pts.length - 1].w - pts[0].w);
    return (d > 0 ? '+' : '') + kg(d) + ' kg en S1 depuis le ' + L.fmtDateShort(pts[0].date);
  }
  function chartInfo(p) { return L.fmtDateShort(p.date) + ' : <b>S1 ' + kg(p.w) + ' kg × ' + p.r + '</b>'; }
  function chartSvg(pts, sel, inc) {
    var W = 340, H = 190, pl = 40, pr = 14, pt = 12, pb = 26;
    var ws = pts.map(function (p) { return p.w; });
    var min = Math.min.apply(null, ws), max = Math.max.apply(null, ws);
    var steps = [0.5, 1, 2, 2.5, 5, 10, 20, 25, 50, 100];
    var range = Math.max(max - min, inc || 2.5);
    var step = steps[steps.length - 1];
    for (var i = 0; i < steps.length; i++) if (range / steps[i] <= 4) { step = steps[i]; break; }
    var y0 = Math.floor(min / step) * step, y1 = Math.ceil(max / step) * step;
    if (y1 === y0) { y1 += step; y0 = Math.max(0, y0 - step); }
    var t0 = Date.parse(pts[0].date), t1 = Date.parse(pts[pts.length - 1].date);
    function X(p, idx) { return t1 > t0 ? pl + (Date.parse(p.date) - t0) / (t1 - t0) * (W - pl - pr) : pl + idx / Math.max(1, pts.length - 1) * (W - pl - pr); }
    function Y(w) { return pt + (1 - (w - y0) / (y1 - y0)) * (H - pt - pb); }
    var g = '<g class="grid axis">';
    for (var v = y0; v <= y1 + 1e-9; v += step) {
      g += '<line x1="' + pl + '" x2="' + (W - pr) + '" y1="' + Y(v) + '" y2="' + Y(v) + '"/>' +
        '<text x="' + (pl - 6) + '" y="' + (Y(v) + 4) + '" text-anchor="end">' + kg(L.round2(v)) + '</text>';
    }
    g += '<text x="' + pl + '" y="' + (H - 6) + '" text-anchor="start">' + L.fmtDateShort(pts[0].date) + '</text>' +
      '<text x="' + (W - pr) + '" y="' + (H - 6) + '" text-anchor="end">' + L.fmtDateShort(pts[pts.length - 1].date) + '</text></g>';
    var d = pts.map(function (p, idx) { return (idx ? 'L' : 'M') + X(p, idx).toFixed(1) + ' ' + Y(p.w).toFixed(1); }).join(' ');
    var marks = pts.map(function (p, idx) {
      return '<circle class="pt' + (idx === sel ? ' sel' : '') + '" cx="' + X(p, idx).toFixed(1) + '" cy="' + Y(p.w).toFixed(1) + '" r="' + (idx === sel ? 6 : 4) + '"/>';
    }).join('');
    var hits = pts.map(function (p, idx) {
      return '<circle class="hit" data-action="chart-pt" data-idx="' + idx + '" cx="' + X(p, idx).toFixed(1) + '" cy="' + Y(p.w).toFixed(1) + '" r="16"/>';
    }).join('');
    return '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Courbe du poids de la série 1">' +
      g + '<path class="line" d="' + d + '"/>' + marks + hits + '</svg>';
  }

  // ---------- Programme ----------
  function viewProgram() {
    var h = '<h2>Séances</h2><p class="muted small">L\'ordre ci-dessous est l\'ordre de rotation.</p>';
    state.sessions.forEach(function (t, ti) {
      h += '<div class="card"><div class="row"><span class="tpl-name">' + esc(t.name) + '</span>' +
        '<button class="icon-btn" data-action="tpl-move" data-t="' + ti + '" data-d="-1" aria-label="Monter">↑</button>' +
        '<button class="icon-btn" data-action="tpl-move" data-t="' + ti + '" data-d="1" aria-label="Descendre">↓</button>' +
        '<button class="icon-btn" data-action="tpl-rename" data-t="' + ti + '" aria-label="Renommer">✎</button>' +
        '<button class="icon-btn" data-action="tpl-delete" data-t="' + ti + '" aria-label="Supprimer">🗑</button></div>' +
        '<label class="check"><input type="checkbox" data-tplknee="' + ti + '"' + (t.kneeCheck ? ' checked' : '') + '> Noter la douleur au genou en début de séance</label>';
      t.exerciseIds.forEach(function (id, k) {
        var ex = exById(id) || {};
        h += '<div class="prog-ex"><div class="grow">' + esc(ex.name) + exBadges(ex) + '</div>' +
          '<button class="icon-btn" data-action="tex-move" data-t="' + ti + '" data-k="' + k + '" data-d="-1" aria-label="Monter">↑</button>' +
          '<button class="icon-btn" data-action="tex-move" data-t="' + ti + '" data-k="' + k + '" data-d="1" aria-label="Descendre">↓</button>' +
          '<button class="icon-btn" data-action="tex-remove" data-t="' + ti + '" data-k="' + k + '" aria-label="Retirer">✕</button></div>';
      });
      h += '<button class="btn small block" style="margin-top:8px" data-action="tex-add" data-t="' + ti + '">+ Ajouter un exo</button></div>';
    });
    h += '<button class="btn block" data-action="tpl-new">+ Nouvelle séance</button>';
    h += '<h2>Exercices</h2><p class="muted small">Touche un exo pour régler son incrément, ses séries, son point de départ… Renommer garde l\'historique.</p>' +
      '<button class="btn block" data-action="ex-edit" data-ex="">+ Nouvel exercice</button>';
    Object.keys(state.exercises).sort(function (a, b) { return exName(a).localeCompare(exName(b), 'fr'); }).forEach(function (id) {
      var ex = exById(id);
      var used = state.sessions.filter(function (t) { return t.exerciseIds.indexOf(id) >= 0; }).map(function (t) { return t.name; });
      h += '<button class="list-item" data-action="ex-edit" data-ex="' + esc(id) + '"><div class="grow"><div class="title">' + esc(ex.name) + '</div>' +
        '<div class="sub">+' + kg(L.incOf(ex)) + ' kg · ' + L.setsOf(ex) + ' séries · ' + (used.length ? esc(used.join(', ')) : 'hors programme') + '</div></div><span class="chev">›</span></button>';
    });
    return h;
  }
  function exBadges(ex) {
    var b = '';
    if (ex.unilateral) b += ' <span class="badge">unilat.</span>';
    if (ex.superset) b += ' <span class="badge">superset</span>';
    if (ex.warmup) b += ' <span class="badge">échauff.</span>';
    if (ex.kneeSensitive) b += ' <span class="badge">genou</span>';
    return b;
  }

  function openExerciseEditor(id) {
    var ex = id ? exById(id) : { name: '', increment: 2.5, setsCount: 2, baseline: null, notes: '' };
    if (!ex) return;
    var n = L.setsOf(ex);
    var h = '<h2>' + (id ? 'Modifier l\'exercice' : 'Nouvel exercice') + '</h2>' +
      '<label class="field"><span>Nom</span><input type="text" id="f-name" value="' + esc(ex.name) + '"></label>' +
      '<div class="row"><label class="field" style="flex:1"><span>Incrément (kg)</span><input type="text" inputmode="decimal" id="f-inc" value="' + kg(L.incOf(ex)) + '"></label>' +
      '<label class="field" style="flex:1"><span>Séries</span><select id="f-sets">' + [1, 2, 3, 4, 5].map(function (v) {
        return '<option' + (v === n ? ' selected' : '') + '>' + v + '</option>';
      }).join('') + '</select></label></div>' +
      '<label class="check"><input type="checkbox" id="f-uni"' + (ex.unilateral ? ' checked' : '') + '> Unilatéral (kg par côté, reps du côté faible)</label>' +
      '<label class="check"><input type="checkbox" id="f-knee"' + (ex.kneeSensitive ? ' checked' : '') + '> Sensible au genou (pas de hausse si douleur ≥ 4)</label>' +
      '<label class="check"><input type="checkbox" id="f-warm"' + (ex.warmup ? ' checked' : '') + '> Gros exo : séries d\'échauffement</label>' +
      '<label class="check"><input type="checkbox" id="f-ss"' + (ex.superset ? ' checked' : '') + '> Superset (s\'enchaîne avec un autre exo)</label>' +
      '<label class="field"><span>Notes (réglages machine, hauteur du siège…)</span><textarea id="f-notes" rows="3">' + esc(ex.notes) + '</textarea></label>' +
      '<h3>Point de départ</h3><p class="small muted">Utilisé tant que l\'exo n\'a pas d\'historique. Reps vides = inconnues (objectif 8).</p>';
    for (var k = 0; k < 5; k++) {
      var b = ex.baseline && ex.baseline[k];
      h += '<div class="row f-base" data-k="' + k + '"' + (k >= n ? ' style="display:none"' : '') + '><b style="width:30px">S' + (k + 1) + '</b>' +
        '<input type="text" inputmode="decimal" id="f-bw' + k + '" placeholder="kg" value="' + (b && b.w != null ? kg(b.w) : '') + '">' +
        '<span class="muted">×</span><input type="text" inputmode="numeric" id="f-br' + k + '" placeholder="reps ?" value="' + (b && b.r != null ? b.r : '') + '"></div>';
    }
    h += '<div class="sheet-actions"><button class="btn primary block" data-action="ex-save" data-ex="' + esc(id || '') + '">Enregistrer</button>' +
      '<button class="btn block" data-action="close-sheet">Annuler</button>';
    if (id) h += '<button class="btn danger block" data-action="ex-delete" data-ex="' + esc(id) + '">Supprimer l\'exercice</button>';
    h += '</div>';
    openSheet(h);
    $sheet.querySelector('#f-sets').addEventListener('change', function (ev) {
      var v = +ev.target.value;
      Array.prototype.forEach.call($sheet.querySelectorAll('.f-base'), function (row) { row.style.display = +row.dataset.k < v ? '' : 'none'; });
    });
  }
  function saveExerciseEditor(id) {
    var name = $sheet.querySelector('#f-name').value.trim();
    if (!name) { toast('Donne un nom à l\'exercice'); return; }
    var inc = L.parseNum($sheet.querySelector('#f-inc').value);
    if (!(inc > 0)) { toast('Incrément invalide'); return; }
    var n = +$sheet.querySelector('#f-sets').value;
    var baseline = [], any = false;
    for (var k = 0; k < n; k++) {
      var bw = L.parseNum($sheet.querySelector('#f-bw' + k).value);
      var br = parseInt($sheet.querySelector('#f-br' + k).value, 10);
      if (bw != null) { baseline.push({ w: bw, r: br >= 0 ? br : null }); any = true; } else baseline.push(null);
    }
    if (!id) id = createExercise(name);
    var ex = exById(id);
    ex.name = name; ex.increment = inc; ex.setsCount = n;
    ex.unilateral = $sheet.querySelector('#f-uni').checked;
    ex.kneeSensitive = $sheet.querySelector('#f-knee').checked;
    ex.warmup = $sheet.querySelector('#f-warm').checked;
    ex.superset = $sheet.querySelector('#f-ss').checked;
    ex.notes = $sheet.querySelector('#f-notes').value;
    ex.baseline = any ? baseline : null;
    // Ajuste le nombre de séries dans la séance en cours
    if (state.current) state.current.entries.forEach(function (e) {
      if (e.exId !== id) return;
      while (e.sets.length < n) e.sets.push({ w: null, r: null, done: false });
      while (e.sets.length > n && !e.sets[e.sets.length - 1].done) e.sets.pop();
    });
    save(); closeSheet(); render();
    toast('Exercice enregistré');
    return id;
  }

  function openAddToTemplate(ti) {
    var t = state.sessions[ti];
    var ids = Object.keys(state.exercises).filter(function (id) { return t.exerciseIds.indexOf(id) < 0; })
      .sort(function (a, b) { return exName(a).localeCompare(exName(b), 'fr'); });
    var h = '<h2>Ajouter à ' + esc(t.name) + '</h2>' +
      '<label class="field"><span>Nouvel exercice</span><input type="text" id="f-newname" placeholder="Nom du nouvel exo"></label>' +
      '<button class="btn primary block" data-action="tex-add-new" data-t="' + ti + '">Créer et ajouter</button>' +
      (ids.length ? '<h3>Ou un exo existant</h3>' : '');
    ids.forEach(function (id) {
      h += '<button class="list-item" data-action="tex-add-pick" data-t="' + ti + '" data-ex="' + esc(id) + '"><div class="grow"><div class="title">' + esc(exName(id)) + '</div></div><span class="chev">+</span></button>';
    });
    h += '<div class="sheet-actions"><button class="btn block" data-action="close-sheet">Fermer</button></div>';
    openSheet(h);
  }

  // ---------- Menus de la séance ----------
  function openExMenu(i) {
    var e = state.current.entries[i];
    var h = '<h2>' + esc(exName(e.exId)) + '</h2><div class="sheet-actions">' +
      '<button class="btn block" data-action="ex-notes" data-e="' + i + '">📝 Notes de l\'exo (réglages machine)</button>' +
      '<button class="btn block" data-action="replace-open" data-e="' + i + '">🔁 Remplacer pour cette séance</button>';
    if (e.replacedFrom) h += '<button class="btn block" data-action="do-replace" data-e="' + i + '" data-ex="' + esc(e.replacedFrom) + '">↩︎ Revenir à ' + esc(exName(e.replacedFrom)) + '</button>';
    h += '<button class="btn block" data-action="ex-edit" data-ex="' + esc(e.exId) + '">⚙️ Réglages de l\'exo (incrément…)</button>' +
      '<button class="btn block" data-action="show-progress" data-ex="' + esc(e.exId) + '">📈 Voir la progression</button>' +
      '<button class="btn ghost block" data-action="close-sheet">Fermer</button></div>';
    openSheet(h);
  }
  function openNotes(i) {
    var e = state.current.entries[i], ex = exById(e.exId);
    openSheet('<h2>Notes · ' + esc(ex.name) + '</h2><p class="small muted">Restent affichées d\'une séance à l\'autre.</p>' +
      '<textarea id="f-exnotes" rows="5" placeholder="Ex. : siège cran 4, dossier 2…">' + esc(ex.notes) + '</textarea>' +
      '<div class="sheet-actions"><button class="btn primary block" data-action="ex-notes-save" data-ex="' + esc(e.exId) + '">Enregistrer</button>' +
      '<button class="btn block" data-action="close-sheet">Annuler</button></div>');
  }
  function openReplace(i) {
    var cur = state.current, e = cur.entries[i];
    var inSession = cur.entries.map(function (x) { return x.exId; });
    var orig = e.replacedFrom || e.slot;
    var ids = Object.keys(state.exercises).filter(function (id) { return inSession.indexOf(id) < 0 && id !== orig; })
      .sort(function (a, b) { return exName(a).localeCompare(exName(b), 'fr'); });
    var h = '<h2>Remplacer ' + esc(exName(orig)) + '</h2>' +
      '<p class="small muted">Juste pour cette séance (machine prise). L\'historique de « ' + esc(exName(orig)) + ' » n\'est pas modifié ; le remplaçant a son propre historique.</p>' +
      '<label class="field"><span>Nouvel exercice</span><input type="text" id="f-repname" placeholder="Ex. : Développé couché haltères"></label>' +
      '<button class="btn primary block" data-action="do-replace-new" data-e="' + i + '">Créer et utiliser</button>' +
      (ids.length ? '<h3>Ou un exo existant</h3>' : '');
    ids.forEach(function (id) {
      h += '<button class="list-item" data-action="do-replace" data-e="' + i + '" data-ex="' + esc(id) + '"><div class="grow"><div class="title">' + esc(exName(id)) + '</div>' +
        '<div class="sub">' + nb(L.lastLine(state, id)) + '</div></div><span class="chev">›</span></button>';
    });
    h += '<div class="sheet-actions"><button class="btn block" data-action="close-sheet">Annuler</button></div>';
    openSheet(h);
  }
  function doReplace(i, exId) {
    var e = state.current.entries[i];
    var orig = e.replacedFrom || e.slot;
    e.exId = exId;
    e.replacedFrom = exId === orig ? null : orig;
    e.sets = newSets(exId);
    e.deload = false; e.stagDismissed = false; e.warmupDone = [];
    save(); closeSheet(); render();
  }
  /** Remplace définitivement un exo par une nouvelle variante dans tout le programme. */
  function replaceInProgram(oldId, newId) {
    function swap(id) { return id === oldId ? newId : id; }
    state.sessions.forEach(function (t) {
      t.exerciseIds = t.exerciseIds.map(swap);
      var m = {};
      Object.keys(t.supersetWith || {}).forEach(function (k) { m[swap(k)] = swap(t.supersetWith[k]); });
      t.supersetWith = m;
    });
    if (state.current) {
      var cur = state.current, m2 = {};
      Object.keys(cur.supersetWith || {}).forEach(function (k) { m2[swap(k)] = swap(cur.supersetWith[k]); });
      cur.supersetWith = m2;
      cur.entries.forEach(function (e) {
        if (e.slot === oldId) e.slot = newId;
        if (e.exId === oldId) { e.exId = newId; e.sets = newSets(newId); e.deload = false; e.stagDismissed = false; }
      });
    }
  }

  // ---------- Réglages ----------
  function viewSettings() {
    var s = state.settings;
    var h = '<div class="card"><b>Repos entre les séries</b>' +
      '<div class="row" style="margin-top:10px"><button class="btn" data-action="rest-add" data-sec="-15">−15 s</button>' +
      '<div style="flex:1;text-align:center;font-size:30px;font-weight:800">' + fmtTime(s.restSeconds) + '</div>' +
      '<button class="btn" data-action="rest-add" data-sec="15">+15 s</button></div>' +
      '<label class="check"><input type="checkbox" data-setting="sound"' + (s.sound ? ' checked' : '') + '> Son à la fin du repos</label>' +
      '<label class="check"><input type="checkbox" data-setting="vibrate"' + (s.vibrate ? ' checked' : '') + '> Vibration (Android)</label>' +
      '<label class="check"><input type="checkbox" data-setting="wakeLock"' + (s.wakeLock ? ' checked' : '') + '> Garder l\'écran allumé pendant la séance</label>' +
      '<button class="btn block" data-action="test-alert">Tester l\'alerte</button>' +
      '<p class="small muted">Sur iPhone : le son ne passe pas si le bouton silencieux est activé, et la vibration n\'est pas disponible.</p></div>';
    h += '<div class="card"><b>Objectif de la semaine</b><p class="small muted">Nombre de séances par semaine pour garder ta série 🔥.</p>' +
      '<div class="row" style="margin-top:10px"><button class="btn" data-action="weekly-goal" data-d="-1">−</button>' +
      '<div style="flex:1;text-align:center;font-family:var(--display);font-size:30px;font-weight:700">' + (s.weeklyGoal || 3) + ' séances</div>' +
      '<button class="btn" data-action="weekly-goal" data-d="1">+</button></div></div>';
    h += '<div class="card"><b>Sauvegarde</b><p class="small muted">Tes données sont uniquement sur ce téléphone. Exporte régulièrement un fichier (Fichiers, iCloud Drive, Drive, mail…).' +
      (s.lastExport ? ' Dernier export : ' + L.fmtDateLong(s.lastExport) + '.' : ' Aucun export pour l\'instant.') + '</p>' +
      '<div class="stack"><button class="btn primary block" data-action="export">Exporter une sauvegarde (JSON)</button>' +
      ((state.body.photos || []).length ? '<button class="btn block" data-action="export-photos">Exporter avec les photos (' + state.body.photos.length + ')</button>' : '') +
      '<button class="btn block" data-action="import">Importer une sauvegarde</button></div>' +
      '<input type="file" id="import-file" accept=".json,application/json" class="hidden"></div>';
    h += '<div class="card"><b>Zone dangereuse</b><p class="small muted">Efface tout (historique compris) et remet le programme de départ.</p>' +
      '<button class="btn danger block" data-action="reset">Tout réinitialiser</button></div>';
    h += '<p class="small muted" style="text-align:center">Muscu v' + APP_VERSION + ' · ' + state.history.length + ' séances enregistrées · fonctionne hors connexion</p>';
    return h;
  }

  function exportData(withPhotos) {
    if (withPhotos && window.MuscuPhotos) {
      toast('Préparation des photos…', 8000);
      window.MuscuPhotos.exportAll().then(function (photos) { doExport(photos); })
        .catch(function (e) { alert('Export des photos impossible : ' + e.message); });
    } else doExport(null);
  }
  function doExport(photosData) {
    var extra = { app: 'muscu', exportedAt: new Date().toISOString() };
    if (photosData) extra.photosData = photosData;
    var payload = JSON.stringify(Object.assign(extra, state), null, photosData ? 0 : 2);
    var name = 'muscu-sauvegarde-' + L.todayStr() + (photosData ? '-photos' : '') + '.json';
    function markDone() { state.settings.lastExport = L.todayStr(); save(); render(); toast('Sauvegarde exportée ✔'); }
    function download() {
      var blob = new Blob([payload], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url; a.download = name;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 5000);
      markDone();
    }
    var file = null;
    try { file = new File([payload], name, { type: 'application/json' }); } catch (e) { /* */ }
    var mobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
    if (mobile && file && navigator.canShare && navigator.canShare({ files: [file] })) {
      navigator.share({ files: [file], title: 'Sauvegarde Muscu' }).then(markDone).catch(function (err) {
        if (!err || err.name !== 'AbortError') download();
      });
    } else download();
  }
  function importFile(file) {
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var raw = JSON.parse(reader.result);
        var data = D.normalizeState(raw);
        var nPhotos = Array.isArray(raw.photosData) ? raw.photosData.length : 0;
        if (!confirm('Remplacer toutes les données actuelles par cette sauvegarde (' + data.history.length + ' séances' +
          (nPhotos ? ', ' + nPhotos + ' photos' : '') + ') ?')) return;
        state = data;
        save();
        if (nPhotos && window.MuscuPhotos) {
          window.MuscuPhotos.importAll(raw.photosData).then(function () { render(); toast('Photos importées ✔'); })
            .catch(function (e) { alert('Import des photos impossible : ' + e.message); });
        }
        if (M.onReset) M.onReset();
        runTimer();
        ui.recap = null;
        render();
        toast('Sauvegarde importée ✔');
      } catch (e) {
        alert('Import impossible : ' + e.message);
      }
    };
    reader.readAsText(file);
  }

  // =====================================================================
  // Événements
  // =====================================================================
  $tabbar.addEventListener('click', function (ev) {
    var b = ev.target.closest('button[data-tab]');
    if (!b) return;
    setTab(b.dataset.tab);
  });

  document.addEventListener('click', function (ev) {
    var el = ev.target.closest('[data-action]');
    if (!el) return;
    var a = el.dataset.action, d = el.dataset;
    var cur = state.current;
    var i = d.e != null ? +d.e : null;
    switch (a) {
      case 'goto': setTab(d.tab); break;
      case 'sub': ui.sub[d.tab] = d.sub; ui.chartSel = null; render(); break;
      case 'start': startSession(d.tpl); break;
      case 'toggle-set': toggleSet(i, +d.s); break;
      case 'knee': cur.knee = +d.v; save(); render(); break;
      case 'finish': if (confirm('Terminer la séance ?')) finishSession(); break;
      case 'abandon':
        if (confirm(d.msg === 'change' ? 'Changer de séance ? La séance en cours sera abandonnée (rien ne sera enregistré).' : 'Abandonner la séance ? Rien ne sera enregistré.')) discardSession();
        break;
      case 'close-recap': ui.recap = null; render(); window.scrollTo(0, 0); break;
      case 'ex-menu': openExMenu(i); break;
      case 'ex-notes': openNotes(i); break;
      case 'ex-notes-save':
        exById(d.ex).notes = $sheet.querySelector('#f-exnotes').value; save(); closeSheet(); render(); break;
      case 'replace-open': openReplace(i); break;
      case 'do-replace': doReplace(i, d.ex); break;
      case 'do-replace-new': {
        var nm = $sheet.querySelector('#f-repname').value.trim();
        if (!nm) { toast('Donne un nom'); break; }
        doReplace(i, createExercise(nm));
        break;
      }
      case 'show-progress': ui.progressEx = d.ex; setTab('exos'); break;
      case 'stag-deload': cur.entries[i].deload = true; save(); render(); break;
      case 'undo-deload': cur.entries[i].deload = false; save(); render(); break;
      case 'stag-dismiss': cur.entries[i].stagDismissed = true; save(); render(); break;
      case 'stag-variant': {
        var old = cur.entries[i].exId, oldEx = exById(old);
        var vn = prompt('Nom de la nouvelle variante (remplace « ' + oldEx.name + ' » dans le programme ; l\'ancien exo garde son historique) :', oldEx.name + ' (variante)');
        if (!vn || !vn.trim()) break;
        var nid = createExercise(vn.trim(), oldEx);
        replaceInProgram(old, nid);
        cur.entries.forEach(function (e) { if (e.exId === old) { e.exId = nid; e.sets = newSets(nid); } });
        save(); render();
        toast('Variante créée : indique ton poids de départ');
        break;
      }
      case 'timer-add':
        if (state.timer) {
          var base = Math.max(state.timer.endAt, Date.now());
          state.timer.endAt = Math.max(Date.now() + 1000, base + (+d.sec) * 1000);
          timerAlerted = false; save(); tick();
        }
        break;
      case 'timer-stop': stopTimer(); break;
      case 'open-workout': openWorkout(d.id); break;
      case 'delete-workout':
        if (confirm('Supprimer définitivement cette séance de l\'historique ?')) {
          state.history = state.history.filter(function (w) { return w.id !== d.id; });
          save(); closeSheet(); render(); toast('Séance supprimée');
        }
        break;
      case 'close-sheet': closeSheet(); break;
      case 'chart-pt': {
        ui.chartSel = +d.idx; render(); break;
      }
      // Programme
      case 'tpl-move': {
        var ti = +d.t, to = ti + (+d.d);
        if (to < 0 || to >= state.sessions.length) break;
        var tmp = state.sessions[ti]; state.sessions[ti] = state.sessions[to]; state.sessions[to] = tmp;
        save(); render(); break;
      }
      case 'tpl-rename': {
        var t = state.sessions[+d.t];
        var nn = prompt('Nouveau nom de la séance :', t.name);
        if (nn && nn.trim()) { t.name = nn.trim(); save(); render(); }
        break;
      }
      case 'tpl-delete': {
        var td = state.sessions[+d.t];
        if (confirm('Supprimer la séance « ' + td.name + ' » du programme ? (l\'historique est conservé)')) {
          state.sessions.splice(+d.t, 1); save(); render();
        }
        break;
      }
      case 'tpl-new': {
        var tn = prompt('Nom de la nouvelle séance :');
        if (tn && tn.trim()) {
          state.sessions.push({ id: D.uid('s'), name: tn.trim(), kneeCheck: false, supersetWith: {}, exerciseIds: [] });
          save(); render();
        }
        break;
      }
      case 'tex-move': {
        var list = state.sessions[+d.t].exerciseIds, k = +d.k, k2 = k + (+d.d);
        if (k2 < 0 || k2 >= list.length) break;
        var x = list[k]; list[k] = list[k2]; list[k2] = x;
        save(); render(); break;
      }
      case 'tex-remove': {
        var tt = state.sessions[+d.t], rid = tt.exerciseIds[+d.k];
        if (confirm('Retirer « ' + exName(rid) + ' » de ' + tt.name + ' ? (l\'historique est conservé)')) {
          tt.exerciseIds.splice(+d.k, 1);
          Object.keys(tt.supersetWith).forEach(function (key) { if (key === rid || tt.supersetWith[key] === rid) delete tt.supersetWith[key]; });
          save(); render();
        }
        break;
      }
      case 'tex-add': openAddToTemplate(+d.t); break;
      case 'tex-add-pick':
        state.sessions[+d.t].exerciseIds.push(d.ex); save(); closeSheet(); render(); break;
      case 'tex-add-new': {
        var name = $sheet.querySelector('#f-newname').value.trim();
        if (!name) { toast('Donne un nom'); break; }
        state.sessions[+d.t].exerciseIds.push(createExercise(name));
        save(); closeSheet(); render();
        toast('Exo ajouté : le poids de départ te sera demandé à la 1re séance');
        break;
      }
      case 'ex-edit': openExerciseEditor(d.ex || null); break;
      case 'ex-save': saveExerciseEditor(d.ex || null); break;
      case 'ex-delete': {
        var used = state.sessions.filter(function (t2) { return t2.exerciseIds.indexOf(d.ex) >= 0; });
        if (used.length) { alert('Cet exo est utilisé dans : ' + used.map(function (t2) { return t2.name; }).join(', ') + '. Retire-le d\'abord de ces séances.'); break; }
        if (cur && cur.entries.some(function (e) { return e.exId === d.ex; })) { alert('Cet exo est dans la séance en cours.'); break; }
        if (confirm('Supprimer « ' + exName(d.ex) + ' » ? Les séances passées gardent leurs données, mais sa courbe de progression ne sera plus consultable.')) {
          delete state.exercises[d.ex]; save(); closeSheet(); render();
        }
        break;
      }
      // Réglages
      case 'rest-add':
        state.settings.restSeconds = Math.min(600, Math.max(15, state.settings.restSeconds + (+d.sec)));
        save(); render(); break;
      case 'test-alert': unlockAudio(); setTimeout(alertEnd, 50); break;
      case 'export': exportData(false); break;
      case 'export-photos': exportData(true); break;
      case 'weekly-goal':
        state.settings.weeklyGoal = Math.min(7, Math.max(1, (state.settings.weeklyGoal || 3) + (+d.d)));
        save(); render(); break;
      case 'import': document.getElementById('import-file').click(); break;
      case 'reset':
        if (confirm('Tout effacer ? Historique, programme et réglages seront perdus.') && confirm('Vraiment sûr ? Pense à exporter avant.')) {
          state = D.createDefaultState(); save(); stopTimer(); ui.recap = null;
          if (window.MuscuPhotos) window.MuscuPhotos.clear().catch(function () { /* */ });
          if (M.onReset) M.onReset();
          render(); toast('Application réinitialisée');
        }
        break;
      default:
        if (M.actions[a]) M.actions[a](el, d, ev);
    }
  });

  document.addEventListener('input', function (ev) {
    var t = ev.target, cur = state.current;
    if (t.classList.contains('in-w') && cur) {
      var i = +t.dataset.e, k = +t.dataset.s;
      cur.entries[i].sets[k].w = L.parseNum(t.value);
      save();
      refreshDerived(i);
    } else if (t.classList.contains('in-r') && cur) {
      var r = parseInt(t.value, 10);
      cur.entries[+t.dataset.e].sets[+t.dataset.s].r = r >= 0 ? r : null;
      save();
    } else if (t.dataset.field === 'session-notes' && cur) {
      cur.notes = t.value; save();
    } else M.onInput.forEach(function (f) { f(t, ev); });
  });

  document.addEventListener('change', function (ev) {
    var t = ev.target, cur = state.current;
    if (t.dataset.field === 'date' && cur) { cur.date = t.value || L.todayStr(); save(); }
    else if (t.dataset.field === 'progress-ex') { ui.progressEx = t.value; ui.chartSel = null; render(); }
    else if (t.dataset.ss != null && cur) {
      var e = cur.entries[+t.dataset.ss];
      var val = t.value || null;
      cur.supersetWith[e.slot] = val;
      var tpl = tplById(cur.templateId);
      if (tpl) { tpl.supersetWith = tpl.supersetWith || {}; tpl.supersetWith[e.slot] = val; }
      save(); render();
    }
    else if (t.dataset.wu && cur) {
      var p = t.dataset.wu.split('-');
      var en = cur.entries[+p[0]];
      en.warmupDone = en.warmupDone || [];
      en.warmupDone[+p[1]] = t.checked;
      save();
    }
    else if (t.dataset.tplknee != null) { state.sessions[+t.dataset.tplknee].kneeCheck = t.checked; save(); }
    else if (t.dataset.setting) {
      state.settings[t.dataset.setting] = t.checked; save();
      if (t.dataset.setting === 'wakeLock') { if (t.checked) requestWakeLock(); else releaseWakeLock(); }
    }
    else if (t.id === 'import-file' && t.files && t.files[0]) { importFile(t.files[0]); t.value = ''; }
    else M.onChange.forEach(function (f) { f(t, ev); });
  });

  // Sélectionne le contenu d'un champ numérique au toucher : on tape directement la nouvelle valeur.
  document.addEventListener('focusin', function (ev) {
    var t = ev.target;
    if (t.classList && (t.classList.contains('in-w') || t.classList.contains('in-r'))) {
      setTimeout(function () { try { t.select(); } catch (e) { /* */ } }, 0);
    }
  });

  // =====================================================================
  // Démarrage
  // =====================================================================
  // API pour les autres modules (state change d'objet à l'import / la réinitialisation : passer par M.state()).
  Object.assign(M, {
    state: function () { return state; }, ui: ui, save: save, render: render, setTab: setTab,
    toast: toast, openSheet: openSheet, closeSheet: closeSheet, esc: esc, nb: nb, kg: kg, fmtVol: fmtVol,
    $sheet: $sheet, $view: $view
  });

  // Démarrage une fois tous les scripts chargés (les modules s'enregistrent avant).
  function boot() {
    if (state.timer && state.timer.endAt < Date.now() - 90000) state.timer = null;
    if (state.timer && state.timer.endAt < Date.now()) timerAlerted = true; // fini pendant l'absence
    runTimer();
    render();
    if (state.current) requestWakeLock();
    if (M.onBoot) M.onBoot();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else setTimeout(boot, 0);

  if (navigator.storage && navigator.storage.persist) { navigator.storage.persist().catch(function () { /* */ }); }
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    // Mise à jour automatique : on vérifie à chaque ouverture / retour dans l'app,
    // et on recharge dès qu'une nouvelle version a pris le relais.
    var hadController = !!navigator.serviceWorker.controller, reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', function () {
      if (!hadController || reloading) { hadController = true; return; }
      var a = document.activeElement;
      if (a && /INPUT|TEXTAREA|SELECT/.test(a.tagName)) { toast('Nouvelle version prête : relance l\'app', 5000); return; }
      reloading = true;
      location.reload();
    });
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(function (reg) {
        reg.update().catch(function () { /* hors ligne */ });
        document.addEventListener('visibilitychange', function () {
          if (document.visibilityState === 'visible') reg.update().catch(function () { /* hors ligne */ });
        });
      }).catch(function (e) { console.warn('SW non enregistré', e); });
    });
  }

  // Accès pour les tests automatisés
  window.__muscu = { getState: function () { return state; } };
})();
