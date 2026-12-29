// Opens The Keg's nutrition page the way a visitor would and saves what it shows, for keg_guide.py. Needs Playwright.
//   node tools/keg_page.cjs keg.json
const { chromium } = require('playwright');
const fs = require('fs');

(async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ locale: 'en-CA' });
    const table = page.waitForResponse((r) => r.url().startsWith('https://sheets.googleapis.com/') && r.ok(), { timeout: 40000 }); // the page fetches its own table from here
    await page.goto('https://thekeg.com/en/nutrition-and-allergen-information', { waitUntil: 'domcontentloaded', timeout: 30000 });
    const { values } = await (await table).json();
    await page.waitForFunction((n) => document.body.textContent.split('Serving Size').length > n, values.length, { timeout: 20000 });
    const text = await page.locator('body').innerText();
    fs.writeFileSync(process.argv[2], JSON.stringify({ read: new Date().toISOString().slice(0, 10), values, text }));
    console.log(`${values.length} rows saved`);
  } finally { await browser.close(); }
})().catch((err) => { console.error(`STOPPED: ${err.message}`); process.exit(1); });
