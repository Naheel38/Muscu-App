// Test bout-en-bout dans Chromium (viewport iPhone).
// Usage : python3 -m http.server 8123 &  puis  node tests/e2e.js [dossier-captures]
const { chromium, devices } = require('playwright');
const assert = require('node:assert/strict');
const path = require('node:path');

const URL = process.env.URL || 'http://localhost:8123/';
const SHOTS = process.argv[2] || null;
const norm = t => (t || '').replace(/\u00a0/g, ' ');

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ ...devices['iPhone 13'] });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('dialog', d => d.accept());
  const shot = async name => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: false }); };
  const step = (msg) => console.log('✔ ' + msg);
  // Navigation : onglet principal puis sous-onglet éventuel
  const nav = async (pg, tab, sub) => {
    await pg.click(`#tabbar button[data-tab="${tab}"]`);
    if (sub) await pg.click(`[data-action="sub"][data-sub="${sub}"]`);
  };
  // Ferme la fenêtre de trophée débloqué si elle apparaît
  const dismiss = async () => {
    await page.waitForTimeout(700);
    if (await page.isVisible('.celebrate')) { await page.click('.celebrate [data-action="close-sheet"]'); return true; }
    return false;
  };
  const card = name => page.locator('.ex-card', { has: page.locator('.ex-name', { hasText: new RegExp('^' + name + '$') }) });

  await page.goto(URL);
  await page.waitForSelector('.hero');
  assert.match(norm(await page.textContent('.hero .name')), /Upper/);
  assert.match(norm(await page.textContent('.hero')), /Aucune séance enregistrée/);
  await shot('01-accueil');
  step('Accueil : propose Upper');

  // --- Séance Upper ---
  await page.click('button[data-action="start"][data-tpl="upper"]');
  const pec = card('Pec press');
  assert.equal(norm(await pec.locator('.last').textContent()), 'Point de départ : S1 40 kg × 8 · S2 35 kg × ?');
  assert.equal(norm(await pec.locator('.today').textContent()), "Aujourd'hui : S1 40 kg (vise 9) · S2 35 kg (vise 8)");
  assert.equal(await pec.locator('.in-w').first().inputValue(), '40');
  assert.match(norm(await pec.locator('.warmup').textContent()), /20 kg × 8.*30 kg × 4/);
  step("Pec press : point de départ, objectif, poids pré-rempli, échauffement 50/75 %");
  assert.equal(await page.locator('.warmup').count(), 1);
  step('Échauffement uniquement avant le 1er gros exo');

  // Superset avant-bras avec Pec press
  await page.selectOption('select[data-ss]', 'pec-press');
  await page.waitForSelector('.superset-group');
  const group = page.locator('.superset-group');
  assert.equal(await group.locator('.ex-name').count(), 2);
  assert.equal(norm(await group.locator('.ex-name').nth(0).textContent()), 'Pec press');
  assert.equal(norm(await group.locator('.ex-name').nth(1).textContent()), 'Avant-bras');
  step('Superset : avant-bras collé sous Pec press');

  // S1 Pec press : 10 reps -> pas de minuteur (superset pas fini)
  await pec.locator('.in-r').nth(0).fill('10');
  await pec.locator('.btn-check').nth(0).click();
  assert.equal(await page.isVisible('#timer'), false);
  step('Minuteur pas lancé tant que la série du superset manque');
  const fa = card('Avant-bras');
  await fa.locator('.in-r').nth(0).fill('9');
  await fa.locator('.btn-check').nth(0).click();
  assert.equal(await page.isVisible('#timer'), true);
  assert.match(norm(await page.textContent('#timer-time')), /^[12]:\d\d$/);
  step('Minuteur lancé après les deux exos du superset');
  // Record battu (40×10 > 40×8 du départ)
  assert.equal(await card('Pec press').locator('.badge.gold').count(), 1);
  step('Badge record sur la série qui bat le record');
  await shot('02-seance');

  // S2 avec poids corrigé
  await card('Pec press').locator('.in-w').nth(1).fill('37,5');
  await card('Pec press').locator('.in-r').nth(1).fill('7');
  await card('Pec press').locator('.btn-check').nth(1).click();
  await card('Avant-bras').locator('.in-r').nth(1).fill('8');
  await card('Avant-bras').locator('.btn-check').nth(1).click();
  // Tirage : 5 reps en S1 (doit baisser la prochaine fois)
  await card('Tirage vertical').locator('.in-r').nth(0).fill('5');
  await card('Tirage vertical').locator('.btn-check').nth(0).click();
  await card('Tirage vertical').locator('.in-r').nth(1).fill('8');
  await card('Tirage vertical').locator('.btn-check').nth(1).click();

  // Sauvegarde continue : on recharge
  await page.reload();
  await page.waitForSelector('.ex-card');
  assert.equal(await card('Pec press').locator('.set-row.done').count(), 2);
  assert.equal(await card('Pec press').locator('.in-w').nth(1).inputValue(), '37,5');
  assert.equal(await page.isVisible('#timer'), true);
  step('Séance retrouvée après fermeture (séries, poids, minuteur)');

  await page.fill('textarea[data-field="session-notes"]', 'Bonnes sensations');
  await page.click('button[data-action="finish"]');
  await page.waitForSelector('text=Séance terminée');
  const recapText = norm(await page.textContent('#view'));
  assert.match(recapText, /Volume total/);
  assert.match(recapText, /1re fois/);
  assert.match(recapText, /Pec press/);
  assert.match(recapText, /40 kg × 10/);
  assert.equal(await dismiss(), true);
  await shot('03-recap');
  step('Récap : volume, records battus + trophée débloqué');
  await page.click('button[data-action="close-recap"]');
  assert.match(norm(await page.textContent('.hero .name')), /Lower/);
  assert.match(norm(await page.textContent('.hero')), /Upper.*aujourd'hui/);
  step('Rotation : propose Lower ensuite, « dernière séance aujourd\'hui »');

  // --- Pecs/Dos : historique partagé ---
  await page.click('button[data-action="start"][data-tpl="pecs-dos"]');
  assert.match(norm(await card('Pec press').locator('.last').textContent()), /^Dernière fois \(\d+ \S+\) : S1 40 kg × 10 · S2 37,5 kg × 7$/);
  assert.equal(norm(await card('Pec press').locator('.today').textContent()), "Aujourd'hui : S1 42,5 kg ↑ · S2 37,5 kg (vise 8)");
  assert.equal(norm(await card('Tirage vertical').locator('.today').textContent()), "Aujourd'hui : S1 77,5 kg ↓ (vise 6+) · S2 72,5 kg (vise 9)");
  assert.equal(norm(await card('Avant-bras').locator('.today').textContent()), "Aujourd'hui : S1 30 kg (vise 10) · S2 27,5 kg (vise 9)");
  step('Pecs/Dos : rappel venu de la séance Upper (exos partagés), ↑ / ↓ corrects');

  // Remplacement ponctuel
  await card('Pec fly').locator('[data-action="ex-menu"]').click();
  await page.click('[data-action="replace-open"]');
  await page.fill('#f-repname', 'Écarté poulie');
  await page.click('[data-action="do-replace-new"]');
  const rep = card('Écarté poulie');
  assert.match(norm(await rep.textContent()), /Remplace Pec fly/);
  assert.match(norm(await rep.textContent()), /Nouvel exo/);
  await rep.locator('.in-w').nth(0).fill('20');
  assert.equal(await rep.locator('.in-w').nth(1).inputValue(), '17,5');
  step('Remplacement : nouvel exo, S1 demandée, S2 proposée à −10 % (20 → 17,5)');
  await rep.locator('.in-r').nth(0).fill('8');
  await rep.locator('.btn-check').nth(0).click();
  await shot('04-remplacement');
  await page.click('button[data-action="finish"]');
  await page.waitForSelector('text=Séance terminée');
  await dismiss();
  await page.click('button[data-action="close-recap"]');
  const st = await page.evaluate(() => window.__muscu.getState());
  assert.equal(st.history.length, 2);
  const lastEntry = st.history[1].entries.find(e => e.replacedFrom === 'pec-fly');
  assert.ok(lastEntry && lastEntry.exId !== 'pec-fly');
  assert.ok(!st.history.some(w => w.entries.some(e => e.exId === 'pec-fly')));
  step("Historique du Pec fly intact après le remplacement");

  // --- Lower avec genou à 5 ---
  await page.click('button[data-action="start"][data-tpl="lower"]');
  await page.click('.knee-grid button[data-v="5"]');
  assert.match(norm(await page.textContent('.session-head')), /amplitude sans douleur, tempo contrôlé/);
  assert.match(norm(await card('Squat Smith').textContent()), /Genou ≥ 4/);
  assert.equal(await card('Adducteurs').locator('.notice.bad').count(), 0);
  assert.match(norm(await card('Squat Smith').locator('.warmup').textContent()), /40 kg × 8.*60 kg × 4/);
  await shot('05-lower-genou');
  step('Lower : genou 5 → rappel affiché sur Squat / Leg ext. / Leg curl, pas sur Adducteurs');
  await page.click('button[data-action="abandon"]');

  // --- Programme : ajout d'un exo ---
  await nav(page, 'plus', 'programme');
  await page.click('[data-action="tex-add"][data-t="0"]');
  await page.fill('#f-newname', 'Dips');
  await page.click('[data-action="tex-add-new"]');
  assert.match(norm(await page.textContent('#view')), /Dips/);
  await page.click('[data-action="tpl-move"][data-t="1"][data-d="-1"]');
  const order = await page.evaluate(() => window.__muscu.getState().sessions.map(s => s.id));
  assert.deepEqual(order.slice(0, 2), ['lower', 'upper']);
  await shot('06-programme');
  step('Programme : ajout d’un exo, réordonnancement des séances');

  // --- Historique & progrès ---
  await nav(page, 'progres', 'historique');
  assert.equal(await page.locator('.list-item').count(), 2);
  await page.locator('.list-item').nth(1).click();
  assert.match(norm(await page.textContent('#sheet')), /Bonnes sensations/);
  await page.click('#sheet [data-action="close-sheet"]');
  step('Historique : liste + détail avec notes');
  await nav(page, 'progres', 'exos');
  await page.selectOption('select[data-field="progress-ex"]', 'pec-press');
  assert.match(norm(await page.textContent('#view')), /40 × 10/);
  step('Progrès : record par exo');

  // --- Trophées ---
  await nav(page, 'progres', 'trophees');
  assert.match(norm(await page.textContent('.level-card')), /XP au total/);
  assert.ok(await page.locator('.tro.on').count() >= 2); // 1re séance + 1er record
  assert.match(norm(await page.textContent('.challenge')), /Défi de la semaine/);
  await shot('07-trophees');
  step('Trophées : niveau, défi de la semaine, trophées débloqués');

  // --- Corps : pesée, pas, photos ---
  await nav(page, 'corps');
  await page.fill('.in-weigh', '80,4');
  await page.click('[data-action="weigh-save"]');
  await dismiss(); // « Sur la balance »
  assert.equal((await page.evaluate(() => window.__muscu.getState().body.weights))[0].kg, 80.4);
  await page.fill('.in-steps', '8 421');
  await page.click('[data-action="steps-save"]');
  assert.equal(Object.values(await page.evaluate(() => window.__muscu.getState().body.steps))[0], 8421);
  step('Corps : pesée 80,4 kg et 8 421 pas enregistrés');
  const png = path.join(require('node:os').tmpdir(), 'muscu-test.png');
  require('node:fs').writeFileSync(png, Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAMAAAAECAIAAADETxJQAAAAGElEQVR4nGP8z8DAwMDAxMDAwMDAwAAAHgQCAUWlpwsAAAAASUVORK5CYII=', 'base64'));
  await page.setInputFiles('#photo-file', png);
  await page.waitForSelector('.photo-grid .ph img[src]');
  await dismiss(); // « Point de départ »
  await page.setInputFiles('#photo-file', png);
  await page.waitForFunction(() => window.__muscu.getState().body.photos.length === 2);
  await page.waitForSelector('[data-action="cmp-open"]');
  await page.click('[data-action="cmp-open"]');
  await page.waitForSelector('#cmp img.before[src]');
  await page.fill('#cmp-range', '30');
  await page.dispatchEvent('#cmp-range', 'input');
  assert.match(await page.getAttribute('#cmp-before', 'style'), /inset\(0(px)? 70%/);
  await page.click('#sheet [data-action="close-sheet"]');
  step('Photos de suivi : ajout, avant/après avec curseur');
  await page.setInputFiles('#inspi-file', png);
  await page.waitForFunction(() => window.__muscu.getState().body.photos.some(p => p.kind === 'inspi'));
  await dismiss();
  await nav(page, 'seance');
  await page.waitForSelector('.hero.has-photo .hero-photo img[src]');
  step('Mur de motivation : la photo s’affiche sur l’accueil');

  // --- Nutrition ---
  await page.route('https://world.openfoodfacts.org/**', route => {
    const u = route.request().url();
    const product = { code: '3017620422003', product_name: 'Skyr test', brands: 'Marque', serving_quantity: 150,
      nutriments: { 'energy-kcal_100g': 60, proteins_100g: 10, carbohydrates_100g: 4, fat_100g: 0.2 } };
    const body = u.includes('/product/') ? { status: 1, product } : { products: [product] };
    route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
  });
  await nav(page, 'nutrition');
  await page.click('[data-action="food-targets"]');
  await page.fill('[data-tg="age"]', '25');
  await page.fill('[data-tg="height"]', '180');
  assert.match(norm(await page.textContent('#tg-result')), /\d{4}\s*kcal/);
  await page.click('[data-action="tg-ok"]');
  await page.click('[data-action="food-add"][data-meal="midi"]');
  await page.fill('#food-q', 'blanc poulet');
  await page.click('.res-main:has-text("Blanc de poulet cuit")');
  await page.fill('#qty-g', '200');
  assert.match(norm(await page.textContent('#qty-preview')), /300\s*kcal/);
  await page.click('[data-action="qty-ok"]');
  await dismiss();
  assert.match(norm(await page.textContent('.food-sum')), /300/);
  step('Nutrition : objectifs calculés, 200 g de poulet = 300 kcal');
  await page.click('[data-action="food-add"][data-meal="snack"]');
  await page.fill('#food-q', 'skyr marque');
  await page.click('[data-action="food-online"]');
  await page.waitForSelector('.res-main:has-text("Skyr test")');
  await page.click('.res-main:has-text("Skyr test")');
  assert.equal(await page.inputValue('#qty-g'), '150');
  await page.click('[data-action="qty-ok"]');
  await page.click('[data-action="food-add"][data-meal="snack"]');
  await page.click('[data-action="scan-open"]');
  await page.fill('#scan-manual', '3017620422003');
  await page.click('[data-action="scan-manual-go"]');
  await page.waitForSelector('#qty-g');
  await page.click('[data-action="qty-ok"]');
  const day = await page.evaluate(() => { const s = window.__muscu.getState(); return Object.values(s.food.log)[0]; });
  assert.equal(day.length, 3);
  assert.equal(day.reduce((a, b) => a + b.kcal, 0), 300 + 90 + 90);
  await shot('08-nutrition');
  step('Nutrition : recherche Open Food Facts + code-barres (réponses simulées)');

  // --- Export ---
  await nav(page, 'plus', 'reglages');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-action="export-photos"]')]);
  assert.match(dl.suggestedFilename(), /^muscu-sauvegarde-\d{4}-\d{2}-\d{2}-photos\.json$/);
  const fs = require('node:fs');
  const tmp = path.join(require('node:os').tmpdir(), 'muscu-export.json');
  await dl.saveAs(tmp);
  const exported = JSON.parse(fs.readFileSync(tmp, 'utf8'));
  assert.equal(exported.history.length, 2);
  assert.equal(exported.photosData.length, 3);
  // Import dans un contexte vierge
  const ctx2 = await browser.newContext({ ...devices['iPhone 13'] });
  const p2 = await ctx2.newPage();
  p2.on('dialog', d => d.accept());
  await p2.goto(URL);
  await nav(p2, 'plus', 'reglages');
  await p2.setInputFiles('#import-file', tmp);
  await p2.waitForFunction(() => window.__muscu.getState().history.length === 2);
  await nav(p2, 'corps');
  await p2.waitForSelector('.photo-grid .ph img[src]');
  await ctx2.close();
  step('Export JSON avec photos puis import sur un « autre téléphone »');

  // --- Hors connexion ---
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.evaluate(() => navigator.serviceWorker.ready);
  await ctx.setOffline(true);
  await page.reload();
  await page.waitForSelector('#tabbar');
  await page.click('#tabbar button[data-tab="seance"]');
  await page.waitForSelector('.hero');
  step('Fonctionne hors connexion (service worker)');
  await ctx.setOffline(false);

  assert.deepEqual(errors, []);
  step('Aucune erreur JavaScript');
  await browser.close();
  console.log('\nTous les tests bout-en-bout passent.');
})().catch(async e => { console.error('✘', e); process.exit(1); });
