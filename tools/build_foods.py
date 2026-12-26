#!/usr/bin/env python3
"""Turns the two official downloads into data/foods.json. Run only when a source publishes new numbers.

  python3 -I tools/build_foods.py CNF_FOLDER SUBWAY_PDF data/foods.json

Numbers are copied exactly as published. Anything unexpected stops the script; nothing is guessed.
Needs pdftotext (poppler).
"""
import csv, html, json, os, re, subprocess, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from food_names import friendly_names
from food_portions import start_for

cnf_dir, pdf, out = sys.argv[1:4]
fail = lambda msg: sys.exit('STOPPED: ' + msg)
num = lambda s: int(float(s)) if float(s).is_integer() else float(s)

# ---- Health Canada: Canadian Nutrient File (amounts per 100 g) ----
def rows(name):
    with open(os.path.join(cnf_dir, name), encoding='utf-8-sig', newline='') as f:
        return list(csv.DictReader(f))

WANT = {'208': 'kilocalorie', '203': 'Gram', '205': 'Gram', '204': 'Gram'}  # calories, protein, carbs, fat
for n in rows('Nutrient_Name.csv'):
    if n['Nutrient_Code'] in WANT and n['Nutrient_Unit'] != WANT[n['Nutrient_Code']]:
        fail(f"unit changed for {n['Nutrient_Name_EN']}")
amounts = {}
for r in rows('Nutrient_Amount.csv'):
    if r['Nutrient_Code'] in WANT:
        amounts.setdefault(r['Food_Code'], {})[r['Nutrient_Code']] = num(r['Nutrient_Amount'])
measure_names = {m['Measure_Code']: m['Measure_Description_and_Unit_EN'].strip() for m in rows('Measure_Name.csv')}
measures, measure_index, portions, skipped = [], {}, {}, 0
for w in rows('Measure_Weight_Conversion.csv'):
    if w['Measure_Type_Code'] != '6':  # 3 is waste such as peel and bones, 9 is cooking yield: neither is a portion
        continue
    name, grams = measure_names.get(w['Measure_Code']), num(w['Measure_Weight_Conversion'])
    if not name:
        skipped += 1  # the source gives a weight but no name for the measure
        continue
    if grams <= 0: fail(f"bad weight for food {w['Food_Code']}")
    if name not in measure_index:
        measure_index[name] = len(measures); measures.append(name)
    portions.setdefault(w['Food_Code'], []).extend([measure_index[name], grams])
group_rows = rows('CNF_Food_Group.csv')
groups = [g['CNF_Food_Group_Description_EN'] for g in group_rows]
group_index = {g['CNF_Food_Group_Code']: i for i, g in enumerate(group_rows)}
cnf = []
for f in rows('Food_Name.csv'):
    a = amounts.get(f['Food_Code'], {})
    if set(a) != set(WANT): fail(f"food {f['Food_Code']} has no published value for {set(WANT) - set(a)}")
    words = ' '.join(x.strip() for x in (f['Alternate_Description_EN'], f['Comment_EN']) if x.strip())
    cnf.append([int(f['Food_Code']), f['Food_Description_EN'].strip(), words, group_index[f['CNF_Food_Group_Code']],
                a['208'], a['203'], a['205'], a['204'], portions.get(f['Food_Code'], [])])
# Everyday names (see food_names.py). Health Canada's own name is kept last in each row, and shown in the app.
names, same = friendly_names([(f[0], f[1], groups[f[3]]) for f in cnf])
if same: fail(f'foods left with the same name: {[names[c] for c, *_ in same]}')
for f in cnf:
    if not names[f[0]]: fail(f'no name for food {f[0]}')
    f.append(f[1]); f[1] = names[f[0]]
    # The amount the food opens on (see food_portions.py), kept last in each row.
    f.append(start_for(f[1], groups[f[3]], [(measures[f[8][i]], f[8][i + 1]) for i in range(0, len(f[8]), 2)]))

# ---- Subway Canada: nutrition PDF ----
text = subprocess.run(['pdftotext', '-layout', pdf, '-'], capture_output=True, text=True, check=True).stdout
flat = re.sub(r'\s+', ' ', text)
month = re.search(r'CANADA NUTRITION INFORMATION ((?:January|February|March|April|May|June|July|August|September|October|November|December) \d{4})', flat)
if not month: fail('no month in the Subway PDF heading')

# PDF heading: (section shown in the app, kind, what the PDF says is included)
# kind 1 = 6 inch item, footlong is double. kind 2 = amount on a 6 inch, double on a footlong. kind 0 = one size.
SALAD = 'Values include lettuce, spinach, tomatoes, onions, green peppers, cucumbers and olives. Values do not include dressing unless noted.'
SECTIONS = {
    '6" Steak Subs': ('Steak sub', 1, ''), '6" Chicken Subs': ('Chicken sub', 1, ''),
    '6" Classics Subs': ('Classic sub', 1, ''), '6" Deli Subs': ('Deli sub', 1, ''),
    '6" Veggie Subs': ('Veggie sub', 1, ''), '6" Fresh Fit': ('Fresh Fit sub', 1, ''),
    'Snackwiches': ('Snackwich', 0, 'Values include ciabatta, select vegetables and sauces as noted.'),
    'Classics Wraps': ('Wrap', 0, 'Values include wrap, Processed Cheddar, mayonnaise, lettuce, tomato, onion and cucumber'),
    'SALADS': ('Salad', 0, SALAD), '6" Limited Time Offer/Regional Salads**': ('Limited time or regional salad', 0, SALAD),
    'Power Bowls': ('Power Bowl', 0, ''),
    '6" Breakfast Sandwiches': ('Breakfast sandwich', 1, 'Values include 6" Italian, scrambled egg patty and Canadian cheddar cheese.'),
    'Breakfast Wraps': ('Breakfast wrap', 0, 'Values include wrap, scrambled egg patty and Canadian cheddar cheese'),
    'Breakfast Ciabatta': ('Breakfast ciabatta', 0, 'Values include Ciabatta, scrambled egg patty and Canadian cheddar cheese'),
    'Breads': ('Bread', 0, ''),
    'Sandwich Condiments & Add ons': ('Sauce or add-on', 2, ''),
    'Seasonings (amount on 6-inch sub, salad or wrap)': ('Seasoning', 2, ''),
    'Vegetables (amount on 6-inch sub or wrap)': ('Vegetable topping', 2, ''),
    'Cheese (amount on 6-inch sandwich, salad or wrap)': ('Cheese topping', 2, ''),
    'Individual Proteins (amount on 6" sub, wrap and salad, double values for footlong)': ('Protein topping', 2, ''),
    'Cookies & Desserts': ('Dessert', 0, ''), 'Sides': ('Side', 0, ''), 'Soup** ( 8oz/255 ml bowl)': ('Soup, 8 oz bowl', 0, ''),
}
COLUMNS = 13  # grams, calories, fat, sat, trans, chol, sodium, carbs, fibre, sugars, protein, calcium, iron
order = [re.sub(r'\s+', '', x) for x in ('Serving Size (g)', 'Calories', 'Total Fat (g)', 'Sat. Fat (g)', 'Trans Fat (g)*', 'Chol. (mg)',
         'Sodium (mg)', 'Carb. (g)', 'Dietary Fiber (g)', 'Sugars (g)', 'Protein(g)', 'Calcium % DV', 'Iron % DV')]

# Second, separate reading of the PDF: every word by its position on the page.
box = subprocess.run(['pdftotext', '-bbox', pdf, '-'], capture_output=True, text=True, check=True).stdout
words = []
for page_no, page in enumerate(box.split('<page ')[1:]):
    for m in re.finditer(r'<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">(.*?)</word>', page):
        x0, y0, x1, y1 = map(float, m.groups()[:4])
        words.append((page_no, x0, (y0 + y1) / 2, x1, y1 - y0, html.unescape(m.group(5))))
# Headings run up the page, so gather those words by column and check the order of columns left to right.
first_row = next(w for w in words if w[5].startswith("Steak'n"))
head = [w for w in words if w[0] == 0 and w[2] < first_row[2]]
numbers = sorted((w for w in words if w[0] == 0 and abs(w[2] - first_row[2]) < 2 and re.fullmatch(r'\d+', w[5])), key=lambda w: w[1])
if len(numbers) != COLUMNS: fail('first Subway row does not have 13 numbers')
for want, n in zip(order, numbers):
    column = ''.join(w[5] for w in sorted((w for w in head if w[1] > numbers[0][1] - 12 and abs(w[3] - n[3]) < 7 and (len(w[5]) == 1 or w[4] >= w[3] - w[1] - 1)), key=lambda w: -w[2]))
    if want not in column: fail(f'column heading {want} not above its numbers (found {column})')

# Names are compared without spaces or the tiny footnote "1", which the two readings place differently.
plain = lambda s: re.sub(r'\s+|1?(?=\*\*$)', '', s)
second = {}
lines = []
for w in sorted(words, key=lambda w: (w[0], w[2])):  # words at the same height form one row
    if lines and lines[-1][0][0] == w[0] and w[2] - lines[-1][0][2] < 3: lines[-1].append(w)
    else: lines.append([w])
for ws in lines:
    ws.sort(key=lambda w: w[1])
    vals = [w[5] for w in ws]
    if len(vals) > COLUMNS and all(re.fullmatch(r'\d+', v) for v in vals[-COLUMNS:]):
        second.setdefault(plain(''.join(vals[:-COLUMNS])), []).append(tuple(map(int, vals[-COLUMNS:])))

sections, subway, section, seen, checked = [], [], None, set(), 0
for line in text.splitlines():
    line = line.strip()
    row = re.fullmatch(r'(.+?)\s+((?:\d+\s+){%d}\d+)' % (COLUMNS - 1), line)
    if not row:
        head = re.split(r'\s{2,}', line)[0]
        if head in SECTIONS:
            name, kind, note = SECTIONS[head]
            if note and note not in flat: fail(f'the note for {head} changed')
            section = len(sections); sections.append([name, kind, note]); seen.add(head)
        elif len(re.findall(r'(?<!\S)\d+(?!\S)', line)) >= 5: fail('unreadable row: ' + line)
        continue
    raw, v = row.group(1), tuple(map(int, row.group(2).split()))
    if section is None: fail('row before any heading')
    if v not in second.get(plain(raw), []): fail(f'the two readings disagree on {raw}: {v}')
    second[plain(raw)].remove(v); checked += 1
    limited = 1 if raw.endswith('**') or sections[section][0] == 'Limited time or regional salad' or sections[section][0].startswith('Soup') else 0
    name = re.sub(r'\s*(?:1)?\*\*$', '', raw)
    kind = sections[section][1]
    if sections[section][0] == 'Bread' and name.startswith('6" '): kind, name = 1, name[3:]
    if name.startswith('Wild Rice'): kind = 0
    subway.append([name, section, kind, limited, v[0], v[1], v[10], v[7], v[2]])  # grams, calories, protein, carbs, fat
if seen != set(SECTIONS): fail(f'headings not found: {set(SECTIONS) - seen}')
left = [k for k, v in second.items() if v]
if left: fail(f'rows missed: {left}')

# ---- Which menu items can be taken apart? ----
# Subway publishes each ingredient and each finished item, but not the recipe of its subs. A recipe is only kept when its
# ingredients add up to the published item (weight within 1 g, calories within 10, protein, carbs and fat within 3 g).
# Everything else gets no recipe, and the app then only lets extras be added to it.
where = {(sections[f[1]][0], f[0]): i for i, f in enumerate(subway)}
def part(section, name):
    if (section, name) not in where: fail(f'ingredient missing: {name}')
    return where[section, name]
veg = [part('Vegetable topping', v) for v in ('Lettuce', 'Tomatoes', 'Onions, Red', 'Cucumbers')]
mayo, sweet = part('Sauce or add-on', 'Mayonnaise'), part('Sauce or add-on', 'Sweet Onion Teriyaki Sauce')
cheddar = part('Cheese topping', 'Cheddar, Processed')
glazed = 'Chicken Strips, Sweet Onion Teriyaki Glazed'
FILLING = {  # menu name: (protein, how many portions, sauce)
    'Black Forest Ham': ('Ham, Black Forest', 1, mayo), 'B.L.T.': ('Bacon Slices (2 strips)', 3, mayo),
    'Cold Cut Combo': ('Cold Cut Combo Meats', 1, mayo), 'Grilled Chicken': ('Chicken, Grilled', 1, mayo),
    'Italian B.M.T.®': ('Italian B.M.T.® Meats', 1, mayo), 'Meatball Marinara': ('Meatballs with Marinara', 1, None),
    'Rotisserie-Style Chicken': ('Rotisserie-Style Chicken', 1, mayo), 'Steak & Cheese': ('Steak (no cheese)', 1, mayo),
    'Sweet Onion Chicken Teriyaki': (glazed, 1, sweet), 'Sweet Onion Teriyaki': (glazed, 1, sweet),
    'Tuna (includes Mayonnaise)': ('Tuna (includes Mayonnaise)', 1, None), 'Turkey Breast': ('Turkey Breast', 1, mayo),
    'Veggie Patty': ('Veggie Patty', 1, mayo),
}
kept = []
for i, f in enumerate(subway):
    kind_of, recipe = sections[f[1]][0], []
    if f[0] in FILLING and kind_of in ('Classic sub', 'Wrap', 'Salad', 'Limited time or regional salad'):
        protein, times, sauce = FILLING[f[0]]
        if 'alad' in kind_of: recipe = [[part('Salad', 'Veggie Delite®'), 1]]
        else:
            recipe = [[part('Bread', 'Wrap' if kind_of == 'Wrap' else 'Italian'), 1], [cheddar, 1]] + [[v, 1] for v in veg]
            if sauce is not None: recipe.append([sauce, 1])
        recipe.append([part('Protein topping', protein), times])
        total = [sum(subway[p][c] * n for p, n in recipe) for c in range(4, 9)]
        if any(abs(a - b) > ok for a, b, ok in zip(total, f[4:9], (1, 10, 3, 3, 3))): recipe = []
        else: kept.append(f'{f[0]} ({kind_of})')
    f.append(recipe)

data = {'cnf': {'groups': groups, 'measures': measures, 'foods': cnf},
        'subway': {'month': month.group(1), 'sections': sections, 'foods': subway}}
with open(out, 'w', encoding='utf-8') as f: json.dump(data, f, ensure_ascii=False, separators=(',', ':'))
print(f'{len(cnf)} everyday foods, {sum(len(p) for p in portions.values()) // 2} measures ({skipped} skipped: no name in the source)')
print(f'{len(kept)} menu items match their ingredients: ' + ', '.join(kept))
print(f'{len(subway)} Subway items, {checked} read twice and matched, {month.group(1)}')
