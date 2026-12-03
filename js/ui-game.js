/*
 * Muscu — interface des trophées, niveaux, série de semaines et défi hebdo.
 */
(function () {
  'use strict';
  var M = window.Muscu, G = window.MuscuGame, L = window.MuscuLogic;
  var esc = M.esc;

  function fmtInt(n) { return Math.round(n).toLocaleString('fr-FR').replace(/ |\s/g, ' '); }
  function pct(v, t) { return Math.max(0, Math.min(100, t ? v / t * 100 : 0)); }
  function bar(v, t, cls) { return '<div class="xpbar ' + (cls || '') + '"><i style="width:' + pct(v, t).toFixed(1) + '%"></i></div>'; }
  function daysLeftInWeek() { var d = (new Date().getDay() + 6) % 7; return 6 - d; }

  function levelBadge(lv, big) {
    return '<div class="lvl-badge' + (big ? ' big' : '') + '"><span class="n">' + lv + '</span><span class="t">Niv.</span></div>';
  }
  function weekDots(n, goal) {
    var h = '<span class="dots">';
    for (var i = 0; i < Math.max(goal, n); i++) h += '<i class="' + (i < n ? 'on' : '') + '"></i>';
    return h + '</span>';
  }
  function challengeHtml(c) {
    var val = c.unit ? fmtInt(c.value) : c.value, tgt = c.unit ? fmtInt(c.target) : c.target;
    var left = daysLeftInWeek();
    return '<div class="challenge' + (c.done ? ' done' : '') + '">' +
      '<div class="row"><span class="ch-icon">' + c.icon + '</span><div class="grow"><div class="ch-k">Défi de la semaine · +' + G.XP.challenge + ' XP</div>' +
      '<div class="ch-t">' + esc(c.title) + '</div></div></div>' +
      bar(c.value, c.target) +
      '<div class="row small muted" style="margin-top:6px"><span>' + val + ' / ' + tgt + (c.unit ? ' ' + c.unit : '') + '</span><span class="spacer"></span>' +
      '<span>' + (c.done ? '<b class="ok">Réussi ✔</b>' : (left ? 'encore ' + left + ' j' : 'dernier jour')) + '</span></div></div>';
  }

  // ---------- Carte d'accueil ----------
  M.homeCards.push(function () {
    var st = M.state();
    var sum = G.summary(st), s = sum.stats, lv = sum.level;
    return '<button class="card game-strip" data-action="goto" data-tab="trophees">' +
      '<div class="row">' + levelBadge(lv.level) +
      '<div class="grow"><div class="gs-rank">' + esc(lv.rank) + '</div>' + bar(lv.into, lv.need) +
      '<div class="small muted">' + fmtInt(lv.into) + ' / ' + fmtInt(lv.need) + ' XP</div></div>' +
      '<div class="gs-streak"><span class="fire' + (s.streak ? '' : ' off') + '">🔥</span><b>' + s.streak + '</b><span class="small muted">sem.</span></div></div>' +
      '<div class="gs-week row"><span class="small muted">Cette semaine</span>' + weekDots(s.thisWeekSessions, s.weeklyGoal) +
      '<span class="spacer"></span><span class="small">' + sum.challenge.icon + ' ' + sum.challenge.value + '/' + (sum.challenge.unit ? fmtInt(sum.challenge.target) : sum.challenge.target) + '</span></div>' +
      '</button>';
  });

  // ---------- Écran Trophées ----------
  M.views.trophees = function () {
    var st = M.state();
    var sum = G.summary(st), s = sum.stats, lv = sum.level;
    var h = '<div class="card level-card"><div class="hazard"></div><div class="hero-body"><div class="row">' + levelBadge(lv.level, true) +
      '<div class="grow"><div class="label">Rang</div><div class="rank">' + esc(lv.rank) + '</div>' +
      '<div class="small muted">' + fmtInt(sum.xp) + ' XP au total</div></div></div>' +
      bar(lv.into, lv.need, 'big') +
      '<div class="row small muted" style="margin-top:6px"><span>' + fmtInt(lv.into) + ' / ' + fmtInt(lv.need) + ' XP</span><span class="spacer"></span>' +
      '<span>' + (lv.next ? 'Prochain rang : <b>' + esc(lv.next.name) + '</b> (niv. ' + lv.next.level + ')' : 'Rang maximum') + '</span></div></div></div>';

    h += '<div class="stat">' +
      '<div><div class="k">Série</div><div class="v">' + s.streak + ' <span class="fire' + (s.streak ? '' : ' off') + '">🔥</span></div><div class="small muted">semaine' + (s.streak > 1 ? 's' : '') + ' d\'affilée · record ' + s.bestStreak + '</div></div>' +
      '<div><div class="k">Cette semaine</div><div class="v">' + s.thisWeekSessions + '<span class="muted" style="font-size:20px">/' + s.weeklyGoal + '</span></div>' + weekDots(s.thisWeekSessions, s.weeklyGoal) + '</div>' +
      '</div>';
    h += challengeHtml(sum.challenge);

    var unlocked = sum.trophies.filter(function (t) { return t.unlocked; }).length;
    h += '<h3>Trophées <span class="count">' + unlocked + ' / ' + sum.trophies.length + '</span></h3>';
    var cats = [];
    sum.trophies.forEach(function (t) { if (cats.indexOf(t.cat) < 0) cats.push(t.cat); });
    cats.forEach(function (c) {
      h += '<div class="tro-cat">' + esc(c) + '</div><div class="tro-grid">';
      sum.trophies.filter(function (t) { return t.cat === c; }).forEach(function (t) {
        h += '<div class="tro' + (t.unlocked ? ' on' : '') + '"><div class="tro-icon">' + t.icon + '</div>' +
          '<div class="tro-name">' + esc(t.name) + '</div><div class="tro-desc">' + esc(t.desc) + '</div>' +
          (t.unlocked ? '' : bar(t.value, t.target, 'thin')) + '</div>';
      });
      h += '</div>';
    });
    h += '<div class="card small"><b>Gagner de l\'XP</b><ul class="xp-list">' +
      '<li>Série validée <b>+' + G.XP.set + '</b> · séance terminée <b>+' + G.XP.session + '</b> · record <b>+' + G.XP.pr + '</b></li>' +
      '<li>Objectif de la semaine atteint <b>+' + G.XP.weekGoal + '</b> · défi réussi <b>+' + G.XP.challenge + '</b></li>' +
      '<li>Pesée de la semaine <b>+' + G.XP.weigh + '</b> · photo de la semaine <b>+' + G.XP.photo + '</b></li>' +
      '<li>Jour à l\'objectif protéines <b>+' + G.XP.proteinDay + '</b> · objectif de pas <b>+' + G.XP.stepsDay + '</b></li></ul>' +
      '<p class="muted">Tout est recalculé depuis tes données : supprimer une séance retire aussi son XP. Objectif de séances par semaine : Plus → Réglages.</p></div>';
    return h;
  };

  // ---------- Célébration ----------
  function celebrate(newT, levelUp, lv) {
    var h = '<div class="celebrate"><div class="confetti" aria-hidden="true">' + confetti() + '</div>';
    if (levelUp) {
      h += '<div class="cel-k">Niveau supérieur</div>' + levelBadge(lv.level, true) + '<div class="rank">' + esc(lv.rank) + '</div>';
    }
    if (newT.length) {
      h += '<div class="cel-k">' + (newT.length > 1 ? newT.length + ' trophées débloqués' : 'Trophée débloqué') + '</div>';
      newT.slice(0, 6).forEach(function (t) {
        h += '<div class="tro on wide"><div class="tro-icon">' + t.icon + '</div><div><div class="tro-name">' + esc(t.name) + '</div><div class="tro-desc">' + esc(t.desc) + '</div></div></div>';
      });
      if (newT.length > 6) h += '<p class="muted small">… et ' + (newT.length - 6) + ' autres</p>';
    }
    h += '<div class="sheet-actions"><button class="btn primary block" data-action="close-sheet">Let\'s go 💪</button>' +
      '<button class="btn ghost block" data-action="goto" data-tab="trophees">Voir mes trophées</button></div></div>';
    M.openSheet(h);
    if (navigator.vibrate) { try { navigator.vibrate([60, 40, 120]); } catch (e) { /* */ } }
  }
  function confetti() {
    var h = '', colors = ['#ffd400', '#ffffff', '#ff5a47', '#5ee38a', '#ffd400'];
    for (var i = 0; i < 28; i++) {
      h += '<i style="left:' + (Math.random() * 100).toFixed(1) + '%;background:' + colors[i % colors.length] +
        ';animation-delay:' + (Math.random() * 0.6).toFixed(2) + 's;transform:rotate(' + Math.round(Math.random() * 360) + 'deg)"></i>';
    }
    return h;
  }

  var checking = false;
  function check() {
    if (checking) return;
    var st = M.state();
    if (st.current) return; // jamais pendant une séance
    var sum = G.summary(st);
    var g = st.game;
    if (!g.seen) { // première fois : on enregistre l'existant sans tout célébrer
      g.seen = sum.unlocked.slice(); g.level = sum.level.level;
      checking = true; M.save(); checking = false;
      return;
    }
    var newIds = sum.unlocked.filter(function (id) { return g.seen.indexOf(id) < 0; });
    var levelUp = sum.level.level > (g.level || 1);
    if (!newIds.length && !levelUp) {
      if (sum.level.level < g.level) { g.level = sum.level.level; checking = true; M.save(); checking = false; }
      return;
    }
    g.seen = g.seen.concat(newIds); g.level = Math.max(g.level || 1, sum.level.level);
    checking = true; M.save(); checking = false;
    var newT = sum.trophies.filter(function (t) { return newIds.indexOf(t.id) >= 0; });
    var sheetOpen = !document.getElementById('sheet').classList.contains('hidden');
    if (sheetOpen) {
      M.toast(newT.length ? '🏆 ' + newT[0].name + (newT.length > 1 ? ' +' + (newT.length - 1) : '') : '⬆️ Niveau ' + sum.level.level + ' !', 3500);
    } else celebrate(newT, levelUp, sum.level);
  }
  M.afterSave.push(check);
  var prevBoot = M.onBoot;
  M.onBoot = function () { if (prevBoot) prevBoot(); check(); };
  M.titles.trophees = 'Trophées';
  M.checkAchievements = check;
  M.levelBadge = levelBadge;
  M.bar = bar;
  void L;
})();
