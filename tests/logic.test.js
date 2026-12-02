// Tests de la logique de progression — lancer avec : node --test tests/
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../js/logic.js');
const D = require('../js/data.js');

let seq = 0;
/** Ajoute une séance terminée à l'historique. sets: { exId: [[w, r], [w, r]] } */
function addWorkout(state, templateId, date, sets, extra) {
  const tpl = state.sessions.find(s => s.id === templateId);
  const w = {
    id: 'w' + (++seq), date, finishedAt: Date.parse(date) + seq, templateId,
    templateName: tpl ? tpl.name : templateId, knee: null, notes: '',
    entries: Object.keys(sets).map(exId => ({
      exId, exName: state.exercises[exId] ? state.exercises[exId].name : exId,
      deload: !!(extra && extra.deload && extra.deload.includes(exId)),
      replacedFrom: extra && extra.replacedFrom ? extra.replacedFrom[exId] || null : null,
      sets: sets[exId].map(s => (s ? { w: s[0], r: s[1] } : null))
    }))
  };
  state.history.push(w);
  return w;
}
const fresh = () => D.createDefaultState();
const ws = sugg => sugg.sets.map(s => s.w);

// ---------------------------------------------------------------------------
test('plus de 9 reps -> + 1 incrément', () => {
  const st = fresh();
  addWorkout(st, 'upper', '2026-11-10', { 'pec-press': [[40, 10], [35, 12]] });
  const s = L.suggest(st, 'pec-press', {});
  assert.deepEqual(ws(s), [42.5, 37.5]);
  assert.equal(s.sets[0].dir, 'up');
  assert.equal(s.sets[1].dir, 'up');
});

test('6 à 9 reps -> même poids, vise +1 rep (bornes 6 et 9 incluses)', () => {
  const st = fresh();
  addWorkout(st, 'upper', '2026-11-10', { 'pec-press': [[40, 6], [35, 9]] });
  const s = L.suggest(st, 'pec-press', {});
  assert.deepEqual(ws(s), [40, 35]);
  assert.equal(s.sets[0].target, 7);
  assert.equal(s.sets[1].target, 10);
  assert.equal(s.sets[0].dir, 'same');
});

test('moins de 6 reps -> − 1 incrément', () => {
  const st = fresh();
  addWorkout(st, 'upper', '2026-11-10', { 'tirage-vertical': [[80, 5], [72.5, 4]] });
  const s = L.suggest(st, 'tirage-vertical', {});
  assert.deepEqual(ws(s), [77.5, 70]);
  assert.equal(s.sets[0].dir, 'down');
  assert.equal(s.sets[0].target, 6);
});

test("exemple de l'énoncé : textes Dernière fois / Aujourd'hui", () => {
  const st = fresh();
  addWorkout(st, 'upper', '2026-11-12', { 'pec-press': [[40, 8], [35, 10]] });
  const s = L.suggest(st, 'pec-press', {});
  assert.equal(L.lastLine(st, 'pec-press'), 'Dernière fois (12 nov.) : S1 40 kg × 8 · S2 35 kg × 10');
  assert.equal(L.todayLine(s), "Aujourd'hui : S1 40 kg (vise 9) · S2 37,5 kg ↑");
});

test('S2 ne dépasse jamais le poids proposé en S1', () => {
  const st = fresh();
  // S1 baisse (5 reps) et S2 devrait monter (10 reps) -> S2 plafonnée à la S1
  addWorkout(st, 'upper', '2026-11-10', { 'pec-press': [[40, 5], [37.5, 10]] });
  let s = L.suggest(st, 'pec-press', {});
  assert.deepEqual(ws(s), [37.5, 37.5]);
  assert.equal(s.sets[1].capped, true);
  assert.equal(s.sets[1].target, 11);
  // S1 stable, S2 au même poids avec 10 reps -> S2 resterait à 42,5 > 40
  addWorkout(st, 'upper', '2026-11-14', { 'pec-press': [[40, 8], [40, 10]] });
  s = L.suggest(st, 'pec-press', {});
  assert.deepEqual(ws(s), [40, 40]);
  assert.ok(s.sets[1].w <= s.sets[0].w);
});

test("nouvel exo sans historique : demande S1, propose S2 ≈ −10 % arrondi, au moins 1 incrément dessous", () => {
  const st = fresh();
  st.exercises['dips'] = { id: 'dips', name: 'Dips', increment: 2.5, setsCount: 2, baseline: null };
  let s = L.suggest(st, 'dips', {});
  assert.equal(s.isNew, true);
  assert.deepEqual(ws(s), [null, null]);                 // il faut le poids de départ
  assert.equal(s.sets[0].target, 8);
  assert.deepEqual(ws(L.suggest(st, 'dips', { s1Weight: 40 })), [40, 35]);   // 36 -> 35
  assert.deepEqual(ws(L.suggest(st, 'dips', { s1Weight: 20 })), [20, 17.5]); // 18 -> 17,5
  assert.deepEqual(ws(L.suggest(st, 'dips', { s1Weight: 10 })), [10, 7.5]);  // 9 -> 10, mais ≥ 1 incr. dessous
  assert.deepEqual(ws(L.suggest(st, 'dips', { s1Weight: 100 })), [100, 90]);
  st.exercises['dips'].increment = 5;
  assert.deepEqual(ws(L.suggest(st, 'dips', { s1Weight: 50 })), [50, 45]);
  st.exercises['dips'].increment = 1;
  assert.deepEqual(ws(L.suggest(st, 'dips', { s1Weight: 23 })), [23, 21]);   // 20,7 -> 21
  // Après la 1re séance, la progression normale prend le relais
  st.exercises['dips'].increment = 2.5;
  addWorkout(st, 'upper', '2026-11-20', { 'dips': [[40, 10], [35, 7]] });
  s = L.suggest(st, 'dips', {});
  assert.equal(s.isNew, false);
  assert.deepEqual(ws(s), [42.5, 35]);
});

test('exo partagé entre deux séances : un seul historique', () => {
  const st = fresh();
  addWorkout(st, 'upper', '2026-11-10', { 'pec-press': [[40, 10], [35, 8]] });
  // En Pecs/Dos, le rappel vient de la séance Upper
  let s = L.suggest(st, 'pec-press', {});
  assert.deepEqual(ws(s), [42.5, 35]);
  assert.match(L.lastLine(st, 'pec-press'), /^Dernière fois \(10 nov\.\)/);
  // Pecs/Dos fait ensuite : c'est elle qui sert pour la prochaine Upper
  addWorkout(st, 'pecs-dos', '2026-11-13', { 'pec-press': [[42.5, 7], [35, 9]] });
  s = L.suggest(st, 'pec-press', {});
  assert.deepEqual(ws(s), [42.5, 35]);
  assert.equal(s.sets[0].target, 8);
  assert.equal(s.sets[1].target, 10);
  assert.match(L.lastLine(st, 'pec-press'), /^Dernière fois \(13 nov\.\) : S1 42,5 kg × 7/);
  // Même chose pour le Delt fly (Upper + Bras/Épaules) et les avant-bras (toutes les séances)
  addWorkout(st, 'bras-epaules', '2026-11-15', { 'delt-fly': [[20, 10], [17.5, 10]], 'avant-bras': [[30, 9], [27.5, 9]] });
  assert.deepEqual(ws(L.suggest(st, 'delt-fly', {})), [22.5, 20]);
  assert.deepEqual(ws(L.suggest(st, 'avant-bras', {})), [30, 27.5]);
});

test('genou à 4 ou plus : pas de hausse sur Squat Smith / Leg extension / Leg curl', () => {
  const st = fresh();
  addWorkout(st, 'lower', '2026-11-10', {
    'squat-smith': [[80, 10], [72.5, 11]],
    'leg-extension': [[30, 12], [25, 8]],
    'leg-curl': [[30, 4], [25, 10]],
    'adducteurs': [[70, 10], [62.5, 8]]
  });
  // Genou à 3 : progression normale
  assert.deepEqual(ws(L.suggest(st, 'squat-smith', { knee: 3 })), [82.5, 75]);
  // Genou à 4 : pas de hausse, on garde le poids et on vise les mêmes reps
  let s = L.suggest(st, 'squat-smith', { knee: 4 });
  assert.equal(s.kneeLimited, true);
  assert.deepEqual(ws(s), [80, 72.5]);
  assert.equal(s.sets[0].kneeBlocked, true);
  assert.equal(s.sets[0].target, 10);
  assert.match(L.todayLine(s), /genou : pas de hausse/);
  assert.deepEqual(ws(L.suggest(st, 'leg-extension', { knee: 7 })), [30, 25]);
  // Une baisse reste possible
  assert.deepEqual(ws(L.suggest(st, 'leg-curl', { knee: 8 })), [27.5, 25]);
  // Exo non sensible : progression normale même avec douleur
  s = L.suggest(st, 'adducteurs', { knee: 8 });
  assert.equal(s.kneeLimited, false);
  assert.deepEqual(ws(s), [72.5, 62.5]);
});

test('point de départ : reps inconnues -> vise 8 au même poids', () => {
  const st = fresh();
  let s = L.suggest(st, 'pec-press', {});
  assert.deepEqual(ws(s), [40, 35]);
  assert.equal(s.sets[0].target, 9);
  assert.equal(s.sets[1].target, 8);
  assert.equal(L.lastLine(st, 'pec-press'), 'Point de départ : S1 40 kg × 8 · S2 35 kg × ?');
  s = L.suggest(st, 'squat-smith', {});
  assert.deepEqual(ws(s), [80, 72.5]);
  assert.equal(s.sets[0].target, 8);
  assert.equal(L.todayLine(s), "Aujourd'hui : S1 80 kg (vise 8) · S2 72,5 kg (vise 8)");
  // Toutes les valeurs de départ sont cohérentes (S2 < S1)
  Object.values(st.exercises).forEach(ex => assert.ok(ex.baseline[1].w < ex.baseline[0].w, ex.name));
});

test('incrément par exo et arrondi des suggestions', () => {
  const st = fresh();
  st.exercises['mollets-smith'].increment = 5;
  addWorkout(st, 'lower', '2026-11-10', { 'mollets-smith': [[80, 12], [70, 3]] });
  assert.deepEqual(ws(L.suggest(st, 'mollets-smith', {})), [85, 65]);
  st.exercises['curl-bayesian'].increment = 1;
  addWorkout(st, 'upper', '2026-11-11', { 'curl-bayesian': [[10, 10], [8, 9]] });
  assert.deepEqual(ws(L.suggest(st, 'curl-bayesian', {})), [11, 8]);
  assert.equal(L.roundTo(41, 2.5), 40);
  assert.equal(L.roundTo(43.9, 2.5), 45);
  assert.equal(L.parseNum('37,5'), 37.5);
  assert.equal(L.fmtNum(37.5), '37,5');
});

test("remplacement ponctuel : l'historique de l'exo d'origine n'est pas touché", () => {
  const st = fresh();
  addWorkout(st, 'upper', '2026-11-10', { 'pec-press': [[40, 8], [35, 8]] });
  st.exercises['dc-halteres'] = { id: 'dc-halteres', name: 'DC haltères', increment: 2.5, setsCount: 2, baseline: null };
  addWorkout(st, 'upper', '2026-11-14', { 'dc-halteres': [[24, 8], [22, 8]] }, { replacedFrom: { 'dc-halteres': 'pec-press' } });
  const s = L.suggest(st, 'pec-press', {});
  assert.deepEqual(ws(s), [40, 35]);
  assert.match(L.lastLine(st, 'pec-press'), /10 nov/);
  // Le remplaçant a son propre historique (24 et 22 arrondis à l'incrément de 2,5)
  assert.deepEqual(ws(L.suggest(st, 'dc-halteres', {})), [25, 22.5]);
});

test('records : meilleur poids × reps et badge', () => {
  const st = fresh();
  let rec = L.getRecord(st, 'pec-press');
  assert.deepEqual([rec.w, rec.r], [40, 8]);                       // point de départ
  assert.equal(L.beatsRecord({ w: 40, r: 9 }, rec), true);
  assert.equal(L.beatsRecord({ w: 40, r: 8 }, rec), false);
  assert.equal(L.beatsRecord({ w: 42.5, r: 6 }, rec), true);
  // reps inconnues au départ : seul un poids supérieur bat le record
  rec = L.getRecord(st, 'squat-smith');
  assert.equal(L.beatsRecord({ w: 80, r: 12 }, rec), false);
  assert.equal(L.beatsRecord({ w: 82.5, r: 6 }, rec), true);
  // nouvel exo : pas de badge à la toute première fois
  assert.equal(L.beatsRecord({ w: 50, r: 8 }, L.getRecord(st, 'inconnu')), false);
});

test('alerte stagnation après 3 séances sans progrès, remise à zéro après la décharge −10 %', () => {
  const st = fresh();
  addWorkout(st, 'upper', '2026-11-01', { 'delt-fly': [[20, 7], [17.5, 8]] }); // = départ (20×7) : pas de progrès
  addWorkout(st, 'upper', '2026-11-05', { 'delt-fly': [[20, 7], [17.5, 8]] });
  assert.equal(L.isStagnant(st, 'delt-fly'), false);
  addWorkout(st, 'upper', '2026-11-09', { 'delt-fly': [[20, 6], [17.5, 8]] });
  assert.equal(L.isStagnant(st, 'delt-fly'), true);
  // Décharge : −10 % puis on remonte
  const d = L.suggest(st, 'delt-fly', { deload: true });
  assert.deepEqual(ws(d), [17.5, 15]);
  assert.equal(d.sets[0].deload, true);
  addWorkout(st, 'upper', '2026-11-12', { 'delt-fly': [[17.5, 9], [15, 9]] }, { deload: ['delt-fly'] });
  assert.equal(L.isStagnant(st, 'delt-fly'), false);
  // Un progrès en reps casse la série
  const st2 = fresh();
  addWorkout(st2, 'upper', '2026-11-01', { 'delt-fly': [[20, 7], [17.5, 8]] });
  addWorkout(st2, 'upper', '2026-11-05', { 'delt-fly': [[20, 8], [17.5, 8]] });
  addWorkout(st2, 'upper', '2026-11-09', { 'delt-fly': [[20, 8], [17.5, 8]] });
  assert.equal(L.isStagnant(st2, 'delt-fly'), false);
});

test('rotation : propose la séance suivant la dernière faite', () => {
  const st = fresh();
  let r = L.nextSession(st, '2026-11-20');
  assert.equal(r.next.id, 'upper');
  assert.equal(r.daysAgo, null);
  addWorkout(st, 'upper', '2026-11-17', {});
  r = L.nextSession(st, '2026-11-20');
  assert.equal(r.next.id, 'lower');
  assert.equal(r.daysAgo, 3);
  assert.equal(L.fmtAgo(r.daysAgo), 'il y a 3 jours');
  addWorkout(st, 'bras-epaules', '2026-11-19', {});
  assert.equal(L.nextSession(st, '2026-11-20').next.id, 'upper'); // boucle
});

test('récap : volume comparé à la dernière fois et records battus', () => {
  const st = fresh();
  addWorkout(st, 'upper', '2026-11-10', { 'pec-press': [[40, 8], [35, 8]] });   // 600
  const w = addWorkout(st, 'upper', '2026-11-17', { 'pec-press': [[40, 9], [37.5, 8]] }); // 360 + 300 = 660
  const r = L.recap(st, w);
  assert.equal(r.volume, 660);
  assert.equal(r.prevVolume, 600);
  assert.equal(r.diff, 60);
  assert.equal(r.diffPct, 10);
  assert.equal(r.records.length, 1);
  assert.deepEqual(r.records[0].set, { w: 40, r: 9 });
});

test('échauffement : ~50 % puis ~75 % du poids de travail, arrondis', () => {
  assert.deepEqual(L.warmupSets(80, 2.5).map(s => s.w), [40, 60]);
  assert.deepEqual(L.warmupSets(40, 2.5).map(s => s.w), [20, 30]);
  assert.deepEqual(L.warmupSets(null, 2.5), []);
});
