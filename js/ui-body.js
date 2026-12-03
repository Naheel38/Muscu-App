/*
 * Muscu — onglet Corps : pesée, pas, photos de suivi (caméra avec silhouette fantôme),
 * avant/après, mur de motivation.
 */
(function () {
  'use strict';
  var M = window.Muscu, L = window.MuscuLogic, P = window.MuscuPhotos, G = window.MuscuGame;
  var esc = M.esc, kg = M.kg;
  var POSES = [['face', 'Face'], ['profil', 'Profil'], ['dos', 'Dos']];
  var ui = { pose: 'face', ghost: true, facing: 'user', delay: 0, cmpA: null, cmpB: null, cmpPose: 'face' };

  function st() { return M.state(); }
  function weights() { return (st().body.weights || []).slice().sort(function (a, b) { return a.date < b.date ? -1 : 1; }); }
  function photos(kind) {
    return (st().body.photos || []).filter(function (p) { return (p.kind || 'progress') === kind; })
      .sort(function (a, b) { return a.date === b.date ? (a.t || 0) - (b.t || 0) : (a.date < b.date ? -1 : 1); });
  }
  function avg7(list, date) {
    var vals = list.filter(function (w) { var d = L.daysBetween(w.date, date); return d >= 0 && d < 7; }).map(function (w) { return w.kg; });
    return vals.length ? vals.reduce(function (a, b) { return a + b; }, 0) / vals.length : null;
  }
  function fmt1(n) { return L.fmtNum(Math.round(n * 10) / 10); }
  function sign(n) { return (n > 0 ? '+' : n < 0 ? '−' : '±') + fmt1(Math.abs(n)); }
  function img(id, cls) { return '<img class="' + (cls || '') + '" data-photo="' + esc(id) + '" alt="">'; }

  // =====================================================================
  // Vue
  // =====================================================================
  M.titles.corps = 'Corps';
  M.views.corps = function () {
    return weightCard() + stepsCard() + photosCard() + inspiCard();
  };

  // ---------- Poids ----------
  function weightCard() {
    var list = weights(), today = L.todayStr();
    var todayW = list.filter(function (w) { return w.date === today; })[0];
    var last = list[list.length - 1];
    var h = '<h2>Poids</h2><div class="card">';
    h += '<div class="row weigh-row"><div class="num-field grow"><input class="in-weigh" type="text" inputmode="decimal" placeholder="' +
      (last ? kg(last.kg) : '75,0') + '" value="' + (todayW ? kg(todayW.kg) : '') + '" aria-label="Poids du jour"><span class="unit">kg aujourd\'hui</span></div>' +
      '<button class="btn primary" data-action="weigh-save">' + (todayW ? 'Modifier' : 'Valider') + '</button></div>';
    if (list.length) {
      var a = avg7(list, today) || last.kg;
      var old = list.filter(function (w) { return L.daysBetween(w.date, today) >= 28; });
      var ref = old.length ? avg7(list, old[old.length - 1].date) : null;
      h += '<div class="stat" style="margin-top:12px">' +
        '<div><div class="k">Moyenne 7 j</div><div class="v">' + fmt1(a) + '<span class="unit-s"> kg</span></div></div>' +
        '<div><div class="k">Sur 4 semaines</div><div class="v">' + (ref == null ? '–' : sign(a - ref) + '<span class="unit-s"> kg</span>') + '</div></div></div>';
      h += weightChart(list);
      h += '<button class="btn small ghost block" data-action="weigh-list" style="margin-top:8px">Toutes les pesées (' + list.length + ')</button>';
    } else {
      h += '<p class="small muted">Pèse-toi idéalement le matin, à jeun, après être allé aux toilettes. La moyenne sur 7 jours lisse les variations d\'eau.</p>';
    }
    return h + '</div>';
  }
  function weightChart(list) {
    var pts = list.slice(-60);
    if (pts.length < 2) return '';
    var W = 340, H = 150, pl = 34, pr = 8, pt = 10, pb = 22;
    var t0 = L.daysBetween(pts[0].date, pts[pts.length - 1].date) || 1;
    var vals = pts.map(function (p) { return p.kg; });
    var mn = Math.min.apply(null, vals), mx = Math.max.apply(null, vals);
    if (mx - mn < 2) { var mid = (mx + mn) / 2; mn = mid - 1; mx = mid + 1; }
    function x(p) { return pl + (W - pl - pr) * L.daysBetween(pts[0].date, p.date) / t0; }
    function y(v) { return pt + (H - pt - pb) * (1 - (v - mn) / (mx - mn)); }
    var avgPath = pts.map(function (p, i) { return (i ? 'L' : 'M') + x(p).toFixed(1) + ' ' + y(avg7(list, p.date)).toFixed(1); }).join(' ');
    var h = '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Courbe de poids"><g class="grid">';
    [mn, (mn + mx) / 2, mx].forEach(function (v) {
      h += '<line x1="' + pl + '" x2="' + (W - pr) + '" y1="' + y(v).toFixed(1) + '" y2="' + y(v).toFixed(1) + '"/>';
    });
    h += '</g><g class="axis">';
    [mn, (mn + mx) / 2, mx].forEach(function (v) { h += '<text x="2" y="' + (y(v) + 4).toFixed(1) + '">' + fmt1(v) + '</text>'; });
    h += '<text x="' + pl + '" y="' + (H - 4) + '">' + L.fmtDateShort(pts[0].date) + '</text>' +
      '<text x="' + (W - pr) + '" y="' + (H - 4) + '" text-anchor="end">' + L.fmtDateShort(pts[pts.length - 1].date) + '</text></g>';
    pts.forEach(function (p) { h += '<circle class="pt dim" cx="' + x(p).toFixed(1) + '" cy="' + y(p.kg).toFixed(1) + '" r="3"/>'; });
    h += '<path class="line" d="' + avgPath + '"/></svg><div class="small muted">Points : pesées · ligne : moyenne 7 jours</div>';
    return h;
  }
  function saveWeight() {
    var input = document.querySelector('.in-weigh');
    var v = L.parseNum(input && input.value);
    if (!(v >= 25 && v <= 350)) { M.toast('Entre ton poids en kg (ex. 78,4)'); return; }
    var s = st(), today = L.todayStr();
    s.body.weights = s.body.weights.filter(function (w) { return w.date !== today; });
    s.body.weights.push({ date: today, kg: Math.round(v * 10) / 10 });
    M.save(); M.render(); M.toast('Pesée enregistrée ✔');
  }
  function weighList() {
    var list = weights().reverse();
    var h = '<h2>Pesées</h2>';
    list.forEach(function (w) {
      h += '<div class="list-item"><div class="grow"><div class="title">' + fmt1(w.kg) + ' kg</div><div class="sub">' + esc(L.fmtDateLong(w.date)) + '</div></div>' +
        '<button class="icon-btn" data-action="weigh-del" data-date="' + esc(w.date) + '" aria-label="Supprimer">🗑</button></div>';
    });
    h += '<div class="sheet-actions"><button class="btn block" data-action="close-sheet">Fermer</button></div>';
    M.openSheet(h);
  }

  // ---------- Pas ----------
  function stepsCard() {
    var s = st(), today = L.todayStr(), goal = s.settings.stepsGoal || 10000;
    var n = +(s.body.steps[today] || 0);
    var h = '<h2>Pas</h2><div class="card steps-card"><div class="row">' + ring(n, goal) +
      '<div class="grow"><div class="num-field"><input class="in-steps" type="text" inputmode="numeric" placeholder="0" value="' + (n || '') + '" aria-label="Pas aujourd\'hui"><span class="unit">pas aujourd\'hui</span></div></div></div>' +
      '<div class="row" style="margin-top:10px"><button class="btn small grow" data-action="steps-paste">📋 Coller les pas</button>' +
      '<button class="btn small" data-action="steps-save">Valider</button></div>';
    // 7 derniers jours
    var days = [], max = goal;
    for (var i = 6; i >= 0; i--) {
      var d = L.todayStr(new Date(Date.now() - i * 86400000));
      var v = +(s.body.steps[d] || 0);
      if (v > max) max = v;
      days.push({ d: d, v: v });
    }
    h += '<div class="bars">' + days.map(function (x) {
      return '<div class="b' + (x.v >= goal ? ' ok' : '') + '"><i style="height:' + Math.round(x.v / max * 100) + '%"></i><span>' +
        ['D', 'L', 'M', 'M', 'J', 'V', 'S'][new Date(x.d + 'T12:00:00').getDay()] + '</span></div>';
    }).join('') + '<div class="goal-line" style="bottom:' + (18 + Math.round(goal / max * 72)) + 'px"></div></div>';
    h += '<div class="row small muted" style="margin-top:8px"><span>Objectif : ' + goal.toLocaleString('fr-FR') + ' pas</span><span class="spacer"></span>' +
      '<button class="link" data-action="steps-goal">Changer</button> · <button class="link" data-action="steps-help">Automatiser (iPhone)</button></div>';
    return h + '</div>';
  }
  function ring(v, t) {
    var r = 30, c = 2 * Math.PI * r, p = Math.min(1, t ? v / t : 0);
    return '<svg class="ring" viewBox="0 0 72 72" aria-hidden="true"><circle cx="36" cy="36" r="' + r + '" class="bg"/>' +
      (p > 0 ? '<circle cx="36" cy="36" r="' + r + '" class="fg' + (p >= 1 ? ' ok' : '') + '" stroke-dasharray="' + (c * p).toFixed(1) + ' ' + c.toFixed(1) + '"/>' : '') +
      '<text x="36" y="41" text-anchor="middle">' + Math.round(p * 100) + '%</text></svg>';
  }
  function parseSteps(txt) {
    var m = String(txt || '').replace(/[\s  ]/g, '').match(/\d+(?:[.,]\d+)?/);
    if (!m) return null;
    var n = Math.round(parseFloat(m[0].replace(/,(\d{3})$/, '$1').replace(',', '.')));
    return n >= 0 && n < 200000 ? n : null;
  }
  function setSteps(n) {
    var s = st();
    if (n > 0) s.body.steps[L.todayStr()] = n; else delete s.body.steps[L.todayStr()];
    M.save(); M.render(); M.toast(n.toLocaleString('fr-FR') + ' pas enregistrés ✔');
  }
  function stepsHelp() {
    M.openSheet('<h2>Pas automatiques</h2>' +
      '<p class="small">iPhone ne laisse pas les web apps lire Santé. Astuce : un <b>raccourci</b> copie tes pas du jour, puis tu touches « Coller » dans Muscu.</p>' +
      '<ol class="steps-list small">' +
      '<li>Ouvre l\'app <b>Raccourcis</b> → <b>+</b> (nouveau raccourci).</li>' +
      '<li>Ajoute l\'action <b>Rechercher des échantillons de santé</b> : Type <b>Nombre de pas</b>, Date de début <b>est aujourd\'hui</b>.</li>' +
      '<li>Ajoute <b>Calculer les statistiques</b> → <b>Somme</b>.</li>' +
      '<li>Ajoute <b>Copier dans le presse-papiers</b>.</li>' +
      '<li>Nomme-le « Pas Muscu », puis Partager → <b>Sur l\'écran d\'accueil</b> (à côté de Muscu).</li>' +
      '</ol><p class="small">Ensuite : touche « Pas Muscu », ouvre Muscu, onglet Corps, <b>Coller les pas</b>. iOS te demande d\'autoriser le collage : choisis « Autoriser ».</p>' +
      '<p class="small muted">Sur Android : saisis le nombre de ton appli santé.</p>' +
      '<div class="sheet-actions"><button class="btn block" data-action="close-sheet">Compris</button></div>');
  }

  // ---------- Photos de suivi ----------
  function photosCard() {
    var list = photos('progress');
    var h = '<h2>Photos de suivi</h2><div class="card">';
    var thisWeek = G.weekKey(L.todayStr());
    var doneWeek = list.some(function (p) { return G.weekKey(p.date) === thisWeek; });
    h += '<p class="small ' + (doneWeek ? 'ok' : 'muted') + '">' + (doneWeek ? '✔ Photo de la semaine prise.' : 'Une photo par semaine, même lumière, même pose : la silhouette de la dernière photo t\'aide à te replacer.') + '</p>';
    h += '<div class="row"><button class="btn primary grow" data-action="cam-open">📸 Photo de la semaine</button>' +
      '<button class="btn" data-action="photo-pick" data-kind="progress" aria-label="Depuis la galerie">🖼</button></div>';
    if (list.length) {
      h += '<div class="photo-grid">' + list.slice().reverse().slice(0, 12).map(function (p) {
        return '<button class="ph" data-action="photo-view" data-id="' + esc(p.id) + '">' + img(p.id) +
          '<span class="ph-cap">' + esc(L.fmtDateShort(p.date)) + ' · ' + esc(poseLabel(p.pose)) + '</span></button>';
      }).join('') + '</div>';
      if (list.length > 12) h += '<p class="small muted">' + (list.length - 12) + ' photos plus anciennes : ouvre « Avant / après ».</p>';
      if (list.length >= 2) h += '<button class="btn block" data-action="cmp-open" style="margin-top:10px">↔️ Avant / après</button>';
    }
    return h + '<input type="file" id="photo-file" accept="image/*" class="hidden"></div>';
  }
  function poseLabel(p) { for (var i = 0; i < POSES.length; i++) if (POSES[i][0] === p) return POSES[i][1]; return ''; }

  // ---------- Mur de motivation ----------
  function inspiCard() {
    var list = photos('inspi');
    var h = '<h2>Mur de motivation</h2><div class="card">' +
      '<p class="small muted">Ajoute les physiques qui te motivent : bodybuilders, athlètes, ton objectif… (captures d\'écran, photos enregistrées). Elles restent sur ton téléphone et l\'une d\'elles s\'affiche sur l\'accueil.</p>';
    if (list.length) {
      h += '<div class="photo-grid inspi">' + list.slice().reverse().map(function (p) {
        return '<button class="ph" data-action="photo-view" data-id="' + esc(p.id) + '">' + img(p.id) + (p.caption ? '<span class="ph-cap">' + esc(p.caption) + '</span>' : '') + '</button>';
      }).join('') + '</div>';
    }
    h += '<button class="btn block" data-action="photo-pick" data-kind="inspi" style="margin-top:10px">＋ Ajouter des photos</button>';
    return h + '<input type="file" id="inspi-file" accept="image/*" multiple class="hidden"></div>';
  }

  // ---------- Image d'accueil ----------
  function heroPhoto() {
    var list = photos('inspi');
    if (!list.length) return null;
    var day = Math.floor(Date.now() / 86400000);
    return list[day % list.length];
  }

  // =====================================================================
  // Ajout de photos
  // =====================================================================
  function addPhoto(source, meta, opts) {
    return P.compress(source, opts).then(function (r) {
      var id = 'ph-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      return P.put(id, r.blob).then(function () {
        st().body.photos.push(Object.assign({ id: id, date: L.todayStr(), t: Date.now(), w: r.w, h: r.h }, meta));
        M.save();
        return id;
      });
    });
  }
  function onFiles(input, kind) {
    var files = Array.prototype.slice.call(input.files || []);
    input.value = '';
    if (!files.length) return;
    M.toast('Enregistrement…', 6000);
    files.reduce(function (p, f) {
      return p.then(function () { return addPhoto(f, kind === 'inspi' ? { kind: 'inspi' } : { kind: 'progress', pose: ui.pose }, { max: kind === 'inspi' ? 1080 : 1280 }); });
    }, Promise.resolve()).then(function () {
      M.render(); M.toast(files.length > 1 ? files.length + ' photos ajoutées ✔' : 'Photo ajoutée ✔');
    }).catch(function (e) { alert('Photo non enregistrée : ' + e.message); });
  }

  function viewPhoto(id) {
    var p = (st().body.photos || []).filter(function (x) { return x.id === id; })[0];
    if (!p) return;
    var h = '<div class="viewer">' + img(p.id, 'full') + '</div>';
    if (p.kind === 'inspi') {
      h += '<label class="field"><span>Légende (facultatif)</span><input type="text" id="f-caption" value="' + esc(p.caption || '') + '" placeholder="Ex. objectif été"></label>';
    } else {
      h += '<div class="row" style="margin-top:10px"><b class="grow">' + esc(L.fmtDateLong(p.date)) + '</b><div class="seg mini">' + POSES.map(function (x) {
        return '<button data-action="photo-pose" data-id="' + esc(p.id) + '" data-pose="' + x[0] + '"' + (p.pose === x[0] ? ' class="active"' : '') + '>' + x[1] + '</button>';
      }).join('') + '</div></div>';
    }
    h += '<div class="sheet-actions">' + (p.kind === 'inspi' ? '<button class="btn primary block" data-action="photo-caption" data-id="' + esc(p.id) + '">Enregistrer</button>' : '') +
      '<button class="btn danger block" data-action="photo-del" data-id="' + esc(p.id) + '">Supprimer la photo</button>' +
      '<button class="btn block" data-action="close-sheet">Fermer</button></div>';
    M.openSheet(h);
    hydrate(M.$sheet);
  }

  // =====================================================================
  // Caméra avec silhouette fantôme
  // =====================================================================
  var stream = null, countdown = null;
  function stopCam() {
    clearInterval(countdown); countdown = null;
    if (stream) { stream.getTracks().forEach(function (t) { t.stop(); }); stream = null; }
  }
  M.sheetClosed.push(stopCam);
  function lastOfPose(pose) {
    var l = photos('progress').filter(function (p) { return p.pose === pose; });
    return l[l.length - 1] || null;
  }
  function camHtml() {
    var ghost = lastOfPose(ui.pose);
    return '<div class="cam"><video id="cam-video" playsinline muted autoplay' + (ui.facing === 'user' ? ' class="mirror"' : '') + '></video>' +
      (ghost && ui.ghost ? img(ghost.id, 'ghost') : '') +
      '<div class="cam-guide"></div><div class="cam-count hidden" id="cam-count"></div></div>' +
      '<div class="seg" style="margin-top:10px">' + POSES.map(function (x) {
        return '<button data-action="cam-pose" data-pose="' + x[0] + '"' + (ui.pose === x[0] ? ' class="active"' : '') + '>' + x[1] + '</button>';
      }).join('') + '</div>' +
      '<div class="row cam-tools">' +
      '<button class="btn small" data-action="cam-ghost">' + (ui.ghost ? '👻 Fantôme : oui' : '👻 Fantôme : non') + '</button>' +
      '<button class="btn small" data-action="cam-delay">⏱ ' + (ui.delay ? ui.delay + ' s' : 'Direct') + '</button>' +
      '<button class="btn small" data-action="cam-flip" aria-label="Changer de caméra">🔄</button></div>' +
      '<button class="btn primary big block" data-action="cam-shoot" style="margin-top:10px">📸 Prendre</button>' +
      '<button class="btn ghost block" data-action="close-sheet" style="margin-top:8px">Annuler</button>';
  }
  function openCam() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { pickFile('progress'); return; }
    M.openSheet('<h2>Photo de la semaine</h2>' + camHtml());
    hydrate(M.$sheet);
    startStream();
  }
  function startStream() {
    stopCam();
    navigator.mediaDevices.getUserMedia({ video: { facingMode: ui.facing, width: { ideal: 1920 }, height: { ideal: 1440 } }, audio: false })
      .then(function (s) {
        stream = s;
        var v = document.getElementById('cam-video');
        if (!v) { stopCam(); return; }
        v.srcObject = s;
        var pr = v.play(); if (pr && pr.catch) pr.catch(function () { /* */ });
      }).catch(function () {
        M.closeSheet();
        M.toast('Caméra indisponible : choisis une photo', 3000);
        pickFile('progress');
      });
  }
  function refreshCam(restart) {
    var keep = stream;
    var body = M.$sheet.querySelector('.cam');
    if (!body) return;
    if (restart) { openCam(); return; }
    var v = document.getElementById('cam-video');
    M.$sheet.innerHTML = '<div class="grab"></div><h2>Photo de la semaine</h2>' + camHtml();
    hydrate(M.$sheet);
    var nv = document.getElementById('cam-video');
    if (keep && nv) { nv.srcObject = keep; var pr = nv.play(); if (pr && pr.catch) pr.catch(function () { /* */ }); }
    void v;
  }
  function shoot() {
    var v = document.getElementById('cam-video');
    if (!v || !v.videoWidth) { M.toast('La caméra démarre…'); return; }
    var go = function () {
      addPhoto(v, { kind: 'progress', pose: ui.pose }, { mirror: ui.facing === 'user', max: 1280 }).then(function () {
        M.closeSheet(); M.render(); M.toast('Photo enregistrée ✔');
      }).catch(function (e) { alert('Photo non enregistrée : ' + e.message); });
    };
    if (!ui.delay) { go(); return; }
    var n = ui.delay, el = document.getElementById('cam-count');
    el.classList.remove('hidden'); el.textContent = n;
    clearInterval(countdown);
    countdown = setInterval(function () {
      n--;
      if (n <= 0) { clearInterval(countdown); countdown = null; el.classList.add('hidden'); go(); }
      else el.textContent = n;
    }, 1000);
  }
  function pickFile(kind) {
    var el = document.getElementById(kind === 'inspi' ? 'inspi-file' : 'photo-file');
    if (el) el.click();
  }

  // =====================================================================
  // Avant / après
  // =====================================================================
  function openCompare() {
    var all = photos('progress');
    var poses = POSES.filter(function (x) { return all.some(function (p) { return p.pose === x[0]; }); });
    if (!poses.some(function (x) { return x[0] === ui.cmpPose; })) ui.cmpPose = poses.length ? poses[0][0] : 'face';
    var list = all.filter(function (p) { return p.pose === ui.cmpPose; });
    if (list.length < 2) list = all;
    var ids = list.map(function (p) { return p.id; });
    if (ids.indexOf(ui.cmpA) < 0) ui.cmpA = list[0].id;
    if (ids.indexOf(ui.cmpB) < 0 || ui.cmpB === ui.cmpA) ui.cmpB = list[list.length - 1].id;
    function sel(name, cur) {
      return '<select data-cmp="' + name + '">' + list.map(function (p) {
        return '<option value="' + esc(p.id) + '"' + (p.id === cur ? ' selected' : '') + '>' + esc(L.fmtDateShort(p.date)) + ' · ' + esc(poseLabel(p.pose)) + '</option>';
      }).join('') + '</select>';
    }
    var a = list.filter(function (p) { return p.id === ui.cmpA; })[0], b = list.filter(function (p) { return p.id === ui.cmpB; })[0];
    var days = a && b ? Math.abs(L.daysBetween(a.date, b.date)) : 0;
    var wa = weightAt(a.date), wb = weightAt(b.date);
    var h = '<h2>Avant / après</h2>';
    if (poses.length > 1) {
      h += '<div class="seg">' + poses.map(function (x) {
        return '<button data-action="cmp-pose" data-pose="' + x[0] + '"' + (ui.cmpPose === x[0] ? ' class="active"' : '') + '>' + x[1] + '</button>';
      }).join('') + '</div>';
    }
    h += '<div class="cmp" id="cmp">' + img(ui.cmpB, 'after') + '<div class="before-wrap" id="cmp-before">' + img(ui.cmpA, 'before') + '</div>' +
      '<div class="cmp-handle" id="cmp-handle"></div><span class="cmp-tag l">Avant</span><span class="cmp-tag r">Après</span></div>' +
      '<input type="range" min="0" max="100" value="50" id="cmp-range" aria-label="Glisser pour comparer">' +
      '<div class="row" style="gap:8px">' + '<label class="field grow"><span>Avant</span>' + sel('a', ui.cmpA) + '</label>' +
      '<label class="field grow"><span>Après</span>' + sel('b', ui.cmpB) + '</label></div>' +
      '<p class="small muted">' + days + ' jours d\'écart' + (wa != null && wb != null ? ' · ' + fmt1(wa) + ' kg → ' + fmt1(wb) + ' kg (' + sign(wb - wa) + ' kg)' : '') + '</p>' +
      '<div class="sheet-actions"><button class="btn block" data-action="close-sheet">Fermer</button></div>';
    M.openSheet(h);
    hydrate(M.$sheet);
    setCmp(50);
  }
  function weightAt(date) {
    var l = weights(), best = null;
    l.forEach(function (w) { if (Math.abs(L.daysBetween(w.date, date)) <= 7 && (!best || Math.abs(L.daysBetween(w.date, date)) < Math.abs(L.daysBetween(best.date, date)))) best = w; });
    return best ? best.kg : null;
  }
  function setCmp(v) {
    var b = document.getElementById('cmp-before'), hd = document.getElementById('cmp-handle');
    if (b) b.style.clipPath = 'inset(0 ' + (100 - v) + '% 0 0)';
    if (b) b.style.webkitClipPath = 'inset(0 ' + (100 - v) + '% 0 0)';
    if (hd) hd.style.left = v + '%';
  }

  // =====================================================================
  // Affichage des images
  // =====================================================================
  function hydrate(root) {
    Array.prototype.forEach.call((root || document).querySelectorAll('img[data-photo]:not([src])'), function (el) {
      var id = el.getAttribute('data-photo');
      var u = P.cachedUrl(id);
      if (u) { el.src = u; return; }
      P.url(id).then(function (url) { if (url) el.src = url; else el.classList.add('missing'); }).catch(function () { el.classList.add('missing'); });
    });
  }
  M.rendered.push(function (tab) {
    if (tab === 'seance' && !st().current) {
      var p = heroPhoto(), hero = document.querySelector('#view .hero');
      if (p && hero && !hero.querySelector('.hero-photo')) {
        hero.classList.add('has-photo');
        hero.insertAdjacentHTML('afterbegin', '<div class="hero-photo">' + img(p.id) + '</div>');
      }
    }
    hydrate(document.getElementById('view'));
  });
  M.hydratePhotos = hydrate;

  // =====================================================================
  // Événements
  // =====================================================================
  Object.assign(M.actions, {
    'weigh-save': saveWeight,
    'weigh-list': weighList,
    'weigh-del': function (el, d) {
      if (!confirm('Supprimer la pesée du ' + L.fmtDateLong(d.date) + ' ?')) return;
      st().body.weights = st().body.weights.filter(function (w) { return w.date !== d.date; });
      M.save(); M.closeSheet(); M.render();
    },
    'steps-save': function () {
      var n = parseSteps(document.querySelector('.in-steps').value);
      if (n == null) { M.toast('Entre un nombre de pas'); return; }
      setSteps(n);
    },
    'steps-paste': function () {
      if (!navigator.clipboard || !navigator.clipboard.readText) { M.toast('Colle le nombre dans le champ'); document.querySelector('.in-steps').focus(); return; }
      navigator.clipboard.readText().then(function (txt) {
        var n = parseSteps(txt);
        if (n == null) { M.toast('Pas de nombre dans le presse-papiers. Lance d\'abord le raccourci.', 3500); return; }
        setSteps(n);
      }).catch(function () { M.toast('Collage refusé : autorise-le ou tape le nombre', 3500); });
    },
    'steps-goal': function () {
      var s = st();
      var v = prompt('Objectif de pas par jour :', s.settings.stepsGoal || 10000);
      var n = parseSteps(v);
      if (n && n >= 1000) { s.settings.stepsGoal = n; M.save(); M.render(); }
    },
    'steps-help': stepsHelp,
    'cam-open': openCam,
    'cam-pose': function (el, d) { ui.pose = d.pose; refreshCam(); },
    'cam-ghost': function () { ui.ghost = !ui.ghost; refreshCam(); },
    'cam-delay': function () { ui.delay = ui.delay === 0 ? 3 : ui.delay === 3 ? 10 : 0; refreshCam(); },
    'cam-flip': function () { ui.facing = ui.facing === 'user' ? 'environment' : 'user'; refreshCam(true); },
    'cam-shoot': shoot,
    'photo-pick': function (el, d) { pickFile(d.kind); },
    'photo-view': function (el, d) { viewPhoto(d.id); },
    'photo-pose': function (el, d) {
      var p = st().body.photos.filter(function (x) { return x.id === d.id; })[0];
      if (p) { p.pose = d.pose; M.save(); viewPhoto(d.id); M.render(); }
    },
    'photo-caption': function (el, d) {
      var p = st().body.photos.filter(function (x) { return x.id === d.id; })[0];
      if (p) { p.caption = M.$sheet.querySelector('#f-caption').value.trim(); M.save(); M.closeSheet(); M.render(); }
    },
    'photo-del': function (el, d) {
      if (!confirm('Supprimer cette photo ?')) return;
      st().body.photos = st().body.photos.filter(function (x) { return x.id !== d.id; });
      P.del(d.id).catch(function () { /* */ });
      M.save(); M.closeSheet(); M.render();
    },
    'cmp-open': openCompare,
    'cmp-pose': function (el, d) { ui.cmpPose = d.pose; ui.cmpA = ui.cmpB = null; openCompare(); }
  });
  M.onInput.push(function (t) {
    if (t.id === 'cmp-range') setCmp(+t.value);
  });
  M.onChange.push(function (t) {
    if (t.id === 'photo-file') onFiles(t, 'progress');
    else if (t.id === 'inspi-file') onFiles(t, 'inspi');
    else if (t.dataset.cmp) { if (t.dataset.cmp === 'a') ui.cmpA = t.value; else ui.cmpB = t.value; openCompare(); }
  });
  document.addEventListener('keydown', function (ev) {
    if (ev.key !== 'Enter') return;
    if (ev.target.classList.contains('in-weigh')) { ev.preventDefault(); saveWeight(); }
    else if (ev.target.classList.contains('in-steps')) { ev.preventDefault(); M.actions['steps-save'](); }
  });
  M.parseSteps = parseSteps;
})();
