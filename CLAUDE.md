# Calorie Tracker: project rules

A personal calorie tracker, used from a phone's Home Screen. The owner does not code: explain things in plain words, and say what they will see or need to tap.

## What it does
- Five tabs: Today, Add Food, Saved Meals, History, Settings. The Food box in Add Food searches a built-in food list as you type, offline; there is no separate search page. The same screen adds foods to a saved meal (`#add/meal`).
- Tracks calories, protein, carbs and fat. The owner had prices removed: never show or ask for one, but keep any already saved, and in backups. Daily targets are worked out from the profile and how hard each day is (see Daily targets rules). Until the profile is filled in, the owner types protein, carbs and fat in Settings and the calories are worked out from them (4, 4 and 9 per gram).
- Today, and every other day, is split into Meal 1, Meal 2 and so on (`section` on an entry is the number; `sectionOf`, `dayParts`, `foodRow` and `dragBy` in `js/app.js`). The owner asked for numbers instead of breakfast, lunch and dinner. A day starts with 3 meals; "Add a meal" adds one, up to 12, and an empty extra one can be removed (setting `mealCounts`, not in backups). Meals with food always show.
- Each meal has one line with its calories and macros, a + that adds to it, and "Save meal", which opens its foods as a new saved meal to name (`saveAsMeal`). The day itself doesn't change.
- The owner wants only a food's name showing, with the numbers behind its "Details" arrow, small and faint (`--faint`). A food is dragged by its dots (pointer events, because web drag and drop doesn't work by touch on iPhones), also onto "Add a meal" to start a new one; tapping the dots offers the same moves.
- Without a tapped +, food logged today joins the meal of the last hour, or else the next one (`sectionFor`). A planned meal always takes the next one. On other days it goes under "Not sorted yet".
- Up to version 18 the sections were words: breakfast, lunch, dinner and snacks are read as Meals 1 to 4 (`OLD_SECTIONS`) and never rewritten. Food from before sections is sorted by when it was added if that was on the day itself, else it is under "Not sorted yet", never guessed.
- Swiping left on a day shows the next one and right the day before (`touchstart` and on in `js/app.js`), up to two weeks ahead. The edges of the screen, the dots and scrolling don't count. The date at the top right opens a month to pick from (`datePicker`), with a dot on days with food; swiping there changes the month. Another day is `#day/<date>`, and its back arrow goes to Today or History, wherever it was opened from.
- The day's training is under the macros and above the food, where the owner asked for it.
- Tapping a logged food shows how much was eaten, with minus and plus, and the numbers follow (`amountBox` in `js/app.js`, the sums in `js/amounts.js`). A food still in the food list can switch portion and uses the published numbers; anything else scales what was logged. Foods typed in by hand can name their amount ("1 cup", "150 g"), which never changes the numbers. The amount is the words in `portion`; none means it was never noted, so say that and don't guess. Tapping a food under "Eaten before" has the same control.
- Foods can be added, edited and deleted. Export Backup and Import Backup are in Settings.
- Saved Meals hold a regular order and log it in one tap. Their filter means all of: over 50 g carbs, over 30 g protein, under 20 g fat. Exactly 50, 30 or 20 does not count, and a meal with a missing number is listed as "can't check", never guessed.
- Add Food and Saved Meals have "Create a meal". In there: "Build from a restaurant" (`#restaurants`) or "Add a food", then add it to the day or save it for next time.
- The search box has an X that empties it (and the numbers, if they came from a food eaten before). In Add Food, search comes first; the boxes for typing numbers are tucked behind "Enter the numbers yourself".
- Settings has six colour choices, kept on the phone (setting `theme`), not in backups.
- Every screen above the five main ones has a back arrow at the top left (`up` in `draw()`). It goes back at once and never asks, even with unsaved changes: the owner wants it that way.
- Add Food and Add to Meal have "Scan a barcode" (`#scan`). A scanned food opens on the usual portion screen; if it isn't found or has gaps, the label screen (`#label`) says so and asks for the numbers.
- Today has "Suggest a meal" (`#suggest` for the choices: how many calories, what matters most, what kind; `#ideas`, then `#idea`, or `#build/idea` for a restaurant order). It picks from the 60 home-made meals, Saved Meals and the restaurants to fit what is left today. Saved Meals can be marked takeaway or home-made (`kind`); unmarked ones show under either. Settings has the restaurants to leave out and the Never suggest list.
- "Plan my meals" (`#dayplan/<date>`, `#swap/<date>/<place>`, `#planned/<date>/<place>`) makes a full day of 3 to 6 meals that fits that day's targets, for today or up to two weeks ahead. See Plan my meals rules. The owner doesn't want a shopping list.
- No accounts, no server, no tracking. The only thing ever sent is a barcode number to Open Food Facts, when the owner scans one.

## Hard rules
- Plain HTML, CSS and JavaScript. No build step, no frameworks, nothing loaded from other websites, except the Open Food Facts answer to a scanned barcode. The barcode reader is a copy in `lib/zxing` (zxing-wasm 3.1.9, unchanged, with its licences), because Safari has none built in.
- GitHub Pages serves the root of `main` at `/calorie-tracker/`. Use relative links only (`css/styles.css`, never `/css/styles.css`). Keep `.nojekyll`.
- **Raise `VERSION` in `sw.js` by 1 with every change to the app**, or phones will not get it. List any new app file in `FILES` there too.
- **Never lose saved food.** It lives in IndexedDB (`js/db.js`), database `calorie-tracker`. Do not rename the database or its stores. To change its shape, raise `DB_VERSION` and add a new step to `upgrade()`; never edit or remove an old step, and never clear data.
- Old backups must always import. If the backup format changes, raise `format` and keep reading older ones (now format 9: 2 added saved meals and sources, 3 added scanned foods, 4 added `leaveOut` and `kind` on saved meals, 5 added `profile`, `days` and `weights`, 6 added `plans` and `powder`, 7 added `section` on logged food, 8 added `times` on restaurant orders, 9 made `section` a number). Import merges, newest item wins, and removes nothing.
- Other sites share this `github.io` address, so only touch caches starting with `calorie-tracker-v`, and never clear all storage.
- An update must not reload the page while something typed is unsaved (`dirty` in `js/app.js`).
- Put text on the page with the `h()` helper, never `innerHTML`.
- The repository is public: never commit a backup file or personal details.

## Food list rules
- **Never make up, estimate or hand-edit nutrition numbers.** `data/foods.json` comes only from `tools/build_foods.py`, which copies the official files and stops if anything looks wrong. If a download fails, stop and tell the owner.
- Everyday foods: Canadian Nutrient File 2026, Health Canada (open.canada.ca dataset `1b6139bd-ed7e-4043-bc28-ff00e10f3109`, the "All Resource Data" zip). Values are per 100 g. Only measure type 6 is a portion; type 3 is waste and type 9 is cooking yield.
- Subway: the newest "CAN_Nutrition_ENG" PDF linked from subway.com/en-ca/menunutrition/nutrition (now `CAN_Nutrition_ENG_9-16-26.pdf`, headed October 2026). Subs are for 6 inch; a footlong is exactly double, as the PDF says.
- Subway builder: choose size, bread, protein, cheese, veggies and sauces, each from half to triple. From scratch it adds up Subway's published ingredient numbers. From a menu item it uses Subway's number for that item, plus or minus the changes. Footlong doubles everything; a salad doubles only the sauce and already includes its vegetables, as the PDF says.
- Subway does not publish recipes. `tools/build_foods.py` keeps a recipe only when its ingredients add up to the published item. Items without one take extras only; never guess what is in them.
- Other restaurants (Chipotle, barBURRITO, Pita Pit, Domino's) are in `data/restaurants.json`, made only by `tools/build_restaurants.py`; its top lists the source files. An order is the sum of the published ingredients. The script stops if a file changed, so read the new one before updating the dates in it.
- Domino's builder: also in `data/restaurants.json`, read by `tools/dominos_guide.py`. Pick a size, a crust, sauce, cheese, toppings and how many slices (`eaten` in `build`), or a pasta. Numbers are per slice (thin crust: per part of the pizza, as the guide counts it), and cheese has its own numbers for when there are no toppings. With 2 or more toppings the app says the total is rougher, because the guide only covers one. Page 13 of the August 2026 guide prints 12 toppings beside the wrong numbers, and three other rows are garbled: they are left out and the notes say so. The build stops if a new guide changes them.
- Finished menu items (Domino's Canada, JJ Bean and Tim Hortons) are in `data/menus.json`, made only by `tools/build_menus.py`, and turn up in the Food box search. Never use the American Domino's guide. Its dips are left out because it only gives a range. On Pick a Restaurant, Domino's is one row: its finished items are on the same screen as its builder.
- JJ Bean and Tim Hortons only have finished items (`MENU_ONLY` in `js/app.js`): `#start/<id>` shows their menu in sections, with nothing to build.
- Start from a menu item (`#start/<shop>`): each restaurant opens on "Start from scratch", then its menu items, which open in the builder with their ingredients filled in. They are `menu` in `data/restaurants.json`, made by `tools/menu_templates.py` (run `build_menus.py` first). Only use ingredients the restaurant itself lists for that item: Domino's guide pages 25 and 28, Pita Pit's Created 4 You page, Chipotle's high protein page. barBURRITO publishes none, so it opens straight in the builder. Subway's come from `foods.json`.
- An order from a menu item uses the restaurant's own number for that item and size, plus or minus the changes, and keeps the item's name in `build.menu`. In a size without such a number, or where that number looks wrong, the ingredients are added up and the screen says so. Ingredients without a number (like hot sauce) are named on the screen, never estimated.
- JJ Bean's site has a robot check, so ask the owner for the link to a newer sheet (now the one updated October 13, 2026). It has no drinks. Copies on other sites are from 2015: don't use them.
- Tim Hortons: the "Nutrition Information" PDF linked on timhortons.ca/nutrition-and-allergens (now July 2026), read twice by `tools/tims_guide.py`, which stops if a heading, column or row changes. Every size of a drink is its own item. It gives no weights, so none are shown. The allergen PDF beside it shows what a name doesn't say (nuts in the yogurt parfait and the Reese's cookie): check the Never suggest words against it when either changes. Never use the British or American guide.
- If a restaurant's own numbers for an ingredient don't add up, copy them as published and let the script flag them ("This number looks wrong"). Leave out only the impossible ones, and say so in the restaurant's `notes`. Never correct them.
- Pizza Pizza publishes only finished pizzas, and Harvey's and McDonald's sites refuse automated visits, so they are not included. The owner asked for McDonald's: it needs its official Canadian numbers from the owner. Don't try to get around the refusal, and don't use copies on other sites or American numbers.
- Always show the source on foods, on logged entries and on meal items. If the owner changes the numbers, the source says so.
- Scanned foods: Open Food Facts API v3.6, turned into the app's numbers only in `js/barcode.js`. Keep these rules, each came from a real product:
  - Read `nutrition.input_sets`, never `aggregated_set`: it mixes in numbers guessed from the ingredients. Skip `estimate` sets, `value_computed`, and anything marked `~`.
  - kcal only. If only kJ is given, divide by 4.184 and say so. If the kcal box clearly holds kJ, leave it out and ask.
  - Per serving and per 100 stay separate, and each portion uses its own. If they disagree, keep the one that adds up. Never turn g into ml.
  - A missing number stays unknown (`null`), never 0. Ask the owner for it.
  - Open Food Facts must stay credited in Settings with a link and its licence. At most 15 lookups a minute; tests use saved answers in `tests/fixtures`, never the website.
  - Scanned foods are kept in the `scanned` store (id = barcode), so they work offline. The phone is always asked first.
- Everyday names: `tools/food_names.py` rewords Health Canada's names, never by hand in `foods.json`. One pattern for every food: what you would call it, then the details in brackets, with how it is cooked or stored first. `Banana, raw` is `Banana (raw)`; `Cheese, cheddar, reduced fat` is `Cheddar cheese (reduced fat)`. No two foods may share a name (the build stops). Never drop a word that changes which food it is. The official name stays in the data, on the food's screen and in the search.
- Starting amounts: `tools/food_portions.py` picks what each everyday food opens on, kept last in its row in `foods.json`. Liquids open on millilitres (milk 250, oil 15), things eaten whole on one piece (1 banana, 1 slice of bread), everything else on grams (the serving Health Canada lists, else the weight of a usual spoon or cup). It only picks the amount: what a piece or a millilitre weighs always comes from Health Canada's measures, and a liquid with no published ml weight stays in grams. The owner asked for this; change the rules there, never in `foods.json`.
- After rebuilding the list, show the owner 10 random foods beside the original numbers. Update the source names in `js/foods.js` and Settings.
- A logged or saved Subway order keeps its choices in `build` (`{ size, menu, parts }`, using ingredient names as keys; the other restaurants use `{ shop, size, parts }`, plus `menu` if it started from a menu item, with `aside` for its ingredients the chosen size has no number for, plus `eaten` for pizza slices) so it can be changed later. Backups must carry it. `build` is always for one order; `times` beside it is how many were eaten.
- Logged food and saved meals keep their own copy of the numbers, so a new list never changes the past.

## Daily targets rules
- The sums are in `js/targets.js`, pure functions with no saving. The owner gave the formulas (ten Haaf 2014, activity by steps, MET sessions, deficit by session burn, 1.87 g protein and 0.8 g fat per kg): don't change them without asking. Cunningham is only shown, never used.
- Round only at the end, but carbs are worked out from the rounded calories, protein and fat: the owner's own test numbers need that.
- Never below resting burn unless the owner types it. Carbs are never saved below zero: refused when typed, 0 with a note when a later change causes it.
- Screens: `#plan/<date>` (sessions, own numbers, how it was calculated), `#week`, `#week/<0-6>` (0 is Sunday), `#profile`, `#weight`.
- **A day that has ended never changes when the profile does.** `settle()` saves every ended day in the `days` store before the profile can change; `profile.settled` is the first day not yet ended. Always change the profile through `saveProfile()`. A past day the owner edits is worked out with its own `who`, not today's profile. Days from before the profile use the old typed targets (setting `targets`), so never delete those.
- Today and later days are worked out fresh each time; only a day's changed sessions (`custom`) and own numbers (`own`) are remembered.
- Weight trend: only suggests, 150 or 200 calories, after 3 weeks, ignoring the first, and only with enough weigh-ins and logged food. Nothing changes until the owner accepts. "Not now" keeps the note off Today for a week.
- Exercise is already in the targets: never add watch calories.
- The repository is public: the owner's own weight, height, age and body fat must never be in the code, tests or commits. Tests use a made-up person.

## Suggest a meal rules
- All of it runs on the phone, in `js/suggest.js`. No AI, nothing sent.
- The home-made meals are in `data/meals.json`, made only by `tools/build_meals.py`. It holds foods and amounts, never nutrition: the app adds that up from `foods.json`. Show the owner the list again before changing it. Times are rough and the screen says so.
- The owner doesn't want meals sorted into breakfast, lunch and dinner, and had the choice between "Meal" and "Something small" removed: the owner picks the calories instead. `when` in `meals.json` is `morning`, `main` or `small`, and only steers the picking.
- The calories are a slider (200 to 1,000, in fifties; `CALORIE_RANGE`), which the owner asked for. It starts on a fair share of what is left (`startCalories`). A number chosen by hand (`wanted` in `js/app.js`) lasts until food is logged or the time of day moves on. 350 or less also brings in small things; above 700, home-made meals can go up to 2.5 times.
- What matters most (`FOCUS` in `js/suggest.js`): Fits my day follows what is left. High protein is at least 30% of the calories, High carb at least 55%, Low carb at most 25%, Low fat at most 20%. An idea only counts as fitting if its own numbers meet that; otherwise it says how many grams it is off. It is remembered, like the kind.
- How the starting share works:
- A day is breakfast 25%, lunch 30%, dinner 35%, snack 10%. What is left is shared across this meal and the later ones; meals already passed don't count, eaten or skipped. The meal comes from the clock: before 11, 11 to 3, 3 to 9, after 9.
- Order of importance in Fits my day: protein, then not going over the calories, then carbs and fat. With another choice, that comes first, then the calories, then some protein. When nothing fits, show the closest and what is off. At or over the day's calories, say so once, without nagging, start on 200, and still aim for what the owner chooses.
- Never guess: an idea with a missing number, or an ingredient marked "This number looks wrong", is left out. That is why the barBURRITO orders have no beans.
- Of Tim Hortons' drinks only the protein lattes are suggested, as snacks.
- A takeaway order gets at most two simple changes (double the meat, leave one thing off), always written on the idea. It keeps its `build`, so it can be changed later.
- Home-made amounts go from about half to one and a half (more for a big meal, never past `MOST`), in steps a person can measure (whole eggs, 5 g, 10 g).
- Quick, Easy and Whole foods are only known for the home-made meals, so restaurants ignore the first two and Whole foods leaves them out. Saved Meals can't be checked, so they are left out unless marked as takeaway.
- Never suggest (setting `leaveOut`: `{ closed, never, updatedAt }`) matches whole words in names and ingredients. The six quick buttons use the word lists in `js/suggest.js`; where a restaurant doesn't list the contents, dairy, eggs and gluten are taken to be in it. It must always say it can't be relied on for allergies. Importing keeps every word from both sides and never removes one.

## Plan my meals rules
- The picking is in `js/plan.js`, all on the phone. Plans are in the `plans` store, one for each date, with their own copy of the numbers.
- The planning screen has the day's training on it (`sessionEditor`, the same as `#plan/<date>`), for that day only, and the targets follow at once. Changing it on a day with a plan shows "Refit portions". Today also links to tomorrow's plan, so the owner can see ahead.
- Only for the start of the day: once food is logged that day there is no new plan, Keep or Refit. An existing plan stays, and its uneaten meals can still be swapped; the others then stay as they are.
- Uses the home-made meals and Saved Meals that aren't takeaway. A restaurant comes in only when the owner swaps one in.
- Food is spread evenly, with protein in every meal; with 5 or 6 meals one or two are smaller. Portions go up to 2.5 times, but never past `MOST` in `tools/build_meals.py`. No meal twice in a day, and those of the last two plans are avoided. At most two meals take 15 minutes or more.
- Protein powder: the owner's own numbers for one scoop are in `POWDER`, and can be changed in Settings (setting `powder`). At most 2 scoops a day, one for each meal, only where a meal is light on protein and the day would be short without it.
- Nothing counts as eaten until "I ate this". The plan remembers the logged entry's id (`eaten`), so undoing or deleting the entry brings the meal back.
- If the day's targets change, the plan stays and the screen offers "Refit portions". Never change a plan without a tap. If a plan can't reach the targets, say by how much.

## Look and feel
- The owner asked for light, streamlined and clear, after finding the first design big and blocky. Main buttons are 48px high, everything tappable at least 44px. Text is 16px, small text 14px, tab names and Details 12px, the numbers under Details 13px. Boxes you type in stay at 16px or more, or iPhones zoom in.
- **Never cut words off.** Long names wrap; no `text-overflow`. The tests look for this on a small phone.
- The signature is the coloured top (`.head`) on every screen: on Today it holds what is left, a bar for the day's calories and three thinner meters, on Add Food the search box. Everything under it stays plain: thin lines, no cards.
- Each colour choice is two colours at the top of `css/styles.css` (`-top` for the top, `-pop` for main buttons and meters); the rest is mixed from them, for light and dark. Names are in `THEMES` in `js/app.js`. The tests check that text is readable in all of them. Not blue with yellow: the owner said it looks like IKEA.
- If grams are saved without a calorie target there is no bar, so Today says why and points to Settings. Never leave it out silently.
- `.eaten` and `.over` belong to the calorie bar only. The Domino's slice counter once used `.eaten` too and hid the bar for two versions, so look at a picture of Today after any change to the styles.
- The same calorie bar (`dayBar`) is on every day in History. It fills at the target; anything over is split off in another colour.
- In the order builders only one section is open at a time; opening one closes the others, and its heading stays where it was tapped.
- The total and the main button of an order stay at the bottom of the screen (`.dock`).
- Plain sentence-case wording. The font is Schibsted Grotesk, stored in `fonts/`.

## Testing
- Run `node tests/test.cjs` before every commit (needs Playwright with Chromium). Add a folder name to save screenshots: `node tests/test.cjs /tmp/shots`. While working, add part names to run only those: `node tests/test.cjs /tmp/shots suggestLogic,suggestScreens`. Look at them after visual changes.
- It runs at phone size under `/calorie-tracker/` and covers offline use, updates, backups, the food list, the Subway builder, the other restaurants, Domino's, JJ Bean and Tim Hortons, the back arrow, saved meals, the scanner (with a pretend camera), the colours, words being cut off, and Suggest a meal, daily targets and weight, Plan my meals, the meals of the day and dragging by touch, swiping between days and the calendar, changing amounts, and updating from versions 1, 5 and 10 with food already logged. Keep its parts independent so they run side by side.
- It uses Chromium only. iPhone behaviour (share sheet for export, Home Screen install, the camera) has to be checked on a real phone.

## Files
- `index.html` page frame and tabs; `js/app.js` screens; `js/foods.js` food list search and portions; `tools/` makes the food list, its names and starting amounts; `js/suggest.js` picking meal ideas; `js/plan.js` planning a day of meals; `js/targets.js` working out daily targets and the weight trend; `js/amounts.js` how much was eaten; `js/barcode.js` camera and Open Food Facts; `lib/zxing` barcode reader; `js/db.js` saved data; `data/foods.json` the food list; `data/restaurants.json` the other restaurants; `data/menus.json` finished menu items; `data/meals.json` home-made meals to suggest; `sw.js` offline and updates; `manifest.webmanifest` and `icons/` install details.
