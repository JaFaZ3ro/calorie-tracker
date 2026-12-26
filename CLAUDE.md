# Calorie Tracker: project rules

A personal calorie tracker, used from a phone's Home Screen. The owner does not code: explain things in plain words, and say what they will see or need to tap.

## What it does
- Four screens: Today, Add Food, History, Settings.
- Tracks calories, protein, carbs, fat and an optional price. The owner sets their own daily targets.
- Foods can be added, edited and deleted. Export Backup and Import Backup are in Settings.
- No accounts, no server, no tracking, nothing sent anywhere.

## Hard rules
- Plain HTML, CSS and JavaScript. No build step, no frameworks, nothing loaded from other websites.
- GitHub Pages serves the root of `main` at `/calorie-tracker/`. Use relative links only (`css/styles.css`, never `/css/styles.css`). Keep `.nojekyll`.
- **Raise `VERSION` in `sw.js` by 1 with every change to the app**, or phones will not get it. List any new app file in `FILES` there too.
- **Never lose saved food.** It lives in IndexedDB (`js/db.js`), database `calorie-tracker`. Do not rename the database or its stores. To change its shape, raise `DB_VERSION` and add a new step to `upgrade()`; never edit or remove an old step, and never clear data.
- Old backups must always import. If the backup format changes, raise `format` and keep reading older ones. Import merges, newest item wins, and removes nothing.
- Other sites share this `github.io` address, so only touch caches starting with `calorie-tracker-v`, and never clear all storage.
- An update must not reload the page while something typed is unsaved (`dirty` in `js/app.js`).
- Put text on the page with the `h()` helper, never `innerHTML`.
- The repository is public: never commit a backup file or personal details.

## Look and feel
- Big buttons (at least 44px, main ones 60px), text at least 16px, plain sentence-case wording.
- The signature is the stack: each food is a coloured slab rising to the target, matched by colour in the list below it. Keep everything else quiet.
- Colours are variables at the top of `css/styles.css`, for light and dark. The font is Atkinson Hyperlegible Next, stored in `fonts/`.

## Testing
- Run `node tests/test.cjs` before every commit (needs Playwright with Chromium). Add a folder name to save screenshots: `node tests/test.cjs /tmp/shots`. Look at them after visual changes.
- It runs at phone size under `/calorie-tracker/` and covers offline use, updates and backups. Keep its parts independent so they run side by side.
- It uses Chromium only. iPhone behaviour (share sheet for export, Home Screen install) has to be checked on a real phone.

## Files
- `index.html` page frame and tabs; `js/app.js` screens; `js/db.js` saved data; `sw.js` offline and updates; `manifest.webmanifest` and `icons/` install details.
