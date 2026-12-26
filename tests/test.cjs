// Runs the real app in a phone-sized browser, at the same /calorie-tracker/ address path GitHub Pages uses.
// Run with: node tests/test.cjs   (add a folder name to also save screenshots there)
// Each part has its own server and its own empty phone, so parts run side by side and cannot affect each other.
const { chromium, devices } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { execSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const SHOTS = process.argv[2];
const WAIT = 5000;
const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', webmanifest: 'application/manifest+json', png: 'image/png', woff2: 'font/woff2' };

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
  const t = { edit: (_file, body) => body }; // edit lets a test pretend a new version was published
  const missing = [];
  const errors = [];
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    const file = path.normalize(url.pathname.replace(/^\/calorie-tracker\//, '')).replace(/^\.?\/?$/, 'index.html');
    const full = path.join(ROOT, file);
    if (!url.pathname.startsWith('/calorie-tracker/') || !fs.existsSync(full)) { missing.push(req.url); return res.writeHead(404).end(); }
    res.writeHead(200, { 'content-type': TYPES[file.split('.').pop()] ?? 'text/plain', 'cache-control': 'max-age=600' });
    res.end(t.edit(file, fs.readFileSync(full)));
  });
  await new Promise((r) => server.listen(0, r));
  const { defaultBrowserType, ...phone } = devices[device];
  const context = await browser.newContext({ ...phone, locale: 'en-US', acceptDownloads: true });
  context.setDefaultTimeout(WAIT);
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  const h1 = (text) => page.locator('h1', { hasText: text }).waitFor();
  Object.assign(t, {
    server, context, page, h1, url: `http://localhost:${server.address().port}/calorie-tracker/`,
    shot: async (name) => { if (SHOTS) { await page.waitForTimeout(500); await page.screenshot({ path: path.join(SHOTS, name + '.png') }); } },
    tab: async (name, title = name) => { await page.locator('.tabs').getByText(name).click(); await h1(title); },
    has: (text) => page.locator('main').getByText(text).first().waitFor(),
    toast: (text) => page.locator('#toast', { hasText: text }).waitFor(),
    noSideways: async () => assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'page scrolls sideways'),
    imp: (data) => page.locator('input[type=file]').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(typeof data === 'string' ? data : JSON.stringify(data)) }),
    addFood: async (item) => {
      await t.tab('Add Food');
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
    if (git('diff origin/main --name-only -- index.html css js fonts icons manifest.webmanifest sw.js').trim()) {
      assert(v(fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8')) > v(old), 'raise VERSION in sw.js');
    }
  });

  await check('every app file is in the offline list', async () => {
    const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
    for (const dir of ['css', 'js', 'icons', 'fonts']) for (const f of fs.readdirSync(path.join(ROOT, dir))) {
      if (!f.endsWith('.txt')) assert(sw.includes(`'${dir}/${f}'`), `${dir}/${f} missing from sw.js`);
    }
  });
}

async function logging(t) {
  const { page, url, h1, shot, tab, has, toast, noSideways, addFood } = t;
  await check('opens empty and asks for targets', async () => { await page.goto(url); await has('Nothing logged yet today'); await shot('1-empty'); });

  await check('saves targets', async () => {
    await tab('Settings'); await h1('Settings');
    for (const [k, v] of Object.entries({ calories: '2,000', protein: 120, carbs: 220, fat: 70 })) await page.locator(`[name=${k}]`).fill(String(v));
    await page.getByText('Save targets').click(); await toast('Targets saved');
    await shot('2-settings'); await noSideways();
  });

  await check('adds foods and totals them', async () => {
    await addFood({ name: 'Porridge with banana', calories: 380, protein: 12, carbs: 65, fat: 8, price: 1.2 });
    await addFood({ name: 'Chicken wrap', calories: 540, protein: 38, carbs: 52, fat: '18,5', price: 9.5 });
    await addFood({ name: 'Apple', calories: 95 });
    await h1('Today'); await has('985');
    await has('1,015 of 2,000 eaten'); await has('26.5 / 70 g'); await has('$10.70');
    await page.waitForTimeout(500); await noSideways(); await shot('3-today');
  });

  await check('rejects bad input and keeps what was typed', async () => {
    await tab('Add Food'); await h1('Add Food');
    await page.locator('[type=submit]').click(); await has('Enter a name');
    await page.locator('[name=name]').fill('Soup'); await page.locator('[type=submit]').click(); await has('Enter the calories');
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
    await has('300'); await has('calories over'); await shot('7-over');
    await addFood({ name: 'Pasta', calories: 1650, protein: 60, carbs: 210, fat: 45, date: day(40) });
    await tab('History'); await h1('History'); await has('Yesterday'); await has('2,300');
    await noSideways(); await shot('8-history');
    await page.locator('.days').getByText('Yesterday').click(); await has('Pizza');
    await page.getByText('Add food to this day').click(); await h1('Add Food');
    assert.equal(await page.locator('[name=date]').inputValue(), day(1));
    await page.goBack(); await h1('Yesterday');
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
    await page.reload(); await h1('Settings'); assert.equal(await page.locator('[name=calories]').inputValue(), '');
    await imp(backup); await toast('Import done: 5 added, 0 updated.');
    assert.equal(await page.locator('[name=calories]').inputValue(), '2000');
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
    assert(await page.evaluate(() => document.fonts.ready.then(() => document.fonts.check('16px "Atkinson Next"'))));
    await new Promise((r) => server.listen(Number(new URL(url).port), r));
  });

  await check('updates itself, waits for half-typed food, keeps all data', async () => {
    t.edit = (file, body) => (file === 'sw.js' ? String(body).replace(/VERSION = \d+/, 'VERSION = 999')
      : file === 'js/app.js' ? String(body).replace("'Edit Food' : 'Add Food'", "'Edit Food' : 'Add Food NEW'") : body);
    await tab('Add Food'); await h1('Add Food'); await page.locator('[name=name]').fill('Half typed');
    await page.evaluate(() => { window.oldPage = true; document.dispatchEvent(new Event('visibilitychange')); });
    await page.waitForFunction(async () => (await caches.keys()).join() === 'calorie-tracker-v999');
    await page.waitForTimeout(500);
    assert.equal(await page.locator('[name=name]').inputValue(), 'Half typed');
    await page.locator('[name=calories]').fill('10'); await page.locator('main [type=submit]').click();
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

  await check('fits a small phone and dark mode', async () => {
    await page.setViewportSize({ width: 320, height: 568 });
    for (const name of ['Today', 'Add Food', 'History', 'Settings']) { await tab(name); await noSideways(); await shot(`9-small-${name}`); }
    await page.setViewportSize({ width: 393, height: 727 }); await page.emulateMedia({ colorScheme: 'dark' });
    await tab('Today'); await h1('Today'); await shot('10-dark');
  });
}

async function iphone({ page, url, has }) {
  await check('iPhone browser shows the Home Screen note', async () => { await page.goto(url); await has('Add this to your Home Screen'); });
}

(async () => {
  const browser = await chromium.launch();
  await Promise.all([
    files().catch(() => {}),
    part(browser, logging), part(browser, backups), part(browser, offlineAndUpdates), part(browser, install),
    part(browser, iphone, 'iPhone 13'),
  ]);
  await browser.close();
  console.log(process.exitCode ? 'SOME CHECKS FAILED' : 'ALL CHECKS PASSED');
})();
