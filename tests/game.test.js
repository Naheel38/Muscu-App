// Tests des trophées / niveaux / séries et de la nutrition — node --test tests/
const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('../js/data.js');
const G = require('../js/game.js');
const N = require('../js/nutrition.js');
const FOODS = require('../js/foods.js');

let seq = 0;
function addWorkout(state, templateId, date, sets, startedHour) {
  const w = {
    id: 'w' + (++seq), date, templateId, templateName: templateId, knee: null, notes: '',
    startedAt: startedHour != null ? new Date(date + 'T' + String(startedHour).padStart(2, '0') + ':00:00').getTime() : undefined,
    finishedAt: Date.parse(date) + seq,
    entries: Object.keys(sets).map(exId => ({ exId, exName: exId, sets: sets[exId].map(s => ({ w: s[0], r: s[1] })) }))
  };
  state.history.push(w);
  return w;
}
const fresh = () => D.createDefaultState();

test('semaines : clé = lundi, décalage', () => {
  assert.equal(G.weekKey('2026-12-03'), '2026-11-30'); // jeudi
  assert.equal(G.weekKey('2026-11-30'), '2026-11-30'); // lundi
  assert.equal(G.weekKey('2026-12-06'), '2026-11-30'); // dimanche
  assert.equal(G.addWeeks('2026-11-30', -1), '2026-11-23');
});

test('niveaux : paliers croissants et rangs', () => {
  assert.equal(G.levelFromXp(0).level, 1);
  assert.equal(G.levelFromXp(149).level, 1);
  assert.equal(G.levelFromXp(150).level, 2);
  assert.equal(G.levelFromXp(150).need, 200);
  assert.equal(G.levelFromXp(150 + 200).level, 3);
  assert.equal(G.levelFromXp(150 + 200).rank, 'Habitué');
  assert.equal(G.rankFor(10), 'Costaud');
});

test('série de semaines : la semaine en cours ne casse pas la série', () => {
  const st = fresh();
  // 3 séances par semaine pendant 2 semaines complètes avant la semaine du 2026-12-03
  ['2026-11-16', '2026-11-18', '2026-11-20', '2026-11-23', '2026-11-25', '2026-11-27'].forEach(d => addWorkout(st, 'upper', d, { 'delt-fly': [[20, 8]] }));
  let s = G.computeStats(st, '2026-12-03');
  assert.equal(s.streak, 2);
  assert.equal(s.thisWeekSessions, 0);
  // une semaine ratée : la série retombe à 0 la semaine d'après
  s = G.computeStats(st, '2026-12-08');
  assert.equal(s.streak, 0);
  assert.equal(s.bestStreak, 2);
  // objectif atteint cette semaine : compte tout de suite
  ['2026-11-30', '2026-12-01', '2026-12-02'].forEach(d => addWorkout(st, 'lower', d, { 'adducteurs': [[70, 8]] }));
  s = G.computeStats(st, '2026-12-03');
  assert.equal(s.streak, 3);
});

test('records : comptés une fois par exo et par séance, point de départ inclus', () => {
  const st = fresh(); // pec-press départ 40 × 8
  addWorkout(st, 'upper', '2026-11-02', { 'pec-press': [[40, 8], [35, 9]] });   // égalise : pas de record
  addWorkout(st, 'upper', '2026-11-09', { 'pec-press': [[40, 9], [37.5, 8]] }); // 40 × 9 : record
  addWorkout(st, 'upper', '2026-11-16', { 'pec-press': [[42.5, 6], [42.5, 7]] }); // 2 séries meilleures -> 1 record
  const s = G.computeStats(st, '2026-11-20');
  assert.equal(s.prs, 2);
  assert.equal(s.maxWeight, 42.5);
});

test('trophées : volume, horaires, retour après pause', () => {
  const st = fresh();
  addWorkout(st, 'lower', '2026-10-01', { 'squat-smith': [[100, 8], [100, 8]] }, 7);  // 1 600 kg, avant 8 h
  addWorkout(st, 'lower', '2026-10-20', { 'squat-smith': [[100, 8]] }, 22);          // 19 jours après, après 21 h
  const sum = G.summary(st, '2026-10-21');
  const t = Object.fromEntries(sum.trophies.map(x => [x.id, x]));
  assert.ok(t.s1.unlocked);
  assert.ok(t.v1.unlocked);           // > 1 tonne
  assert.ok(!t.v10.unlocked);
  assert.ok(t.club100.unlocked);
  assert.ok(t.early.unlocked);
  assert.ok(t.late.unlocked);
  assert.ok(t.comeback.unlocked);
  assert.ok(sum.xp > 0);
  assert.equal(sum.level.level >= 1, true);
});

test('défi de la semaine : déterministe et mesuré sur la semaine', () => {
  const st = fresh();
  const s = G.computeStats(st, '2026-12-03');
  const a = G.challengeFor(st, s, '2026-11-30');
  const b = G.challengeFor(st, s, '2026-11-30');
  assert.deepEqual(a, b);
  const ids = new Set();
  for (let i = 0; i < 7; i++) ids.add(G.challengeFor(st, s, G.addWeeks('2026-11-30', i)).id);
  assert.ok(ids.size >= 5); // ça tourne
  assert.equal(a.done, false);
});

test('corps : pesées et photos comptent pour les trophées', () => {
  const st = fresh();
  st.body.weights.push({ date: '2026-11-02', kg: 80 }, { date: '2026-11-09', kg: 79.5 }, { date: '2026-11-16', kg: 79 }, { date: '2026-11-23', kg: 78.6 });
  st.body.photos.push({ id: 'p1', date: '2026-11-02', kind: 'progress' }, { id: 'i1', date: '2026-11-02', kind: 'inspi' });
  const s = G.computeStats(st, '2026-11-24');
  assert.equal(s.weighStreak, 4);
  assert.equal(s.photoCount, 1);
  assert.equal(s.inspiCount, 1);
  assert.equal(s.bodyweight, 78.6);
});

test('nutrition : objectifs Mifflin-St Jeor', () => {
  const t = N.computeTargets({ sex: 'h', age: 25, height: 180, activity: 1.55, goal: 'maintien' }, 80);
  // BMR = 800 + 1125 - 125 + 5 = 1805 ; × 1,55 = 2797,75 -> 2800
  assert.equal(t.bmr, 1805);
  assert.equal(t.kcal, 2800);
  assert.equal(t.prot, 160);
  assert.equal(t.fat, 72);
  assert.equal(t.carbs, Math.round((2800 - 640 - 648) / 4));
  const seche = N.computeTargets({ sex: 'h', age: 25, height: 180, activity: 1.55, goal: 'seche' }, 80);
  assert.ok(seche.kcal < t.kcal);
  assert.equal(N.computeTargets({ age: 25 }, 80), null);
});

test('nutrition : objectifs manuels prioritaires, sinon profil + dernière pesée', () => {
  const st = fresh();
  assert.equal(N.targets(st).kcal, null);
  st.settings.profile = { sex: 'h', age: 25, height: 180, activity: 1.55, goal: 'maintien' };
  st.body.weights.push({ date: '2026-11-01', kg: 90 }, { date: '2026-11-20', kg: 80 });
  assert.equal(N.targets(st).kcal, 2800);
  st.settings.nutrition = { mode: 'manual', kcal: 2500, prot: 180 };
  assert.equal(N.targets(st).kcal, 2500);
  assert.equal(N.targets(st).prot, 180);
});

test('nutrition : quantités et totaux', () => {
  const poulet = FOODS.find(f => f.n === 'Blanc de poulet cuit');
  const q = N.forQty(poulet, 200);
  assert.deepEqual(q, { kcal: 300, p: 60, c: 0, f: 6 });
  const tot = N.dayTotals([{ kcal: 300, p: 60, c: 0, f: 6, meal: 'midi' }, { kcal: 130, p: 2.7, c: 28, f: 0.3, meal: 'soir' }]);
  assert.deepEqual(tot, { kcal: 430, p: 62.7, c: 28, f: 6.3 });
  assert.equal(N.mealTotals([{ kcal: 10, meal: 'midi' }, { kcal: 5, meal: 'soir' }], 'midi').kcal, 10);
});

test('nutrition : recherche tolérante (accents, pluriels, ordre)', () => {
  const r = n => N.search(FOODS, n, 5).map(f => f.n);
  assert.equal(r('oeuf')[0], 'Œuf entier');
  assert.ok(r('poulet blanc').includes('Blanc de poulet cuit'));
  assert.ok(r('pates').some(n => /^Pâtes/.test(n)));
  assert.ok(r('couscous').length >= 2);
  assert.ok(r('tajine').length >= 3);
  assert.deepEqual(r('zzzz'), []);
});

test('nutrition : lecture d\'un produit Open Food Facts', () => {
  const f = N.fromOff({ code: '123', product_name: 'Skyr', brands: 'Marque, Autre', serving_quantity: '150',
    nutriments: { 'energy-kcal_100g': 63, proteins_100g: 11, carbohydrates_100g: 4.1, fat_100g: 0.2 } });
  assert.equal(f.n, 'Skyr');
  assert.equal(f.b, 'Marque');
  assert.equal(f.kcal, 63);
  assert.equal(f.g, 150);
  // énergie seulement en kJ
  assert.equal(N.fromOff({ product_name: 'X', nutriments: { energy_100g: 418.4 } }).kcal, 100);
  assert.equal(N.fromOff({ product_name: 'Sans valeurs', nutriments: {} }), null);
  assert.ok(N.isBarcode('3017620422003'));
  assert.ok(!N.isBarcode('skyr'));
});

test('base d\'aliments : identifiants uniques et valeurs cohérentes', () => {
  const ids = new Set(FOODS.map(f => f.id));
  assert.equal(ids.size, FOODS.length);
  assert.ok(FOODS.length > 250);
  FOODS.forEach(f => {
    assert.ok(f.kcal >= 0 && f.p >= 0 && f.c >= 0 && f.f >= 0 && f.g > 0, f.n);
    assert.ok(f.p + f.c + f.f <= 101, f.n);
  });
});

test('ancienne sauvegarde : les nouvelles rubriques sont ajoutées', () => {
  const s = fresh();
  const old = JSON.parse(JSON.stringify({ exercises: s.exercises, sessions: s.sessions, history: [], settings: { restSeconds: 90 } }));
  const n = D.normalizeState(old);
  assert.deepEqual(n.body, { weights: [], steps: {}, photos: [] });
  assert.equal(n.settings.weeklyGoal, 3);
  assert.equal(n.settings.restSeconds, 90);
  assert.equal(n.settings.profile.activity, 1.55);
  assert.ok(Array.isArray(n.food.favorites));
});
