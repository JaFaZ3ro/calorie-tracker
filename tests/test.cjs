// Runs the real app in a phone-sized browser, at the same /calorie-tracker/ address path GitHub Pages uses.
// Run with: node tests/test.cjs   (add a folder name to also save screenshots there)
// Each part has its own server and its own empty phone, so parts run side by side and cannot affect each other.
const { chromium, devices } = require('playwright');
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');
const { execSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const SHOTS = process.argv[2];
const ONLY = process.argv[3]?.split(','); // names of parts, to run just those: node tests/test.cjs /tmp/shots savedMeals,menus
const WAIT = 5000;
const TABS = { Today: 'today', 'Add Food': 'add', 'Saved Meals': 'meals', History: 'history', Settings: 'settings' };
const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', webmanifest: 'application/manifest+json', png: 'image/png', woff2: 'font/woff2', json: 'application/json', wasm: 'application/wasm' };

const day = (back) => { const d = new Date(); d.setDate(d.getDate() - back); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const food = (id, name, calories, protein, carbs, fat, price, back = 0) => ({ id, name, calories, protein, carbs, fat, price, date: day(back), createdAt: 1000 + Number(id), updatedAt: 1000 });
const SAMPLE = {
  app: 'calorie-tracker', format: 1, targets: { calories: 2000, protein: 120, carbs: 220, fat: 70, updatedAt: 1000 },
  entries: [food('1', 'Porridge with banana', 380, 12, 65, 8, 1.2), food('2', 'Chicken wrap', 540, 38, 52, 18.5, 9.5),
    food('3', 'Pizza', 1400, 50, 160, 55, null, 1), food('4', 'Ice cream', 900, null, 90, 40, null, 1), food('5', 'Pasta', 1650, 60, 210, 45, null, 40)],
};

async function check(name, fn) {
  try { await fn(); console.log('ok   ' + name); }
  catch (e) { process.exitCode = 1; console.log('FAIL ' + name + '\n' + e.stack); throw new Error('stopped'); }
}

// Runs one part. Its checks build on each other, so it stops at its first failure.
async function part(browser, run, device = 'Pixel 5') {
  if (ONLY && !ONLY.includes(run.name)) return;
  const allowed = [];
  const t = { allow: (what) => allowed.push(what), removed: {}, edit: (_file, body) => body }; // edit lets a test pretend a new version was published
  const missing = [];
  const errors = [];
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    const file = path.normalize(url.pathname.replace(/^\/calorie-tracker\//, '')).replace(/^\.?\/?$/, 'index.html');
    const full = path.join(ROOT, file);
    if (!url.pathname.startsWith('/calorie-tracker/') || !(fs.existsSync(full) || t.removed[file])) { missing.push(req.url); return res.writeHead(404).end(); }
    res.writeHead(200, { 'content-type': TYPES[file.split('.').pop()] ?? 'text/plain', 'cache-control': 'max-age=600' });
    res.end(t.removed[file] ?? t.edit(file, fs.readFileSync(full)));
  });
  await new Promise((r) => server.listen(0, r));
  const { defaultBrowserType, ...phone } = devices[device];
  const context = await browser.newContext({ ...phone, locale: 'en-US', acceptDownloads: true });
  context.setDefaultTimeout(WAIT);
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && !allowed.some((a) => a.test(m.text())) && errors.push(m.text()));
  const h1 = (text) => page.locator('h1', { hasText: text }).waitFor();
  Object.assign(t, {
    server, context, page, h1, url: `http://localhost:${server.address().port}/calorie-tracker/`,
    shot: async (name) => { if (SHOTS) { await page.waitForTimeout(500); await page.screenshot({ path: path.join(SHOTS, name + '.png') }); } },
    tab: async (name, title = name) => { await page.locator(`.tabs [data-tab=${TABS[name]}]`).click(); await h1(title); },
    has: (text) => page.locator('main').getByText(text).first().waitFor(),
    toast: (text) => page.locator('#toast', { hasText: text }).waitFor(),
    // Opens Details on every food of the day, where the numbers are.
    details: async () => { await page.locator('.peek').first().waitFor(); const all = page.locator('.peek'); for (let i = 0; i < await all.count(); i++) if (await all.nth(i).getAttribute('aria-expanded') === 'false') await all.nth(i).click(); },
    noSideways: async () => assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'page scrolls sideways'),
    imp: (data) => page.locator('input[type=file]').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(typeof data === 'string' ? data : JSON.stringify(data)) }),
    // Opens the boxes for typing numbers, if they are tucked away. Version 1 had no such row.
    byHand: async () => { if (await page.locator('.manual:not([open]) summary').count()) await page.locator('.manual summary').click(); },
    noCuts: async (where) => { const list = await page.evaluate(() => {
      const cut = [...document.querySelectorAll('main *, .tabs *')].filter((el) => el.clientWidth > 1 && getComputedStyle(el).overflowX !== 'visible' && el.scrollWidth > el.clientWidth + 1).map((el) => el.textContent || el.name);
      for (const el of document.querySelectorAll('main h1, main span, main b, main p, main button, main a, .tabs a')) {
        const b = el.getBoundingClientRect();
        if (b.width > 1 && (b.left < -1 || b.right > innerWidth + 1 || el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).display !== 'inline')) cut.push(el.textContent);
      }
      return cut;
    }); assert.deepEqual(list, [], `${where}: ${list.join(' | ')}`); },
    addFood: async (item) => {
      await t.tab('Add Food'); await t.byHand();
      for (const [k, v] of Object.entries(item)) await page.locator(`main [name=${k}]`).fill(String(v));
      await page.locator('main [type=submit]').click();
      await t.toast(`Added ${item.name}`);
    },
    seed: async () => { await page.goto(t.url + '#settings'); await h1('Settings'); await t.imp(SAMPLE); await t.toast('Import done: 5 added, 0 updated.'); },
  });
  try {
    await run(t);
    await check('no errors or missing files in this part', () => { assert.deepEqual(errors, []); assert.deepEqual(missing, []); });
  } catch (e) {
    if (e.message !== 'stopped') { process.exitCode = 1; console.log('FAIL outside a check\n' + e.stack); }
  } finally { await context.close(); server.close(); server.closeAllConnections(); }
}

async function files() {
  await check('version was raised if app files changed', async () => {
    const git = (c) => execSync(`git ${c}`, { cwd: ROOT, stdio: ['ignore', 'pipe', 'ignore'] }).toString();
    let old;
    try { old = git('show origin/main:sw.js'); } catch { return; } // nothing published yet
    const v = (s) => Number(s.match(/VERSION = (\d+)/)[1]);
    if (git('diff origin/main --name-only -- index.html css js lib data fonts icons manifest.webmanifest sw.js').trim()) {
      assert(v(fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8')) > v(old), 'raise VERSION in sw.js');
    }
  });

  await check('every app file is in the offline list', async () => {
    const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
    for (const dir of ['css', 'js', 'data', 'icons', 'fonts', 'lib/zxing', 'lib/zxing/reader']) for (const f of fs.readdirSync(path.join(ROOT, dir))) {
      if (!f.endsWith('.txt') && f !== 'reader') assert(sw.includes(`'${dir}/${f}'`), `${dir}/${f} missing from sw.js`);
    }
  });
}

async function logging(t) {
  const { page, url, h1, shot, tab, has, toast, noSideways, addFood } = t;
  await check('opens empty and asks for targets', async () => { await page.goto(url); await has('Nothing logged yet today'); await shot('1-empty'); });

  await check('saves targets', async () => {
    await tab('Settings'); await h1('Settings');
    for (const [k, v] of Object.entries({ protein: 120, carbs: 200, fat: 80 })) { assert.match(await page.locator('.worked').innerText(), /^– calories/); await page.locator(`[name=${k}]`).fill(String(v)); }
    await has('2,000 calories a day'); assert.equal(await page.locator('[name=calories]').count(), 0); // 120 and 200 at 4, 80 at 9
    await page.getByText('Save targets', { exact: true }).click(); await toast('Targets saved');
    await shot('2-settings'); await noSideways();
    await page.locator('[name=fat]').fill(''); await page.getByText('Save targets', { exact: true }).click(); await has('Enter fat too');
    await has('Your target stays at 2,000 until you save');
  });

  await check('adds foods and totals them', async () => {
    await addFood({ name: 'Porridge with banana', calories: 380, protein: 12, carbs: 65, fat: 8 });
    await addFood({ name: 'Chicken wrap', calories: 540, protein: 38, carbs: 52, fat: '18,5' });
    await addFood({ name: 'Apple', calories: 95 });
    await h1('Today');
    await has('1,015 of 2,000 eaten'); await has('26.5'); await has('at least 120 g'); await has('at most 80 g'); await has('70 g to go'); await has('53.5 g left');
    const filled = async (at, what) => { const all = await at.boundingBox(); const fill = await at.locator(what).boundingBox();
      assert(Math.abs(fill.y - all.y) < 1 && Math.abs(fill.height - all.height) < 1, 'the filled part sits outside its bar, so nothing shows'); return Math.round(fill.width / all.width * 100); };
    t.filled = filled; await page.waitForTimeout(400); assert.equal(await filled(page.locator('.head .daybar'), '.eaten'), 51); // 1,015 of 2,000
    assert.equal(await page.locator('.head .over').count(), 0);
    await page.waitForTimeout(500); await noSideways(); await shot('3-today');
  });

  await check('rejects bad input and keeps what was typed', async () => {
    await tab('Add Food'); await h1('Add Food'); await t.byHand();
    await page.locator('[type=submit]').click(); await has('Enter a name');
    await page.locator('[name=name]').fill('Soup'); await page.locator('[type=submit]').click(); await has('enter its calories here');
    await page.locator('[name=calories]').fill('100'); await page.locator('[name=protein]').fill('lots');
    await page.locator('[type=submit]').click(); await has('Enter protein as a number');
    assert.equal(await page.locator('[name=name]').inputValue(), 'Soup');
    await noSideways(); await shot('4-add-error');
  });

  await check('fills in a food eaten before', async () => {
    await tab('Today'); await tab('Add Food'); await h1('Add Food'); await shot('5-add');
    await page.locator('[name=name]').fill('chick'); await page.getByRole('button', { name: 'Chicken wrap' }).click();
    assert.equal(await page.locator('[name=calories]').inputValue(), '540');
  });

  await check('edits a food', async () => {
    await tab('Today'); await page.locator('.list').getByText('Apple').click(); await h1('Edit Food');
    await page.locator('[name=calories]').fill('100'); await shot('6-edit');
    await page.getByText('Save changes').click(); await has('1,020 of 2,000');
  });

  await check('deletes a food, and undo brings it back', async () => {
    const del = async () => { await page.locator('.list').getByText('Apple').click(); await page.getByText('Delete food').click(); await has('920 of 2,000'); };
    await del(); await page.getByText('Undo').click(); await has('1,020 of 2,000');
    await del();
  });

  await check('food text is never treated as code', async () => {
    await addFood({ name: '<img src=x onerror=alert(1)>', calories: 0 });
    assert.equal(await page.locator('main img').count(), 0);
    await page.locator('.list').getByText('<img').click(); await page.getByText('Delete food').click(); await toast('Deleted');
  });

  await check('history lists past days and opens them', async () => {
    await addFood({ name: 'Pizza', calories: 1400, protein: 50, carbs: 160, fat: 55, date: day(1) });
    await h1('Yesterday');
    await addFood({ name: 'Ice cream', calories: 900, carbs: 90, fat: 40, date: day(1) });
    await has('2,300'); await has('calories eaten'); assert.equal(await page.locator('.head .daybar').count(), 0); await shot('7-ended');
    await addFood({ name: 'Pasta', calories: 1650, protein: 60, carbs: 210, fat: 45, date: day(40) });
    await tab('History'); await h1('History'); await has('Yesterday'); await has('2,300'); await has('Each bar fills up at 2,000 calories');
    const days = page.locator('.days .daybar'); assert.equal(await days.count(), 2); /* today has marks, so no bar */ assert.equal(await days.locator('.over').count(), 1); assert(Math.abs(await t.filled(days.nth(0), '.over') - 13) <= 1);
    assert(Math.abs(await t.filled(days.nth(1), '.eaten') - 82.5) <= 1); // 1,650 of 2,000
    await noSideways(); await t.noCuts('History'); await shot('8-history');
    await page.locator('.days').getByText('Yesterday').click(); await has('Pizza');
    await page.getByText('Add food to this day').click(); await h1('Add Food');
    assert.equal(await page.locator('[name=date]').inputValue(), day(1));
    await page.goBack(); await h1('Yesterday');
  });
}

// Every way the calorie bar can go missing or mislead.
async function weekAverages(t) {
  const { page, url, h1, tab, has, toast, imp, shot } = t;
  const load = async (eaten, targets = { calories: 2400, protein: 150, carbs: 300, fat: 66 }) => { // eaten: calories for 1, 2, 3 and so on days ago
    await page.evaluate(() => new Promise((ok) => { const r = indexedDB.open('calorie-tracker'); r.onsuccess = () => { const tx = r.result.transaction(['entries', 'settings'], 'readwrite'); tx.objectStore('entries').clear(); tx.objectStore('settings').clear(); tx.oncomplete = () => { r.result.close(); ok(); }; }; }));
    await tab('Settings'); await imp({ app: 'calorie-tracker', format: 10, targets: { ...targets, updatedAt: 1000 }, entries: [food('1', 'Porridge', 920, 40, 110, 20, null), ...eaten.flatMap((n, i) => (n ? [food(String(i + 2), 'Stew', n, 100, 200, 50, null, i + 1)] : []))] }); await toast('Import done');
  };
  const tag = page.locator('.weekly .tag'); const high = () => tag.evaluate((el) => el.classList.contains('high'));
  await page.goto(url + '#settings'); await h1('Settings');
  await check('the 7-day average: the sums', async () => {
    const sums = (days) => page.evaluate(async (d) => (await import('./js/targets.js')).averageWeek(d), days); const d = (n, calories, more) => ({ eaten: n == null ? null : { calories: n, protein: 100, carbs: 200, fat: 50 }, targets: { calories, protein: 150, carbs: 300, fat: 66, ...more } });
    let w = await sums([d(2500, 2400), d(2700, 2600), d(null, 9000), d(2500, 2400), d(2700, 2600)]); assert.deepEqual([w.count, w.eaten.calories, w.target.calories, w.diff, w.high, w.eaten.protein], [4, 2600, 2500, 100, true, 100]); // the day without food counts on neither side
    w = await sums([d(2499, 2400), d(2499, 2400), d(2499, 2400), d(2499, 2400)]); assert.deepEqual([w.diff, w.high, w.low], [99, false, false]);
    for (const [n, low] of [[2101, false], [2100, true]]) { w = await sums([d(n, 2400), d(n, 2400), d(n, 2400), d(n, 2400)]); assert.deepEqual([w.low, w.high], [low, false]); }
    assert.deepEqual(await sums([d(2500, 2400), d(2500, 2400), d(2500, 2400), d(null, 2400)]), { count: 3 }); assert.deepEqual(await sums([d(2500, null), d(1, 0)]), { count: 0 });
    assert.equal((await sums([d(2500, 2400, { fat: null }), d(2500, 2400), d(2500, 2400), d(2500, 2400)])).target.fat, null);
  });
  await check('Today shows the average in red when over, and opens the chart in History', async () => {
    await load([2500, 2700, 2300, 0, 2900, 2200, 2400, 9000]); await tab('Today'); await page.locator('.weekly').waitFor(); // 15,000 over 6 days; the 8th day back is too old
    assert.equal((await page.locator('.weekly').innerText()).replace(/\s+/g, ' '), '7-day average 2,500+100'); assert(await high()); await has('920 of 2,400 eaten'); assert((await page.locator('.weekly').boundingBox()).height >= 44);
    await shot('140-week-today'); await page.locator('.weekly').click(); await h1('History'); await has('Target 2,400'); assert.equal(await page.locator('.weekbars a').count(), 7); assert.equal(await page.locator('.weekbars .past').count(), 3); assert.equal(await page.locator('.weekbars .none').count(), 1); await has('so it doesn’t count'); await t.noSideways(); await t.noCuts('Week chart'); await shot('141-week-history');
    await page.locator('.weekbars a').last().click(); await h1('Yesterday'); assert.equal(await page.locator('.weekly').count(), 0); await page.locator('.back').click(); await h1('History');
  });
  await check('green when close or a little under, amber when far under, and it fits on a small phone', async () => {
    await load([2450, 2450, 2450, 2450]); await tab('Today'); await page.locator('.weekly').waitFor(); assert.equal(await tag.innerText(), '+50'); assert.equal(await tag.getAttribute('class'), 'tag');
    await load([2200, 2200, 2200, 2200]); await tab('Today'); await page.locator('.weekly').waitFor(); assert.equal(await tag.innerText(), '−200'); assert.equal(await tag.getAttribute('class'), 'tag'); await shot('142-week-close');
    await load([2000, 2000, 2000, 2000]); await tab('Today'); await page.locator('.weekly').waitFor(); assert.equal(await tag.innerText(), '−400'); assert.equal(await tag.getAttribute('class'), 'tag low'); await shot('142-week-under');
    await page.setViewportSize({ width: 320, height: 568 }); await t.noSideways(); await t.noCuts('Average small'); const [a, b] = [await page.locator('.leftrow.small > div').boundingBox(), await page.locator('.weekly').boundingBox()]; assert(Math.abs(b.y - a.y) < 12); await shot('143-week-small');
    await tab('History'); await t.noSideways(); await t.noCuts('Week chart small'); { const [a, b] = [await page.locator('.big').boundingBox(), await page.locator('.leftside').boundingBox()]; assert(b.y < a.y + a.height); } await shot('144-week-history-small'); await page.setViewportSize({ width: 393, height: 727 });
  });
  await check('with too few days Today stays as it was, and History says why', async () => {
    await load([2000, 2000, 2000]); await tab('Today'); await has('920 of 2,400 eaten'); assert.equal(await page.locator('.weekly').count(), 0); await tab('History'); await has('3 so far, not counting today'); assert.equal(await page.locator('.weekbars').count(), 0);
  });
}
// Protein and carbs to reach, fat to stay under, no more than 200 calories over.
async function goodDays(t) {
  const { page, url, h1, tab, has, toast, imp, shot } = t;
  const seen = async (name) => { await t.noSideways(); await t.noCuts(name); await shot(name); };
  const goal = { calories: 2820, protein: 180, carbs: 300, fat: 100, updatedAt: 1000 };
  const load = async (rows, more) => { await page.evaluate(() => new Promise((ok) => { const r = indexedDB.open('calorie-tracker'); r.onsuccess = () => { const tx = r.result.transaction(['entries', 'settings'], 'readwrite'); tx.objectStore('entries').clear(); tx.objectStore('settings').clear(); tx.oncomplete = () => { r.result.close(); ok(); }; }; }));
    await tab('Settings'); await imp({ app: 'calorie-tracker', format: 14, targets: goal, marks: day(5), entries: rows.map(([ago, ...n], i) => food(`g${i}`, 'Stew', ...n, null, ago)), ...more }); await toast('Import done'); };
  const week = [[1, 2800, 185, 310, 90], [2, 3020, 180, 300, 100], [3, 3021, 200, 320, 99], [4, 2500, 170, 300, 80], [5, 2600, 190, 310, null], [6, 2000, 100, 200, 60]];
  await page.goto(url + '#settings'); await h1('Settings');
  await check('Today leads with the macros, and counts good days', async () => {
    await load([[0, 1500, 120, 150, 50], ...week]); await tab('Today'); await has('60 g to go'); await has('150 g to go'); await has('50 g left'); await has('1,500 of 2,820 eaten');
    assert.match(await page.locator('.weekly').innerText(), /Good days\s*2 of 4/); /* 5 days ago a food had no fat number, 6 is from before */ assert.equal(await page.locator('.head .big').count(), 0); assert.equal(await page.getByText('Good day', { exact: true }).count(), 0); await seen('160-marks');
    await page.setViewportSize({ width: 320, height: 568 }); await seen('161-marks-small'); await page.setViewportSize({ width: 393, height: 727 });
  });
  await check('reaching a number is a tick, fat and a blowout turn red, and 200 over is still fine', async () => {
    const red = page.locator('.head .tag.high');
    await load([[0, 3020, 180, 420.5, 100]]); await tab('Today'); assert.equal(await page.locator('.marks').getByText('Reached').count(), 2); assert.equal(await page.locator('.marks small').last().innerText(), '0 g left'); await has('3,020 of 2,820 eaten, 200 over'); assert.equal(await red.count(), 0); await seen('162-reached');
    await load([[0, 3021, 179.9, 420.5, 117.5]]); await tab('Today'); await has('0.1 g to go'); assert.deepEqual(await red.allInnerTexts(), ['17.5 g over', '201 over']); await seen('163-over'); await page.setViewportSize({ width: 320, height: 568 }); await seen('164-over-small'); await page.setViewportSize({ width: 393, height: 727 });
  });
  await check('History says how each day went, and days from before keep their bar', async () => {
    await load([[0, 1500, 120, 150, 50], ...week]); await tab('History'); const row = (n) => page.locator('.days li').nth(n); const says = async (n) => (await row(n).locator('.verdict').innerText());
    assert.deepEqual([await says(1), await says(2), await says(3), await says(4), await says(5)], ['Good day', 'Good day', 'Missed: 201 calories over', 'Missed: protein 10 g short', 'Can’t tell: some food has no number for fat']);
    assert.equal(await page.locator('.verdict').count(), 5); assert.equal(await page.locator('.days .daybar').count(), 1); assert.equal(await row(6).locator('.daybar').count(), 1); await has('Good days: 2 of 4'); await seen('165-history'); await row(3).scrollIntoViewIfNeeded(); await seen('166-history-days');
    await row(1).locator('a').click(); await h1('Yesterday'); await has('2,800'); await has('calories eaten'); assert.equal(await page.locator('.head .verdict.good').count(), 1); await seen('167-good-day'); await page.locator('.back').click(); await row(4).locator('a').click(); await page.locator('.head').getByText('Missed: protein 10 g short').waitFor(); await seen('168-missed-day');
    await load([1, 2, 3, 4].map((n) => [n, 3000, 200, 320, 90])); await tab('History'); await has('Good days: 4 of 4'); await has('Your average is 180 calories over your goal'); await seen('169-over-average');
  });
  await check('ideas aim for what is still to eat, and say what is left in the same words', async () => {
    await load([[0, 1500, 120, 150, 50]]); await tab('Today'); await page.getByText('Suggest a meal', { exact: true }).click(); await has(/At least \d+ g protein and \d+ g carbs, at most \d+ g fat/); await seen('170-suggest'); await page.getByText('Show ideas').click(); await h1('Meal Ideas'); await has(/Leaves [\d,]+ calories, with .* (to go|reached) and (room for|fat)/); await seen('171-ideas');
    const over = await page.evaluate(async () => { const S = await import('./js/suggest.js'); const share = { calories: 700, protein: 40, carbs: 70, fat: 25, focus: 'day', marks: true }; const off = (n) => S.whatIsOff({ calories: 700, protein: 40, carbs: 70, fat: 25, ...n }, share); return [off({ carbs: 110 }), off({ fat: 5 }), off({ carbs: 40 }), off({ fat: 40 }), S.distance({ calories: 700, protein: 60, carbs: 90, fat: 10 }, share)]; });
    assert.deepEqual(over, [[], [], ['30 g short on carbs'], ['15 g over on fat'], 0]);
  });
  await check('a plan for the day is a good day', async () => {
    const all = await page.evaluate(async (goal) => { const [P, T] = [await import('./js/plan.js'), await import('./js/targets.js')]; const out = []; for (const t of [goal, { calories: 2300, protein: 150, carbs: 255, fat: 75 }]) for (const count of [3, 4, 5, 6]) out.push(T.judge(P.totalOf(await P.planDay({ targets: { ...t, marks: true }, count })), t).good); return out; }, goal); assert.deepEqual(all, Array(8).fill(true));
  });
  await check('backups carry the first day with marks, and the earliest wins', async () => {
    await load([[0, 1500, 120, 150, 50], ...week]); const [dl] = await Promise.all([page.waitForEvent('download'), page.getByText('Export Backup').click()]); const data = JSON.parse(fs.readFileSync(await dl.path(), 'utf8')); assert.equal(data.marks, day(5));
    for (const marks of [day(2), 'soon', day(-3), undefined]) { await imp({ ...data, marks }); await toast('0 added'); } await tab('History'); assert.equal(await page.locator('.verdict').count(), 5);
    await tab('Settings'); await imp({ ...data, marks: day(6) }); await toast('0 added'); await tab('History'); await page.locator('.days').getByText('Missed: protein 80 g short and carbs 100 g short').waitFor(); assert.equal(await page.locator('.verdict').count(), 6);
  });
}
async function cheatDays(t) {
  const { page, url, h1, tab, has, toast, imp, shot } = t;
  const button = page.locator('main:not(.beside) .cheat'); const box = page.locator('dialog.message'); const on = () => button.getAttribute('aria-pressed');
  const setting = (value) => page.evaluate((v) => new Promise((ok) => { const r = indexedDB.open('calorie-tracker'); r.onsuccess = () => { const tx = r.result.transaction('settings', 'readwrite'); const s = tx.objectStore('settings'); const q = v ? s.put({ key: 'cheat', value: v }) : s.get('cheat'); tx.oncomplete = () => { r.result.close(); ok(q.result?.value); }; }; }), value);
  const row = (n) => Object.fromEntries(Array.from({ length: n }, (_, i) => [day(i + 1), { on: true, updatedAt: 1 }])); // the n days before today
  const pages = async (value) => { await setting(value); await tab('History'); await tab('Today'); };
  const press = async () => { await button.click(); await box.waitFor(); const text = await box.locator('p').innerText(); return text; };
  await t.seed(); await tab('Today');
  await check('a cheat day shows a message and counts nothing, and turning it off brings the food back', async () => {
    await has('920 of 2,000 eaten'); assert.equal(await on(), 'false'); assert((await button.boundingBox()).height >= 44); await shot('150-cheat-off');
    assert.match(await press(), /^Enjoy it!/); await shot('151-cheat-message'); assert.equal(await box.locator('a').count(), 0); await box.getByText('Thanks').click(); await box.waitFor({ state: 'detached' });
    await has('Nothing is counted'); await has('hidden, not deleted'); assert.equal(await on(), 'true'); assert(!/\d{3}|left|over|Protein|calories/.test((await page.locator('.head').innerText()).replace(/.*20\d\d/, ''))); for (const x of ['.head .bar', '.macros', '.dock']) assert.equal(await page.locator('main:not(.beside) ' + x).count(), 0); assert.equal(await page.getByText('Porridge with banana').count(), 0); await shot('152-cheat-on');
    await button.click(); await toast('Cheat day turned off'); await has('920 of 2,000 eaten'); await has('Porridge with banana'); assert.equal(await box.count(), 0);
    assert.match(await press(), /^Good call/); await page.mouse.click(5, 5); await box.waitFor({ state: 'detached' }); // a tap beside it closes it
  });
  await check('the message changes each time, and the fourth day in a row brings the nudge', async () => {
    const said = []; for (let i = 0; i < 6; i++) { await pages({}); said.push(await press()); await box.getByText('Thanks').click(); } assert.equal(new Set(said).size, 6);
    for (const [before, words] of [[2, null], [3, /^Four in a row/], [4, /^Day five/], [5, /^Six days/], [6, /^A full week/], [9, /^A full week/]]) {
      await pages(row(before)); const text = await press();
      if (words) { assert.match(text, words); await box.getByText('Close', { exact: true }).click(); } else { assert(!/Four|One day/.test(text)); await box.getByText('Thanks').click(); }
    }
    const gap = row(6); gap[day(2)].on = false; await pages(gap); await press(); await box.getByText('Thanks').click(); // one normal day starts the count again
    await page.evaluate(() => new Promise((ok) => { const r = indexedDB.open('calorie-tracker'); r.onsuccess = () => { const tx = r.result.transaction('settings', 'readwrite'); tx.objectStore('settings').put({ key: 'cheer', value: 2 }); tx.oncomplete = () => { r.result.close(); ok(); }; }; }));
    await pages(row(1)); assert.match(await press(), /^Permission/); await box.getByText('Thanks').click(); // "One day won't" is only for the first day
    await pages(row(3)); await press(); await shot('153-cheat-nudge'); await box.getByText('Plan tomorrow').click(); await page.waitForFunction((d) => location.hash === `#dayplan/${d}`, day(-1)); await box.waitFor({ state: 'detached' });
  });
  await check('earlier days can be marked, History shows them, and coming days have no button', async () => {
    await pages({}); await page.goto(`${url}#day/${day(1)}`); await h1('Yesterday'); await has('calories eaten'); assert.equal(await page.locator('.head .bar').count(), 0); assert(!/left|over|of 2,000/.test(await page.locator('.head').innerText())); await shot('157-ended'); await button.click(); await toast('Marked as a cheat day'); assert.equal(await box.count(), 0); await has('Nothing is counted'); await has('hidden, not deleted');
    await page.goto(`${url}#day/${day(3)}`); await button.click(); await toast('Marked as a cheat day'); await has('No food or calories to log'); await page.goto(`${url}#day/${day(-1)}`); await h1('Tomorrow'); assert.equal(await button.count(), 0);
    await tab('History'); assert.equal(await page.locator('.cheated').count(), 2); await has('Not counted'); assert.equal(await page.locator('.days li', { hasText: 'Cheat day' }).locator('.daybar, .cal').count(), 0); await t.noCuts('History'); await shot('154-cheat-history');
    await page.setViewportSize({ width: 320, height: 568 }); await t.noSideways(); await t.noCuts('History small'); await tab('Today'); await press(); await t.noSideways(); await shot('155-cheat-small'); await box.getByText('Thanks').click(); await t.noCuts('Today small'); await page.setViewportSize({ width: 393, height: 727 });
  });
  await check('a cheat day stays out of the 7-day average, and its food is kept', async () => {
    await tab('Settings'); await imp({ app: 'calorie-tracker', format: 10, targets: null, entries: [2, 3, 4, 5, 6].map((n) => food(`c${n}`, 'Feast', n === 6 ? 9000 : 3000, 100, 300, 100, null, n)).map((e, i) => ({ ...e, createdAt: 9000 + i })) }); await toast('5 added'); await pages({ [day(6)]: { on: true, updatedAt: 1 } });
    const week = page.locator('.weekly'); await week.waitFor(); const before = await week.innerText(); assert.match(before, /2,860/); /* (4 x 3,000 + 2,300) / 5, without the 9,000 */ await shot('156-cheat-average');
    await tab('History'); await has('was a cheat day, so it doesn’t count'); await shot('158-cheat-week');
    await pages({}); await week.waitFor(); assert.match(await week.innerText(), /3,883/); // (4 x 3,000 + 2,300 + 9,000) / 6
    await pages(row(5)); await page.locator('.head .marks').waitFor(); assert.equal(await week.count(), 0); // one day left is too few
    await press(); await box.locator('button').click(); await has('Nothing is counted');
  });
  await check('backups carry cheat days, the newest wins, and nonsense is left out', async () => {
    await setting({ [day(1)]: { on: true, updatedAt: 50 }, [day(2)]: { on: false, updatedAt: 50 } }); await tab('Settings');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByText('Export Backup').click()]); const data = JSON.parse(fs.readFileSync(await dl.path(), 'utf8')); assert.equal(data.format, 14); assert.equal(data.cheat[day(1)].on, true);
    await imp({ ...data, cheat: { [day(1)]: { on: false, updatedAt: 60 }, [day(2)]: { on: true, updatedAt: 40 }, [day(3)]: { on: true, updatedAt: 1 }, x: { on: true }, [day(4)]: { on: 'yes' } } }); await toast('Import done');
    const now = await setting(); assert.deepEqual(Object.keys(now).sort(), [day(1), day(2), day(3)].sort()); assert.deepEqual([1, 2, 3].map((n) => now[day(n)].on), [false, false, true]);
    await imp({ ...data, format: 10, cheat: undefined }); await toast('Import done'); assert.deepEqual(await setting(), now);
  });
}
async function supplements(t) {
  const { page, url, h1, tab, has, toast, imp, shot } = t; const S = page.locator('main:not(.beside) .supplements');
  const tick = (name) => S.getByRole('switch', { name, exact: true }); const on = (name) => tick(name).getAttribute('aria-checked'); const says = (x) => S.getByText(x, { exact: true }).waitFor(); const fold = S.locator('.unfold');
  const press = (x) => page.getByRole('button', { name: x, exact: true }).click(); const saved = async () => { const [dl] = await Promise.all([page.waitForEvent('download'), page.getByText('Export Backup').click()]); return JSON.parse(fs.readFileSync(await dl.path(), 'utf8')); };
  await t.seed(); await tab('Today');
  await check('supplements: choose your own, then tick them off', async () => {
    await S.getByText('Add supplements').click(); await h1('Your Supplements'); await t.noCuts('Supplements'); await shot('160-supplements-empty');
    await press('Add Creatine'); await toast('Added Creatine'); await press('Add Vitamin D'); await toast('Added Vitamin D'); await page.locator('[name=supplement]').fill('Omega-3, 2 capsules'); await press('Add'); await toast('Added Omega-3'); await page.getByRole('button', { name: 'Remove Omega-3, 2 capsules' }).waitFor(); assert.equal(await page.getByRole('button', { name: 'Add Omega-3', exact: true }).count(), 0); await page.locator('[name=supplement]').fill('creatine'); await press('Add'); await has('already on your list'); await page.locator('[name=supplement]').fill(' '); await press('Add'); await has('Type a name'); await shot('161-supplements');
    await page.locator('.back').click(); await h1('Today'); await says('0 of 3 taken'); await has('920 of 2,000 eaten'); assert((await tick('Creatine').boundingBox()).height >= 44); await tick('Creatine').click(); await tick('Vitamin D').click(); await says('2 of 3 taken'); await has('920 of 2,000 eaten'); assert.equal((await S.boundingBox()).height, 44); assert.equal(await S.getByText('Edit').isVisible(), false); assert((await tick('Creatine').locator('span').boundingBox()).width <= 1); await shot('162-ticks');
    await fold.click(); assert.equal(await fold.getAttribute('aria-expanded'), 'true'); await S.getByText('Edit').waitFor(); const at = []; for (const n of ['Creatine', 'Vitamin D', 'Omega-3, 2 capsules']) at.push(await tick(n).boundingBox()); assert(at[0].y === at[1].y && at[2].y > at[0].y && at[0].x === at[2].x && at[1].x > at[0].x); await t.noCuts('Today'); await shot('165-unfolded');
    await page.reload(); await says('2 of 3 taken'); assert.equal(await fold.getAttribute('aria-expanded'), 'true'); assert.deepEqual([await on('Creatine'), await on('Vitamin D'), await on('Omega-3, 2 capsules')], ['true', 'true', 'false']); await tick('Vitamin D').click(); await says('1 of 3 taken'); await tab('History'); await tab('Today'); await says('1 of 3 taken');
  });
  await check('supplements: the list is for every day, and each day has its own ticks', async () => {
    await page.goto(`${url}#day/${day(-1)}`); await h1('Tomorrow'); await says('0 of 3 taken'); await page.goto(`${url}#day/${day(1)}`); await h1('Yesterday'); await says('0 of 3 taken');
    await tab('Settings'); const data = await saved(); assert.equal(data.format, 14); assert.equal(data.supplements.length, 3); assert.equal(data.taken[day(0)].creatine.on, true);
    await imp({ ...data, entries: [], supplements: [{ ...data.supplements[0], updatedAt: Date.now() + 1000 }, { id: 'x' }, null], taken: { [day(0)]: { creatine: { on: false, updatedAt: 1 }, 'vitamin d': { on: 'yes' } }, bad: {} } }); await toast('Import done'); await page.goto(`${url}#day/${day(1)}`); await h1('Yesterday'); await says('0 of 3 taken'); await tick('Creatine').click(); await says('1 of 3 taken'); await tab('Today'); await says('1 of 3 taken');
    await tab('Settings'); await imp({ ...data, format: 11, entries: [], supplements: undefined, taken: undefined }); await toast('Import done'); await tab('Today'); await says('1 of 3 taken');
  });
  await check('supplements: rename and remove, with earlier ticks kept', async () => {
    await S.getByText('Edit').click(); await h1('Your Supplements'); await press('Rename Vitamin D'); await page.locator('[name=rename]').fill('Creatine'); await press('Save'); await has('already on your list'); await page.locator('[name=rename]').fill('Vitamin D3'); await press('Save'); await page.getByRole('button', { name: 'Remove Vitamin D3' }).waitFor();
    await press('Remove Creatine'); await toast('Removed Creatine'); await page.locator('#toast').getByText('Undo').click(); await press('Remove Creatine'); await page.getByRole('button', { name: 'Add Creatine' }).waitFor(); await page.goto(`${url}#day/${day(1)}`); await h1('Yesterday'); assert.equal(await on('Creatine'), 'true');
    await tab('Settings'); await page.getByRole('link', { name: 'Supplements' }).click(); await h1('Your Supplements'); await press('Add Creatine'); await toast('Added Creatine'); await page.locator('.back').click(); await h1('Settings'); await tab('Today'); await says('1 of 3 taken'); assert.equal(await on('Creatine'), 'true'); await tick('Vitamin D3').waitFor();
    await page.setViewportSize({ width: 320, height: 568 }); await t.noSideways(); await t.noCuts('Today small'); await shot('163-ticks-small'); await S.getByText('Edit').click(); await h1('Your Supplements'); await t.noSideways(); await t.noCuts('Supplements small'); await shot('164-supplements-small');
    for (const n of ['Omega-3', 'Magnesium', 'Multivitamin', 'Zinc']) if (await page.getByRole('button', { name: `Add ${n}`, exact: true }).count()) { await press(`Add ${n}`); await page.getByRole('button', { name: `Remove ${n}`, exact: true }).waitFor(); } await page.locator('[name=supplement]').fill('Iron'); await press('Add'); await toast('Added Iron');
    await tab('Today'); await fold.click(); assert(await S.getByRole('switch').count() >= 7); assert.equal((await S.boundingBox()).height, 44); await t.noSideways(); await shot('166-many-small');
  });
}
async function calorieBar(t) {
  const { page, url, seed, h1, tab, has, toast, imp, shot } = t;
  const setTargets = async (targets) => { // as an earlier version would have saved them
    await page.evaluate((value) => new Promise((ok, no) => { const r = indexedDB.open('calorie-tracker'); r.onerror = no; r.onsuccess = () => { const tx = r.result.transaction('settings', 'readwrite'); const s = tx.objectStore('settings'); s.get('targets').onsuccess = (e) => s.put({ ...e.target.result, value }); tx.oncomplete = () => { r.result.close(); ok(); }; tx.onerror = no; }; }), targets);
    await page.reload();
  };
  const bar = page.locator('.head .daybar');
  await seed();
  await check('says why the calorie bar is missing, and saving the grams brings it back', async () => {
    await setTargets({ calories: null, protein: 120, carbs: 200, fat: 80 });
    await has('2,000 calories a day'); await has('Not saved yet. Tap Save targets');
    await tab('Today'); assert.equal(await bar.count(), 0); await has('Your calorie bar is missing'); await t.noCuts('Missing bar'); await shot('9-no-bar');
    await page.getByText('Open Settings').click(); await h1('Settings'); await page.getByText('Save targets', { exact: true }).click(); await toast('Targets saved');
    await page.getByText('Not saved yet').waitFor({ state: 'detached' });
    await tab('Today'); await bar.waitFor(); await has('920 of 2,000 eaten'); assert.equal(await page.getByText('Your calorie bar is missing').count(), 0);
  });
  await check('a target of 0 leaves no stray 0 behind', async () => {
    await setTargets({ calories: 1400, protein: 150, carbs: 200, fat: 0 }); await tab('Today'); await bar.waitFor();
    assert.equal((await page.locator('.macros > div').nth(2).innerText()).replace(/\s+/g, ' ').trim(), 'Fat 26.5 g');
    await setTargets({ calories: 0, protein: 0, carbs: 0, fat: 0 }); await h1('Today'); await has('Set your daily targets');
    assert.equal((await page.locator('.leftrow').innerText()).replace(/\s+/g, ' ').trim(), '920 calories');
  });
  await check('saving empty boxes keeps an older calorie target', async () => {
    await setTargets({ calories: 2000, protein: null, carbs: null, fat: null });
    await tab('Settings'); await page.getByText('Save targets', { exact: true }).click(); await toast('Your target stays at 2,000'); await tab('Today'); await has('920 of 2,000 eaten'); await bar.waitFor();
    await setTargets({ calories: 2000, protein: 120, carbs: 200, fat: 80 }); // targets in grams can still be cleared
    await tab('Settings'); for (const k of ['protein', 'carbs', 'fat']) await page.locator(`[name=${k}]`).fill(''); await page.getByText('Save targets', { exact: true }).click(); await toast('Targets cleared'); await tab('Today'); await has('Set your daily targets');
  });
  await check('the bar is really painted on the screen, on Today and in History', async () => {
    await setTargets({ calories: 2000, protein: 120, carbs: 200, fat: 80 });
    // The colour in the picture of the bar, a fifth and four fifths of the way along. 920 of 2,000 reaches the first and not the second.
    const colours = async (at) => page.evaluate(async (src) => { const i = new Image(); i.src = src; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const x = c.getContext('2d'); x.drawImage(i, 0, 0); return [0.2, 0.8, 0.95].map((f) => [...x.getImageData(Math.round(i.width * f), Math.round(i.height / 2), 1, 1).data].slice(0, 3).join()); }, `data:image/png;base64,${(await at.screenshot()).toString('base64')}`);
    await tab('Today'); await bar.waitFor(); await page.waitForTimeout(500); let [on, off] = await colours(bar); assert.equal(on, '255,178,135'); assert.notEqual(off, on); await shot('9-today-bar');
    await tab('History'); await page.waitForTimeout(500); [on, , off] = await colours(page.locator('.days .daybar').last()); /* 1,650 of 2,000 */ assert.equal(on, '23,73,58'); assert.notEqual(off, on);
  });
  await check('the part over target has its own colour in every colour choice, light and dark', async () => {
    await setTargets({ calories: 2000, protein: 120, carbs: 200, fat: 80 });
    for (const name of ['Pine', 'Berry', 'Sea', 'Clay', 'Violet', 'Charcoal']) {
      await tab('Settings'); const button = page.getByRole('button', { name, exact: true }); await button.click();
      await tab('History'); const row = page.locator('.days .daybar').filter({ has: page.locator('.over') });
      for (const colorScheme of ['light', 'dark']) {
        await page.emulateMedia({ colorScheme });
        const rgb = await row.evaluate((el) => ['.eaten', '.over'].map((s) => { const c = document.createElement('canvas').getContext('2d'); c.fillStyle = getComputedStyle(el.querySelector(s)).backgroundColor; c.fillRect(0, 0, 1, 1); return [...c.getImageData(0, 0, 1, 1).data].slice(0, 3); }));
        assert(Math.hypot(...rgb[0].map((n, i) => n - rgb[1][i])) > 50, `${name}, ${colorScheme}: ${rgb.join(' and ')}`);
        if (name === 'Pine' || name === 'Berry') await shot(`9-over-${name}-${colorScheme}`);
      }
      await page.emulateMedia({ colorScheme: 'light' });
    }
  });
}

async function backups(t) {
  const { page, seed, h1, tab, has, toast, imp } = t;
  await seed();

  let backup;
  await check('exports a backup', async () => {
    await tab('Settings'); await h1('Settings');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByText('Export Backup').click()]);
    backup = JSON.parse(fs.readFileSync(await dl.path(), 'utf8'));
    assert.equal(backup.entries.length, 5); assert.equal(backup.targets.calories, 2000);
    assert.match(dl.suggestedFilename(), /^calorie-backup-.*\.json$/);
    await has('Last export');
  });

  await check('that backup restores everything on another phone', async () => {
    await page.evaluate(() => new Promise((ok, no) => { const r = indexedDB.open('calorie-tracker'); r.onerror = no; r.onsuccess = () => { const tx = r.result.transaction(['entries', 'settings'], 'readwrite'); tx.objectStore('entries').clear(); tx.objectStore('settings').clear(); tx.oncomplete = () => { r.result.close(); ok(); }; }; }));
    await page.reload(); await h1('Settings'); assert.equal(await page.locator('[name=protein]').inputValue(), '');
    await imp(backup); await toast('Import done: 5 added, 0 updated.');
    assert.equal(await page.locator('[name=protein]').inputValue(), '120');
    await has('1,990 calories a day'); await has('Your target stays at 2,000 until you save'); // set by hand in an older version
    await tab('Today'); await has('920 of 2,000'); await tab('Settings');
  });

  await check('importing keeps newer food, and refuses wrong files', async () => {
    await imp(backup); await toast('0 added, 0 updated');
    await imp('hello'); await toast('Nothing was changed');
    await imp({ app: 'something-else', entries: [] }); await toast('Nothing was changed');
    const old = structuredClone(backup); old.entries[0].name = 'OLD'; old.entries[0].updatedAt = 5; old.entries.push({ id: 'bad' });
    await imp(old); await toast('0 added, 0 updated, 1 unreadable');
    await tab('Today'); await has('920 of 2,000'); assert(!(await page.locator('main').innerText()).includes('OLD'));
  });
}

async function offlineAndUpdates(t) {
  const { page, url, server, seed, h1, tab, has, addFood } = t;
  await seed();

  await check('works offline, including saving', async () => {
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload(); await page.waitForFunction(() => navigator.serviceWorker.controller);
    server.closeAllConnections(); await new Promise((r) => server.close(r)); // really offline: no server at all
    await page.goto(url); await has('920 of 2,000');
    await addFood({ name: 'Offline toast', calories: 80 }); await page.reload(); await has('1,000 of 2,000');
    assert(await page.evaluate(() => document.fonts.ready.then(() => document.fonts.check('16px "Schibsted Grotesk"'))));
    await new Promise((r) => server.listen(Number(new URL(url).port), r));
  });

  await check('updates itself, waits for half-typed food, keeps all data', async () => {
    t.edit = (file, body) => (file === 'sw.js' ? String(body).replace(/VERSION = \d+/, 'VERSION = 999')
      : file === 'js/app.js' ? String(body).replace("'Add to Meal' : 'Add Food'", "'Add to Meal' : 'Add Food NEW'") : body);
    await tab('Add Food'); await h1('Add Food'); await page.locator('[name=name]').fill('Half typed');
    await page.evaluate(() => { window.oldPage = true; document.dispatchEvent(new Event('visibilitychange')); });
    await page.waitForFunction(async () => (await caches.keys()).join() === 'calorie-tracker-v999');
    await page.waitForTimeout(500);
    assert.equal(await page.locator('[name=name]').inputValue(), 'Half typed');
    await t.byHand(); await page.locator('[name=calories]').fill('10'); await page.locator('main [type=submit]').click();
    await page.waitForFunction(() => !window.oldPage); await has('1,010 of 2,000');
    await tab('Add Food', 'Add Food NEW');
    await tab('Settings'); await has('Version 999');
  });
}

async function install(t) {
  const { page, context, seed, h1, tab, shot, noSideways } = t;
  await seed();

  await check('installable: manifest and icons', async () => {
    const cdp = await context.newCDPSession(page);
    const m = await cdp.send('Page.getAppManifest'); assert.equal(m.errors.length, 0);
    const j = JSON.parse(m.data); assert.equal(j.display, 'standalone');
    const problems = (await cdp.send('Page.getInstallabilityErrors')).installabilityErrors.filter((e) => e.errorId !== 'in-incognito');
    assert.deepEqual(problems, []);
  });

  await check('fits a small phone and dark mode, with no words cut off', async () => {
    await page.setViewportSize({ width: 320, height: 568 });
    for (const name of ['Today', 'Add Food', 'Saved Meals', 'History', 'Settings']) { await tab(name); await noSideways(); await t.noCuts(name); await shot(`9-small-${name}`); }
    await page.setViewportSize({ width: 393, height: 727 }); await page.emulateMedia({ colorScheme: 'dark' });
    await tab('Today'); await h1('Today'); await shot('10-dark');
  });
}

// Compares the app with data/foods.json. That file is checked against the originals by tools/build_foods.py.
async function foodList(t) {
  const { page, url, server, h1, tab, has, shot, noSideways } = t;
  const search = (q) => page.locator('[name=name]').fill(q);
  const first = () => page.locator('.results .list li').first().innerText().then((s) => s.replace(/\s+/g, ' '));
  const addButton = page.getByRole('button', { name: 'Add food' });
  await check('finds an everyday food and scales it by household measure', async () => {
    await page.goto(url); await h1('Today'); await tab('Add Food');
    await search('bananas'); await page.locator('.results li').first().waitFor(); await noSideways(); await shot('11-foods');
    await page.locator('.results li').first().click(); await h1('Banana (raw)'); await has('Health Canada’s name: Banana, raw');
    await has('Published numbers per 100 g'); await has('Canadian Nutrient File, Health Canada, 2026 (food 1704)');
    const raw = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/foods.json'), 'utf8')).cnf.foods.find((f) => f[0] === 1704);
    assert.equal(await page.locator('select option:checked').innerText(), '1 medium (18cm to 20cm long) (118 g)');
    assert.equal(await page.locator('.result .big').innerText(), String(Math.round(raw[4] * 1.18)));
    await page.locator('select').selectOption({ label: 'Grams (type the weight)' }); await page.locator('[name=count]').fill('250');
    assert.equal(await page.locator('.result .big').innerText(), String(Math.round(raw[4] * 2.5)));
    await page.locator('[name=count]').fill('0'); await addButton.click(); await has('Enter an amount above 0');
    await page.locator('[name=count]').fill('250'); assert.equal(await page.locator('.error').count(), 0); await noSideways(); await t.noCuts('Portion'); await shot('12-food'); await addButton.click();
    await h1('Today'); await t.details(); await has('250 g');
  });
  await check('opens each food on a sensible amount: ml, one piece or grams', async () => {
    const { foods, measures } = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/foods.json'), 'utf8')).cnf;
    const now = () => page.evaluate(() => [document.querySelector('select option:checked').textContent, document.querySelector('[name=count]').value, document.querySelector('.result .big').textContent]);
    const ML = 'Millilitres (type the amount)', G = 'Grams (type the weight)';
    for (const [name, label, count] of [
      ['2% milk', ML, '250'], ['Olive oil', ML, '15'], ['Water (municipal)', ML, '250'], ['Tomato ketchup', ML, '15'], ['Red wine', ML, '150'], ['Vodka', ML, '45'], ['Orange juice (frozen concentrate, not diluted)', ML, '60'],
      ['Chicken breast (roasted, with skin)', G, '100'], ['Cheddar cheese (mild)', G, '30'], ['Black pepper', G, '2.3'], ['Butter (regular)', G, '10'], ['Greek yogurt (2% fat, plain)', G, '175'], ['Peanut butter (chunk type, fat, sugar and salt added)', G, '15'],
      ['Banana (raw)', /^1 medium/, '1'], ['Egg (boiled, hard-cooked)', /^1 large egg/, '1'], ['Yeast donut (glazed)', /^1 doughnut/, '1'],
    ]) {
      const row = foods.find((f) => f[1] === name) ?? foods.find((f) => f[1].startsWith(`${name} (`)); assert(row, name);
      await page.goto(`${url}#food/c${row[0]}/${new Date().toLocaleDateString('en-CA')}`); await h1(row[1]);
      const [gotLabel, gotCount, calories] = await now(); const start = row[10];
      if (label instanceof RegExp) assert.match(gotLabel, label, name); else assert.equal(gotLabel, label, name);
      assert.equal(gotCount, count, name);
      const weight = (i) => row[8][row[8].findIndex((m, j) => j === i * 2) + 1];
      const grams = start[0] === 'g' ? start[1] : start[0] === 'ml' ? start[1] * weight(start[2]) / Number(measures[row[8][start[2] * 2]].match(/(\d+) ?ml/)[1]) : weight(start[0]);
      assert.equal(calories.replace(',', ''), String(Math.round(row[4] * grams / 100)), name);
    }
    for (const f of foods) assert(f[10].length === 1 ? f[8][f[10][0] * 2 + 1] > 0 : f[10][1] > 0 && ['g', 'ml'].includes(f[10][0]), f[1]);
    const milk = foods.find((f) => f[1] === '2% milk'); await page.goto(`${url}#food/c${milk[0]}/${new Date().toLocaleDateString('en-CA')}`); await h1('2% milk'); await has('How many ml'); await noSideways(); await t.noCuts('Millilitres'); await shot('12b-milk');
    await page.locator('select').selectOption({ label: G }); await has('How many grams'); assert.equal((await now())[1], '100');
    await page.locator('select').selectOption({ label: ML }); assert.equal((await now())[1], '250'); await addButton.click(); await h1('Today'); await t.details(); await has('250 ml');
  });
  await check('clears the search box with the X', async () => {
    await tab('Add Food'); const x = page.getByRole('button', { name: 'Clear search' }); const box = page.locator('[name=name]');
    assert.equal(await x.isVisible(), false); await search('milk'); await page.locator('.results li').first().waitFor(); await shot('12c-clear');
    const size = await x.boundingBox(); assert(size.width >= 44 && size.height >= 44);
    await x.click(); assert.equal(await box.inputValue(), ''); assert.equal(await page.locator('.results li').count(), 0); assert.equal(await x.isVisible(), false);
    assert.equal(await box.evaluate((el) => el === document.activeElement), true); await has('Scan a barcode');
    await page.locator('.past button').first().click(); assert.notEqual(await page.locator('[name=calories]').inputValue(), ''); // a food eaten before fills in its numbers
    await x.click(); assert.equal(await page.locator('[name=calories]').inputValue(), ''); assert.equal(await box.inputValue(), ''); assert(await page.locator('.past button').count() > 0);
    await t.byHand(); await page.locator('[name=calories]').fill('123'); await search('toast'); await x.click(); assert.equal(await page.locator('[name=calories]').inputValue(), '123'); // typed by hand: stays
    await page.locator('[name=calories]').fill(''); await search('rice'); await page.locator('.results li').first().click(); await has('Published numbers per'); await page.goBack(); await h1('Add Food');
    assert.equal(await box.inputValue(), 'rice'); await x.click(); assert.equal(await box.inputValue(), ''); await tab('Today');
  });
  await check('searches inside Add Food as you type, and comes back to the same place', async () => {
    await tab('Add Food'); assert.equal(await page.locator('.results .list').count(), 0);
    for (const [typed, want] of [['apple', /^Apple \( ?raw/], ['milk', /^2% milk/], ['egg', /^Egg \(/], ['garbanzo', /^Chickpeas/], ['Cheese, cheddar', /cheddar cheese/i], ['yogourt', /^Yogurt/], ['bmt', /^Italian B.M.T/]]) {
      await search(typed); await page.locator('.results li').first().waitFor(); assert.match(await first(), want);
    }
    await search('zzzz'); await has('No match in the food list'); assert.equal(await page.locator('.results li').count(), 0);
    await search('cheese'); assert.equal(await page.locator('.results li').count(), 6); await page.getByText('Show more').click();
    assert.equal(await page.locator('.results li').count(), 30); await page.locator('.results li').nth(25).scrollIntoViewIfNeeded();
    const at = await page.evaluate(() => window.scrollY); assert(at > 0); await page.waitForTimeout(100);
    await page.locator('.results li').nth(25).click(); await has('Published numbers per'); await page.goBack(); await h1('Add Food');
    assert.equal(await page.locator('[name=name]').inputValue(), 'cheese'); assert.equal(await page.locator('.results li').count(), 30);
    await page.waitForFunction((y) => Math.abs(window.scrollY - y) < 5, at);
    await t.byHand(); await addButton.click(); await has('Tap a food in the list above');
    await tab('Today'); await tab('Add Food'); assert.equal(await page.locator('[name=name]').inputValue(), '');
    await page.goto(url + '#foods'); await h1('Add Food'); await page.goto(url + '#today'); await h1('Today'); // an address older versions used
  });
  await check('every everyday food has its own plain name, and still Health Canada’s', async () => {
    const { foods } = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/foods.json'), 'utf8')).cnf;
    assert.equal(new Set(foods.map((f) => f[1].toLowerCase())).size, foods.length);
    for (const f of foods) {
      assert.match(f[1], /^[^\s(),].*[^\s,(]$/, f[1]); assert(f[9], f[1]);
      assert(!/ {2}|,,|\([^\w']| ,|undefined/.test(f[1]), f[1]);
      const inside = f[1].match(/\(/g)?.length ?? 0; assert(inside <= 1 && (!inside || f[1].endsWith(')')), f[1]); // name (details)
    }
  });
  await check('shows where a logged food came from, and says when its numbers were changed', async () => {
    await page.locator('.list').getByText('Banana').click(); await h1('Edit Food'); await has('Source: Canadian Nutrient File');
    await page.locator('[name=calories]').fill('5'); await page.getByText('Save changes').click(); await h1('Today');
    await page.locator('.list').getByText('Banana').click(); await has('numbers changed by you'); await shot('13-source');
  });
  await check('Subway footlong is exactly double the 6 inch, offline', async () => {
    await page.evaluate(() => navigator.serviceWorker.ready); await page.reload(); await page.waitForFunction(() => navigator.serviceWorker.controller);
    server.closeAllConnections(); await new Promise((r) => server.close(r));
    await page.goto(url + '#add'); await h1('Add Food'); await search('bacon steak');
    await page.locator('.results').getByText("Steak'n Bacon").click(); await h1("Steak'n Bacon"); await has('Subway Canada nutrition PDF, October 2026');
    assert.equal(await page.locator('.result .big').innerText(), '600');
    await page.locator('select').selectOption({ label: 'Footlong (514 g)' });
    assert.equal((await page.locator('.result').innerText()).replace(/\s+/g, ' ').trim(), 'How many 1,200 calories Protein 62 g Carbs 92 g Fat 64 g');
    await shot('14-subway'); await addButton.click();
    await t.details(); await has('Footlong (514 g)');
    await new Promise((r) => server.listen(Number(new URL(url).port), r));
  });
}

async function savedMeals(t) {
  const { page, seed, h1, tab, has, toast, shot, noSideways } = t;
  const press = (name) => page.getByRole('button', { name, exact: true }).click();
  const own = async (name, calories, protein, carbs, fat) => {
    await page.getByText('Add a food', { exact: true }).click(); await h1('Add to Meal'); await t.byHand();
    for (const [k, v] of Object.entries({ name, calories, protein, carbs, fat })) await page.locator(`[name=${k}]`).fill(String(v));
    await press('Add to meal'); await h1('Create a Meal');
  };
  const make = async (name, item) => {
    await press('Create a meal'); await h1('Create a Meal');
    await page.locator('[name=name]').fill(name);
    await own(...item);
    await press('Save meal'); await toast(`Saved ${name}`); await h1('Saved Meals');
  };
  await seed();
  await check('builds a meal from the food list and typed foods', async () => {
    await tab('Saved Meals'); await has('Save an order you have often'); await press('Create a meal'); await h1('Create a Meal');
    await page.locator('[name=name]').fill('Usual Subway');
    await page.getByText('Add a food', { exact: true }).click(); await h1('Add to Meal'); await page.locator('[name=name]').fill('teriyaki crunch'); await shot('14b-meal-search');
    await page.locator('.results').getByText('Teriyaki Crunch').first().click(); await press('Add to meal');
    await h1('Create a Meal'); assert.equal(await page.locator('[name=name]').inputValue(), 'Usual Subway');
    await own('Cola', 140, 0, 39, 0); await has('Total: 680 calories'); await noSideways(); await shot('15-meal');
    await press('Save meal'); await has('680 calories');
  });
  await check('logs it in one tap', async () => {
    await press('Log Usual Subway now'); await h1('Today');
    await has('1,600 of 2,000'); await page.locator('#toast').getByText('Undo').click(); await has('920 of 2,000');
    await tab('Saved Meals'); await press('Log Usual Subway now'); await has('1,600 of 2,000');
    await page.locator('.list').getByText('Usual Subway').click(); await h1('Edit This Meal'); await has('Subway Canada nutrition PDF, October 2026'); await has('Source: typed in by you');
    await tab('Saved Meals');
  });
  await check('filter is strict on all three, and never guesses missing numbers', async () => {
    // Usual Subway has 29 g protein (not over 30), so it must not show.
    await make('Fits', ['A', 500, 30.1, 50.1, 19.9]); await make('Carbs at 50', ['A', 500, 40, 50, 10]);
    await make('Protein at 30', ['A', 500, 30, 60, 10]); await make('Fat at 20', ['A', 500, 40, 60, 20]);
    await make('No fat number', ['A', 500, 40, 60, '']);
    await noSideways(); await page.getByText('Only meals that fit').click(); await has('Can’t check No fat number');
    assert.deepEqual(await page.locator('.meals .name').allInnerTexts(), ['Fits']); await shot('16-filter');
    await page.getByText('Only meals that fit').click(); await page.locator('.meals li').nth(5).waitFor(); await shot('17-meals');
  });
  await check('changes and deletes a meal without touching the log', async () => {
    await page.locator('.meals').getByText('Fits').click(); await h1('Change Meal'); await page.locator('[name=name]').fill('Fits well');
    await press('Save meal'); await has('Fits well');
    await page.locator('.meals').getByText('Usual Subway').click(); await press('Delete meal'); await toast('Deleted Usual Subway'); await h1('Saved Meals');
    assert.equal(await page.locator('.meals li').count(), 5); await tab('Today'); await has('1,600 of 2,000');
  });
  await check('saves a logged food as a meal', async () => {
    await page.locator('.list').getByText('Chicken wrap').click(); await press('Save as a meal'); await h1('Create a Meal');
    await press('Save meal'); await has('540 calories');
  });
  await check('meals and food sources survive export and import', async () => {
    await tab('Settings'); const [dl] = await Promise.all([page.waitForEvent('download'), page.getByText('Export Backup').click()]);
    const b = JSON.parse(fs.readFileSync(await dl.path(), 'utf8')); assert.equal(b.meals.length, 6); assert.equal(b.entries.length, 6);
    await toast('Backup exported');
    await page.evaluate(() => new Promise((ok, no) => { const r = indexedDB.open('calorie-tracker'); r.onerror = no; r.onsuccess = () => { const tx = r.result.transaction(['entries', 'meals'], 'readwrite'); tx.objectStore('entries').clear(); tx.objectStore('meals').clear(); tx.oncomplete = () => { r.result.close(); ok(); }; }; }));
    await t.imp(b); await toast('Import done: 12 added, 0 updated.');
    await tab('Saved Meals'); assert.equal(await page.locator('.meals li').count(), 6);
    await tab('Today'); await page.locator('.list').getByText('Usual Subway').click(); await has('Subway Canada nutrition PDF');
  });
}

// Expected totals here were worked out by hand from Subway's October 2026 PDF.
async function subwayBuilder(t) {
  const { page, url, seed, h1, tab, has, toast, shot, noSideways } = t;
  const open = (name) => page.locator('summary', { hasText: name }).click();
  const part = (name) => page.locator('.part').filter({ has: page.getByText(name, { exact: true }) }).click();
  const press = (name) => page.getByRole('button', { name, exact: true }).click();
  const sum = async (text) => { try { await page.locator('.sum', { hasText: text }).waitFor(); } catch { assert.equal(await page.locator('.sum').innerText(), text); } };
  const find = async (text, group) => { await page.locator('[name=name]').fill(text); await page.locator('.results li', { hasText: group }).first().click(); };
  await seed();
  await check('customizes a menu sub: take off, double, add, footlong', async () => {
    await tab('Add Food');
    await find('black forest ham', 'Classic sub'); await page.getByText('Customize ingredients').click(); await page.locator('.sum').waitFor();
    await sum('430 calories'); await shot('18-builder');                     // untouched = Subway's own number
    await open('Sauces'); await part('Mayonnaise'); await sum('330 calories');
    await open('Meat and protein'); await press('More Ham, Black Forest'); await press('More Ham, Black Forest'); await sum('390 calories');
    await open('Veggies'); await part('Pickles'); await sum('391 calories');
    await press('Footlong'); await sum('782 calories'); await sum('Protein 54, Carbs 98, Fat 20');
    await noSideways(); await t.noCuts('Subway'); await shot('19-builder-open');
    await press('Add food'); await h1('Today');
    await has('Subway Black Forest Ham (classic sub, your way)'); await t.details(); await has('Footlong (554 g): no Mayonnaise; double Ham, Black Forest; Pickles');
  });
  await check('changes the ingredients of a logged sub', async () => {
    await page.locator('.list').getByText('your way').click(); await h1('Edit Food'); await has('added up from the ingredients you chose');
    await page.getByText('Change ingredients').click(); await page.locator('.sum').waitFor(); await sum('782 calories');
    await open('Veggies'); await part('Pickles'); await press('Save changes'); await toast('Changes saved'); await h1('Today');
    await has('780'); assert.equal(await page.locator('.list li').count(), 3);
  });
  await check('builds a sub from scratch, with half portions', async () => {
    await page.goto(url + '#build/new'); await h1('Build Your Subway'); await sum('210 calories'); // Italian bread only
    await press('Add food'); await toast('Choose at least one thing');
    await open('Bread'); await part('Multigrain'); await open('Meat and protein'); await part('Chicken, Grilled');
    await open('Cheese'); await part('Canadian Cheddar'); await open('Veggies'); await part('Lettuce');
    await open('Sauces'); await part('Chipotle Southwest Sauce'); await press('Less Chipotle Southwest Sauce');
    await sum('333 calories'); await sum('Protein 23, Carbs 37.5, Fat 11.5');
    await press('Wrap'); await sum('433 calories'); // wrap is 300 instead of bread at 200
    await press('Salad'); await press('6 inch'); await sum('333 calories'); // bread and lettuce come back
  });
  await check('salad doubles the sauce, and bread without footlong numbers is refused', async () => {
    await page.goto(url + '#today'); await h1('Today'); await page.goto(url + '#build/new'); await h1('Build Your Subway');
    await press('Salad'); await open('Meat and protein'); await part('Turkey Breast'); await open('Sauces'); await part('Peppercorn Ranch Sauce');
    await sum('280 calories'); assert.equal(await page.locator('summary', { hasText: 'Veggies' }).count(), 0); // 50 + 70 + 80 twice
    await press('6 inch'); await open('Bread'); await part('Gluten Free Bread (as packaged)'); await press('Footlong'); await toast('no footlong numbers');
    await sum('480 calories'); // still 6 inch: 330 + 70 + 80
  });
  await check('a sub with no published recipe only takes extras', async () => {
    await page.goto(url + '#add'); await h1('Add Food'); await find('bourbon brisket', 'Steak sub'); await page.getByText('Add extras').click(); await has('doesn’t publish what goes into this one');
    await sum('690 calories'); assert.equal(await page.locator('summary', { hasText: 'Bread' }).count(), 0);
    await open('Cheese'); await part('Habanero Jack'); await sum('730 calories'); await shot('20-extras');
  });
  await check('works inside a saved meal, and survives a backup', async () => {
    await press('Save as a meal'); await h1('Create a Meal'); await page.locator('[name=name]').fill('Brisket order');
    await page.getByText('Change ingredients').click(); await page.locator('.sum').waitFor(); await sum('730 calories');
    await open('Cheese'); await press('More Habanero Jack'); await press('Save changes'); await h1('Create a Meal'); await has('Total: 750 calories'); // 1½ times
    assert.equal(await page.locator('.items li').count(), 1); await shot('21-meal-item');
    await press('Save meal'); await has('750 calories'); await press('Log Brisket order now'); await h1('Today');
    await tab('Settings'); const [dl] = await Promise.all([page.waitForEvent('download'), page.getByText('Export Backup').click()]);
    const b = JSON.parse(fs.readFileSync(await dl.path(), 'utf8')); await toast('Backup exported');
    await page.evaluate(() => new Promise((ok, no) => { const r = indexedDB.open('calorie-tracker'); r.onerror = no; r.onsuccess = () => { const tx = r.result.transaction(['entries', 'meals'], 'readwrite'); tx.objectStore('entries').clear(); tx.objectStore('meals').clear(); tx.oncomplete = () => { r.result.close(); ok(); }; }; }));
    await t.imp(b); await toast(`Import done: ${b.entries.length + 1} added`);
    await tab('Today'); await page.locator('.list').getByText('your way').first().click(); await page.getByText('Change ingredients').click(); await page.locator('.sum').waitFor(); await sum('780 calories');
    await page.setViewportSize({ width: 320, height: 568 }); await open('Meat and protein'); await noSideways(); await t.noCuts('Small builder'); await shot('22-small-builder');
  });
}

// Starts on the first version that was ever published, logs food there, then lets it update itself to this one.
// The one thing an update adds to what was saved: the first day with marks, which is today. Everything else must be exactly the same.
const withoutMarks = (text) => { const note = `{"key":"marks","value":"${day(0)}"}`; assert.equal(text.split(note).length, 2); return text.replace(`${note},`, '').replace(`,${note}`, ''); };

async function upgradeFromVersion1(t) {
  const { page, url, tab, has } = t;
  const V1 = 'e2debeb';
  try { execSync(`git cat-file -e ${V1}^{commit}`, { cwd: ROOT, stdio: 'ignore' }); } catch { console.log('SKIP upgrade from version 1: that commit is not in this copy'); return; }
  const old = {};
  for (const f of ['index.html', 'sw.js', 'js/app.js', 'js/db.js', 'css/styles.css']) old[f] = execSync(`git show ${V1}:${f}`, { cwd: ROOT });
  t.removed['fonts/atkinson-next.woff2'] = execSync(`git show ${V1}:fonts/atkinson-next.woff2`, { cwd: ROOT }); // version 1 needs it, and it is gone since
  await check('updating from version 1 keeps every logged food and target', async () => {
    t.edit = (file, body) => old[file] ?? body;
    await page.goto(url); assert.equal(await page.locator('.tabs a').count(), 4);
    await page.evaluate(() => navigator.serviceWorker.ready); await page.waitForFunction(() => navigator.serviceWorker.controller);
    const dump = () => page.evaluate(() => new Promise((ok, no) => { const r = indexedDB.open('calorie-tracker'); r.onerror = no; r.onsuccess = () => { const tx = r.result.transaction(['entries', 'settings']); const a = tx.objectStore('entries').getAll(); const b = tx.objectStore('settings').getAll(); tx.oncomplete = () => { const v = r.result.version; r.result.close(); ok({ v, data: JSON.stringify([a.result, b.result]) }); }; }; }));
    await tab('Settings'); await t.imp(SAMPLE); await t.toast('5 added'); await t.addFood({ name: 'Old toast', calories: 80, price: 2 }); await has('1,000 of 2,000');
    const before = await dump(); assert.equal(before.v, 1);
    t.edit = (_file, body) => body;
    await page.evaluate(() => { window.oldPage = true; document.dispatchEvent(new Event('visibilitychange')); });
    await page.waitForFunction(() => !window.oldPage && document.querySelectorAll('.tabs a').length === 5); await has('1,000 of 2,000');
    const after = await dump(); assert.equal(after.v, 5); assert.equal(withoutMarks(after.data), before.data);
    await tab('History'); await has('Yesterday'); await tab('Saved Meals'); await has('Create a meal');
  });
}

// The same from version 5, the last one before the barcode scanner, with a saved meal as well.
// Suggest a meal: the working-out on its own, then the screens. The clock is set, because the meal depends on the time of day.
async function suggestLogic(t) {
  const { page, url } = t;
  await page.goto(url);
  const run = (fn, arg) => page.evaluate(`(async (a) => { const S = await import('./js/suggest.js'); return (${fn})(S, a); })(${JSON.stringify(arg ?? null)})`);
  const T = { calories: 2000, protein: 120, carbs: 200, fat: 80 };
  const none = { calories: 0, protein: 0, carbs: 0, fat: 0 };
  const find = (o) => run('async (S, a) => { const r = await S.findIdeas(a); return { ...r, ideas: r.ideas.map((i) => ({ ...i, meal: i.meal && { id: i.meal.id, when: i.meal.when, quick: i.meal.quick, easy: i.meal.easy, whole: i.meal.whole } })) }; }', { targets: T, eaten: none, ...o, wish: { calories: 650, focus: 'day', kind: 'either', ...o.wish } });

  await check('shares out the day across this meal and the later ones', async () => {
    const share = (eaten, meal, targets = T) => run('(S, a) => S.shareOut(...a)', [targets, eaten, meal]);
    assert.deepEqual((await share(none, 'breakfast')).share, { calories: 500, protein: 30, carbs: 50, fat: 20 }); // 25%
    const lunch = await share({ calories: 500, protein: 30, carbs: 50, fat: 20 }, 'lunch');
    assert.equal(Math.round(lunch.share.calories), 600); assert.equal(Math.round(lunch.share.protein), 36); // 30 of the 75 parts still to come
    assert.equal(Math.round((await share(none, 'lunch')).share.calories), 800); // breakfast skipped: its part is shared by the rest
    assert.equal(Math.round((await share(none, 'dinner')).share.calories), 1556);
    assert.deepEqual((await share({ ...none, calories: 1700 }, 'snack')).share.calories, 300); // the last one gets everything left
    assert.equal((await share({ ...none, calories: 2300, fat: 90 }, 'dinner')).share.calories, 0);
    assert.equal((await share(none, 'dinner', { ...T, fat: null })).share.fat, null);
    assert.equal(await run('(S, a) => S.shareOut(...a).share.calories', [T, none, 'snack', 'breakfast']), 200); // something small in the morning is not the whole day
    assert.deepEqual(await run('(S) => [6, 10, 11, 14, 15, 20, 21, 23].map(S.mealAt)'), ['breakfast', 'breakfast', 'lunch', 'lunch', 'dinner', 'dinner', 'snack', 'snack']);
  });
  await check('starts on a fair share of what is left, to the nearest 50', async () => {
    const start = (eaten, now) => run('(S, a) => S.startCalories(...a)', [T, eaten, now]);
    assert.equal(await start(none, 'breakfast'), 500); assert.equal(await start({ ...none, calories: 500 }, 'lunch'), 600); assert.equal(await start(none, 'dinner'), 1000); // never starts above 1,000
    assert.equal(await start({ ...none, calories: 1950 }, 'snack'), 200); assert.equal(await start({ ...none, calories: 2100 }, 'dinner'), 200);
  });
  await check('the aim follows the chosen calories, what is left and what matters most', async () => {
    const aim = async (calories, focus = 'day', eaten = none, targets = T) => (await run('(S, a) => S.aimFor(...a)', [calories, focus, targets, eaten])).share;
    const pick = ({ calories, protein, carbs, fat }) => [calories, protein, carbs, fat].map((n) => n && Math.round(n));
    assert.deepEqual(pick(await aim(500)), [500, 30, 50, 20]); assert.deepEqual(pick(await aim(1000, 'day', { calories: 1000, protein: 80, carbs: 100, fat: 31 })), [1000, 40, 100, 49]); // all that is left
    assert.deepEqual(pick(await aim(500, 'day', none, { ...T, fat: null })), [500, 30, 50, null]);
    for (const [calories, eaten] of [[400, { calories: 1950, protein: 20, carbs: 200, fat: 80 }], [200, { calories: 2100, protein: 60, carbs: 230, fat: 70 }], [1500, { calories: 1800, protein: 110, carbs: 150, fat: 60 }]]) { // more than is left: still a meal that can exist
      const n = await aim(calories, 'day', eaten); assert(n.protein * 4 <= calories * 0.451 && n.protein * 4 + n.carbs * 4 + n.fat * 9 <= calories * 1.01 && Math.min(n.protein, n.carbs, n.fat) >= 0, JSON.stringify(n));
    }
    assert.deepEqual((await aim(800, 'protein')).want, { k: 'protein', least: true, part: 0.3, grams: 60 }); assert.equal(Math.round((await aim(800, 'carbs')).want.grams), 110); assert.deepEqual((await aim(800, 'lowcarb')).want, { k: 'carbs', least: false, part: 0.25, grams: 50 }); assert.equal(Math.round((await aim(900, 'lowfat')).want.grams), 20);
  });
  await check('ideas come close to the chosen calories and are what was asked for', async () => {
    const part = { protein: (n) => n.protein + 0.5 >= n.calories * 0.3 / 4, carbs: (n) => n.carbs + 0.5 >= n.calories * 0.55 / 4, lowcarb: (n) => n.carbs - 0.5 <= n.calories * 0.25 / 4, lowfat: (n) => n.fat - 0.5 <= n.calories * 0.2 / 9 }; // to the gram
    for (const kind of ['home', 'takeaway']) for (const calories of [300, 500, 700]) for (const focus of Object.keys(part)) {
      const { ideas } = await find({ wish: { calories, focus, kind } }); const good = ideas.filter((i) => !i.off.length);
      assert(good.length > 0, `${kind} ${calories} ${focus}`); assert(ideas[0].off.length === 0 || good[0].cost < ideas[0].cost + 0.35);
      for (const i of good) assert(part[focus](i.numbers) && i.numbers.calories <= calories * 1.05 + 25 && i.numbers.calories >= calories * 0.9 - 50, `${i.name} ${calories} ${focus} ${JSON.stringify(i.numbers)}`);
    }
    for (const [calories, least] of [[200, 3], [300, 6], [500, 8], [700, 6], [900, 3]]) { // the home-made meals that are low in carbs
      const { ideas } = await find({ wish: { calories, focus: 'lowcarb', kind: 'home' } }); assert(ideas.filter((i) => !i.off.length).length >= least, `${calories}: ${ideas.filter((i) => !i.off.length).map((i) => i.name)}`);
    }
    const [big] = (await find({ wish: { kind: 'home', calories: 1200 } })).ideas; assert(big.numbers.calories > 1080 && big.numbers.calories < 1300, String(big.numbers.calories));
  });
  await check('puts protein first, then calories, then carbs and fat', async () => {
    const share = { calories: 600, protein: 40, carbs: 60, fat: 22 };
    const d = (calories, protein, carbs, fat) => run('(S, a) => S.distance(...a)', [{ calories, protein, carbs, fat }, share]);
    const [exact, lowProtein, over, carbsOff] = [await d(600, 40, 60, 22), await d(600, 20, 80, 22), await d(680, 40, 80, 22), await d(600, 40, 80, 13)];
    assert(exact < 0.02 && exact < carbsOff && carbsOff < over && over < lowProtein, [exact, carbsOff, over, lowProtein].join());
    assert.deepEqual(await run('(S, a) => S.whatIsOff(...a)', [{ calories: 680, protein: 30, carbs: 60, fat: 34 }, share]), ['10 g short on protein', '80 calories over', '12 g over on fat']);
    assert.deepEqual(await run('(S, a) => S.whatIsOff(...a)', [{ calories: 600, protein: 60, carbs: 60, fat: 22 }, share]), []);
  });
  await check('every idea adds up, has all its numbers, and says what it changed', async () => {
    const bad = await run(`async (S, T) => {
      const F = await import('./js/foods.js'); const list = await F.loadFoods(); const shops = await F.loadShops(); const bad = []; let seen = 0;
      for (const [now, eaten, calories, focus] of [['breakfast', 0, 500, 'day'], ['lunch', 500, 600, 'protein'], ['dinner', 1100, 650, 'carbs'], ['dinner', 0, 1200, 'day'], ['snack', 1800, 200, 'lowcarb'], ['dinner', 2100, 300, 'lowfat']]) {
        const { ideas, left } = await S.findIdeas({ wish: { calories, focus, kind: 'either' }, now, targets: T, eaten: { calories: eaten, protein: eaten * 0.06, carbs: eaten * 0.1, fat: eaten * 0.04 } });
        for (const i of ideas) {
          seen++;
          const t = i.build ? (i.build.shop ? F.totalOfOrder(i.build, shops.find((s) => s.id === i.build.shop)) : F.totalOfBuild(i.build, list))
            : i.type === 'food' ? F.amountOf(list.byId.get(i.food), F.portionsOf(list.byId.get(i.food))[i.portion], 1) : S.addUp(S.homeItems(i.meal, i.amounts));
          for (const k of ['calories', 'protein', 'carbs', 'fat']) if (!Number.isFinite(i.numbers[k]) || Math.abs(t[k] - i.numbers[k]) > 0.01 || Math.abs(left[k] - t[k] - i.after[k]) > 0.11) bad.push([i.name, k, t[k], i.numbers[k], i.after[k]]);
          if (!i.source) bad.push([i.name, 'no source']);
          if (i.says.length > 2) bad.push([i.name, i.says]);
          if (i.build?.shop) { const shop = shops.find((s) => s.id === i.build.shop); for (const k of Object.keys(i.build.parts)) if (F.looksWrong(shop.byKey.get(k), i.build.size)) bad.push([i.name, k, 'looks wrong']); }
          if (i.type === 'food' && list.byId.get(i.food).odd) bad.push([i.name, 'looks wrong']);
          if (i.type === 'home') i.amounts.forEach((n, at) => { const p = i.meal.foods[at]; if ((n % p.step > 1e-9 && n !== p.most) || n > Math.min(p.most, p.normal * (calories > 700 ? 2.5 : 1.5) + p.step) || n < Math.min(p.step, p.normal * 0.5 - p.step)) bad.push([i.name, p.name, n]); });
        }
      }
      return { bad, seen };
    }`, T);
    assert.deepEqual(bad.bad, []); assert(bad.seen > 300, String(bad.seen));
  });
  await check('Quick, Easy, Whole foods and Takeaway do what they say', async () => {
    const home = await find({ wish: { kind: 'home', quick: true, easy: true } });
    assert(home.ideas.length > 2 && home.ideas.every((i) => i.type === 'home' && i.meal.quick && i.meal.easy));
    const either = await find({ wish: { quick: true } });
    assert(either.ideas.some((i) => i.place) && either.ideas.every((i) => i.place || i.meal.quick)); // restaurants are not filtered by it
    const natural = await find({ wish: { whole: true } }); assert(natural.ideas.length && natural.ideas.every((i) => i.meal?.whole)); // restaurants never count
    const out = await find({ wish: { kind: 'takeaway' } }); assert(out.ideas.every((i) => i.place));
    assert.deepEqual([...new Set(out.ideas.map((i) => i.place))].sort(), ['chipotle', 'dominos', 'jjbean', 'keg', 'kfc', 'subway', 'tims', 'whitespot']);
    assert.equal(new Set(out.ideas.slice(0, 3).map((i) => i.place)).size, 3); // three different places
  });
  await check('KFC: ideas are real meals, counted, and Never suggest knows it is chicken', async () => {
    const ideas = async (never = [], calories = 600) => (await find({ wish: { kind: 'takeaway', calories }, now: 'dinner', never, closed: ['keg', 'subway', 'chipotle', 'whitespot', 'dominos', 'jjbean', 'tims'] })).ideas;
    const some = await ideas(); assert(some.length > 10 && some.every((i) => i.build.shop === 'kfc' && i.says.length <= 1)); assert(some.some((i) => /2 × Original Recipe drumstick/.test(i.name)) && some.some((i) => /Zinger/.test(i.name)));
    assert(!some.some((i) => /Pepsi|dip|large|20 wings/i.test(i.name))); for (const never of ['meat', 'eggs', 'dairy', 'gluten', 'chicken']) assert.deepEqual((await ideas([never])).map((i) => i.name), []);
  });
  await check('White Spot: ideas suit the meal, never use a wrong number, and Never suggest is careful', async () => {
    const ideas = async (now, never = []) => (await find({ wish: { kind: 'takeaway', calories: 700 }, now, never, closed: ['keg', 'subway', 'chipotle', 'kfc', 'dominos', 'jjbean', 'tims'] })).ideas;
    const [morning, lunch] = [await ideas('breakfast'), await ideas('lunch')]; const names = (l) => l.map((i) => i.name).join('; ');
    assert(/omelette|benedict|benny|hash|Sunny|breakfast/i.test(names(morning.slice(0, 6))), names(morning.slice(0, 6))); assert(/burger/.test(names(lunch)) && !/benedict|pancakes/i.test(names(lunch))); assert(!/Sirloin|vegan|Pirate/.test(names([...morning, ...lunch])));
    assert([...morning, ...lunch].every((i) => i.build.shop === 'whitespot' && i.says.length <= 1)); assert(lunch.some((i) => i.says.length && Object.keys(i.build.parts).length === 2));
    const meatless = names([...await ideas('lunch', ['meat']), ...await ideas('breakfast', ['meat'])]); assert(meatless && !/Legendary|Double Double|bigger|BC chicken|Club|beef|benedict$|Denver|Cheesesteak/i.test(meatless.replace(/Charred tomato & spinach benedict/g, '')), meatless);
    assert(!/steelhead|prawn|shrimp|salmon|fish/i.test(names(await ideas('lunch', ['fish'])))); assert(!/Thai|Panang/.test(names(await ideas('lunch', ['nuts']))));
  });
  await check('The Keg: steaks come with a side, wrong numbers are left out, and its allergens count', async () => {
    const ideas = async (never = [], calories = 700) => (await find({ wish: { kind: 'takeaway', calories }, now: 'dinner', never, closed: ['subway', 'chipotle', 'kfc', 'dominos', 'jjbean', 'tims', 'whitespot'] })).ideas; const names = (l) => l.map((i) => i.name).join('; ');
    const all = await ideas(); assert(all.length > 5 && all.every((i) => i.place === 'keg' && i.says.length <= 1)); assert(all.some((i) => /sirloin|striploin|filet/i.test(i.name) && i.says.length)); assert(!/Oscar|BBQ pork|Mushroom truffle|Kids|Mini/.test(names(all)), names(all));
    assert(all.filter((i) => /Teriyaki bowl|sandwich|salmon/i.test(i.name)).every((i) => !i.says.length)); // it doesn't say if a side is included
    assert(!/lobster|crab|Caesar|salmon|tuna|Santa Fe|Fried chicken/i.test(names(await ideas(['fish'])))); assert(!/Pistachio/.test(names(await ideas(['nuts'], 900)))); assert(!/steak|sirloin|filet|rib|burger|striploin|chicken/i.test(names(await ideas(['meat']))));
    const noMustard = names(await ideas(['mustard'])); assert(noMustard && !/burger|Cobb|Baja|Honey/i.test(noMustard), noMustard);
  });
  await check('Tim Hortons: ideas suit the meal, and Never suggest knows what is in them', async () => {
    const names = async (now, never = []) => (await find({ wish: { kind: 'takeaway', calories: { snack: 250, breakfast: 400 }[now] ?? 600 }, now, never, closed: ['keg', 'subway', 'chipotle', 'kfc', 'dominos', 'jjbean', 'whitespot'], eaten: { calories: 500, protein: 20, carbs: 50, fat: 20 } })).ideas.map((i) => i.name).join('; ');
    const [breakfast, lunch, snack] = [await names('breakfast'), await names('lunch'), await names('snack')];
    assert(/English muffin/.test(breakfast) && !/donut/.test(breakfast) && breakfast.indexOf('English muffin') < breakfast.indexOf('loaded')); assert(/loaded bowl/.test(lunch) && !/donut|coffee|Capp|English muffin/.test(lunch)); assert(/Protein latte/.test(snack) && !/Iced Capp|quencher|syrup$/.test(snack));
    assert(/parfait/i.test(snack) && /Reese/.test(snack)); assert(!/parfait|Reese|pecan|walnut/i.test(await names('snack', ['nuts']))); // the allergen sheet says so
    const noMeat = await names('lunch', ['meat']); assert(/veggie loaded wrap/.test(noMeat) && !/chicken|steak|ham |BLT|Supreme|Chili/i.test(noMeat)); assert(!/BELT|sausage|bacon/i.test(await names('breakfast', ['meat'])));
    assert(/chowder/.test(snack) && !/chowder/.test(await names('snack', ['fish'])));
  });
  await check('restaurants that are off never show, also in saved meals', async () => {
    const saved = [{ id: 'a', name: 'My usual', items: [{ name: 'Subway sub: Chicken', calories: 700, protein: 47, carbs: 62, fat: 27, build: { size: 'six', menu: null, parts: {} } }] }];
    const r = await find({ saved, closed: ['subway', 'dominos'] });
    assert(r.ideas.length > 10 && !r.ideas.some((i) => ['subway', 'dominos'].includes(i.place) || i.type === 'saved'));
    assert((await find({ saved })).ideas.some((i) => i.type === 'saved'));
  });
  await check('Never suggest hides by name, ingredient and kind of food', async () => {
    const saved = [{ id: 'a', name: 'Friday', items: [{ name: 'Pasta with mushrooms', calories: 700, protein: 47, carbs: 62, fat: 27 }] }];
    const all = async (never) => { const list = []; for (const now of ['breakfast', 'dinner', 'snack']) list.push(...(await find({ wish: { calories: now === 'snack' ? 250 : 650 }, now, never, saved })).ideas); return list; };
    const everything = await all([]); assert(everything.some((i) => /mushroom/i.test(i.texts.join())) && everything.some((i) => i.type === 'saved'));
    const left = await all(['mushroom']); assert(left.length < everything.length && !left.some((i) => /mushroom/i.test(i.texts.join())));
    const names = async (never) => (await all([never])).map((i) => i.name).join('; ');
    const [meat, fish, dairy, eggs, nuts, gluten] = [await names('meat'), await names('fish'), await names('dairy'), await names('eggs'), await names('nuts'), await names('gluten')];
    for (const [text, no] of [[meat, /chicken(?! noodle)|steak|ham\b|turkey|bolognese|pepperoni|meat|bacon|b\.m\.t|cold cut/i], [fish, /tuna|salmon|cod\b|shrimp/i], [dairy, /chees|yogurt|pizza|parfait|croissant(?!.*vegan)/i], [eggs, /\begg(?! roll)|mayo|caesar/i], [nuts, /almond|peanut|walnut|pecan|\bnut\b/i], [gluten, /sandwich(?!.*gluten)|bagel|spaghetti|pizza|pita\b|muffin(?! \(gluten)/i]]) assert.doesNotMatch(text.replace(/Pita Pit/g, ''), no);
    for (const text of [meat, fish, dairy, eggs, nuts, gluten]) assert(text.split('; ').length > 8);
    assert.equal(await run('(S) => S.countHidden("mushrom", [])'), 0); assert(await run('(S) => S.countHidden("mushrooms", [])') > 3);
  });
  await check('saved meals: first when as good, by their mark, and never with a missing number', async () => {
    const item = { name: 'Dish', calories: 700, protein: 47, carbs: 62, fat: 27 };
    const saved = [{ id: 'a', name: 'Out', kind: 'takeaway', items: [item] }, { id: 'b', name: 'In', kind: 'home', items: [item] }, { id: 'c', name: 'Any', items: [item] }, { id: 'd', name: 'Gap', items: [item, { ...item, fat: null }] }];
    const eaten = { calories: 1100, protein: 60, carbs: 120, fat: 45 };
    const names = async (kind) => { const r = await find({ wish: { kind, calories: 700 }, saved, eaten }); return [r.ideas.filter((i) => i.type === 'saved').map((i) => i.name).sort().join(), r.unread.join(), r.ideas[0].type]; };
    assert.deepEqual(await names('either'), ['Any,In,Out', 'Gap', 'saved']); assert.deepEqual(await names('takeaway'), ['Any,Out', 'Gap', 'saved']); assert.deepEqual(await names('home'), ['Any,In', 'Gap', 'saved']);
  });
  await check('over the calories it still aims for what was chosen', async () => {
    const eaten = { calories: 2050, protein: 80, carbs: 230, fat: 80 };
    const r = await find({ eaten, wish: { calories: 200 } }); assert(r.share.protein > 20); // short on protein, so the ideas have a lot of it
    assert(r.ideas.slice(0, 3).every((i) => i.numbers.calories <= 260 && i.numbers.protein >= 12 && i.after.calories < 0), JSON.stringify(r.ideas.slice(0, 3).map((i) => i.numbers)));
  });
}

async function suggestScreens(t) {
  const { page, url, h1, has, tab, toast, shot, noSideways, noCuts } = t;
  const at = (hour) => page.clock.setFixedTime(new Date(new Date().setHours(hour, 0, 0, 0)));
  const press = (name) => page.getByRole('button', { name, exact: true }).click();
  const on = (name) => page.locator(`button[aria-pressed=true]`, { hasText: name }).count();
  const seen = async (name) => { await noSideways(); await noCuts(name); await shot(name); };
  const stored = (store) => page.evaluate((s) => new Promise((ok) => { const r = indexedDB.open('calorie-tracker'); r.onsuccess = () => { const q = r.result.transaction(s).objectStore(s).getAll(); q.onsuccess = () => { r.result.close(); ok(q.result); }; }; }), store);
  const count = async () => (await stored('entries')).length;
  const open = async (kind) => { await tab('Today'); await page.getByText('Suggest a meal', { exact: true }).click(); await h1('Suggest a Meal'); if (kind) await press(kind); await page.getByText('Show ideas').click(); await page.locator('.ideas li').nth(2).waitFor(); };
  await at(17);
  await check('without targets it says so and links to them', async () => {
    await page.goto(url); await page.getByText('Suggest a meal', { exact: true }).click(); await has('needs your daily targets first'); await seen('60-no-targets');
    await page.getByText('Set your targets').click(); await h1('Settings');
  });
  await check('the calories and what matters most can be chosen, and the choices are remembered', async () => {
    await t.imp({ ...SAMPLE, meals: [{ id: 'm1', name: 'Rice bowl', items: [{ name: 'Rice bowl', calories: 840, protein: 55, carbs: 78, fat: 33 }], createdAt: 5, updatedAt: 5 }] }); await toast('6 added');
    await tab('Today'); await shot('61-today'); const [a, b] = [await page.locator('.dock .btn').nth(0).boundingBox(), await page.locator('.dock .btn').nth(1).boundingBox()]; assert(Math.abs(a.width - b.width) < 2 && a.height < 50 && b.height < 50);
    await page.getByText('Suggest a meal', { exact: true }).click(); await h1('Suggest a Meal'); assert.equal(await on('Fits my day'), 1); assert.equal(await on('Either'), 1); await seen('62-suggest');
    assert.equal(await page.getByText('Something small').count(), 0); const box = page.locator('#calories'); const start = Number(await box.inputValue()); assert(start % 50 === 0 && start >= 200); await has(/You have [\d,]+ left today/);
    assert.deepEqual([await box.getAttribute('min'), await box.getAttribute('max')], ['200', '1000']);
    const bar = await box.boundingBox(); assert(bar.height >= 44); const spot = (n) => [bar.x + 14 + (bar.width - 28) * (n - 200) / 800, bar.y + bar.height / 2]; await page.mouse.move(...spot(start)); await page.mouse.down(); await page.mouse.move(...spot(600), { steps: 8 }); await has('About 600 calories'); assert.equal(await page.locator('.slidehead b').innerText(), '600'); await page.mouse.up();
    await box.press('ArrowRight'); await has('About 650 calories'); await box.fill('1000'); await has('About 1,000 calories');
    await box.fill('600'); await press('High protein'); await has('At least 45 g protein'); await press('Low carb'); await has('At most 38 g carbs'); await press('High carb'); await has('At least 83 g carbs'); await seen('62-high-carb');
    await page.getByText('Show ideas').click(); await has('Aiming for about 600 calories. At least 83 g carbs.'); await seen('63-high-carb'); await page.locator('.back').click(); await h1('Suggest a Meal'); assert.equal(await box.inputValue(), '600'); assert.equal(await on('High carb'), 1);
    await page.setViewportSize({ width: 320, height: 568 }); await seen('62-small'); await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('.filter', { hasText: 'Quick' }).click(); await press('Home-made');
    await page.waitForTimeout(200); await page.reload(); await h1('Suggest a Meal'); assert.equal(await on('Home-made'), 1); assert.equal(await on('Quick'), 1); assert.equal(await on('High carb'), 1); await press('Fits my day');
    await press('Takeaway'); await has('Whole foods are off for takeaway'); assert.equal(await page.locator('.wishes .filter').count(), 0); await press('Either'); assert.equal(await on('Quick'), 1); await page.locator('.filter', { hasText: 'Quick' }).click();
    await at(17);
  });
  await check('shows three ideas, then others, and logs nothing by itself', async () => {
    await open(); assert.equal(await page.locator('.ideas li').count(), 3); assert.equal(await page.locator('.ideas .name').first().innerText(), 'Rice bowl'); assert.equal(await page.getByText('Leaves ').count(), 3); assert.equal(await page.locator('.ideas').getByText('Source:').count(), 3); await seen('63-ideas');
    const first = await page.locator('.ideas .name').allInnerTexts(); await press('Show me others'); await page.waitForFunction((x) => document.querySelector('.ideas .name').textContent !== x, first[0]);
    assert(!(await page.locator('.ideas .name').allInnerTexts()).some((n) => first.includes(n))); await seen('64-others'); assert.equal(await count(), 5);
  });
  await check('a home-made idea can be changed, saved and added', async () => {
    await open('Home-made'); await page.locator('.ideas a').nth(1).click(); await page.locator('.foods li').first().waitFor(); await has('a rough time'); await seen('65-home');
    const name = await page.locator('h1').innerText(); const total = () => page.locator('.sum b').innerText(); const before = await total();
    await page.locator('.foods [aria-label^=More]').first().click(); assert.notEqual(await total(), before);
    const less = page.locator('.foods li').nth(1).locator('[aria-label^=Less]'); while (await less.isEnabled()) await less.click(); await has('Left out');
    await press('Save for next time'); await toast(`Saved ${name}`); const kept = (await stored('meals')).find((m) => m.name === name); assert.equal(kept.kind, 'home'); assert.equal(await count(), 5);
    const now = await total(); await press('Add to today'); await h1('Today'); await toast(`Added ${name}`); const entry = (await stored('entries')).find((e) => e.name === name);
    assert.equal(`${entry.calories.toLocaleString()} calories`, now); assert.equal(entry.items.length, kept.items.length); assert(entry.items.every((i) => i.source.startsWith('Canadian Nutrient File')));
    await page.locator('#toast').getByText('Undo').click(); await page.waitForFunction((n) => !document.querySelector('.list').textContent.includes(n), name);
  });
  await check('a restaurant idea opens in the builder and stays changeable', async () => {
    await open('Takeaway'); const swap = page.locator('.ideas a', { has: page.locator('.swap') });
    for (let i = 0; i < 8 && !await swap.count(); i++) { await press('Show me others'); await page.waitForTimeout(150); }
    const calories = await swap.first().locator('.cal').innerText(); await swap.first().click(); await has('Suggested with'); await seen('66-order'); assert.equal((await page.locator('.sum b').innerText()).replace(/\D/g, ''), calories.replace(/\D/g, ''));
    await press('Save for next time'); await toast('It’s in Saved Meals'); assert((await stored('meals')).some((m) => m.kind === 'takeaway' && m.items[0].build)); assert.equal(await count(), 5);
    await press('Add to today'); await h1('Today'); const entry = (await stored('entries')).at(-1) && (await stored('entries')).find((e) => e.build); assert.equal(String(entry.calories), calories.replace(/\D/g, ''));
    await page.goto(`${url}#edit/${entry.id}`); await page.getByText('Change ingredients').click(); await page.locator('.groups summary').first().waitFor(); await press('Save changes'); await toast('Changes saved');
    await page.locator('.list').getByText(entry.name).click(); await page.getByText('Delete food').click(); await h1('Today');
  });
  await check('a saved meal can be added as it is or in another amount', async () => {
    await open('Either'); await page.locator('.ideas').getByText('Rice bowl', { exact: true }).first().click(); await h1('Rice bowl'); assert.equal(await page.getByText('Save for next time').count(), 0);
    await page.locator('[aria-label="More Rice bowl"]').click(); await has('1.5 × 1 helping'); await has('1,260 calories'); await page.getByText('Save for next time').waitFor(); await seen('67-saved');
    await page.locator('[aria-label="Less Rice bowl"]').click(); await press('Add to today'); await has('1,760 of 2,000');
  });
  await check('says when nothing fits, and when the calories are used up', async () => {
    await page.getByText('Suggest a meal', { exact: true }).click(); await page.getByRole('button', { name: 'Use all 240' }).click(); await has('About 240 calories'); assert.equal(await page.getByRole('button', { name: /^Use all/ }).count(), 0);
    await t.addFood({ name: 'Oil', calories: 180, protein: 0, carbs: 0, fat: 20 }); await page.getByText('Suggest a meal', { exact: true }).click(); await h1('Suggest a Meal'); await has('That’s 140 more than the 60 you have left today'); const leave = (value) => page.evaluate((v) => new Promise((ok) => { const r = indexedDB.open('calorie-tracker'); r.onsuccess = () => { const store = r.result.transaction('settings', 'readwrite').objectStore('settings'); (v ? store.put({ key: 'leaveOut', value: v }) : store.delete('leaveOut')).onsuccess = () => { r.result.close(); ok(); }; }; }), value);
    await leave({ closed: ['keg', 'subway', 'chipotle', 'kfc', 'jjbean', 'tims', 'whitespot'], never: [], updatedAt: 1 }); await page.locator('#calories').fill('950'); await press('Low fat'); await press('Takeaway'); await page.getByText('Show ideas').click(); await has('Nothing fits this well'); assert(await page.locator('.ideas .off').count() > 0); await has(/over on fat|calories under/); await seen('68-nothing-fits'); await leave(null); await page.locator('.back').click(); await press('Fits my day'); await press('Either');
    await t.addFood({ name: 'Cake', calories: 400, protein: 4, carbs: 50, fat: 20 }); await open(); await has('You’ve reached your calories for today, 340 over'); assert.equal(await page.getByText(/Takes you [\d,]+ calories over/).count(), 3); await seen('69-over');
    await page.locator('.back').click(); await h1('Suggest a Meal'); assert.equal(await page.locator('#calories').inputValue(), '200'); await has('You’ve reached your calories for today, 340 over'); assert.equal(await page.getByRole('button', { name: /^Use all/ }).count(), 0);
  });
  await check('Settings: restaurants and Never suggest, which carry on the list', async () => {
    await page.getByText('Restaurants and foods to leave out').click(); await h1('Settings'); assert(await page.locator('#leaveout').evaluate((el) => Math.abs(el.getBoundingClientRect().top) < 200)); assert.equal(await page.locator('#leaveout .filter[aria-pressed=true]').count(), 8); await has('Don’t rely on it for allergies');
    await page.locator('[name=protein]').fill('121'); await page.locator('#leaveout .filter', { hasText: 'Domino’s' }).click();
    const add = async (word) => { await page.locator('[name=never]').fill(word); await press('Add'); };
    await add('Mushrooms'); await toast('Meals with mushrooms won’t be suggested'); await add('mushrom'); await toast('Check the spelling'); await add('egg'); assert.equal(await on('Eggs'), 1); await add(' '); await has('Type a food'); await press('Fish');
    assert.equal(await page.locator('[name=protein]').inputValue(), '121'); await page.locator('[name=protein]').fill('120'); await page.locator('#leaveout').scrollIntoViewIfNeeded(); await seen('70-leave-out');
    await page.getByRole('button', { name: 'Remove mushrom', exact: true }).click(); await page.waitForTimeout(150); await page.reload(); await h1('Settings'); assert.deepEqual(await page.locator('.words .name').allInnerTexts(), ['mushrooms']);
    const out = (await stored('settings')).find((s) => s.key === 'leaveOut').value; assert.deepEqual([out.closed, out.never], [['dominos'], ['mushrooms', 'eggs', 'fish']]);
    await page.locator('.back').click(); await h1('Suggest a Meal'); await page.getByText('Show ideas').click(); await page.locator('.ideas li').first().waitFor(); assert(!(await page.locator('.ideas').innerText()).includes('Domino’s'));
  });
  await check('backups carry the choices and marks, and importing never drops a word', async () => {
    await tab('Saved Meals'); await page.locator('.meals').getByText('Rice bowl').click(); await h1('Change Meal'); await press('Home-made'); await seen('71-mark'); await press('Save meal'); await toast('Saved Rice bowl');
    await tab('Settings'); const [file] = await Promise.all([page.waitForEvent('download'), press('Export Backup')]); const saved = JSON.parse(fs.readFileSync(await file.path(), 'utf8'));
    assert.equal(saved.format, 14); assert.deepEqual(saved.leaveOut.never, ['mushrooms', 'eggs', 'fish']); assert.deepEqual(saved.leaveOut.closed, ['dominos']); assert.equal(saved.meals.find((m) => m.id === 'm1').kind, 'home');
    const now = async () => { const v = (await stored('settings')).find((s) => s.key === 'leaveOut')?.value; return v && [v.closed, v.never]; };
    const imp = async (d) => { await t.imp({ app: 'calorie-tracker', entries: [], ...d }); await toast('Import done'); await page.evaluate(() => { document.getElementById('toast').hidden = true; document.getElementById('toast').textContent = ''; }); };
    for (const format of [1, 2, 3]) { await imp({ format }); assert.deepEqual(await now(), [['dominos'], ['mushrooms', 'eggs', 'fish']]); } // old backups know nothing about it
    await imp({ format: 4, leaveOut: { closed: ['jjbean'], never: ['olive'], updatedAt: 1 } }); assert.deepEqual(await now(), [['dominos'], ['mushrooms', 'eggs', 'fish', 'olive']]);
    await at(18);
    await imp({ format: 4, leaveOut: { closed: ['subway', 'nowhere', 5], never: [], updatedAt: Date.now() + 1e9 } }); assert.deepEqual(await now(), [['subway'], ['mushrooms', 'eggs', 'fish', 'olive']]);
    await imp({ format: 4, leaveOut: { closed: 'x', never: [null, 7, '  ', { a: 1 }], updatedAt: 'x' } }); assert.deepEqual((await now())[1], ['mushrooms', 'eggs', 'fish', 'olive']);
    await page.evaluate(() => new Promise((ok) => { const r = indexedDB.open('calorie-tracker'); r.onsuccess = () => { const tx = r.result.transaction(['settings', 'meals'], 'readwrite'); tx.objectStore('settings').delete('leaveOut'); tx.objectStore('meals').clear(); tx.oncomplete = () => { r.result.close(); ok(); }; }; }));
    await imp(saved); assert.deepEqual(await now(), [['dominos'], ['mushrooms', 'eggs', 'fish']]); assert.equal((await stored('meals')).find((m) => m.id === 'm1').kind, 'home'); // onto an empty phone
    await t.imp({ ...saved, format: 15 }); await toast('newer version');
  });
  await check('works offline', async () => {
    await page.evaluate(() => navigator.serviceWorker.ready); await page.reload(); await page.waitForFunction(() => navigator.serviceWorker.controller);
    t.server.closeAllConnections(); await new Promise((r) => t.server.close(r));
    await page.goto(url); await h1('Today'); await open('Home-made'); await page.locator('.ideas a').first().click(); await page.locator('.foods li').first().waitFor(); const before = await count(); await press('Add to today'); await h1('Today'); assert.equal(await count(), before + 1);
    await open('Takeaway'); await page.locator('.ideas a').first().click(); await page.locator('.sum b').waitFor();
    await new Promise((r) => t.server.listen(Number(new URL(url).port), r));
  });
}

async function upgradeFromVersion10(t) {
  const { page, url, tab, has } = t;
  const V10 = 'd78a2f5';
  try { execSync(`git cat-file -e ${V10}^{commit}`, { cwd: ROOT, stdio: 'ignore' }); } catch { console.log('SKIP upgrade from version 10: that commit is not in this copy'); return; }
  const old = Object.fromEntries(['index.html', 'sw.js', 'js/app.js', 'js/db.js', 'js/foods.js', 'css/styles.css'].map((f) => [f, execSync(`git show ${V10}:${f}`, { cwd: ROOT })]));
  await check('updating from version 10 changes nothing that was saved', async () => {
    t.edit = (file, body) => old[file] ?? body;
    await page.goto(url); await page.evaluate(() => navigator.serviceWorker.ready); await page.waitForFunction(() => navigator.serviceWorker.controller);
    const dump = () => page.evaluate(() => new Promise((ok) => { const r = indexedDB.open('calorie-tracker'); r.onsuccess = () => { const names = ['entries', 'meals', 'scanned', 'settings']; const tx = r.result.transaction(names); const all = names.map((s) => tx.objectStore(s).getAll()); tx.oncomplete = () => { const v = r.result.version; r.result.close(); ok(JSON.stringify([v, names, all.map((a) => a.result)])); }; }; }));
    await tab('Settings'); assert.equal(await page.locator('#leaveout').count(), 0);
    await t.imp({ ...SAMPLE, format: 3, meals: [{ id: 'm1', name: 'Usual lunch', price: 4, items: [{ name: 'Soup', calories: 200, protein: 5, carbs: 30, fat: 4 }], createdAt: 5, updatedAt: 5 }] }); await t.toast('6 added'); await tab('Today'); await has('920 of 2,000');
    const before = await dump(); assert(before.includes('Usual lunch'));
    t.edit = (_file, body) => body;
    await page.evaluate(() => { window.oldPage = true; document.dispatchEvent(new Event('visibilitychange')); });
    await page.waitForFunction(() => !window.oldPage); await has('920 of 2,000'); await page.getByText('Suggest a meal', { exact: true }).waitFor();
    assert.equal(withoutMarks(await dump()).replace(/^\[\d+/, '['), before.replace(/^\[\d+/, '[')); // only the version of the storage goes up
  });
}

async function upgradeFromVersion5(t) {
  const { page, url, tab, has } = t;
  const V5 = 'bcf0f3e';
  try { execSync(`git cat-file -e ${V5}^{commit}`, { cwd: ROOT, stdio: 'ignore' }); } catch { console.log('SKIP upgrade from version 5: that commit is not in this copy'); return; }
  const old = Object.fromEntries(['index.html', 'sw.js', 'js/app.js', 'js/db.js', 'js/foods.js', 'css/styles.css'].map((f) => [f, execSync(`git show ${V5}:${f}`, { cwd: ROOT })]));
  await check('updating from version 5 keeps the log, saved meals, targets and colour', async () => {
    t.edit = (file, body) => old[file] ?? body;
    await page.goto(url); await page.evaluate(() => navigator.serviceWorker.ready); await page.waitForFunction(() => navigator.serviceWorker.controller);
    const dump = () => page.evaluate(() => new Promise((ok, no) => { const r = indexedDB.open('calorie-tracker'); r.onerror = no; r.onsuccess = () => { const tx = r.result.transaction(['entries', 'meals', 'settings']); const all = ['entries', 'meals', 'settings'].map((s) => tx.objectStore(s).getAll()); tx.oncomplete = () => { const v = r.result.version; r.result.close(); ok({ v, data: JSON.stringify(all.map((a) => a.result)) }); }; }; }));
    await tab('Settings'); await page.getByRole('button', { name: 'Violet', exact: true }).click();
    await t.imp({ ...SAMPLE, format: 2, meals: [{ id: 'm1', name: 'Usual lunch', price: null, items: [{ name: 'Soup', calories: 200, protein: 5, carbs: 30, fat: 4 }], createdAt: 5, updatedAt: 5 }] }); await t.toast('6 added'); await t.addFood({ name: 'Old toast', calories: 80 }); await has('1,000 of 2,000');
    const before = await dump(); assert.equal(before.v, 2); assert(before.data.includes('Usual lunch') && before.data.includes('violet'));
    t.edit = (_file, body) => body;
    await page.evaluate(() => { window.oldPage = true; document.dispatchEvent(new Event('visibilitychange')); });
    await page.waitForFunction(() => !window.oldPage); await has('1,000 of 2,000'); await tab('Add Food'); await has('Scan a barcode');
    const after = await dump(); assert.equal(after.v, 5); assert.equal(withoutMarks(after.data), before.data);
    await tab('Saved Meals'); await has('Usual lunch');
  });
}

async function backAndMeals(t) {
  const { page, seed, h1, tab, has, toast, shot, noSideways } = t;
  const press = (name) => page.getByRole('button', { name, exact: true }).click();
  const back = () => page.getByRole('link', { name: 'Back', exact: true }).click();
  const link = (name) => page.locator('main').getByRole('link', { name, exact: true }).click();
  await seed();
  await check('main screens have no back arrow, and every other screen goes up one', async () => {
    for (const name of Object.keys(TABS)) { await tab(name); assert.equal(await page.locator('.back').count(), 0, name); }
    await tab('History'); await page.locator('.days').getByText('Yesterday').click(); await h1('Yesterday');
    await page.locator('.list').getByText('Pizza').click(); await h1('Edit Food'); await back(); await h1('Yesterday');
    await page.getByText('Add food to this day').click(); await h1('Add Food'); await back(); await h1('Yesterday'); await back(); await h1('History');
    await tab('Add Food'); await page.locator('[name=name]').fill('banana'); await page.locator('.results li').first().click(); await h1('Banana (raw)');
    const box = await page.locator('.back').boundingBox(); assert(box.x < 40 && box.y < 40 && box.width >= 44 && box.height >= 44);
    await back(); await h1('Add Food'); assert.equal(await page.locator('[name=name]').inputValue(), 'banana');
  });
  await check('no box is drawn around the title', async () => { // browsers draw one when moving by keyboard, and iPhones at other times too
    await tab('Settings');
    for (const name of Object.keys(TABS)) { await page.locator(`.tabs [data-tab=${TABS[name]}]`).focus(); await page.keyboard.press('Enter'); await h1(name); await page.waitForFunction(() => document.activeElement?.tagName === 'H1'); assert.equal(await page.locator('h1').evaluate((el) => getComputedStyle(el).outlineStyle), 'none', name); }
  });
  await check('back goes at once, without asking or saving', async () => {
    await tab('Today'); await page.locator('.list').getByText('Chicken wrap').click(); await h1('Edit Food'); await page.locator('[name=calories]').fill('1');
    await back(); await h1('Today'); await has('920 of 2,000'); assert(await page.locator('#toast').isHidden());
  });
  await check('creates a meal from Add Food with a restaurant order, and logs it', async () => {
    await tab('Add Food'); assert.equal(await page.getByText('Build your own Subway').count(), 0); await press('Create a meal'); await h1('Create a Meal');
    await back(); await h1('Add Food'); await press('Create a meal'); // nothing was in it, so nothing is unfinished
    await link('Build from a restaurant'); await h1('Pick a Restaurant'); await shot('23-restaurants'); await back(); await h1('Create a Meal');
    await link('Build from a restaurant'); await page.locator('.list').getByText('Subway').click(); await h1('Subway'); await link('Start from scratch'); await h1('Build Your Subway');
    const open = () => page.locator('.groups details[open] summary b').allInnerTexts(); const sauces = page.locator('summary', { hasText: 'Sauces' });
    await page.locator('summary', { hasText: 'Veggies' }).click(); await sauces.scrollIntoViewIfNeeded(); const y = (await sauces.boundingBox()).y; await sauces.click(); assert.deepEqual(await open(), ['Sauces']);
    assert(Math.abs((await sauces.boundingBox()).y - y) < 2, 'the heading moved'); await sauces.click(); assert.deepEqual(await open(), []);
    await page.locator('summary', { hasText: 'Meat and protein' }).click(); await page.locator('.part').filter({ hasText: 'Turkey Breast' }).click();
    await press('Add to meal'); await h1('Create a Meal');
    await link('Add a food'); await h1('Add to Meal'); await page.locator('[name=name]').fill('Cola'); await t.byHand(); await page.locator('[name=calories]').fill('140'); await press('Add to meal');
    await h1('Create a Meal'); await noSideways(); await shot('24-create-meal');
    await back(); await h1('Add Food'); await press('Finish your meal'); await h1('Create a Meal'); assert.equal(await page.locator('.items li').count(), 2); // back keeps it
    await press('Add to today'); await h1('Today'); await has('Subway sub: Turkey Breast + 1 more'); await has('1,340 of 2,000'); // 210 + 70 + 140
    await tab('Saved Meals'); await has('Save an order you have often'); await press('Create a meal'); await h1('Create a Meal'); // logging it did not save it, and it is finished
    assert.equal(await page.locator('.items li').count(), 0); await press('Discard meal'); await h1('Saved Meals');
  });
}

// Totals worked out by hand from each restaurant's published numbers.
async function templates(t) {
  const { page, url, seed, h1, tab, has, toast, shot, noSideways } = t;
  const press = (name) => page.getByRole('button', { name, exact: true }).click();
  const open = (name) => page.locator('summary').filter({ has: page.locator('b').getByText(name, { exact: true }) }).click();
  const part = (name) => page.locator('details[open] .part').filter({ has: page.getByText(name, { exact: true }) }).click();
  const sum = async (text) => { try { await page.locator('.sum', { hasText: text }).waitFor(); } catch { assert.equal(await page.locator('.sum').innerText(), text); } };
  await seed();
  // The restaurants' own numbers for finished items, plus or minus the ingredients changed.
  await check('starts a pizza from the Domino’s menu, changes it, and keeps it through a backup', async () => {
    const eaten = (text) => page.locator('.slices', { hasText: text }).waitFor();
    const lines = (text) => page.locator('.rough', { hasText: text }).waitFor();
    const pressed = () => page.locator('.picks [aria-pressed=true]').allInnerTexts();
    await page.setViewportSize({ width: 390, height: 844 });
    await tab('Add Food'); await page.locator('[name=name]').fill('dominos'); await page.getByText('Build a Domino’s order').click(); await h1('Domino’s'); await noSideways(); await t.noCuts('Start'); await shot('35-start');
    await open('Pizza'); assert.equal(await page.locator('details[open] li').count(), 18); await has('Ham, pineapple'); await shot('36-start-pizza');
    await page.getByText('Hawaiian pizza').click(); await h1('Hawaiian pizza'); assert.deepEqual(await pressed(), ['Medium', 'New York style']); await eaten('1 of 6 slices'); await sum('255 calories'); await sum('Protein 15, Carbs 27, Fat 9.5'); // 510 for 2 slices
    await lines('This is Domino’s own number for the finished item'); assert.equal(await page.getByText('’s’s').count(), 0); await noSideways(); await shot('37-template');
    await open('Toppings'); await part('Ham'); await sum('240 calories'); await part('Pineapple'); await sum('230 calories'); await part('Pineapple'); await part('Pepperoni'); await press('One slice more'); // 255 - 15 + 40, twice
    await sum('560 calories'); await press('One slice less'); await part('Pepperoni'); await part('Ham'); await sum('255 calories');
    await press('Stuffed'); await sum('340 calories'); await lines('Also in it: pizza sauce'); assert.equal(await page.locator('.toast', { hasText: 'Pizza sauce' }).count(), 0);
    await press('Hand tossed'); await sum('190 calories'); await lines('its ingredients are added up'); // 110 + 10 + 50 + 10 + 10
    await press('New York style'); await part('Ham'); await sum('240 calories'); await press('Add food'); await h1('Today');
    await page.locator('.list').getByText('Domino’s Hawaiian pizza (medium New York style, your way)').click(); await has('August 2026, plus or minus your changes');
    await page.getByText('Change ingredients').click(); await h1('Hawaiian pizza'); await sum('240 calories'); await open('Toppings'); await part('Ham'); await sum('255 calories'); await press('Save changes'); await h1('Today'); await page.locator('.list').getByText('Domino’s Hawaiian pizza (medium New York style)').waitFor();
    await tab('Settings'); const [dl] = await Promise.all([page.waitForEvent('download'), page.getByText('Export Backup').click()]);
    const b = JSON.parse(fs.readFileSync(await dl.path(), 'utf8')); const e = b.entries.find((x) => x.name.includes('Hawaiian')); assert.equal(e.build.menu, 'Hawaiian pizza');
    b.entries = [{ ...e, id: 'again1', name: 'Hawaiian again' }]; await t.imp(b); await toast('1 added');
    await tab('Today'); await page.locator('.list').getByText('Hawaiian again').click(); await page.getByText('Change ingredients').click(); await h1('Hawaiian pizza'); await sum('255 calories'); await press('Stuffed'); await sum('340 calories');
  });
  await check('starts from a finished pizza found in the search, and from a pasta', async () => {
    await tab('Add Food'); await page.locator('[name=name]').fill('dominos donair stuffed'); await page.locator('.results li').first().click(); await h1('Donair pizza (medium, stuffed crust)'); await page.getByText('Customize ingredients').click(); await h1('Donair pizza'); await sum('430 calories');
    await page.locator('.back').click(); await h1('Donair pizza (medium, stuffed crust)');
    await page.goto(url + '#start/dominos'); await h1('Domino’s'); await open('Pasta'); await page.getByText('Chicken alfredo pasta').click(); await sum('570 calories'); await open('Toppings'); await part('Chicken'); await sum('500 calories'); // 570 - 70
    await page.locator('.back').click(); await h1('Domino’s'); await page.locator('.back').click(); await h1('Add Food');
    await page.locator('[name=name]').fill('dominos'); await page.getByText('Build a Domino’s order').click(); await h1('Domino’s'); await page.locator('.back').click(); await h1('Add Food'); assert.equal(await page.locator('[name=name]').inputValue(), 'dominos'); await page.locator('.results li').first().waitFor();
    await page.goto(url + '#start/dominos'); await h1('Domino’s'); await open('Pasta'); await page.getByText('Creamy 5-cheese').click(); await page.locator('.rough', { hasText: 'Also in it: pizza cheese, cheddar' }).waitFor(); await sum('820 calories');
  });
  await check('an ingredient without a number in one crust comes back in the next, unless it was taken off', async () => {
    const pizza = async (name) => { await page.goto(url + '#today'); await h1('Today'); await page.goto(url + '#start/dominos'); await h1('Domino’s'); await open('Pizza'); await page.locator('details[open]').getByText(name, { exact: true }).click(); await h1(name); };
    await pizza('Spicy chicken bacon ranch pizza'); await press('Hand tossed'); await sum('290 calories'); await press('Pan'); await sum('390 calories'); // Domino's own numbers
    await press('Hand tossed'); await open('Toppings'); await part('Bacon'); await sum('260 calories'); await press('New York style'); await press('Hand tossed'); await sum('260 calories'); // 290 - 30, and it stays off
    await press('New York style'); await press('Add food'); await h1('Today');
    const again = async () => { await page.locator('.list').getByText('Domino’s Spicy chicken bacon ranch').click(); await page.getByText('Change ingredients').click(); await h1('Spicy chicken bacon ranch pizza'); };
    await again(); await press('Hand tossed'); await sum('260 calories'); // still off after saving
    await open('Toppings'); await part('Bacon'); await sum('290 calories'); await press('New York style'); await press('Save changes'); await h1('Today');
    await tab('Settings'); const [dl] = await Promise.all([page.waitForEvent('download'), page.getByText('Export Backup').click()]); const b = JSON.parse(fs.readFileSync(await dl.path(), 'utf8'));
    const e = b.entries.find((x) => x.name.includes('Spicy')); assert.deepEqual(Object.values(e.build.aside).length > 0, true); const { aside, ...older } = e.build; // version 9 kept no such list
    b.entries = [{ ...e, updatedAt: Date.now() }, { ...e, id: 'older1', name: 'Older ranch', build: older }]; await t.imp(b); await toast('1 added');
    await tab('Today'); await again(); await press('Hand tossed'); await sum('290 calories');
    await tab('Today'); await page.locator('.list').getByText('Older ranch').click(); await page.getByText('Change ingredients').click(); await press('Hand tossed'); await sum('290 calories');
    // The sauce picked since wins over the one set aside: 110 + 25 + 50 + 10 + 10.
    await pizza('Hawaiian pizza'); await press('Stuffed'); await open('Sauce'); await part('Alfredo sauce'); await press('Hand tossed'); await sum('205 calories');
  });
  await check('starts from the menus of Chipotle and Subway', async () => {
    const pick = async (shop, item) => { await page.goto(url + '#today'); await h1('Today'); await page.goto(url + '#restaurants'); await h1('Pick a Restaurant'); await page.locator('.list').getByText(shop, { exact: true }).click(); await h1(shop); await page.locator('.list, .menu').getByText(item, { exact: true }).click(); await h1(item); };
    await pick('Chipotle', 'Double High Protein Burrito'); await sum('830 calories'); await sum('Protein 80'); await open('Protein'); await press('Less Chicken'); await sum('740 calories'); // Chipotle says 840 and 79; one and a half times the chicken is 90 less
    await page.goto(url + '#restaurants'); await h1('Pick a Restaurant'); await page.locator('.list').getByText('Subway', { exact: true }).click(); await h1('Subway'); await open('Classic sub'); await page.locator('details[open]').getByText('Black Forest Ham', { exact: true }).click(); await h1('Black Forest Ham'); await sum('430 calories'); await page.locator('.back').click(); await h1('Subway');
    await page.setViewportSize({ width: 320, height: 568 }); for (const id of ['dominos', 'subway', 'chipotle']) { await page.goto(url + `#start/${id}`); await page.getByText('Start from scratch').waitFor(); for (const s of await page.locator('.menu summary').all()) { await s.click(); await noSideways(); } await noSideways(); await t.noCuts(id); }
  });
}
async function otherRestaurants(t) {
  const { page, url, seed, h1, tab, has, toast, shot, noSideways } = t;
  const press = (name) => page.getByRole('button', { name, exact: true }).click();
  const open = (name) => page.locator('summary').filter({ has: page.locator('b').getByText(name, { exact: true }) }).click();
  const part = (name) => page.locator('details[open] .part').filter({ has: page.getByText(name, { exact: true }) }).click();
  const sum = async (text) => { try { await page.locator('.sum', { hasText: text }).waitFor(); } catch { assert.equal(await page.locator('.sum').innerText(), text); } };
  const scratch = async (name, title) => { await h1(name); await page.getByText('Start from scratch').click(); await h1(title); };
  const start = async (name, title) => { await page.goto(url + '#today'); await h1('Today'); await page.goto(url + '#restaurants'); await h1('Pick a Restaurant'); await page.locator('.list').getByText(name, { exact: true }).click(); if (['KFC', 'White Spot', 'The Keg'].includes(name)) await h1(title); else await scratch(name, title); };
  await seed();
  await check('Chipotle: burrito, bowl and tacos add up, and can be changed after logging', async () => {
    await tab('Add Food'); await page.locator('[name=name]').fill('chipotle'); await page.getByText('Build a Chipotle order').click(); await scratch('Chipotle', 'Build Your Chipotle');
    await press('Add food'); await toast('Choose at least one thing');
    await open('Protein'); await part('Chicken'); await open('Rice'); await part('White rice (cilantro-lime)'); await open('Beans'); await part('Black beans'); await open('Toppings'); await part('Cheese'); await part('Guacamole');
    await sum('1,170 calories'); await sum('60.5'); await sum('120'); await sum('51.5'); await shot('25-chipotle');
    await press('Bowl'); await sum('850 calories'); await press('3 tacos'); await sum('1,060 calories'); await press('Burrito'); await sum('1,170 calories');
    await press('Add food'); await h1('Today'); await page.locator('.list').getByText('Chipotle burrito: Chicken').click();
    await has('Source: Chipotle Canada nutrition PDF, October 2024'); await page.getByText('Change ingredients').click(); await sum('1,170 calories');
    await open('Protein'); await press('More Chicken'); await press('More Chicken'); await sum('1,350 calories'); await press('Save changes'); await h1('Today'); await t.details(); await has('1,350');
  });
  // Added up by hand from pages 2 to 14 and 19 of Domino's Canada guide.
  const eaten = (text) => page.locator('.slices', { hasText: text }).waitFor();
  await check('Domino’s: a pizza by size, crust and slices, changed after logging', async () => {
    const pressed = () => page.locator('.picks [aria-pressed=true]').allInnerTexts();
    const row = (name) => page.locator('details[open] li').filter({ has: page.getByText(name, { exact: true }) });
    await page.setViewportSize({ width: 390, height: 844 });
    await tab('Add Food'); await page.locator('[name=name]').fill('dominos'); await page.getByText('Build a Domino’s order').click(); await scratch('Domino’s', 'Build Your Domino’s');
    assert.deepEqual(await pressed(), ['Medium', 'Hand tossed']); await eaten('1 of 8 slices'); await sum('200 calories'); // 110 + 10 + 80
    await press('Pan'); await sum('285 calories'); // cheese alone: 190 + 5 + 90
    await open('Toppings'); await part('Pepperoni'); await sum('305 calories'); await sum('12'); await sum('28'); await sum('15.5'); // less cheese under a topping: 190 + 5 + 80 + 30
    assert.equal(await page.locator('.rough').isVisible(), false); await part('Ham'); await sum('315 calories'); await page.locator('.rough').waitFor(); await noSideways(); await shot('32-dominos-build');
    await press('One slice more'); await sum('630 calories'); await eaten('2 of 8 slices'); await open('Cheese'); await part('Extra cheese'); await sum('650 calories'); await part('Extra cheese'); await sum('470 calories'); await part('Regular cheese'); await sum('630 calories');
    await press('Add food'); await h1('Today'); await page.locator('.list').getByText('Domino’s medium pan pizza: Pepperoni + Ham').click(); await has('Medium pan pizza, 2 of 8 slices: Pan crust; Pizza sauce; Regular cheese; Pepperoni; Ham'); await has('Source: Domino’s Canada nutrition guide, August 2026');
    await page.getByText('Change ingredients').click(); await sum('630 calories'); await eaten('2 of 8 slices'); await open('Toppings'); await row('Ham').locator('.part').click(); await sum('610 calories'); await press('Save changes'); await h1('Today'); await t.details(); await has('610');
  });
  await check('Domino’s: other sizes, thin crust, pasta, left out numbers and backups', async () => {
    await start('Domino’s', 'Build Your Domino’s'); await press('Personal'); await eaten('Whole pizza (4 slices)'); await sum('510 calories'); // (180 + 5 + 70) for 2 slices
    await press('Small'); await eaten('1 of 6 slices'); await press('Gluten free'); await sum('143 calories'); // (130 + 15 + 140) for 2 slices
    await press('Medium'); await press('Thin'); await eaten('1/4 of the pizza'); await sum('325 calories'); await press('More'); await eaten('2/4 of the pizza'); await sum('650 calories'); await shot('33-dominos-thin'); await press('Less');
    await press('Stuffed'); await toast('no numbers for this size of: Pizza sauce'); await sum('320 calories'); await press('Hand tossed'); await sum('200 calories');
    await open('Toppings'); await part('Chicken'); await press('Extra large'); await toast('no numbers for this size of: Chicken'); await press('New York style'); await sum('400 calories'); // 210 + 20 + 130 + 40
    await press('Pasta'); assert.equal(await page.locator('.toast', { hasText: 'Pizza sauce' }).count(), 0); assert.equal(await page.locator('.eaten').isVisible(), false); await open('Sauce'); await part('Alfredo sauce'); await sum('570 calories'); // 250 + 250 + 70
    await press('Medium'); await press('New York style'); for (let i = 0; i < 5; i++) await press('One slice more'); await eaten('Whole pizza (6 slices)'); assert(await page.getByRole('button', { name: 'One slice more' }).isDisabled());
    await sum('1,470 calories'); // alfredo stays: (120 + 30 + 70 + 25) x 6
    await page.setViewportSize({ width: 320, height: 568 }); await noSideways(); await t.noCuts('Domino’s'); await shot('34-dominos-small');
    await press('Add to meal'); await h1('Create a Meal'); await has('Total: 1,470 calories'); await page.locator('[name=name]').fill('Pizza night'); await press('Save meal'); await h1('Saved Meals');
    await tab('Settings'); const [dl] = await Promise.all([page.waitForEvent('download'), page.getByText('Export Backup').click()]);
    const b = JSON.parse(fs.readFileSync(await dl.path(), 'utf8')); const meal = b.meals.find((m) => m.name === 'Pizza night'); assert.equal(meal.items[0].build.eaten, 6);
    b.meals = [{ ...meal, id: 'pizza2', name: 'Pizza again' }]; await t.imp(b); await toast('1 added');
    await tab('Saved Meals'); await page.getByText('Pizza again').first().click(); await page.locator('.items').waitFor(); await page.getByText('Change ingredients').click(); await sum('1,470 calories'); await eaten('Whole pizza (6 slices)');
    const shop = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/restaurants.json'), 'utf8')).find((x) => x.id === 'dominos'); const has13 = (n) => 'xlhand' in shop.parts.find((q) => q[0] === n)[2];
    assert.deepEqual(['Ham', 'Tomatoes', 'Donair meat', 'Pepperoni', 'Bacon'].map(has13), [false, false, false, true, true]); // printed beside the wrong numbers
  });
  await check('White Spot: a dish with sides and sauces, changed later, and what it says when numbers look wrong', async () => {
    await start('White Spot', 'Build Your White Spot'); await t.noCuts('White Spot'); await shot('133-whitespot'); await page.locator('details[open]').getByText('Legendary burger').waitFor(); // opens on the dishes
    await press('Add food').catch(() => press('Add to meal')); await toast('Choose at least one thing first');
    await press('Breakfast'); await part('Big Denver omelette'); await sum('640 calories'); await press('Burgers'); await part('Legendary burger'); await sum('781 calories'); await part('BC chicken burger'); await sum('791 calories'); // one dish at a time
    await open('Sides'); await part('Fries'); await part('Coleslaw (1 scoop)'); await open('Sauces and dips'); await part('Triple O sauce'); await sum('1,458 calories'); await sum('Protein 50.7, Carbs 113, Fat 89'); await t.noCuts('White Spot burger'); await shot('134-whitespot-burger');
    await press('Sandwiches'); await sum('667 calories'); await page.locator('details[open]').getByText('White Spot club', { exact: true }).waitFor(); await press('Burgers'); await sum('1,458 calories'); // the burger comes back
    await press('Spot Classics'); await part('Sirloin steak dinner'); await page.locator('details[open]').getByText('This number looks wrong').first().waitFor(); await open('Sides'); await part('Platter (fries & coleslaw)'); await sum('1,365 calories'); await press('Sandwiches'); await sum('1,111 calories');
    await press('Pirate Pak'); await toast(/^Not offered with this, so taken off: .*Fries, Coleslaw/); await press('Just starters and sides'); await part('Clam chowder (bowl)');
    await start('White Spot', 'Build Your White Spot'); await press('Burgers'); await part('BC chicken burger'); await open('Sides'); await part('Fries'); await press('Add to meal'); await h1('Create a Meal'); await has('White Spot BC chicken burger + Fries'); await has('1,125'); await has('Source: White Spot nutrition guide, April 2026');
    await page.setViewportSize({ width: 320, height: 568 }); await start('White Spot', 'Build Your White Spot'); await noSideways(); await t.noCuts('White Spot small'); await shot('135-whitespot-small'); await page.setViewportSize({ width: 393, height: 727 });
  });
  await check('The Keg: a steak with sides and extras, changed later, and the numbers it prints twice', async () => {
    await page.setViewportSize({ width: 390, height: 844 }); await start('The Keg', 'Build Your Keg Meal'); await page.locator('details[open]').getByText('Prime rib (10 oz)').waitFor(); await t.noCuts('The Keg'); await shot('160-keg');
    await part('Top sirloin (8 oz)'); await sum('310 calories'); await part('Prime rib (10 oz)'); await sum('810 calories'); await part('Top sirloin (8 oz)'); await sum('310 calories'); // one dish at a time; 810 fits its own protein, carbs and fat, 750 doesn't
    await open('Sides'); await part('Garlic mashed potatoes'); await part('Side Caesar salad'); await open('Add to your meal'); await part('Whiskey peppercorn sauce'); await sum('870 calories'); await sum('Protein 63, Carbs 51, Fat 47'); await t.noCuts('The Keg order'); await shot('161-keg-order');
    await press('Mains and bowls'); await part('BBQ pork ribs'); await page.locator('details[open]').getByText('This number looks wrong').first().waitFor(); await press('Steaks and prime rib'); await sum('870 calories');
    await press('Add to meal'); await h1('Create a Meal'); await has('The Keg Top sirloin (8 oz) + Garlic mashed potatoes + Side Caesar salad + Whiskey peppercorn sauce'); await has('Source: The Keg nutrition page, December 2026'); await t.noCuts('The Keg in a meal');
    await page.setViewportSize({ width: 320, height: 568 }); await start('The Keg', 'Build Your Keg Meal'); await noSideways(); await t.noCuts('The Keg small'); await press('Mains and bowls'); await t.noCuts('The Keg mains small'); await shot('162-keg-small'); await page.setViewportSize({ width: 393, height: 727 });
  });
  // Added up by hand from page 1 and 2 of KFC Canada's sheet.
  await check('KFC: things are counted, saved in a meal, and come back from a backup', async () => {
    await page.setViewportSize({ width: 390, height: 844 }); await start('KFC', 'Build Your KFC'); assert.equal(await page.locator('.pick:visible').count(), 0); await press('Add to meal'); await toast('Choose at least one thing first');
    await open('Original Recipe chicken'); await part('Original Recipe drumstick'); await sum('140 calories'); await press('More Original Recipe drumstick'); await sum('210 calories'); await press('More Original Recipe drumstick'); await sum('280 calories'); await sum('Protein 30');
    await open('Fries and sides'); await part('Seasoned French fries (individual)'); await part('Gravy (individual)'); await sum('635 calories'); await sum('Protein 36, Carbs 56, Fat 30'); await noSideways(); await t.noCuts('KFC'); await shot('136-kfc');
    for (let n = 0; n < 12; n++) { const more = page.getByRole('button', { name: 'More Seasoned French fries (individual)' }); if (await more.isDisabled()) break; await more.click(); } await sum('4,045 calories'); await part('Seasoned French fries (individual)'); await part('Seasoned French fries (individual)'); await sum('635 calories');
    await has('The English ones are used'); await has('copy from kfcmenucanada.com'); await press('Add to meal'); await h1('Create a Meal'); await has('KFC 2 × Original Recipe drumstick + Seasoned French fries (individual) + Gravy (individual)');
    await page.locator('[name=name]').fill('KFC night'); await press('Save meal'); await h1('Saved Meals'); await tab('Settings');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByText('Export Backup').click()]); const b = JSON.parse(fs.readFileSync(await dl.path(), 'utf8')); await toast('Backup exported');
    const ours = b.meals.find((m) => m.name === 'KFC night'); ours.items = ours.items.slice(-1); const [{ build }] = ours.items; assert.equal(build.shop, 'kfc'); build.parts['Original Recipe chicken|Original Recipe drumstick'] = 5; b.meals = [{ ...ours, id: 'again', name: 'KFC again' }];
    await t.imp(b); await toast('1 added'); await tab('Saved Meals'); await page.getByText('KFC again').first().click(); await page.locator('.items').waitFor(); await page.getByText('Change ingredients').click(); await sum('1,055 calories'); // 5 drumsticks: 700 + 355
    await page.setViewportSize({ width: 320, height: 568 }); await start('KFC', 'Build Your KFC'); await noSideways(); await t.noCuts('KFC small'); await shot('137-kfc-small'); await page.setViewportSize({ width: 390, height: 844 });
  });
  await check('Pita Pit and barBURRITO are gone, but what was logged from them stays', async () => {
    const now = Date.now(); const order = { name: 'Pita Pit XL pita: Gyro', portion: 'XL pita: White pita; Gyro', source: 'Pita Pit nutrition guide, August 20, 2026, added up from the ingredients you chose', calories: 1170, protein: 50, carbs: 90, fat: 60, build: { shop: 'pitapit', size: 'xl', parts: { 'Pita|White pita': 1, 'Protein|Gyro': 1 } } };
    const today = await page.evaluate(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; });
    await tab('Settings'); await t.imp({ app: 'calorie-tracker', format: 9, entries: [{ id: 'pita', date: today, section: 1, ...order, price: null, createdAt: now, updatedAt: now }], meals: [{ id: 'pitameal', name: 'Old pita', items: [order], createdAt: now, updatedAt: now }] }); await toast('2 added');
    await page.goto(url + '#restaurants'); await h1('Pick a Restaurant'); assert.doesNotMatch(await page.locator('main').innerText(), /Pita Pit|barBURRITO/i);
    await tab('Today'); await page.locator('.list').getByText('Pita Pit XL pita: Gyro').click(); await has('Source: Pita Pit nutrition guide'); await page.getByText('Change ingredients').click(); await h1('Can’t change this one'); await has('still saved as it was'); await page.locator('.back').click();
    await tab('Saved Meals'); await page.getByText('Old pita').first().click(); await has('1,170');
  });
}

// Finished items from a restaurant's menu. Numbers are from page 16, 17, 19 and 20 of Domino's Canada guide.
async function menus(t) {
  const { page, url, seed, h1, tab, has, toast, shot } = t;
  const press = (name) => page.getByRole('button', { name, exact: true }).click();
  const find = async (text, name) => { await tab('Add Food'); await page.locator('[name=name]').fill(text); await page.locator('.results li').filter({ has: page.getByText(name, { exact: true }) }).click(); await h1(name); };
  const portion = (label) => page.locator('select').selectOption({ label });
  await seed();
  await check('Domino’s: finds a pizza by the restaurant’s name and scales slices, offline', async () => {
    await page.evaluate(() => navigator.serviceWorker.ready); await page.context().setOffline(true);
    for (const typed of ['dominos hawaiian', 'domino\'s hawaiian', 'Domino’s hawaiian']) { await tab('Add Food'); await page.locator('[name=name]').fill(typed); await page.locator('.results li', { hasText: 'Domino’s Canada: Pizza' }).nth(3).waitFor(); assert.equal(await page.locator('.results li').count(), 4, typed); }
    await t.noCuts('Search'); await shot('28-dominos-search');
    await find('dominos hawaiian', 'Hawaiian pizza (medium, New York style)'); await has('255'); // 1 of the 2 slices listed at 510
    await portion('Whole pizza (6 slices), 699 g'); await has('1,530'); await portion('1 slice (117 g)'); await page.locator('[name=count]').fill('3'); await has('765'); await shot('29-dominos-pizza');
    await page.locator('form button[type=submit]').click(); await toast('Added'); await h1('Today'); await page.locator('.list').getByText('Domino’s Hawaiian pizza').click(); await has('Source: Domino’s Canada nutrition guide, August 2026');
    await page.context().setOffline(false);
  });
  await check('Domino’s: sides, half orders, and a number that looks wrong', async () => {
    await find('poutine bacon large', 'Poutine (bacon, large)'); await has('590'); await portion('Whole order (638 g)'); await has('1,180');
    await find('hot wings', 'Hot wings'); await has('45'); await page.locator('[name=count]').fill('10'); await has('450');
    await find('buffalo chicken pizza large', 'Buffalo chicken pizza (large, New York style)'); await has('This number looks wrong');
  });
  await check('JJ Bean: baking and sandwiches, with halves', async () => {
    await find('jj bean zucchini', 'Chocolate chip zucchini muffin (vegan)'); await has('570'); await page.locator('[name=count]').fill('0.5'); await has('285'); await shot('31-jjbean');
    await page.locator('form button[type=submit]').click(); await toast('Added'); await h1('Today'); await page.locator('.list').getByText('JJ Bean Chocolate chip zucchini').click(); await has('Source: JJ Bean nutrition sheet, October 13, 2026');
    await find('tuna melt', 'Classic tuna melt sandwich (sourdough)'); await has('627');
    await find('cruffin', 'Apple cinnamon cruffin'); await has('This number looks wrong');
  });
  await check('Domino’s: goes into a meal from Pick a Restaurant', async () => {
    await tab('Saved Meals'); await press('Create a meal'); await page.getByText('Build from a restaurant').click(); await h1('Pick a Restaurant'); await shot('30-restaurants');
    await page.locator('.list').getByText('Domino’s', { exact: true }).count().then((n) => assert.equal(n, 1)); // one row for all of it
    await page.locator('.list').getByText('Domino’s', { exact: true }).click(); await h1('Domino’s'); await page.locator('summary', { hasText: 'Chicken' }).click(); await page.getByText('Hot wings').click(); await h1('Hot wings');
    await page.locator('.back').click(); await h1('Domino’s'); await page.locator('summary', { hasText: 'Chicken' }).click(); await page.getByText('Hot wings').click(); await press('Add to meal'); await h1('Create a Meal'); await has('Domino’s Hot wings');
  });
  await check('JJ Bean: its menu opens in sections, and goes back to them', async () => {
    await page.getByText('Build from a restaurant').click(); await page.locator('.list').getByText('JJ Bean', { exact: true }).click(); await h1('JJ Bean'); assert.equal(await page.getByText('Start from scratch').count(), 0);
    await page.locator('summary', { hasText: 'Meals' }).click(); await page.getByText('Egg salad sandwich (croissant)').click(); await h1('Egg salad sandwich (croissant)'); await page.locator('.back').click(); await h1('JJ Bean');
    await page.locator('.back').click(); await h1('Pick a Restaurant');
  });
  await check('Tim Hortons: the menu, a sandwich, sizes, one of two bites, and its source, offline', async () => {
    await page.context().setOffline(true);
    await page.locator('.list').getByText('Tim Hortons', { exact: true }).click(); await h1('Tim Hortons'); await t.noCuts('Tim Hortons menu'); await shot('32-tims');
    await page.locator('summary', { hasText: 'Breakfast sandwiches' }).click(); await t.noCuts('Tim Hortons breakfast'); await shot('33-tims-open');
    await page.getByText('Protein bagel BELT sandwich').click(); await h1('Protein bagel BELT sandwich'); for (const n of ['480', '33 g', '49 g', '18 g']) await has(n); await shot('34-tims-item');
    assert.deepEqual(await page.locator('select[name=portion] option').allTextContents(), ['1 sandwich']); // no weights are published, so none is shown
    await press('Add to meal'); await h1('Create a Meal'); await has('Tim Hortons Protein bagel BELT sandwich'); await has('Source: Tim Hortons Canada nutrition guide, July 2026');
    await find('tim hortons double double large', 'Double double coffee (large)'); await has('250');
    await find('blackberry quencher frozen small', 'Blackberry yuzu quencher (frozen, small)'); await has('330');
    await find('omelette bites bacon', 'Bacon & cheese omelette bites'); await portion('1 bite'); await has('105');
    await find('legendary burger', 'Legendary burger'); await has('781'); await has('29 g'); await has('Source: White Spot nutrition guide, April 2026');
    await find('billy miner', 'Billy Miner pie'); await has('1,080'); await has('Source: The Keg nutrition page, December 2026'); await find('keg prime rib 14', 'Prime rib (14 oz)'); await has('1,040');
    await tab('Add Food'); await page.locator('[name=name]').fill('keg'); await page.getByText('Build a Keg order', { exact: true }).waitFor();
    await find('honey dip timbit', 'Honey dip Timbit'); await page.locator('[name=count]').fill('4'); await has('200'); await page.locator('form button[type=submit]').click(); await toast('Added'); await h1('Today'); await has('Tim Hortons Honey dip Timbit');
    await tab('Add Food'); await page.locator('[name=name]').fill('Tim Hortons'); await page.getByText('See the Tim Hortons menu').click(); await h1('Tim Hortons'); await page.locator('.back').click(); await h1('Add Food');
    await page.context().setOffline(false);
  });
}

async function look(t) {
  const { page, seed, h1, tab, has, toast, shot } = t;
  const top = () => page.locator('.head').evaluate((el) => getComputedStyle(el).backgroundColor);
  await seed();
  await check('changes colour from Settings, keeps it, and stays readable in every colour', async () => {
    // How far apart two colours are, from 1 (same) to 21 (black on white). Text needs 4.5.
    const contrast = () => page.evaluate(() => {
      const probe = document.createElement('i'); document.body.append(probe);
      const light = (v) => { probe.style.color = `var(--${v})`; const c = document.createElement('canvas').getContext('2d'); c.fillStyle = getComputedStyle(probe).color; c.fillRect(0, 0, 1, 1); const [r, g, b] = [...c.getImageData(0, 0, 1, 1).data].slice(0, 3).map((n) => n / 255).map((n) => (n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
      const need = [['on-top', 'top', 4.5], ['on-top-soft', 'top', 4.5], ['pop', 'top', 3], ['on-pop', 'pop', 4.5], ['ink', 'page', 7], ['soft', 'page', 4.5], ['soft', 'tint', 4.5], ['faint', 'page', 4.5], ['link', 'page', 4.5], ['link', 'tint', 4.5], ['edge', 'page', 3], ['bad', 'page', 4.5], ['good', 'good-tint', 4.5], ['high', 'high-tint', 4.5], ['good-tint', 'top', 3], ['high-tint', 'top', 3], ['low', 'low-tint', 4.5], ['low-tint', 'top', 3]];
      const low = need.filter(([a, b, min]) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) < min; }).map((n) => n.join(' '));
      probe.remove(); return low;
    });
    await tab('Settings'); const seen = new Set();
    for (const name of ['Pine', 'Berry', 'Sea', 'Clay', 'Violet', 'Charcoal']) {
      const button = page.getByRole('button', { name, exact: true }); await button.click();
      assert.equal(await button.getAttribute('aria-pressed'), 'true'); assert.equal(await page.locator('.themes [aria-pressed=true]').count(), 1);
      seen.add(await top());
      for (const colorScheme of ['light', 'dark']) { await page.emulateMedia({ colorScheme }); assert.deepEqual(await contrast(), [], `${name}, ${colorScheme}`); }
      await page.emulateMedia({ colorScheme: 'light' }); await page.evaluate(() => scrollTo(0, 0)); await tab('Today'); await shot(`40-${name}`); await tab('Settings');
    }
    assert.equal(seen.size, 6);
    await page.getByRole('button', { name: 'Berry', exact: true }).click(); const berry = await top(); await page.locator('.themes').scrollIntoViewIfNeeded(); await shot('41-colours');
    await page.reload(); await h1('Settings'); assert.equal(await top(), berry);
  });
  await check('prices are gone from the screens, but old ones are never lost', async () => {
    for (const name of Object.keys(TABS)) { await tab(name); const text = await page.locator('main').innerText(); assert(!/\$|price/i.test(text), name); }
    await tab('Today'); await page.locator('.list').getByText('Chicken wrap').click(); await h1('Edit Food'); assert.equal(await page.locator('[name=price]').count(), 0);
    await page.locator('[name=calories]').fill('541'); await page.getByText('Save changes').click(); await has('921 of 2,000');
    await tab('Settings'); const [dl] = await Promise.all([page.waitForEvent('download'), page.getByText('Export Backup').click()]); await toast('Backup exported');
    const wrap = JSON.parse(fs.readFileSync(await dl.path(), 'utf8')).entries.find((e) => e.name === 'Chicken wrap'); assert.equal(wrap.calories, 541); assert.equal(wrap.price, 9.5);
  });
  await check('long names wrap on a very small phone', async () => {
    await page.setViewportSize({ width: 320, height: 568 }); await tab('Add Food'); await page.locator('[name=name]').fill('ham cheese frittata'); await page.locator('.results li').first().waitFor(); await t.noCuts('Search');
    await page.locator('.results li').first().click(); await has('Published numbers'); await t.noCuts('Food'); await shot('42-long-name'); await page.locator('form button[type=submit]').click(); await h1('Today'); await t.noCuts('Today'); await shot('43-long-today');
  });
}

// A moving picture of a barcode, for the browser's pretend camera.
function barcodeVideo(digits) {
  const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
  const R = L.map((c) => [...c].map((b) => 1 - b).join('')); const G = R.map((c) => [...c].reverse().join(''));
  const mix = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'][digits[0]];
  const bars = `101${[...digits.slice(1, 7)].map((d, i) => (mix[i] === 'L' ? L : G)[d]).join('')}01010${[...digits.slice(7)].map((d) => R[d]).join('')}101`;
  const [w, hgt] = [640, 480]; const y = Buffer.alloc(w * hgt, 200);
  for (let row = 140; row < 340; row++) for (let i = 0; i < 95; i++) if (bars[i] === '1') y.fill(20, row * w + 130 + i * 4, row * w + 134 + i * 4);
  const frame = Buffer.concat([Buffer.from('FRAME\n'), y, Buffer.alloc(w * hgt / 2, 128)]);
  return Buffer.concat([Buffer.from(`YUV4MPEG2 W${w} H${hgt} F10:1 Ip A1:1 C420mpeg2\n`), frame, frame]);
}

// Real answers from Open Food Facts, saved in tests/fixtures. No test asks their website anything.
const ANSWERS = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/openfoodfacts.json'), 'utf8'));
const product = (nutrients, more = {}, set = {}) => ({ product: { product_name: 'Test food', serving_quantity: 50, serving_quantity_unit: 'g', serving_size: '50 g', nutrition: { input_sets: [{ per: '100g', per_quantity: 100, per_unit: 'g', preparation: 'as_sold', source: 'packaging', ...set, nutrients: Object.fromEntries(Object.entries(nutrients).map(([k, v]) => [k, typeof v === 'object' ? v : { unit: k === 'energy-kcal' ? 'kcal' : k === 'energy-kj' ? 'kJ' : 'g', value: v }])) }] }, ...more } });

async function labelNumbers({ page, url }) {
  await page.goto(url);
  const read = (answer) => page.evaluate(async (a) => { const b = await import('./js/barcode.js'); const f = b.fromOpenFoodFacts(a.product, '1'); return { ...f, ok: b.isComplete(f), portions: b.scannedPortions(f).map((p) => ({ label: p.label, ...Object.fromEntries(b.KEYS.map((k) => [k, p.of[k] == null ? null : Math.round(p.of[k] * p.times * (p.grams ? 100 : 1) * 10) / 10])) })) }; }, answer);
  const all = { proteins: 10, carbohydrates: 20, fat: 5 }; // 165 calories
  await check('scanned: kcal is used, and never kJ', async () => {
    const both = await read(product({ ...all, 'energy-kj': 690, 'energy-kcal': 165 })); assert.equal(both.per100.calories, 165);
    const onlyKj = await read(product({ ...all, 'energy-kj': 690 })); assert.equal(Math.round(onlyKj.per100.calories), 165); assert.match(onlyKj.notes[0], /only gave kJ/);
    const wrongBox = await read(product({ ...all, 'energy-kcal': 690 })); assert.equal(wrongBox.per100.calories, null); assert(!wrongBox.ok); assert.match(wrongBox.notes[0], /look like kJ/);
    const nutella = await read(ANSWERS['3017620422003']); assert.equal(nutella.per100.calories, 539); assert.equal(nutella.name, 'Nutella');
  });
  await check('scanned: per serving and per 100 are kept apart', async () => {
    const nutella = await read(ANSWERS['3017620422003']); assert.deepEqual(nutella.portions.map((p) => [p.label, p.calories, p.carbs]), [['1 serving (15 g)', 80, 8.6], ['Whole package (400 g)', 2156, 230], ['Grams (type the weight)', 539, 57.5]]);
    const flakes = await read(ANSWERS['0064100108219']); assert.deepEqual([flakes.portions[0].label, flakes.portions[0].calories, flakes.portions[0].carbs], ['1 serving (28 g)', 110, 25]); // only per 100 g was given
    const peanut = await read(ANSWERS['0068100084245']); assert.deepEqual([peanut.portions[0], peanut.portions[2]].map((p) => [p.label, p.calories, p.fat]), [['1 tbsp (15 g)', 90, 8], ['Grams (type the weight)', 600, 53.3]]); // protein, carbs and fat were only per serving
    const ketchup = await read(ANSWERS['0057000013165']); assert.deepEqual([ketchup.unit, ketchup.portions[0].calories, ketchup.portions[2].label], ['ml', 20, 'Millilitres (type the amount)']);
    const coke = await read(ANSWERS['5449000000996']); assert.deepEqual([coke.name, coke.portions[0].label, coke.portions[0].carbs], ['Coca-Cola Original', '1 portion (330 ml)', 36]); // its serving numbers mix up 330 ml and 100 ml
    const noSize = await read(product({ ...all, 'energy-kcal': 165 }, { serving_quantity: null, serving_size: '' }, { per: 'serving', per_quantity: null })); assert.deepEqual(noSize.portions.map((p) => p.label), ['1 serving']); // no weight: grams can't be offered
    const poured = await read(product({ ...all, 'energy-kcal': 165 }, {}, { per: '100ml', per_unit: 'ml' })); assert.deepEqual(poured.portions.map((p) => p.label), ['Millilitres (type the amount)']); // 50 g is not 50 ml
  });
  await check('scanned: guesses and impossible numbers are never used', async () => {
    const guessed = structuredClone(ANSWERS['0057000013165']); guessed.product.nutrition.input_sets = guessed.product.nutrition.input_sets.filter((s) => s.source === 'estimate'); assert(guessed.product.nutrition.aggregated_set.nutrients);
    const none = await read(guessed); assert(!none.ok); assert.equal(none.per100, null); assert.equal(none.serving, null);
    const about = await read(product({ ...all, 'energy-kcal': { unit: 'kcal', value: 165, modifier: '~' } })); assert.equal(about.per100.calories, null);
    const gap = await read(product({ proteins: 10, fat: 5, 'energy-kcal': 165 })); assert.equal(gap.per100.carbs, null); assert(!gap.ok);
    const silly = await read(product({ ...all, proteins: 300, 'energy-kcal': 165 })); assert.equal(silly.per100.protein, null);
    const zero = await read(product({ proteins: 0, carbohydrates: 0, fat: 0, 'energy-kcal': 0 })); assert(zero.ok); // water has all its numbers
  });
  await check('scanned: barcode numbers are checked', async () => {
    const codes = (list) => page.evaluate(async (l) => { const b = await import('./js/barcode.js'); return l.map((c) => b.typedCode(c)); }, list);
    assert.deepEqual(await codes(['034000470693', '3 017620 422003', '01234565', '96385074', '3017620422004', '123', 'hello', '00000000']), ['0034000470693', '3017620422003', '0012345000065', '96385074', null, null, null, null]);
  });
}

async function scanning(t) {
  const { page, context, url, h1, has, toast, tab, shot } = t;
  const asked = []; let mode = 'answer';
  await context.route('https://world.openfoodfacts.org/**', (r) => {
    const code = r.request().url().match(/product\/(\d+)/)[1]; asked.push(code);
    if (mode === 'down') return r.fulfill({ status: 503, body: '' });
    if (code === '9999999999994') { const a = structuredClone(ANSWERS['0068100084245']); for (const s of a.product.nutrition.input_sets) delete s.nutrients.carbohydrates; return r.fulfill({ json: a, headers: { 'access-control-allow-origin': '*' } }); }
    return r.fulfill({ json: ANSWERS[code] ?? { status: 'failure', result: { id: 'product_not_found' } }, headers: { 'access-control-allow-origin': '*' } }); // the real one says 404 too
  });
  const byNumber = async (n) => { await tab('Add Food'); await page.locator('[name=name]').fill(''); await page.getByText('Scan a barcode').click(); await page.locator('[name=code]').fill(n); await page.getByText('Look up this number').click(); };
  const cameraOn = () => page.evaluate(() => { const v = document.querySelector('video'); return Boolean(v?.srcObject?.getTracks().some((k) => k.readyState === 'live')); });
  await t.seed();
  await check('the camera reads a barcode and shows the food', async () => {
    await tab('Add Food'); await shot('50-add-scan'); await page.evaluate(() => { const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices); navigator.mediaDevices.getUserMedia = async (c) => (window.cam = await real(c)); });
    await page.getByText('Scan a barcode').click(); await h1('Nutella'); await has('80'); await page.locator('.published', { hasText: '1 serving (15 g)' }).waitFor(); await shot('51-scanned'); await t.noCuts('Scanned food');
    assert.equal(await page.evaluate(() => window.cam.getTracks()[0].readyState), 'ended'); assert.deepEqual(asked, ['3017620422003']);
  });
  await check('the amount can be changed before saving', async () => {
    const big = page.locator('.big'); const count = page.locator('[name=count]');
    await count.fill('2'); assert.equal(await big.innerText(), '160');
    await page.locator('select').selectOption({ label: 'Grams (type the weight)' }); assert.equal(await count.inputValue(), '100'); assert.equal(await big.innerText(), '539');
    await count.fill('20'); assert.equal(await big.innerText(), '108'); await page.locator('form button[type=submit]').click(); await toast('Added Nutella'); await h1('Today'); await has('1,028 of 2,000'); await t.details(); await has('20 g');
    await page.locator('.list').getByText('Nutella').click(); await has('Source: Open Food Facts (barcode 3017620422003)');
  });
  await check('a scanned food works offline, and turns up in the search', async () => {
    await page.evaluate(() => navigator.serviceWorker.ready); await page.reload(); await h1('Edit Food'); await context.setOffline(true); t.server.closeAllConnections(); const before = asked.length;
    await page.goto(url + '#today'); await tab('Add Food'); await page.getByText('Scan a barcode').click(); await h1('Nutella'); assert.equal(asked.length, before);
    await tab('Add Food'); await page.locator('[name=name]').fill('nutel'); await page.locator('.results li', { hasText: 'Scanned by you' }).click(); await h1('Nutella');
    await byNumber('068100084245'); await h1('Label Numbers'); await has('can’t reach Open Food Facts'); await context.setOffline(false);
    await page.getByText('Look it up again').click(); await h1('Kraft Smooth Peanut Butter'); await page.locator('.published', { hasText: '1 tbsp (15 g)' }).waitFor();
  });
  await check('a barcode that isn’t found can be typed in, and is remembered', async () => {
    await byNumber('0055000198593'); await has('That isn’t a full barcode number'); await page.locator('[name=code]').fill('0055000198592'); await page.getByText('Look up this number').click();
    await h1('Label Numbers'); await has('doesn’t have this barcode yet'); await shot('52-label'); await t.noCuts('Label');
    await page.locator('main [type=submit]').click(); await has('Enter a name');
    for (const [k, v] of Object.entries({ name: 'Corner store soup', amount: 250, calories: 120, protein: 4, carbs: 18 })) await page.locator(`[name=${k}]`).fill(String(v));
    await page.locator('[name=unit]').selectOption('ml'); await page.getByText('Save and choose amount').click(); await h1('Corner store soup'); await has('fat not given'); assert.equal(await page.locator('.big').innerText(), '120');
    await page.locator('select').selectOption({ label: 'Millilitres (type the amount)' }); assert.equal(await page.locator('.big').innerText(), '48'); assert.equal(await page.locator('.trio div').last().innerText(), 'Fat\n–');
    await page.locator('form button[type=submit]').click(); await toast('Added'); await byNumber('0055000198592'); await h1('Corner store soup');
  });
  await check('missing numbers are asked for by name', async () => {
    await byNumber('9999999999994'); await h1('Label Numbers'); await has('but not its carbs'); assert.equal(await page.locator('[name=calories]').inputValue(), '90'); assert.equal(await page.locator('[name=amount]').inputValue(), '15'); await shot('53-missing');
    await page.locator('[name=carbs]').fill('3'); await page.getByText('Save and choose amount').click(); await h1('Kraft Smooth Peanut Butter'); await has('with numbers typed in by you'); await page.locator('.published', { hasText: '1 tbsp (15 g)' }).waitFor();
    await page.getByText('Change the label numbers').click(); await h1('Label Numbers'); await page.locator('.back').click(); await h1('Kraft Smooth Peanut Butter'); await page.locator('.back').click(); await h1('Add Food');
  });
  await check('says so when Open Food Facts isn’t answering', async () => {
    mode = 'down'; t.allow(/503/); await byNumber('5449000000996'); await has('isn’t answering right now'); await page.locator('[name=name]').fill('Cola'); await page.getByText('Look it up again').click(); await toast('Still can’t reach'); assert.equal(await page.locator('[name=name]').inputValue(), 'Cola'); mode = 'answer';
    await page.getByText('Look it up again').click(); await h1('Coca-Cola Original'); await page.locator('option', { hasText: '1 portion (330 ml)' }).waitFor({ state: 'attached' });
  });
  await check('a scanned food can go in a meal', async () => {
    await tab('Saved Meals'); await page.getByText('Create a meal').click(); await page.getByText('Add a food', { exact: true }).click(); await h1('Add to Meal'); await page.getByText('Scan a barcode').click(); await h1('Nutella'); await page.getByText('Add to meal').click(); await h1('Create a Meal'); await has('Nutella');
  });
  await check('leaving the scanner turns the camera off', async () => {
    await tab('Add Food'); await page.evaluate(() => { const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices); navigator.mediaDevices.getUserMedia = async (c) => { await new Promise((r) => setTimeout(r, 300)); return (window.cam = await real(c)); }; });
    await page.getByText('Scan a barcode').click(); await h1('Scan a Barcode'); await page.locator('.back').click(); await h1('Add Food'); await page.waitForFunction(() => window.cam?.getTracks()[0].readyState === 'ended'); assert.equal(await cameraOn(), false);
  });
  await check('explains what to do when the camera is not allowed', async () => {
    await page.evaluate(() => { navigator.mediaDevices.getUserMedia = async () => { throw new DOMException('no', 'NotAllowedError'); }; });
    await page.getByText('Scan a barcode').click(); await has('The camera is turned off for this app'); await t.noCuts('No camera'); await shot('54-no-camera');
  });
  await check('scanned foods are in backups, and Open Food Facts is credited', async () => {
    await tab('Settings'); assert.equal(await page.getByRole('link', { name: 'Open Food Facts' }).getAttribute('href'), 'https://world.openfoodfacts.org'); await has('Open Database License');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByText('Export Backup').click()]); const data = JSON.parse(fs.readFileSync(await dl.path(), 'utf8'));
    assert.equal(data.format, 14); assert.equal(data.scanned.length, 5); assert.equal(data.entries.length, 7);
    await page.evaluate(() => new Promise((r) => { const q = indexedDB.open('calorie-tracker'); q.onsuccess = () => { const tx = q.result.transaction('scanned', 'readwrite'); tx.objectStore('scanned').clear(); tx.oncomplete = () => { q.result.close(); r(); }; }; }));
    await t.imp({ ...data, scanned: [...data.scanned, { id: 'x', name: 'Bad' }] }); await toast('5 added, 0 updated, 1 unreadable'); await byNumber('0055000198592'); await h1('Corner store soup');
  });
}

// A made-up person. The expected numbers were worked out separately from the formulas, not copied from the app.
const PERSON = { male: true, age: 40, cm: 180, kg: 80, bodyfat: 20, steps: 'unknown', goal: 'slow', proteinPerKg: 1.87, fatPerKg: 0.8, offset: 0 };
const [LIGHT, STRENGTH, SPRINTS, MATCH] = [['Light', 3.5, 45], ['Strength', 5, 50], ['Sprints + conditioning', 8, 35], ['Match', 8.3, 80]].map(([name, met, minutes]) => ({ name, met, minutes }));
async function targetSums() {
  const T = await import(require('url').pathToFileURL(path.join(ROOT, 'js/targets.js')));
  const near = (a, b, by = 0.01) => assert(Math.abs(a - b) <= by, `${a} is not ${b}`);
  const line = (who, sessions, own) => Object.values(T.finish(T.calculate({ ...PERSON, ...who }, sessions), own).targets).join(' '); // calories protein carbs fat
  await check('resting burn, the cross-check and age', async () => {
    near(T.restingBurn(PERSON), 1907.91); near(T.crossCheck(PERSON), 1908); assert.equal(T.crossCheck({ ...PERSON, bodyfat: null }), null); assert.equal(T.crossCheck({ kg: 80 }), null);
    near(T.restingBurn({ male: false, age: 30, cm: 165, kg: 60 }), 1471.30);
    assert.deepEqual([T.ageOn('1986-06-15', '2026-06-14'), T.ageOn('1986-06-15', '2026-06-15'), T.ageOn('1984-02-29', '2025-02-28')], [39, 40, 40]);
  });
  await check('targets for each kind of day, goal and number of steps', async () => {
    assert.deepEqual([[], [LIGHT], [STRENGTH], [SPRINTS], [MATCH], [STRENGTH, SPRINTS]].map((x) => line({}, x)),
      ['2220 150 260 65', '2520 150 335 65', '2630 150 360 65', '2690 150 375 65', '3200 150 505 65', '3010 150 455 65']);
    assert.deepEqual(['fast', 'same', 'gain'].map((goal) => line({ goal }, [MATCH])), ['3060 150 470 65', '3550 150 590 65', '3800 150 655 65']);
    assert.deepEqual(['low', 'mid', 'high', 'unknown'].map((steps) => Math.round(T.calculate({ ...PERSON, steps }, []).baseline)), [2652, 2766, 2900, 2766]);
    assert.deepEqual([0, 1, 399.9, 400, 900].map((burn) => T.goalChange('slow', burn)), [-550, -400, -400, -350, -350]);
    assert.equal(line({ offset: -150 }, []), '2070 150 220 65'); assert.equal(line({ bodyfat: null }, []), line({}, []));
  });
  await check('one target for every day: the average of a week', async () => {
    const flat = (who, workouts) => T.calculateWeek({ ...PERSON, ...who }, T.weekOf(workouts)); const cal = (...a) => flat(...a).calories; const gym = (times) => ({ gym: { times, minutes: 60, effort: 'medium' } });
    assert.deepEqual(['slow', 'fast', 'same', 'gain'].map((goal) => cal({ goal }, gym(4))), [2490, 2300, 2950, 3200]); near(flat({}, gym(4)).burn, 182.86); near(flat({}, gym(4)).change, -464.29);
    assert.equal(cal({}, {}), 2220); assert.equal(cal({}, gym(7)), T.calculate(PERSON, [{ met: 5, minutes: 60 }]).calories); // no workouts is a rest day, 7 is a workout day
    const mixed = { ...gym(4), run: { times: 2, minutes: 40, effort: 'steady' } }; near(flat({}, mixed).burn, 182.86 + 114.29); assert.equal(cal({}, mixed), 2660); near(T.averageBurn('run', mixed.run, 80), 114.29);
    const lots = Object.fromEntries(T.WORKOUTS.map((k) => [k.id, { times: 3, minutes: k.minutes, effort: k.efforts[0][0] }])); assert.equal(T.weekOf(lots).flat().length, 15); assert(T.weekOf(lots).every((d) => d.length >= 1 && d.length <= 3));
    for (const goal of ['slow', 'fast', 'same', 'gain']) for (const kind of T.WORKOUTS) for (const [effort] of kind.efforts) for (let times = 0; times <= 7; times++) { // the same as averaging the old daily targets
      const week = T.weekOf({ [kind.id]: { times, minutes: kind.minutes, effort } }); assert.equal(week.filter((d) => d.length).length, times); const who = { ...PERSON, goal }; const one = T.calculateWeek(who, week);
      assert(Math.abs(one.calories - week.reduce((sum, d) => sum + T.calculate(who, d).calories, 0) / 7) <= 10); assert(one.calories >= one.resting);
    }
    assert(T.calculateWeek({ ...PERSON, male: false, age: 30, cm: 165, kg: 60, goal: 'fast' }, T.weekOf({})).floored);
  });
  await check('marks: fat is 30% of the calories, and a good day has hard lines', async () => {
    const marks = (who, own, kg = 80) => Object.values(T.finish(T.calculateWeek({ ...PERSON, kg, ...who }, T.weekOf({ gym: { times: 4, minutes: 60, effort: 'medium' } }), true), own).targets).join(' ');
    assert.equal(marks({}), '2490 150 280 85 true'); assert.equal(marks({ goal: 'fast' }), '2300 150 255 75 true'); assert.equal(marks({}, { calories: 1800 }), '1800 150 165 60 true'); assert.equal(marks({}, { protein: 180, carbs: 300, fat: 100 }), '2820 180 300 100 true');
    const day = { calories: 2820, protein: 180, carbs: 300, fat: 100 }; const how = (more, unknown) => { const { good, misses, unsure } = T.judge({ ...day, ...more }, day, unknown); return [good, ...misses.map((m) => `${m.k} ${m.by}`), ...unsure.map((u) => `? ${u.k}`)].join(', '); };
    assert.deepEqual([how({}), how({ protein: 250, carbs: 340, fat: 60 }), how({ calories: 3020 }), how({ calories: 3021 })], ['true', 'true', 'true', 'false, calories 201']);
    assert.deepEqual([how({ protein: 179 }), how({ protein: 179.9 }), how({ protein: 179.96 }), how({ carbs: 299 }), how({ fat: 100.1 }), how({ fat: 99 })], ['false, protein 1', 'false, protein 0.1', 'true', 'false, carbs 1', 'false, fat 0.1', 'true']);
    assert.equal(how({ calories: 3855, protein: 250, carbs: 500, fat: 95 }), 'false, calories 1035'); assert.equal(how({ protein: 100, fat: 120 }), 'false, protein 80, fat 20');
    assert.equal(how({}, ['protein', 'carbs']), 'true'); assert.equal(how({}, ['fat']), ', ? fat'); assert.equal(how({ protein: 100 }, ['protein']), ', ? protein'); assert.equal(how({ protein: 100, carbs: 10 }, ['protein']), 'false, carbs 290, ? protein'); // a number nobody knows is never guessed
    assert(!T.canMark({ calories: 2000, protein: null, carbs: null, fat: null })); assert(!T.canMark(null)); assert(T.canMark(day));
  });
  await check('never goes below resting burn on its own', async () => {
    const low = T.calculate({ ...PERSON, male: false, age: 30, cm: 165, kg: 60, goal: 'fast' }, []); assert(low.floored); assert.equal(low.calories, 1480); assert.equal(T.finish(low, { calories: 1300 }).targets.calories, 1300);
  });
  await check('own numbers: carbs fill what is left, or calories follow the grams', async () => {
    assert.equal(line({}, [], { calories: 2500 }), '2500 150 330 65'); assert.equal(line({}, [], { protein: 180 }), '2220 180 230 65'); assert.equal(line({}, [], { fat: 100 }), '2220 150 180 100');
    assert.equal(line({}, [], { carbs: 200 }), '1985 150 200 65'); assert.equal(line({}, [], { calories: 5000, carbs: 200, protein: 100, fat: 50 }), '1650 100 200 50');
    const bad = T.finish(T.calculate(PERSON, []), { calories: 1000 }); assert.equal(bad.targets.carbs, 0); assert.equal(bad.short, 185); assert.equal(T.finish(T.calculate(PERSON, []), { calories: 1185 }).short, 0);
  });
  await check('7-day average and the weight trend', async () => {
    const date = (n) => new Date(Date.UTC(2026, 0, 1 + n)).toISOString().slice(0, 10);
    const data = (perDay, { eaten = 0, days = 35, logged = 1, change = -550, every = 1 } = {}) => ({ today: date(days), since: date(0),
      weights: [...Array(days + 1)].map((_, i) => ({ date: date(i), kg: 90 - (i < 7 ? i * 0.5 : 0) + perDay * i + (i % 2 ? 0.3 : -0.3) })).filter((_, i) => i % every === 0),
      days: [...Array(days)].map((_, i) => ({ date: date(i), calories: 2500 + change, maintenance: 2500, eaten: i % 10 < logged * 10 ? 2500 + change + eaten : null })) });
    const says = (...a) => T.calibrate(data(...a));
    near(T.weekAverage([{ date: date(0), kg: 99 }, { date: date(1), kg: 80 }, { date: date(7), kg: 82 }], date(7)).kg, 81); assert.equal(T.weekAverage([], date(1)).kg, null);
    assert.equal(says(-550 / 7700).state, 'fine'); // week 1 falls much faster and is ignored
    assert.equal(says(-400 / 7700).change, -150); assert.equal(says(0).change, -200); assert.equal(says(-700 / 7700).change, 150); assert.equal(says(-900 / 7700).change, 200);
    assert.equal(says(250 / 7700, { change: 250 }).state, 'fine'); assert.equal(says(0, { change: 250 }).change, 200); assert.equal(says(0, { change: 0 }).state, 'fine');
    assert.deepEqual(says(0, { days: 20 }), { state: 'early', left: 1 }); assert.equal(says(0, { days: 21 }).state, 'suggest');
    assert.equal(says(0, { every: 7 }).state, 'few'); assert.equal(says(0, { logged: 0.5 }).state, 'food'); assert.equal(says(0, { eaten: 300 }).state, 'drift'); assert.equal(T.calibrate({ ...data(0), weights: [] }).state, 'none');
    assert(T.isFarOff({ count: 3, kg: 76 }, 80) && !T.isFarOff({ count: 3, kg: 76.1 }, 80) && !T.isFarOff({ count: 2, kg: 70 }, 80));
  });
}

async function targetScreens(t) {
  const { page, url, h1, tab, has, toast, shot, imp, noCuts } = t;
  const press = (name) => page.getByRole('button', { name, exact: true }).click();
  const seen = async (name) => { await noCuts(name); await t.noSideways(); await shot(name); };
  const top = async (text) => page.locator('.head').getByText(text).first().waitFor();
  const macros = async (...n) => { for (const x of n) await page.locator('.head .macros').getByText(x).first().waitFor(); };
  const born = day(14710); // 40, with no birthday near today
  const store = (name) => page.evaluate((s) => new Promise((ok) => { const r = indexedDB.open('calorie-tracker'); r.onsuccess = () => { const q = r.result.transaction(s).objectStore(s).getAll(); q.onsuccess = () => { r.result.close(); ok(q.result); }; }; }), name);
  await page.goto(url); await tab('Settings'); await imp({ ...SAMPLE, meals: [] }); await toast('5 added');
  await check('fills in the profile, and says what is missing', async () => {
    await page.getByText('Work out my calories for me').click(); await h1('Your Profile'); assert.equal(await page.locator('.kinds .picks:not([hidden])').count(), 0); const more = async (name, n) => { for (let i = 0; i < n; i++) await press(`More ${name}`); }; const go = () => press('Work out my calories'); await go(); await has('Choose one. The formula needs it.'); await press('Male');
    await go(); await has('Enter your date of birth'); await page.locator('[name=born]').fill(`${new Date().getFullYear() - 12}-01-01`); await go(); await has('only for adults');
    await page.locator('[name=born]').fill(born); await page.locator('[name=cm]').fill('1.8'); await go(); await has('Enter your height in cm'); await page.locator('[name=cm]').fill('180');
    await go(); await has('Enter your weight in kg'); await page.locator('[name=kg]').fill('80'); await page.getByText('More options').click(); await page.locator('[name=bodyfat]').fill('90'); await go(); await has('or leave it empty'); await page.locator('[name=bodyfat]').fill('');
    await go(); await has('Choose the one that is closest'); await press('On my feet some of the day'); await go(); await has('Add your workouts with +'); await more('running', 2); await has('2 workouts a week in total'); await press('Easy jog');
    await more('gym, hypertrophy', 4); await page.locator('[name=gym-minutes]').fill('60'); await has('6 workouts a week in total'); await page.locator('.kinds').scrollIntoViewIfNeeded(); await seen('80-profile'); await page.locator('[name=run-minutes]').fill('0'); await go(); await has('Enter minutes from 1 to 600'); await page.locator('[name=run-minutes]').fill('40'); await press('Less running'); await press('Less running'); assert.equal(await page.getByRole('button', { name: 'Less running' }).isDisabled(), true); await has('4 workouts a week in total');
    await page.setViewportSize({ width: 320, height: 568 }); await page.locator('.kinds').scrollIntoViewIfNeeded(); await seen('81-profile-small'); await page.setViewportSize({ width: 393, height: 727 }); await go(); await toast('Now pick your goal'); await h1('Your Goal');
  });
  await check('picking a goal sets the same target for every day', async () => {
    await top('2,950'); await has('You use about 2,950 calories a day'); for (const x of ['2,490', '2,300', '3,200', 'Lose about 0.4 kg a week', 'Stay about the same weight', 'Gain about 0.2 kg a week']) await page.locator('.goals').getByText(x).waitFor();
    await page.locator('.goals').getByText('Lean slowly').click(); await toast('Goal saved for every day'); await top('2,490'); await macros('150 g', '280 g', '85 g', 'at least', 'at most'); await has('no more than 200 calories over'); assert.equal(await page.locator('.goals [aria-pressed=true]').innerText().then((x) => /Lean slowly/.test(x)), true); await seen('82-goal');
    await page.setViewportSize({ width: 320, height: 568 }); await seen('82-goal-small'); await page.setViewportSize({ width: 393, height: 727 });
    await page.getByText('How this was calculated').click(); for (const x of ['Resting burn', '1,908', '2,766', '+183', '2,949', '−464', '4 a week, 60 minutes, medium', 'Don’t add calories from a watch']) await page.locator('.sums, .sums + p').getByText(x).first().waitFor(); assert.equal(await page.getByText('Cross-check').count(), 0); await seen('85-how');
    await page.getByText('Go to Today').click(); await h1('Today'); await top('920 of 2,490 eaten'); await macros('at least 150 g', '100 g to go', 'at least 280 g', '163 g to go', 'at most 85 g', '58.5 g left'); await seen('83-today');
    assert.equal(await page.locator('main:not(.beside) .daytype').count(), 0); assert(!/Rest day|Strength|session|training/i.test(await page.locator('main:not(.beside)').innerText()));
    for (const n of [1, 2, 3, 4, 5, 6, 7]) { await page.goto(url + `#day/${day(-n)}`); await page.locator(`main:not(.beside) .head[data-day="${day(-n)}"]`).waitFor(); await top('2,490'); }
    await tab('Today'); await page.evaluate(() => { window.realHours = Date.prototype.getHours; Date.prototype.getHours = () => 22; }); await page.getByText('Suggest a meal', { exact: true }).click(); await has('You have 1,570 left today'); await has('About 1,000 calories'); await page.evaluate(() => { Date.prototype.getHours = window.realHours; }); await page.locator('.back').click(); await h1('Today');
  });
  await check('running and gym count by themselves, and the answers are remembered', async () => {
    await page.goto(url + '#profile'); await h1('Your Profile'); assert.equal(await page.locator('[name=gym-minutes]').inputValue(), '60'); await has('4 a week'); await press('More running'); await press('More running'); await press('Work out my calories'); await h1('Your Goal'); await top('2,660'); await page.getByText('How this was calculated').click(); await page.locator('.sums').getByText('2 a week, 40 minutes, steady').waitFor(); await page.locator('.sums').getByText('+114').waitFor(); await seen('87-running');
    await page.goto(url + '#profile'); await h1('Your Profile'); await press('Less running'); await press('Less running'); await press('Work out my calories'); await h1('Your Goal'); await top('2,490');
  });
  await check('own numbers: for every day, marked, carbs never below zero, and reset', async () => {
    const own = async (k, v) => page.locator(`form [name=${k}]`).fill(v); const goal = async () => { await tab('Settings'); await page.getByText('Your goal: lean slowly').click(); await h1('Your Goal'); }; const mine = async () => (await store('settings')).find((s) => s.key === 'profile').value.own;
    await goal(); await page.getByText('Set your own numbers').click(); await own('calories', '800'); await has('carbs are 0'); await press('Save my numbers'); await has('Not saved: carbs would go below zero'); assert.deepEqual(await mine(), {}); await noCuts('negative carbs');
    await own('calories', '1800'); await has('below your resting burn'); await press('Save my numbers'); await toast('Your numbers are saved'); await top('Set by you: calories'); await macros('165 g', '60 g'); await has('You set this below your resting burn'); await seen('86-own');
    await own('carbs', '300'); await has('The calories you typed aren’t used'); await has('75 more than your goal’s 2,490'); await press('Save my numbers'); await top('2,565'); await has('Your own grams add up to 2,565 calories'); await top('Set by you: carbs'); assert.equal(await page.locator('form [name=calories]').inputValue(), '');
    await tab('Today'); await top('920 of 2,565 eaten'); await page.goto(url + `#day/${day(-1)}`); await h1('Tomorrow'); await top('2,565');
    await goal(); await press('Reset to calculated'); await toast('Reset'); await top('2,490'); assert.equal(await page.getByText('Set by you').count(), 0);
    await own('calories', '1300'); await press('Save my numbers'); await toast('saved'); await own('protein', '250'); await press('Save my numbers'); await has('carbs would go below zero'); // two numbers that don't fit together
    await page.locator('.goals').getByText('Maintain').click(); await toast('own numbers were cleared'); await top('2,950'); assert.deepEqual(await mine(), {}); await page.locator('.goals').getByText('Lean slowly').click(); await top('2,490');
  });
  await check('an update keeps the past as it was, and starts on the average of the old week', async () => {
    const weekday = (n) => new Date(`${day(n)}T12:00`).getDay(); // only the weekday of yesterday had a session, so the days differ
    await page.evaluate(([from, on, session]) => new Promise((ok) => { const r = indexedDB.open('calorie-tracker'); r.onsuccess = () => { const s = r.result.transaction('settings', 'readwrite').objectStore('settings'); s.get('profile').onsuccess = (e) => { const { flat, marks, workouts, own, ...old } = e.target.result.value; s.put({ key: 'profile', value: { ...old, bodyfat: 20, week: { [on]: [session] }, presets: {}, settled: from } }).onsuccess = () => { r.result.close(); ok(); }; }; }; }), [day(3), weekday(1), STRENGTH]);
    await page.goto(url + '#today'); await page.reload(); await h1('Today'); await top('of 2,280 eaten'); await has('now the same every day'); await seen('84-updated'); const before = (await store('days')).filter((d) => d.date < day(0)); assert.deepEqual(before.map((d) => d.targets.calories), [2220, 2220, 2630]); assert(before.every((d) => !d.targets.marks && d.targets.fat === 65)); assert(before.every((d) => d.who.kg === 80 && d.calc.check)); assert.equal(before[2].sessions[0].name, 'Strength');
    await page.getByText('Answer them').click(); await h1('Your Profile'); await page.locator('[name=kg]').fill('100'); await press('Work out my calories'); await has('Add your workouts with +'); for (let i = 0; i < 4; i++) await press('More gym, hypertrophy'); await page.locator('[name=gym-minutes]').fill('60'); await press('Work out my calories'); await toast('Past days stay'); await h1('Your Goal');
    await tab('Today'); await top('of 2,910 eaten'); assert.equal(await page.getByText('now the same every day').count(), 0); assert.deepEqual((await store('days')).filter((d) => d.date < day(0)), before);
    await tab('History'); await has('Each bar fills up at that day’s target'); const bar = (n) => page.locator('.days .daybar').nth(n).evaluate((el) => [...el.children].map((i) => Math.round(parseFloat(i.style.width)))); assert.equal(await page.locator('.verdict').count(), 0); assert.deepEqual(await bar(0), [87]); assert(Math.abs((await bar(1))[0] - 82.5) <= 1); /* 2,300 of 2,630, and 1,650 of 2,000 from before the profile */
    await tab('Settings'); await page.getByRole('link', { name: 'Your profile' }).click(); await page.locator('[name=kg]').fill('80'); await press('Work out my calories'); await toast('Profile saved');
  });
  await check('a day that ends is saved with the average and its marks, and History says how it went', async () => {
    await page.evaluate((d) => new Promise((ok) => { const r = indexedDB.open('calorie-tracker'); r.onsuccess = () => { const tx = r.result.transaction(['settings', 'days'], 'readwrite'); const s = tx.objectStore('settings'); s.get('profile').onsuccess = (e) => s.put({ key: 'profile', value: { ...e.target.result.value, settled: d, flat: d, marks: d } }); tx.objectStore('days').delete(d); tx.oncomplete = () => { r.result.close(); ok(); }; }; }), day(2));
    const old = (await store('days')).find((d) => d.date === day(1)); await page.reload(); await tab('Today'); await top('of 2,490'); const now = await store('days'); for (const n of [1, 2]) assert.deepEqual(now.find((d) => d.date === day(n)).targets, { calories: 2490, protein: 150, carbs: 280, fat: 85, marks: true });
    await page.locator('.weekly').waitFor(); assert.match(await page.locator('.weekly').innerText(), /Good days\s*0 of 1/); await tab('History'); await page.locator('.days').getByText('Missed: carbs 30 g short and fat 10 g over').waitFor(); await seen('91-missed');
    await page.evaluate((d) => new Promise((ok) => { const r = indexedDB.open('calorie-tracker'); r.onsuccess = () => { const tx = r.result.transaction('days', 'readwrite'); tx.objectStore('days').put(d); tx.oncomplete = () => { r.result.close(); ok(); }; }; }), old);
  });
  await check('logs weight, shows the average, and only changes targets when accepted', async () => {
    await tab('Today'); await page.getByText('Log your morning weight').click(); await h1('Weight'); await press('Save weight'); await has('Enter your weight in kg'); await page.locator('[name=kg]').fill('80,4'); await press('Save weight'); await toast('80.4 kg saved'); await top('80.4 kg'); await has('21 more days'); await seen('88-weight');
    await press('Delete the weigh-in for ' + new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })); await toast('deleted'); await page.getByText('Undo').click(); await top('80.4 kg');
    const [profile] = (await store('settings')).filter((s) => s.key === 'profile').map((s) => s.value); const [sample] = (await store('days')).filter((d) => d.date === day(3));
    const back = [...Array(30)].map((_, i) => i + 1);
    await tab('Settings'); await imp({ app: 'calorie-tracker', format: 5, entries: back.filter((n) => n > 1).map((n) => food(String(100 + n), 'Meals', 2220, 150, 260, 65, null, n)), profile: { ...profile, since: day(40), updatedAt: Date.now() + 5 },
      days: back.map((n) => ({ ...sample, date: day(n), updatedAt: Date.now() + 5 })), weights: back.map((n) => ({ date: day(n), kg: 80 + n / 100, updatedAt: 5 })) }); await toast('Import done');
    await tab('Today'); await page.getByText('Have a look').click(); await h1('Weight'); await has('Suggestion: 200 calories a day less'); await has('only if you accept'); await seen('89-suggest');
    await press('Not now'); await h1('Today'); await top('of 2,490'); assert.equal(await page.getByText('Have a look').count(), 0);
    await page.getByText('Weight this morning').click(); await press('Take off 200 a day'); await toast('Targets changed'); await has('21 more days'); await tab('Today'); await top('of 2,290'); assert.equal((await store('days')).find((d) => d.date === day(3)).targets.calories, 2220);
    await tab('Settings'); await page.getByRole('link', { name: 'Your profile' }).click(); await has('−200 calories a day'); await page.locator('[name=kg]').fill('75'); await press('Work out my calories'); await toast('saved'); await tab('Today'); assert.equal(await page.getByText('Have a look').count(), 0); // asked within the last week
    await page.getByText('Weight this morning').click(); await has('above the weight in your profile'); await page.getByRole('button', { name: /^Use 80/ }).click(); await toast('worked out again'); await tab('Today'); await top('of 2,290');
  });
  await check('backups carry the profile, days and weights, and bad ones are left out', async () => {
    await tab('Settings'); const [dl] = await Promise.all([page.waitForEvent('download'), page.getByText('Export Backup').click()]); const data = JSON.parse(fs.readFileSync(await dl.path(), 'utf8')); assert.equal(data.format, 14); assert.equal(data.weights.length, 31); assert.equal(data.profile.offset, -200);
    const before = [await store('days'), await store('weights')];
    await page.evaluate(() => new Promise((ok) => { const r = indexedDB.open('calorie-tracker'); r.onsuccess = () => { const tx = r.result.transaction(['days', 'weights', 'settings'], 'readwrite'); for (const s of ['days', 'weights', 'settings']) tx.objectStore(s).clear(); tx.oncomplete = () => { r.result.close(); ok(); }; }; }));
    await page.reload(); await tab('Settings'); await imp({ ...data, days: [...data.days, { ...data.days[0], date: day(35), targets: { ...data.days[0].targets, carbs: -5 } }], weights: [...data.weights, { date: day(36), kg: 9 }] }); await toast('31 added, 0 updated, 2 unreadable');
    assert.deepEqual([await store('days'), await store('weights')], before); await tab('Today'); await top('of 2,290'); await tab('Settings'); await seen('90-settings');
    await imp({ ...data, profile: { ...data.profile, kg: 5, updatedAt: Date.now() + 10 } }); await toast('Import done'); await tab('Today'); await top('of 2,290');
  });
}

// Plan my meals: the picking on its own, many times over because it is partly by chance, then the screens.
async function planLogic(t) {
  const { page, url } = t;
  await page.goto(url);
  const run = (fn, arg) => page.evaluate(`(async (a) => { const P = await import('./js/plan.js'); const S = await import('./js/suggest.js'); return (${fn})(P, S, a); })(${JSON.stringify(arg ?? null)})`);
  const days = { rest: { calories: 2220, protein: 150, carbs: 260, fat: 65 }, strength: { calories: 3010, protein: 150, carbs: 455, fat: 65 }, match: { calories: 3800, protein: 190, carbs: 575, fat: 80 }, light: { calories: 1580, protein: 110, carbs: 175, fat: 50 } };
  const CHECK = `const look = (plan, targets, count) => { const n = P.totalOf(plan); const bad = [];
    if (plan.length !== count || new Set(plan.map((m) => m.key)).size !== count) bad.push('count');
    if (Math.abs(n.calories - targets.calories) > targets.calories * 0.07) bad.push('calories ' + n.calories);
    if (n.protein < targets.protein * 0.92) bad.push('protein ' + n.protein);
    if (plan.reduce((s, m) => s + (m.scoops ?? 0), 0) > 2 || plan.some((m) => (m.scoops ?? 0) > 1)) bad.push('scoops');
    for (const m of plan) if (!m.items.every((i) => S.complete(i) && i.source && i.portion)) bad.push(m.name);
    return bad.length ? [bad.join(), plan.map((m) => m.name).join()] : null; };`;
  await check('the 74 meals: right number of each, with limits on size', async () => {
    const r = await run(`async (P, S) => { const all = await S.loadHomeMeals(); const kinds = {}; const bad = [];
      for (const m of all) { kinds[m.when] = (kinds[m.when] ?? 0) + 1; m.foods.forEach((p) => { if (S.scaled(p, 2.5) > p.most || p.normal > p.most) bad.push(m.name + p.name); }); const n = S.addUp(S.homeItems(m, m.foods.map((p) => p.normal))); if (!m.tip || !S.complete(n) || n.calories < 150 || n.calories > 850) bad.push(m.name); }
      return { kinds, bad, egg: S.scaled(all.find((m) => /omelette/.test(m.name)).foods[0], 2.5) }; }`);
    assert.deepEqual(r, { kinds: { morning: 16, main: 47, small: 11 }, bad: [], egg: 5 });
  });
  await check('the 14 meals that are low in carbs stay that way at every size', async () => {
    const names = ['Ham, cheddar and pepper omelette', 'Smoked salmon scramble with asparagus', 'Bacon and eggs with spinach and avocado', 'Chicken, avocado and feta salad', 'Cheeseburger lettuce wraps', 'Baked salmon with asparagus and feta', 'Steak with mushrooms and green beans', 'Zucchini noodles with turkey and tomato sauce', 'Roast chicken thighs with cauliflower', 'Garlic butter shrimp with zucchini', 'Coconut chicken curry with cauliflower', 'Avocado with tuna and lemon', 'Boiled eggs with cucumber and feta', 'Cheddar, almonds and cucumber'];
    const r = await run(`async (P, S, names) => { const all = await S.loadHomeMeals(); const bad = []; const sizes = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.25, 2.5];
      for (const name of names) { const m = all.find((x) => x.name === name); if (!m) { bad.push(name); continue; }
        for (const a of sizes) for (const b of sizes) if (Math.abs(a - b) <= 0.5) { const n = S.addUp(S.homeItems(m, m.foods.map((p) => S.scaled(p, p.lean ? a : b)))); if (n.carbs * 4 > n.calories * 0.25) bad.push([name, a, b, n.carbs, n.calories]); } }
      return bad; }`, names); assert.deepEqual(r, []);
  });
  for (const [name, targets] of Object.entries(days)) await check(`plans fit a ${name} day, for 3 to 6 meals`, async () => {
    const counts = name === 'match' ? [4, 5, 6] : [3, 4, 5, 6];
    assert.deepEqual(await run(`async (P, S, a) => { ${CHECK} const bad = []; for (const count of a.counts) for (let i = 0; i < 3; i++) { const b = look(await P.planDay({ targets: a.targets, count }), a.targets, count); if (b) bad.push([count, ...b]); } return bad; }`, { targets, counts }), []);
  });
  await check('scoops only top up meals that are light on protein, with the label’s numbers', async () => {
    const r = await run(`async (P, S, a) => { const out = []; for (let i = 0; i < 12; i++) for (const m of await P.planDay({ targets: a, count: 4, powder: { calories: 140, protein: 30, carbs: 1, fat: 1 } })) if (m.scoops) out.push({ without: P.totalOf([{ items: m.items.slice(0, -1) }]).protein, item: m.items.at(-1) }); return out; }`, { calories: 2220, protein: 210, carbs: 200, fat: 65 });
    assert(r.length > 3); for (const { without, item } of r) { assert(without < 210 / 4 * 0.8 + 0.1); assert.deepEqual([item.name, item.calories, item.protein, item.source], ['Protein powder', 140, 30, 'Your protein powder’s label']); }
    const spare = await run(`async (P, S, a) => { let n = 0; for (let i = 0; i < 12; i++) { const plan = await P.planDay({ targets: a, count: 4 }); if (plan.some((m) => m.scoops) && P.totalOf(plan).protein - 28 > a.protein) n++; } return n; }`, days.rest); assert.equal(spare, 0);
    const none = (o) => run('async (P, S, a) => { let n = 0; for (let i = 0; i < 6; i++) for (const m of await P.planDay({ count: 4, ...a })) n += m.scoops ?? 0; return n; }', { targets: { calories: 2220, protein: 210, carbs: 200, fat: 65 }, ...o });
    assert.equal(await none({ powder: { use: false } }), 0); assert.equal(await none({ never: ['dairy'] }), 0); assert.equal(await none({ never: ['protein powder'] }), 0);
  });
  await check('Never suggest, Keep it quick, saved meals, keeping and refitting', async () => {
    const saved = [{ id: 'a', name: 'My rice bowl', items: [{ name: 'Rice bowl', calories: 700, protein: 45, carbs: 80, fat: 18 }] }, { id: 'b', name: 'Takeout', kind: 'takeaway', items: [{ name: 'X', calories: 700, protein: 45, carbs: 80, fat: 18 }] }, { id: 'c', name: 'Gap', items: [{ name: 'Y', calories: 700, protein: null, carbs: 80, fat: 18 }] }, { id: 'd', name: 'Sub', items: [{ name: 'Subway sub: Chicken', calories: 700, protein: 45, carbs: 80, fat: 18, build: { size: 'six', menu: null, parts: {} } }] }];
    const r = await run(`async (P, S, a) => { ${CHECK} const home = new Map((await S.loadHomeMeals()).map((m) => [m.id, m])); const t = a.targets; const out = {};
      const meatless = []; for (let i = 0; i < 4; i++) meatless.push(...await P.planDay({ targets: t, count: 4, never: ['meat', 'fish', 'mushroom'] }));
      out.meat = meatless.filter((m) => home.get(m.key).foods.some((p) => p.contains.some((c) => ['meat', 'fish'].includes(c)) || /mushroom/.test(p.name))).length;
      const quick = []; for (let i = 0; i < 4; i++) quick.push(...await P.planDay({ targets: t, count: 5, quick: true, saved: a.saved })); out.slow = quick.filter((m) => !(m.minutes < 15)).length;
      const others = await P.othersFor({ targets: t, meals: await P.planDay({ targets: t, count: 4 }), at: 2, saved: a.saved }); out.saved = others.filter((m) => m.type === 'saved').map((m) => m.name); out.doubles = new Set(others.map((m) => m.key)).size === others.length;
      const first = await P.planDay({ targets: t, count: 4 }); first[2].keep = true; const next = await P.planDay({ targets: t, count: 4, before: first, avoid: first.map((m) => m.key) }); out.kept = next[2].key === first[2].key && next[2].keep; out.again = next.filter((m) => first.some((f) => f.key === m.key)).length; out.fits = look(next, t, 4);
      const fewer = await P.planDay({ targets: t, count: 3, before: first }); out.fewer = fewer.some((m) => m.key === first[2].key);
      const bigger = await P.refit({ targets: a.big, meals: first }); out.same = bigger.map((m) => m.key).join() === first.map((m) => m.key).join(); out.bigger = P.totalOf(bigger).calories - P.totalOf(first).calories; out.none = await P.planDay({ targets: t, count: 6, never: ['meat', 'fish', 'dairy', 'eggs', 'nuts', 'gluten'] });
      const list = await P.isAvoided(first[0], ['dairy', 'eggs']); out.avoided = list; return out; }`, { targets: days.rest, big: days.strength, saved });
    assert.equal(r.meat, 0); assert.equal(r.slow, 0); assert.deepEqual(r.saved, ['My rice bowl']); assert(r.doubles && r.kept && r.fewer && r.same && r.avoided); assert.equal(r.again, 1); assert.equal(r.fits, null); assert(r.bigger > 400, String(r.bigger)); assert.equal(r.none, null);
  });
}

async function planScreens(t) {
  const { page, url, h1, tab, has, toast, shot, imp, noCuts } = t;
  const press = (name) => page.getByRole('button', { name, exact: true }).click();
  const seen = async (name) => { await noCuts(name); await t.noSideways(); await shot(name); };
  const store = (name) => page.evaluate((s) => new Promise((ok) => { const r = indexedDB.open('calorie-tracker'); r.onsuccess = () => { const q = r.result.transaction(s).objectStore(s).getAll(); q.onsuccess = () => { r.result.close(); ok(q.result); }; }; }), name);
  const names = () => page.locator('.planned .name').allInnerTexts();
  const total = async () => Number((await page.locator('.head .big').innerText()).replace(/,/g, ''));
  const profile = { male: true, born: day(14710), cm: 180, kg: 80, bodyfat: null, steps: 'unknown', goal: 'slow', proteinPerKg: 1.87, fatPerKg: 0.8, offset: 0, week: Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((n) => [n, [STRENGTH]])), presets: {}, since: day(0), settled: day(0), updatedAt: 5 };
  await page.goto(url);
  await check('without targets it says so', async () => { await page.goto(url + `#dayplan/${day(0)}`); await h1('Plan My Meals'); await has('needs your daily targets first'); });
  await check('makes a plan for a chosen number of meals', async () => {
    await tab('Settings'); await imp({ app: 'calorie-tracker', format: 5, entries: [], profile }); await toast('Import done'); await tab('Today'); await page.getByText('Plan my meals', { exact: true }).click(); await h1('Today’s Meals'); await has('fit 2,630 calories'); await seen('91-plan-start');
    await press('5'); await press('Make my plan'); await page.locator('.planned li').nth(4).waitFor(); assert.equal(await page.locator('.planned li').count(), 5); assert(Math.abs(await total() - 2630) < 185); await seen('92-plan');
    assert.equal((await store('entries')).length, 0); assert.equal(await page.getByText(/breakfast(?! burrito)|lunch|dinner/i).count(), 0);
    await tab('Today'); await page.locator('.month', { hasText: 'Planned' }).waitFor(); assert.equal(await page.locator('.meals li').count(), 5); await has('Today’s meal plan'); await seen('93-plan-today'); await page.getByText('Today’s meal plan').click();
  });
  await check('keep, new plan and undo', async () => {
    await page.locator('.planned li').first().waitFor();
    const before = await names(); await page.getByRole('button', { name: `Keep ${before[1]}`, exact: true }).click(); await has('Kept'); await press('New plan'); await toast('new plan');
    const after = await names(); assert.equal(after[1], before[1]); assert.equal(after.filter((n) => before.includes(n)).length, 1); await page.locator('#toast button').click(); await page.waitForFunction((n) => document.querySelector('.planned .name').textContent === n, before[0]); assert.deepEqual(await names(), before);
    await page.getByText('Change how many meals').click(); await press('4'); await press('New plan'); await page.waitForFunction(() => document.querySelectorAll('.planned li').length === 4); assert((await names()).includes(before[1]));
  });
  await check('swaps a meal for a home-made one or a restaurant order', async () => {
    let list = await names(); await page.locator('.planned li').nth(2).getByText('Swap').click(); await h1('Swap a Meal'); assert.equal(await page.locator('.swaps li').count(), 5); await seen('94-swap'); const first = await page.locator('.swaps .name').first().innerText(); assert(!list.includes(first)); await press('Show me others'); await page.waitForFunction((n) => document.querySelector('.swaps .name').textContent !== n, first);
    const chosen = await page.locator('.swaps .name').first().innerText(); await page.locator('.swaps a').first().click(); await h1('Today’s Meals'); await toast('Swapped in'); assert.equal((await names())[2], chosen); assert(Math.abs(await total() - 2630) < 210); list = await names();
    await page.locator('.planned li').nth(3).getByText('Swap').click(); await press('From a restaurant'); await page.locator('.swaps li').nth(2).waitFor(); await page.waitForFunction(() => /Subway|Chipotle|KFC|Keg|White Spot|Domino|Tim|JJ/.test(document.querySelector('.swaps').textContent)); await seen('95-swap-out'); await page.locator('.swaps a').first().click(); await h1('Today’s Meals'); await toast('Swapped in');
    assert.deepEqual((await names()).slice(0, 3), list.slice(0, 3)); assert(Math.abs(await total() - 2630) < 260); const [plan] = await store('plans'); assert.equal(plan.meals[3].type, 'takeaway'); assert(plan.meals[3].items[0].source && plan.meals[3].items[0].calories > 0);
  });
  await check('says when the day changed, and refits the portions', async () => {
    const list = await names(); await page.goto(url + '#goal'); await page.locator('.goals').getByText('Lean faster').click(); await toast('Goal saved'); await page.locator('.head').getByText('2,470').waitFor(); await tab('Today'); await page.getByText('Today’s meal plan').click(); await has('have changed since you made this plan'); const before = await total(); await seen('96-refit'); await press('Refit portions'); await toast('Portions changed'); assert(await total() < before); assert.deepEqual(await names(), list); assert.equal(await page.getByText('have changed since').count(), 0);
  });
  await check('I ate this: with other amounts, or in one tap, and undo', async () => {
    const [plan] = await store('plans'); await page.locator('.planned a').first().click(); await h1(plan.meals[0].name); await has('Planned for today'); await seen('97-planned'); await page.locator('.stepper button:not(:disabled)').nth(1).click(); await press('I ate this'); await toast('Added'); await h1('Today’s Meals'); await has('Eaten');
    const [entry] = await store('entries'); assert.equal(entry.name, plan.meals[0].name); assert(entry.calories > plan.meals[0].items.reduce((s, i) => s + i.calories, 0)); assert.equal(await page.getByRole('button', { name: 'New plan' }).count(), 0); assert.equal(await page.locator('.planned .links').getByText('Keep').count(), 0); await seen('98-eaten');
    await tab('Today'); await page.locator('.meals li').first().waitFor(); assert.equal(await page.locator('.meals li').count(), 3); await page.locator('.meals li').first().getByRole('button').click(); await toast('Added'); await page.waitForFunction(() => document.querySelectorAll('.meals li').length === 2); assert.equal((await store('entries')).length, 2); await seen('99-half');
    await page.locator('#toast button').click(); await page.waitForFunction(() => document.querySelectorAll('.meals li').length === 3); await page.locator('.meals li').last().getByRole('button').click(); await page.waitForFunction(() => document.querySelectorAll('.meals li').length === 2); const out = (await store('entries')).find((e) => e.id !== entry.id); assert.equal(out.calories, (await store('plans'))[0].meals[3].items[0].calories);
  });
  await check('once food is logged there is no new plan for today, but there is for tomorrow', async () => {
    await page.getByText('Today’s meal plan').click(); await page.getByText('Remove this plan').click(); await toast('Plan removed'); await has('already logged food for this day'); assert.equal(await page.getByText('Make my plan').count(), 0); await seen('100-too-late'); await tab('Today'); await has('Plan tomorrow’s meals'); assert.equal(await page.getByText('Plan my meals').count(), 0);
    await page.goto(url + `#dayplan/${day(0)}`); await page.getByRole('link', { name: 'Tomorrow' }).click(); await h1('Tomorrow’s Meals'); await press('Make my plan'); await page.locator('.planned li').nth(3).waitFor(); assert.equal(await page.getByText('I ate this', { exact: true }).count(), 0);
    await page.locator('.planned a').first().click(); await has('Planned for tomorrow'); const sum = await page.locator('.sum b').innerText(); await page.locator('.stepper button:not(:disabled)').nth(1).click(); assert.notEqual(await page.locator('.sum b').innerText(), sum); await press('Save these amounts'); await toast('Amounts saved'); assert.equal((await store('entries')).length, 2);
  });
  await check('a day ahead has the same target, and no training to fill in', async () => {
    await page.goto(url + `#dayplan/${day(-2)}`); await page.getByText('Make my plan').waitFor(); await page.locator('.head').getByText('A full day to fit 2,470').waitFor(); assert(!/training|session/i.test(await page.locator('main').innerText())); await seen('103-ahead');
  });
  await check('the protein powder is the owner’s, and can be changed or turned off', async () => {
    await tab('Settings'); await page.getByText('Your protein powder').click(); await h1('Your Protein Powder'); assert.deepEqual(await Promise.all(['calories', 'protein', 'carbs', 'fat'].map((k) => page.locator(`[name=${k}]`).inputValue())), ['135', '28', '2', '2']); await seen('101-powder');
    await page.locator('[name=protein]').fill(''); await press('Save'); await has('Enter the number on the label'); await page.locator('[name=protein]').fill('25'); await press('Save'); await toast('Protein powder saved'); await page.locator('.filter').click(); await page.waitForTimeout(100); const p = (await store('settings')).find((s) => s.key === 'powder').value; assert.equal(p.protein, 25); assert.equal(p.use, false);
  });
  await check('plans and powder are in backups, and bad plans are left out', async () => {
    await tab('Settings'); const [dl] = await Promise.all([page.waitForEvent('download'), page.getByText('Export Backup').click()]); const data = JSON.parse(fs.readFileSync(await dl.path(), 'utf8')); assert.equal(data.format, 14); assert.equal(data.plans.length, 1); assert.equal(data.powder.protein, 25); const before = await store('plans');
    await page.evaluate(() => new Promise((ok) => { const r = indexedDB.open('calorie-tracker'); r.onsuccess = () => { const tx = r.result.transaction(['plans', 'settings'], 'readwrite'); tx.objectStore('plans').clear(); tx.objectStore('settings').delete('powder'); tx.oncomplete = () => { r.result.close(); ok(); }; }; }));
    await imp({ ...data, plans: [...data.plans, { date: day(-3), meals: [{ key: 'x' }] }] }); await toast('1 unreadable'); assert.deepEqual(await store('plans'), before); assert.equal((await store('settings')).find((s) => s.key === 'powder').value.use, false);
  });
}

// Meal 1, Meal 2 and so on: where food goes, dragging it by touch, and what is behind Details.
async function sections(t) {
  const { page, url, h1, tab, has, toast, shot, noCuts, context } = t;
  const at = (hour, back = 0) => { const d = new Date(); d.setDate(d.getDate() - back); d.setHours(hour, 0, 0, 0); return d.getTime(); };
  const names = async () => Object.fromEntries(await page.locator('.daypart:not(.another)').evaluateAll((els) => els.map((el) => [el.querySelector('h2').textContent, [...el.querySelectorAll('.name')].map((n) => n.textContent)])));
  const stored = () => page.evaluate(() => new Promise((ok) => { const r = indexedDB.open('calorie-tracker'); r.onsuccess = () => { const q = r.result.transaction('entries').objectStore('entries').getAll(); q.onsuccess = () => { r.result.close(); ok(q.result); }; }; }));
  const seen = async (name) => { await noCuts(name); await t.noSideways(); await shot(name); };
  const old = (id, name, hour, back = 0) => ({ ...food(id, name, 300, 20, 30, 10, null, back), createdAt: at(hour, back), portion: '1 bowl' });
  const cdp = await context.newCDPSession(page);
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const grip = async (name) => { const el = page.getByRole('button', { name: `Move ${name}`, exact: true }); await el.evaluate((b) => b.scrollIntoView({ block: 'center' })); const b = await el.boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
  await page.clock.setFixedTime(new Date(at(13)));
  await check('older food is sorted by when it was added, and only if that is known', async () => {
    await page.goto(url + '#settings'); await h1('Settings'); await t.imp({ app: 'calorie-tracker', format: 6, targets: SAMPLE.targets, entries: [old('1', 'Porridge with a very long name, berries and quite a few chopped walnuts', 8), old('2', 'Wrap', 12), old('3', 'Yesterday’s soup', 9, 1), { ...food('4', 'Typed in later', 200, 1, 1, 1, null, 0) }] }); await toast('4 added'); await tab('Today');
    await page.locator('.daypart li').first().waitFor(); assert.deepEqual(await names(), { 'Not sorted yet': ['Typed in later'], 'Meal 1': ['Porridge with a very long name, berries and quite a few chopped walnuts'], 'Meal 2': ['Wrap'], 'Meal 3': [] }); await seen('110-sections');
  });
  await check('only the name shows until Details is opened', async () => {
    assert.equal(await page.locator('.daypart li').getByText(/Protein|1 bowl/).count(), 0); const button = page.getByRole('button', { name: 'Details of Wrap' }); await button.click(); await has('Protein 20, Carbs 30, Fat 10'); await has('1 bowl'); assert.equal(await button.getAttribute('aria-expanded'), 'true'); await seen('111-details'); await button.click(); assert.equal(await page.locator('.more:visible').count(), 0);
  });
  await check('a food is dragged by touch to another section, and undo puts it back', async () => {
    const [x, y] = await grip('Wrap'); const to = await page.locator('[data-section="1"]').boundingBox(); await touch('touchStart', x, y); await touch('touchMove', x, y - 20); await touch('touchMove', x + 5, to.y + 30); await page.locator('[data-section="1"].over').waitFor(); await shot('112-drag'); await touch('touchEnd');
    await toast('Moved to Meal 1'); assert.equal((await names())['Meal 1'].length, 2); assert.equal((await names())['Meal 2'].length, 0); assert.equal(await page.locator('.ghost').count(), 0); assert.equal((await stored()).find((e) => e.id === '2').section, 1);
    await page.locator('#toast button').click(); await page.waitForFunction(() => document.querySelector('[data-section="2"] .name')); assert.equal((await names())['Meal 1'].length, 1);
  });
  await check('holding a food near the bottom scrolls to sections off the screen', async () => {
    await page.setViewportSize({ width: 320, height: 480 }); await page.evaluate(() => scrollTo(0, 0)); const [x, y] = await grip('Typed in later'); const before = await page.evaluate(() => scrollY); const dock = await page.locator('.dock').boundingBox(); await touch('touchStart', x, y); await touch('touchMove', x, y + 15); await touch('touchMove', x, dock.y - 5);
    await page.waitForFunction((n) => scrollY > n + 60, before); await page.locator('[data-section="4"].over').waitFor(); await shot('113-small'); await touch('touchEnd'); await toast('Moved to Meal 4'); assert(!('Not sorted yet' in await names())); await noCuts('small phone'); await page.setViewportSize({ width: 393, height: 727 });
  });
  await check('tapping the dots offers the sections, without dragging', async () => {
    await page.getByRole('button', { name: 'Move Typed in later' }).click(); await page.getByRole('group', { name: 'Move to' }).waitFor(); await seen('114-move'); await page.getByRole('button', { name: 'Meal 3', exact: true }).click(); await toast('Moved to Meal 3'); assert.deepEqual((await names())['Meal 3'], ['Typed in later']);
  });
  await check('a drag that is broken off moves nothing', async () => {
    const [x, y] = await grip('Wrap'); await touch('touchStart', x, y); await touch('touchMove', x, y - 60); await page.locator('.ghost').waitFor(); await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] }); await page.waitForFunction(() => !document.querySelector('.ghost, .moving, .lifted')); assert.deepEqual((await names())['Meal 2'], ['Wrap']);
  });
  await check('the + adds to its own section; Add food joins the meal of the last hour', async () => {
    await page.getByRole('button', { name: 'Add a meal' }).click();
    await page.getByRole('link', { name: 'Add food to Meal 4' }).click(); await h1('Add Food'); await has('Adding to Meal 4'); await t.byHand(); await page.locator('main [name=name]').fill('Nuts'); await page.locator('main [name=calories]').fill('150'); await page.locator('main [type=submit]').click(); await toast('Added Nuts'); await page.locator('[data-section="4"]').getByText('Nuts').waitFor();
    await page.clock.setFixedTime(new Date(at(13) + 300000)); await page.getByRole('link', { name: 'Add food to Meal 3' }).click(); await h1('Add Food'); await page.locator('main [name=name]').fill('banana'); await page.locator('.results .list a').first().click(); await page.locator('form button[type=submit]').click(); await toast('Added'); await page.locator('[data-section="3"]').getByText(/banana/i).first().waitFor();
    await page.getByRole('link', { name: 'Add food to Meal 3' }).click(); await h1('Add Food'); await tab('Today'); await t.addFood({ name: 'Plain', calories: 100 }); await page.locator('[data-section="3"]').getByText('Plain').waitFor(); // with the banana just added
  });
  await check('changing a food keeps its section, on other days too', async () => {
    await page.getByRole('link', { name: 'Edit Nuts' }).click(); await h1('Edit Food'); await page.locator('[name=calories]').fill('160'); await page.getByText('Save changes').click(); await page.locator('[data-section="4"]').getByText('Nuts').waitFor(); assert.equal((await stored()).find((e) => e.name === 'Nuts').calories, 160);
    await tab('History'); await page.getByText('Yesterday', { exact: true }).click(); await h1('Yesterday'); assert.deepEqual((await names())['Meal 1'], ['Yesterday’s soup']); await page.getByRole('link', { name: 'Add food to Meal 2' }).click(); await h1('Add Food'); await t.byHand(); await page.locator('main [name=name]').fill('Toast'); await page.locator('main [name=calories]').fill('90'); await page.locator('main [type=submit]').click(); await h1('Yesterday'); await page.locator('[data-section="2"]').getByText('Toast').waitFor();
  });
  await check('sections are in backups, and wrong ones are left out', async () => {
    await tab('Settings'); const [dl] = await Promise.all([page.waitForEvent('download'), page.getByText('Export Backup').click()]); const data = JSON.parse(fs.readFileSync(await dl.path(), 'utf8')); assert.equal(data.format, 14); assert.equal(data.entries.find((e) => e.name === 'Nuts').section, 4);
    await t.imp({ ...data, entries: [{ ...data.entries.find((e) => e.name === 'Nuts'), id: 'n1' }, { ...data.entries.find((e) => e.name === 'Nuts'), id: 'n2', section: 13 }] }); await toast('2 added'); const list = await stored(); assert.equal(list.find((e) => e.id === 'n1').section, 4); assert(!('section' in list.find((e) => e.id === 'n2')));
  });
  await check('each meal adds up its calories and macros', async () => {
    await page.goto(url + '#settings'); await h1('Settings'); const mk = (id, section, x) => ({ ...food(id.replace(' ', ''), id, 400, 30, 40.4, 12, null, 3), section, ...x }); await t.imp({ app: 'calorie-tracker', format: 9, entries: [mk('Rice', 1), mk('Stew', 1), mk('Tea', 2, { calories: 5, protein: null, carbs: null, fat: null }), mk('Old snack', 'snacks')] }); await toast('4 added'); await page.goto(url + '#day/' + day(3)); await page.locator('.tally').first().waitFor();
    assert.deepEqual(await page.locator('.tally').allInnerTexts(), ['800 calories Protein 60, Carbs 81, Fat 24', '5 calories', '400 calories Protein 30, Carbs 40, Fat 12']); assert.deepEqual((await names())['Meal 4'], ['Old snack']); await seen('115-tally');
  });
  await check('a meal can be added and removed, and food can be dropped on a new one', async () => {
    await page.goto(url + '#day/' + day(5)); await page.getByText('Nothing logged').waitFor(); assert.deepEqual(Object.keys(await names()), ['Meal 1', 'Meal 2', 'Meal 3']); await page.getByRole('button', { name: 'Add a meal' }).click(); await page.getByRole('heading', { name: 'Meal 4' }).waitFor(); await page.reload(); await page.getByRole('heading', { name: 'Meal 4' }).waitFor(); await seen('116-added'); await page.getByRole('button', { name: 'Remove Meal 4' }).click(); await page.getByRole('heading', { name: 'Meal 4' }).waitFor({ state: 'detached' });
    await page.goto(url + '#day/' + day(3)); await page.getByRole('button', { name: 'Move Tea' }).click(); await page.getByRole('button', { name: 'New meal', exact: true }).click(); await toast('Moved to Meal 5'); assert.deepEqual((await names())['Meal 5'], ['Tea']);
    const [x, y] = await grip('Old snack'); await touch('touchStart', x, y); await touch('touchMove', x, y + 15); const to = await page.locator('.another').boundingBox(); await touch('touchMove', x, to.y + 20); await page.locator('.another.over').waitFor(); await touch('touchEnd'); await toast('Moved to Meal 6'); assert.deepEqual((await names())['Meal 6'], ['Old snack']);
  });
  await check('a meal on the day is saved as a saved meal, and the day stays as it was', async () => {
    const before = JSON.stringify(await stored()); await page.getByRole('button', { name: 'Save Meal 1 as a saved meal' }).click(); await h1('Save Meal'); await has('Total: 800 calories'); assert.equal(await page.getByText('Add to today').count(), 0); await page.getByText('Save meal', { exact: true }).click(); await has('Enter a name'); await page.locator('main [name=name]').fill('Rice and stew'); await seen('117-save'); await page.getByText('Save meal', { exact: true }).click(); await toast('Saved Rice and stew');
    await page.locator('.tally').first().waitFor(); assert(page.url().endsWith(day(3))); assert.equal(JSON.stringify(await stored()), before);
    await page.getByRole('button', { name: 'Save Meal 1 as a saved meal' }).click(); await h1('Save Meal'); await page.getByText('Discard meal').click(); await page.locator('.tally').first().waitFor(); await tab('Saved Meals'); await has('Rice and stew');
  });
  await check('food goes to the next meal after an hour, and joins the same one before that', async () => {
    const add = async (name) => { await t.addFood({ name, calories: 50 }); await toast(`Added ${name}`); return sectionNow(name); }; const sectionNow = async (name) => (await stored()).find((e) => e.name === name).section;
    await page.clock.setFixedTime(new Date(at(8) + 86400000)); await tab('Today'); await page.reload(); await h1('Today'); assert.equal(await add('First'), 1); assert.equal(await add('With it'), 1); await page.clock.setFixedTime(new Date(new Date(at(12)).setDate(new Date().getDate() + 1))); assert.equal(await add('Second'), 2);
  });
  await check('meals fit a very small phone', async () => { await page.setViewportSize({ width: 320, height: 640 }); await page.goto(url + '#day/' + day(3)); await page.locator('.tally').first().waitFor(); await page.waitForTimeout(300); await seen('118-small'); });
}

// Other days: swiping, the calendar behind the date, and where the training sits.
async function otherDays(t) {
  const { page, url, h1, tab, has, toast, shot, noCuts, noSideways, imp, context } = t;
  const cdp = await context.newCDPSession(page);
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const settled = () => page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
  const turnedOver = () => page.waitForFunction(() => !document.querySelector('.beside, .turning')); // the day beside this one is gone again
  const swipe = async (from, to, y = 150, y2 = y) => { await settled(); await touch('touchStart', from, y); for (let i = 1; i <= 5; i++) await touch('touchMove', from + (to - from) * i / 5, y + (y2 - y) * i / 5); await touch('touchEnd'); await turnedOver(); };
  const next = () => swipe(300, 120); const before = () => swipe(120, 300);
  const hash = () => page.evaluate(() => location.hash);
  const date = page.locator('.when');
  const seen = async (name) => { await settled(); await noCuts(name); await noSideways(); await shot(name); };
  await page.clock.setFixedTime(new Date(2026, 9, 14, 12)); // a Wednesday in the middle of a month
  const on = (id, name, d) => ({ ...food(id, name, 300, 20, 30, 10, null, 0), date: d, createdAt: new Date(`${d}T08:00:00`).getTime() });
  await page.goto(url + '#settings'); await h1('Settings');
  await imp({ app: 'calorie-tracker', format: 7, targets: SAMPLE.targets, entries: [on('a', 'Oats', '2026-10-14'), on('b', 'Soup', '2026-10-13'), on('c', 'Old stew', '2026-09-28')] }); await toast('3 added'); await tab('Today'); await h1('Today');
  await check('swiping right shows the day before, and left goes forward again', async () => {
    await page.locator('.daypart').getByText('Oats').waitFor(); await before(); await h1('Yesterday'); await page.locator('.daypart').getByText('Soup').waitFor(); assert.equal(await hash(), '#day/2026-10-13'); assert.equal(await page.locator('.tabs [aria-current]').innerText(), 'Today');
    await before(); await h1('Monday'); assert.equal(await date.innerText(), 'October 12'); await next(); await h1('Yesterday'); await next(); await h1('Today'); assert.equal(await hash(), '#today'); await next(); await h1('Tomorrow'); await has('Nothing logged for this day yet'); await seen('120-tomorrow');
    await settled(); await page.locator('.back').click(); await h1('Today');
  });
  await check('scrolling, short nudges, the edges and dragging a food do not change the day', async () => {
    await swipe(200, 170); await swipe(5, 250); await swipe(200, 280, 600, 300); await settled(); await page.evaluate(() => scrollTo(0, 0)); const b = await page.getByRole('button', { name: 'Move Oats' }).boundingBox(); await swipe(b.x + 20, b.x + 250, b.y + 20);
    await page.waitForTimeout(300); await h1('Today'); assert.equal(await hash(), '#today'); assert.equal(await page.locator('main').evaluate((el) => getComputedStyle(el).translate), 'none'); assert.equal(await page.locator('.beside').count(), 0);
  });
  await check('a swipe never scrolls the page, a scroll never swipes, and the place on the page is kept', async () => {
    const top = () => page.evaluate(() => Math.round(scrollY)); const many = Array.from({ length: 14 }, (_, i) => ['13', '14'].map((d) => ({ ...on(`x${i}-${d}`, `Extra ${i}`, `2026-10-${d}`), section: 1 }))).flat();
    await tab('Settings'); await imp({ app: 'calorie-tracker', format: 9, entries: many }); await toast('28 added'); await tab('Today'); await h1('Today'); await page.locator('.daypart').getByText('Extra 13').waitFor(); await settled();
    await page.evaluate(() => scrollTo(0, 300)); assert.equal(await top(), 300);
    await touch('touchStart', 120, 300); for (let i = 1; i <= 8; i++) { await touch('touchMove', 120 + i * 12, 300 - i * 9); assert.equal(await top(), 300); } // drifts upwards as well
    await page.locator('.beside').waitFor({ state: 'attached' }); await page.waitForTimeout(60); const [side, here] = await page.evaluate(() => ['.beside', '#screen'].map((q) => { const { x, y, width } = document.querySelector(q).getBoundingClientRect(); return { x, y, width }; })); assert(Math.abs(side.x + side.width - here.x) < 1.5 && Math.abs(side.y - here.y) < 1.5, JSON.stringify([side, here])); await shot('128-between');
    assert.equal(await page.evaluate(() => innerWidth), 393); assert.equal(await page.evaluate(() => scrollX), 0); // the page beside it doesn't make the screen wider
    await touch('touchEnd'); await turnedOver(); await h1('Yesterday'); assert.equal(await top(), 300); assert.equal(await page.locator('.beside').count(), 0); await toast('Yesterday'); assert.equal(await page.locator('main').evaluate((el) => getComputedStyle(el).translate), 'none');
    await swipe(200, 260, 600, 420); await settled(); await h1('Yesterday'); assert(await top() > 350); // mostly up: only scrolls
    await swipe(120, 300, 300); await h1('Monday'); await page.waitForTimeout(100); assert.equal(await top(), await page.evaluate(() => Math.min(scrollY, document.documentElement.scrollHeight - innerHeight))); // a shorter day
    await page.evaluate(() => scrollTo(0, 0)); await tab('Today'); await h1('Today');
    await touch('touchStart', 120, 300); await touch('touchMove', 160, 300); await touch('touchMove', 150, 300); await page.waitForTimeout(700); await touch('touchEnd'); await settled(); await page.waitForFunction(() => !document.querySelector('.beside')); await h1('Today'); // let go too early: goes back
    for (const id of many.map((m) => m.id)) await page.evaluate((x) => new Promise((ok) => { const r = indexedDB.open('calorie-tracker'); r.onsuccess = () => { const s = r.result.transaction('entries', 'readwrite'); s.objectStore('entries').delete(x); s.oncomplete = () => { r.result.close(); ok(); }; }; }), id);
    await tab('Settings'); await tab('Today'); await h1('Today');
  });
  await check('a swipe across a food does not open it', async () => {
    await page.evaluate(() => scrollTo(0, 0)); const b = await page.locator('.daypart a .name').first().boundingBox(); await swipe(b.x + 20, b.x + 200, b.y + 8); await h1('Yesterday'); await tab('Today'); await h1('Today');
  });
  await check('sliding a food left uncovers a bin, and only tapping the bin deletes it', async () => {
    const row = page.locator('.daypart li', { hasText: 'Oats' }); const bin = page.getByRole('button', { name: 'Delete Oats' }); const name = row.locator('.name');
    await settled(); await page.evaluate(() => scrollTo(0, 0)); const b = await name.boundingBox(); const y = b.y + 10;
    const gone = async () => { await bin.waitFor({ state: 'detached' }); assert.equal(await name.evaluate((el) => el.getBoundingClientRect().x), b.x); };
    const open = async (to = 180) => { await swipe(300, to, y); await bin.waitFor(); await settled(); const r = await bin.boundingBox(); assert(r.width >= 44 && r.height >= 44 && r.x + r.width <= 393, JSON.stringify(r)); };
    await swipe(300, 280, y); await gone(); await h1('Today'); // too short
    await open(); await h1('Today'); await seen('130-bin'); const [n, d] = [await name.boundingBox(), await bin.boundingBox()]; assert(n.x >= 16 && n.x + n.width <= d.x, 'the name stays in view'); await swipe(150, 260, y); await gone(); await h1('Today'); // slid back, not the day before
    await open(30); assert.equal(await row.count(), 1); // even all the way across only offers
    await page.touchscreen.tap(60, y); await gone(); await h1('Today'); await open(); await page.touchscreen.tap(200, 60); await gone(); await h1('Today'); // other taps only close it
    await page.touchscreen.tap(b.x + 10, y); await h1('Edit Food'); await page.locator('.back').click(); await h1('Today'); // and then a tap opens the food again
    await open(); await page.emulateMedia({ colorScheme: 'dark' }); await shot('131-bin-dark'); await page.emulateMedia({ colorScheme: 'light' });
    await bin.tap(); await toast('Deleted Oats'); await row.waitFor({ state: 'detached' }); await page.getByRole('button', { name: 'Undo' }).click(); await row.waitFor(); await h1('Today'); await gone();
  });
  await check('the top of every day starts at the same height, with or without a back arrow', async () => {
    const tall = () => page.locator('main:not(.beside) .head .left').evaluate((el) => el.getBoundingClientRect().top + scrollY); await settled(); const today = await tall(); await before(); await h1('Yesterday'); assert.equal(await tall(), today); await tab('Today'); await h1('Today');
  });
  await check('two weeks ahead is as far as it goes', async () => {
    await page.goto(url + '#day/2026-10-28'); await h1('Wednesday'); await next(); await toast('two weeks ahead'); assert.equal(await hash(), '#day/2026-10-28'); await tab('Today');
  });
  await check('the date opens a calendar, and picking a day shows it', async () => {
    await date.click(); await has('October 2026'); assert.equal(await date.getAttribute('aria-expanded'), 'true'); await settled(); const cell = (n) => page.getByRole('link', { name: n }); const first = page.locator('.grid a').first(); const thu = await page.locator('.grid small').nth(4).boundingBox();
    assert.equal(await page.locator('.grid small').nth(4).innerText(), 'Thu'); assert(Math.abs((await first.boundingBox()).x - thu.x) < 1, 'October 1, 2026 is a Thursday'); assert.equal(await page.locator('.grid a').count(), 31); assert.equal(await page.locator('.grid .logged').count(), 2); assert.equal(await page.locator('.grid [aria-disabled]').count(), 3); assert(await page.getByRole('button', { name: 'Next month' }).isDisabled()); assert(!/false|null|undefined/.test(await page.locator('main').innerText())); await seen('121-calendar');
    await date.click(); assert.equal(await page.locator('.calendar').isVisible(), false); await date.click();
    await page.getByRole('button', { name: 'Month before' }).click(); await has('September 2026'); await cell('Monday, September 28, has food').click(); await h1('Monday'); await page.locator('.daypart').getByText('Old stew').waitFor(); assert.equal(await date.innerText(), 'September 28');
    await date.click(); await has('September 2026'); await page.getByText('Go to today').click(); await h1('Today');
  });
  await check('swiping on the calendar changes the month, not the day', async () => {
    await date.click(); const b = await page.locator('.grid').boundingBox(); await swipe(120, 300, b.y + 100); await has('September 2026'); await swipe(300, 120, b.y + 100); await has('October 2026'); await h1('Today'); await swipe(300, 120, b.y + 100); await has('October 2026'); await date.click();
  });
  await check('from History the arrow still goes back to History, after swiping too', async () => {
    await tab('History'); await page.locator('.days').getByText('Yesterday').click(); await h1('Yesterday'); await before(); await h1('Monday'); assert.equal(await page.locator('.tabs [aria-current]').innerText(), 'History'); await settled(); await page.locator('.back').click(); await h1('History');
  });
  await check('there is no training on the day, and days ahead show their plan', async () => {
    await page.goto(url + '#settings'); await h1('Settings'); await imp({ app: 'calorie-tracker', format: 7, entries: [], profile: { ...PERSON, born: '1986-01-01', updatedAt: 9 } }); await toast('Import done'); await tab('Today'); await has('now the same every day'); assert.equal(await page.locator('.daytype').count(), 0); await seen('122-training');
    await next(); await h1('Tomorrow'); await settled(); await page.getByText('Plan my meals').click(); await h1('Tomorrow’s Meals'); await page.getByText('Make my plan').click(); await page.getByText('Remove this plan').waitFor(); await page.locator('.back').click(); await h1('Tomorrow'); await has('Meal plan for this day'); assert.equal(await page.getByText('I ate this').count(), 0); await seen('123-ahead');
    await page.locator('.meals a').first().click(); await page.locator('.back').click(); await h1('Tomorrow');
  });
  await check('fits a very small phone', async () => {
    await page.setViewportSize({ width: 320, height: 640 }); await tab('Today'); await h1('Today'); await date.click(); await has('Oct'); await seen('124-small'); await date.click(); await before(); await h1('Yesterday'); await seen('125-small-yesterday'); assert((await page.locator('.when').boundingBox()).y < 40, 'the date stays beside the title');
  });
}

// Changing how much of a logged food was eaten.
async function amounts(t) {
  const { page, url, h1, tab, has, toast, shot, noCuts, noSideways, imp, press = (x) => page.getByText(x, { exact: true }).click() } = t;
  const stored = () => page.evaluate(() => new Promise((ok) => { const r = indexedDB.open('calorie-tracker'); r.onsuccess = () => { const q = r.result.transaction('entries').objectStore('entries').getAll(); q.onsuccess = () => { r.result.close(); ok(q.result); }; }; }));
  const get = async (name) => { const e = (await stored()).filter((x) => x.name.startsWith(name)).at(-1); return [e.portion, e.calories, e.protein, e.carbs, e.fat]; };
  const count = page.locator('[name=count]'); const more = () => page.getByRole('button', { name: 'More', exact: true }).click(); const less = () => page.getByRole('button', { name: 'Less', exact: true }).click();
  const boxes = () => page.evaluate(() => ['calories', 'protein', 'carbs', 'fat'].map((k) => document.querySelector(`main [name=${k}]`).value).join(' '));
  const open = async (name) => { await tab('Today'); await h1('Today'); await page.getByRole('link', { name: new RegExp(`^Edit ${name}`) }).first().click(); await h1('Edit Food'); };
  const save = async () => { await press('Save changes'); await toast('Changes saved'); await h1('Today'); };
  const seen = async (name) => { await noCuts(name); await noSideways(); await shot(name); };
  await check('reads and says amounts', async () => {
    await page.goto(url); const out = await page.evaluate(async () => { const a = await import('./js/amounts.js'); return ['150 g', '2 scoops', '1 glass', '1 slice (30 g)', '3 × 1 cup (150 g)', '2 large', '1.5 cups', '', '2 × 1 egg, 1 cup'].map((s) => { const r = a.readAmount(s); return `${r.count}: ${a.sayAmount(r, 1)} / ${a.sayAmount(r, 2)}`; }); });
    assert.deepEqual(out, ['150: 1 g / 2 g', '2: 1 scoop / 2 scoops', '1: 1 glass / 2 glasses', '1: 1 slice (30 g) / 2 × 1 slice (30 g)', '3: 1 cup (150 g) / 2 × 1 cup (150 g)', '1: 2 large / 2 × 2 large', '1.5: 1 cup / 2 cups', '1: 1 serving / 2 servings', '2: 1 egg, 1 cup / 2 × 1 egg, 1 cup']);
  });
  await check('a food from the list shows its amount, and another amount uses the published numbers', async () => {
    await tab('Add Food'); await page.locator('main [name=name]').fill('blueberries raw'); await page.locator('.results .list a').first().click(); await page.locator('select').selectOption({ label: 'Grams (type the weight)' }); await count.fill('148'); await page.locator('form button[type=submit]').click(); await toast('Added'); const first = await get('Blueberr');
    await t.details(); await has('148 g'); await page.getByText('Change the amount').click(); await h1('Edit Food'); assert.equal(await count.inputValue(), '148'); await has('How many grams'); await seen('130-amount');
    await count.fill('296'); assert(Math.abs(Number((await boxes()).split(' ')[0]) - first[1] * 2) <= 1); await less(); assert.equal(await count.inputValue(), '286'); await count.fill('296'); await save(); const twice = await get('Blueberr'); assert.equal(twice[0], '296 g'); assert(Math.abs(twice[1] - first[1] * 2) <= 1); assert(!(await stored()).at(-1).source.includes('changed'));
    await open('Blueberr'); const cup = (await page.locator('select option').allTextContents()).find((o) => /250 ml/.test(o)); await page.locator('select').selectOption({ label: cup }); await count.fill('2'); await save(); assert.equal((await get('Blueberr'))[0], `2 × ${cup}`); await open('Blueberr'); assert.equal(await count.inputValue(), '2'); assert.equal(await page.locator('select option:checked').innerText(), cup);
    await count.fill('0'); await press('Save changes'); await has('Enter an amount above 0'); await count.fill('148'); assert.equal(await page.locator('.error').count(), 0);
  });
  await check('a food typed in without an amount can be made 2 servings', async () => {
    await t.addFood({ name: 'Whey isolate', calories: 110, protein: 25.5 }); await t.details(); await has('Add the amount'); await open('Whey'); assert.equal(await count.inputValue(), '1'); await seen('131-serving'); await more(); assert.equal(await boxes(), '220 51  '); await save(); assert.deepEqual(await get('Whey'), ['2 servings', 220, 51, null, null]);
    await open('Whey'); assert.equal(await count.inputValue(), '2'); await less(); await less(); assert.equal(await count.inputValue(), '0.5'); await count.fill('1'); await save(); assert.deepEqual(await get('Whey'), ['1 serving', 110, 25.5, null, null]);
  });
  await check('naming the amount keeps the numbers, and then it can be changed', async () => {
    await t.addFood({ name: 'Home berries', calories: 84, carbs: 21 }); await open('Home'); await page.locator('[name=called]').fill('150 g'); await page.locator('[name=called]').blur(); assert.equal(await boxes(), '84  21 '); assert.equal(await count.inputValue(), '150'); await has('How many grams'); await count.fill('300'); assert.equal(await boxes(), '168  42 '); assert.equal(await page.locator('[name=called]').inputValue(), '300 g'); await seen('132-named'); await save(); assert.deepEqual(await get('Home'), ['300 g', 168, null, 42, null]);
    await open('Home'); await page.locator('[name=called]').fill('2 cups'); await press('Save changes'); await toast('Changes saved'); await h1('Today'); assert.deepEqual(await get('Home'), ['2 cups', 168, null, 42, null]);
  });
  await check('a new food can say its amount, and eating it again can be more of it', async () => {
    await tab('Add Food'); await t.byHand(); await page.locator('main [name=name]').fill('Protein shake'); await page.locator('main [name=portion]').fill('1 scoop'); await page.locator('main [name=calories]').fill('135'); await page.locator('main [name=protein]').fill('28'); await page.locator('main [type=submit]').click(); await toast('Added Protein shake'); assert.equal((await get('Protein shake'))[0], '1 scoop');
    await tab('Add Food'); await page.locator('.past').getByText('Protein shake').click(); await more(); await seen('133-again'); await page.locator('main [type=submit]').click(); await h1('Today'); const both = (await stored()).filter((e) => e.name === 'Protein shake').map((e) => `${e.portion} ${e.calories} ${e.protein}`).sort(); assert.deepEqual(both, ['1 scoop 135 28', '2 scoops 270 56']);
  });
  await check('numbers typed over are what the amount goes by from then on', async () => {
    await open('Blueberr'); await page.locator('[name=calories]').fill('100'); await count.fill('4'); assert.equal((await boxes()).split(' ')[0], '200'); await save(); const e = (await stored()).find((x) => x.name.startsWith('Blueberr')); assert.equal(e.calories, 200); assert(e.source.endsWith('(numbers changed by you)')); assert(e.portion.startsWith('4 × '));
  });
  await check('two of a restaurant order can still change its ingredients, for both', async () => {
    const part = (name) => page.locator('.part', { hasText: name }).first().click(); const group = (name) => page.locator('summary, .fold button, h2 button', { hasText: name }).first().click(); const sum = (x) => page.locator('.sum', { hasText: x }).waitFor();
    await page.goto(url + '#start/chipotle/' + day(0)); await page.getByText('Start from scratch').click(); await h1('Build Your Chipotle'); await group('Protein'); await part('Chicken'); await page.locator('.dock [type=submit]').click(); await h1('Today'); const one = await get('Chipotle');
    await open('Chipotle'); await more(); await has(`2 × ${one[0]}`); await seen('134-order'); await save(); const two = await get('Chipotle'); assert.deepEqual([two[0], two[1]], [`2 × ${one[0]}`, one[1] * 2]);
    await tab('Settings'); const [dl] = await Promise.all([page.waitForEvent('download'), page.getByText('Export Backup').click()]); const data = JSON.parse(fs.readFileSync(await dl.path(), 'utf8')); const order = data.entries.find((e) => e.build); assert.equal(order.times, 2); await imp({ ...data, entries: [{ ...order, updatedAt: Date.now() + 1000 }] }); await toast('Import done').catch(() => toast('1')); assert.equal((await stored()).find((e) => e.build).times, 2);
    await open('Chipotle'); assert.equal(await count.inputValue(), '2'); await page.getByText('Change ingredients').click(); await has('You had 2, so it is counted 2 times'); await sum(one[1].toLocaleString()); await group('Beans'); await part('Black beans'); const each = Number((await page.locator('.sum b').innerText()).replace(/\D/g, '')); assert(each > one[1]); await seen('135-two'); await press('Save changes'); await h1('Today'); assert.equal((await get('Chipotle'))[1], each * 2);
    await open('Chipotle'); await less(); await save(); const e = (await stored()).find((x) => x.build); assert.equal(e.calories, each); assert(!('times' in e)); assert(!e.portion.startsWith('1 ×'));
  });
  await check('a food can be measured in grams or in pieces, with decimals', async () => {
    const out = await page.evaluate(async () => { const { measuresOf } = await import('./js/amounts.js'); const n = { calories: 315, protein: 3.9, carbs: 81, fat: null, source: 'x' };
      return ['3 medium bananas (354 g)', '1½ medium bananas (177 g)', '1 slice (30 g)', '2 × 1 slice (30 g)', '1 order', '150 g', '1 sandwich'].map((portion) => { const m = measuresOf({ ...n, portion }); const u = m.units.at(-1); const x = m.units[0].make(m.count * 2); return [m.count, m.units.map((v) => v.label).join('/'), x.portion, x.calories, x.fat, u.small ? u.make(100).portion : '-', u.small ? u.make(100).calories : '-'].join(' | '); }); });
    assert.deepEqual(out, ['3 | 1 medium banana (118 g)/Grams | 6 × 1 medium banana (118 g) | 630 |  | 100 g | 89', '1.5 | 1 medium banana (118 g)/Grams | 3 × 1 medium banana (118 g) | 630 |  | 100 g | 178', '1 | 1 slice (30 g)/Grams | 2 × 1 slice (30 g) | 630 |  | 100 g | 1050', '2 | 1 slice (30 g)/Grams | 4 × 1 slice (30 g) | 630 |  | 100 g | 525', '1 | 1 order | 2 orders | 630 |  | - | -', '150 | Grams | 300 g | 630 |  | 100 g | 210', '1 | 1 sandwich | 2 sandwiches | 630 |  | - | -']);
    await tab('Settings'); await imp({ app: 'calorie-tracker', format: 7, entries: [{ ...food('ban', 'Bananas', 315, 3.9, 81, 1.2, null, 0), portion: '3 medium bananas (354 g)', source: 'A list' }] }); await toast('1 added'); await open('Bananas'); assert.equal(await count.inputValue(), '3'); await count.fill('1.5'); assert.equal((await boxes()).split(' ')[0], '158'); await has('177 g in total'); await seen('138-pieces');
    await page.locator('select').selectOption('Grams'); assert.equal(await count.inputValue(), '177'); assert.equal((await boxes()).split(' ')[0], '158'); await more(); assert.equal(await count.inputValue(), '187'); await count.fill('100'); await save(); assert.deepEqual((await get('Bananas')).slice(0, 2), ['100 g', 89]);
  });
  await check('a logged meal is changed for that day only, and the saved meal stays', async () => {
    const item = (name, portion, calories) => ({ name, portion, calories, protein: 10, carbs: null, fat: 4 }); const items = [item('Rice', '200 g', 300), item('Stew', '1 bowl', 200), item('Bread', '2 slices (60 g)', 160)];
    const edit = async () => { await tab('Today'); await h1('Today'); await page.getByRole('link', { name: 'Edit Usual dinner' }).click(); await h1('Edit This Meal'); }; const mine = async () => (await stored()).find((x) => x.name === 'Usual dinner'); const total = (n) => page.locator('.note', { hasText: `Total: ${n} calories` }).waitFor();
    const usual = () => page.evaluate(() => new Promise((ok) => { const r = indexedDB.open('calorie-tracker'); r.onsuccess = () => { const q = r.result.transaction('meals').objectStore('meals').getAll(); q.onsuccess = () => { r.result.close(); ok(JSON.stringify(q.result)); }; }; }));
    await tab('Settings'); await imp({ app: 'calorie-tracker', format: 7, entries: [], meals: [{ id: 'usual', name: 'Usual dinner', price: null, items, createdAt: 1, updatedAt: 1 }] }); await toast('1 added'); await tab('Saved Meals'); await page.getByRole('button', { name: 'Log Usual dinner now' }).click(); await h1('Today'); const before = await usual(); const first = await mine();
    await edit(); await has('The saved meal won’t change'); await total(660); await seen('139-meal'); await page.getByRole('button', { name: 'Change the amount of Rice' }).click(); await count.waitFor(); await count.fill('150'); await total(585); await seen('140-meal-amount'); await page.getByRole('button', { name: 'Remove Bread' }).click(); await total(425);
    await page.getByRole('link', { name: 'Add a food' }).click(); await h1('Add to Meal'); await t.byHand(); await page.locator('main [name=name], .search [name=name]').first().fill('Butter'); await page.locator('main [name=calories]').fill('75'); await page.locator('main [type=submit]').click(); await h1('Edit This Meal'); await total(500);
    await save(); let e = await mine(); assert.deepEqual([e.id, e.section, e.createdAt, e.calories, e.portion], [first.id, first.section, first.createdAt, 500, 'Rice, 150 g + Stew, 1 bowl + Butter']); assert.equal(await usual(), before);
    await edit(); await page.locator('[name=whole]').fill('0.5'); await total(250.5).catch(() => total(251)); await page.locator('[name=whole]').fill('0'); await press('Save changes'); await has('Enter an amount above 0'); await page.locator('[name=whole]').fill('0.5'); await save(); e = await mine(); assert.deepEqual(e.items.map((i) => `${i.portion} ${i.calories}`), ['75 g 113', '0.5 bowls 100', '0.5 servings 38']); assert.equal(e.carbs, null);
    await edit(); await page.getByRole('button', { name: 'Remove Stew' }).click(); await page.locator('.back').click(); await h1('Today'); assert.equal((await mine()).items.length, 3); await edit(); await has('Stew'); // leaving without saving changes nothing
    await tab('Saved Meals'); await press('Create a meal'); await h1('Create a Meal'); await page.locator('[name=name]').fill('Half made'); await edit(); await page.locator('.back').click(); await h1('Today'); await tab('Saved Meals'); await press('Finish your meal'); assert.equal(await page.locator('[name=name]').inputValue(), 'Half made'); await press('Discard meal');
    await edit(); await press('Delete from this day'); await h1('Today'); await toast('Deleted'); await press('Undo'); await page.getByRole('link', { name: 'Edit Usual dinner' }).waitFor(); assert.equal(await usual(), before);
  });
  await check('amounts fit a very small phone', async () => { await page.setViewportSize({ width: 320, height: 640 }); await open('Home'); await seen('136-small'); await open('Blueberr'); await seen('137-small-list'); });
}

async function iphone({ page, url, has }) {
  await check('iPhone browser shows the Home Screen note', async () => { await page.goto(url); await has('Add this to your Home Screen'); });
}

(async () => {
  const browser = await chromium.launch();
  const films = fs.mkdtempSync(path.join(os.tmpdir(), 'barcode-')); fs.writeFileSync(path.join(films, 'nutella.y4m'), barcodeVideo('3017620422003'));
  const withCamera = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${path.join(films, 'nutella.y4m')}`] });
  await Promise.all([
    files().catch(() => {}),
    part(browser, logging), part(browser, backups), part(browser, offlineAndUpdates), part(browser, install),
    part(browser, foodList), part(browser, savedMeals), part(browser, subwayBuilder), part(browser, upgradeFromVersion1), part(browser, upgradeFromVersion5), part(browser, upgradeFromVersion10), part(browser, suggestLogic), part(browser, targetSums), part(browser, goodDays), part(browser, targetScreens), part(browser, planLogic), part(browser, planScreens), part(browser, sections), part(browser, otherDays), part(browser, amounts), part(browser, suggestScreens), part(browser, backAndMeals), part(browser, otherRestaurants), part(browser, templates), part(browser, calorieBar), part(browser, cheatDays), part(browser, supplements), part(browser, weekAverages), part(browser, menus), part(browser, look), part(browser, labelNumbers), part(withCamera, scanning),
    part(browser, iphone, 'iPhone 13'),
  ]);
  await browser.close(); await withCamera.close(); fs.rmSync(films, { recursive: true });
  console.log(process.exitCode ? 'SOME CHECKS FAILED' : 'ALL CHECKS PASSED');
})();
