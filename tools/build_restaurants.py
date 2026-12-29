#!/usr/bin/env python3
"""Turns the restaurants' own nutrition files into data/restaurants.json. Run only when a restaurant publishes new numbers.

  python3 -I tools/build_restaurants.py CHIPOTLE_PDF DOMINOS_PDF data/menus.json CHIPOTLE_MEALS_HTML WHITESPOT_PDF KFC_PDF KEG_JSON data/restaurants.json

Numbers are copied exactly as published. Anything unexpected stops the script; nothing is guessed. Needs pdftotext (poppler).
Where they come from:
  Chipotle    chipotle.ca/content/dam/chipotle/menu/nutrition/CA-Nutrition-Facts-Paper-Menu-3-2025.pdf
  Domino's    the guide build_menus.py uses; read by dominos_guide.py
  White Spot  the guide build_menus.py uses; read by whitespot_guide.py
  KFC         the sheet build_menus.py uses; read by kfc_guide.py
  The Keg     the saved page build_menus.py uses; read by keg_guide.py
  Menu items to start from: see menu_templates.py. Run build_menus.py first if the Domino's guide is new.
Subway is not here: it is in data/foods.json, made by build_foods.py.
"""
import html, json, os, re, subprocess, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from dominos_guide import build_your_own
import keg_guide, kfc_guide, menu_templates, whitespot_guide

chipotle_pdf, dominos_pdf, menus_json, chipotle_meals, whitespot_pdf, kfc_pdf, keg_json, out = sys.argv[1:9]
fail = lambda msg: sys.exit('STOPPED: ' + msg)
num = lambda s: int(float(s)) if float(s).is_integer() else float(s)
layout = lambda pdf: subprocess.run(['pdftotext', '-layout', pdf, '-'], capture_output=True, text=True, check=True).stdout

def words_of(pdf):
    """Every word with its place on the page: (page, left, middle height, right, text)."""
    box = subprocess.run(['pdftotext', '-bbox', pdf, '-'], capture_output=True, text=True, check=True).stdout
    for page, part in enumerate(box.split('<page ')[1:]):
        for m in re.finditer(r'<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">(.*?)</word>', part):
            x0, y0, x1, y1 = map(float, m.groups()[:4])
            yield page, x0, (y0 + y1) / 2, x1, html.unescape(m.group(5))

def lines_of(pdf, gap):
    lines = []
    for w in sorted(words_of(pdf), key=lambda w: (w[0], w[2])):
        if lines and lines[-1][0][0] == w[0] and w[2] - lines[-1][0][2] < gap: lines[-1].append(w)
        else: lines.append([w])
    return [sorted(l, key=lambda w: w[1]) for l in lines]

def odd(row):  # not for drinks: alcohol has calories of its own
    """True when a published row can't be right: its calories are far from what its protein, carbs and fat give."""
    cal, protein, carbs, fat = row
    worked = protein * 4 + carbs * 4 + fat * 9
    return abs(cal - worked) > 30 and abs(cal - worked) > 0.3 * max(cal, worked)

# A restaurant: sizes are [key, label, noun]; groups are [name, True if exactly one must be chosen];
# parts are [name, group, {size key: [times, calories, protein, carbs, fat, 1 if odd]}]. A size that is not listed can't have that part.
def part(name, group, by_size):
    return [name, group, {k: [times, *row, 1 if group != 'Drinks' and odd(row) else 0] for k, (times, row) in by_size.items()}]

# ---- Chipotle Canada ----
text = layout(chipotle_pdf)
if 'CAN OCT 24' not in text: fail('this is not the CAN OCT 24 edition of the Chipotle sheet; check it and update the date here')
VALUE = r'(?:<?\d+(?:\.\d+)?)'
def chipotle_rows(lines):
    rows, name = [], None
    for line in lines:
        line = re.sub(r'<\s+(?=\d)', '<', line)
        m = re.fullmatch(r'(.*?)\s*\b(\d+ (?:ea|g|ml))\s+(' + VALUE + r'(?:\s+' + VALUE + r'){9})', line.strip())
        if m:
            name = m.group(1).strip() or name  # the second size of a drink has no name of its own
            rows.append((name, m.group(2), tuple(m.group(3).split())))
    return rows
first = chipotle_rows(text.splitlines())
second = chipotle_rows([' '.join(w[4] for w in l) for l in lines_of(chipotle_pdf, 3)])
if sorted(first) != sorted(second): fail(f'the two readings of the Chipotle sheet disagree: {sorted(set(first) ^ set(second))[:6]}')
flat = re.sub(r'\s+', '', text)
order = [flat.find(x) for x in ('FlourTortilla(burrito)', 'kidsMenu')]
if -1 in order: fail('Chipotle sheet layout changed')
kids = next(i for i, r in enumerate(first) if r[:2] == ('Flour Tortilla (taco)', '2 ea'))  # the kids' table starts here
under = []
sheet = {}
for name, size, v in first[:kids]:
    # Columns: calories, fat, saturated, trans, cholesterol, sodium, carbs, fibre, sugar, protein
    if (name, size) in sheet: fail(f'Chipotle lists {name} twice')
    for i, what in ((6, 'carbs'), (9, 'protein')):
        if v[i].startswith('<'): under.append((name, what))
    val = lambda i: 0 if v[i].startswith('<') else num(v[i])
    sheet[name, size] = (val(0), val(9), val(6), val(1))
if sheet['Chicken', '113 g'] != (180, 32, 0, 7) or sheet['Flour Tortilla (burrito)', '1 ea'] != (320, 8, 50, 9): fail('Chipotle columns moved')
ALL = ('burrito', 'bowl', 'salad', 'tacos')
CHIPOTLE = [  # (name in the app, group, name on the sheet, size on the sheet, {order: how many})
    ('Flour tortilla', 'Tortilla or greens', 'Flour Tortilla (burrito)', '1 ea', {'burrito': 1}),
    ('Supergreens salad mix', 'Tortilla or greens', 'Supergreens Mix (salad)', '85 g', {'salad': 1}),
    ('Crispy corn tortillas', 'Tortilla or greens', 'Crispy Corn Tortilla', '1 ea', {'tacos': 3}),
    ('Soft flour tortillas', 'Tortilla or greens', 'Flour Tortilla (taco)', '1 ea', {'tacos': 3}),
] + [(n, g, s, size, dict.fromkeys(ALL, 1)) for g, items in {
    'Protein': [('Chicken', 'Chicken', '113 g'), ('Steak', 'Steak', '113 g'), ('Barbacoa', 'Barbacoa', '113 g'), ('Carnitas', 'Carnitas', '113 g'), ('Sofritas', 'Sofritas', '113 g')],
    'Rice': [('White rice (cilantro-lime)', 'Cilantro-Lime White Rice', '113 g'), ('Brown rice (cilantro-lime)', 'Cilantro-Lime Brown Rice', '113 g')],
    'Beans': [('Black beans', 'Black Beans', '113 g'), ('Pinto beans', 'Pinto Beans', '113 g')],
    'Toppings': [('Fajita veggies', 'Fajita Vegetables', '57 g'), ('Fresh tomato salsa', 'Fresh Tomato Salsa', '113 g'), ('Roasted chili-corn salsa', 'Roasted Chili-Corn Salsa', '113 g'),
                 ('Tomatillo-green chili salsa', 'Tomatillo-Green Chili Salsa', '59 ml'), ('Tomatillo-red chili salsa', 'Tomatillo-Red Chili Salsa', '59 ml'),
                 ('Sour cream', 'Sour Cream', '57 g'), ('Cheese', 'Cheese', '28 g'), ('Romaine lettuce', 'Romaine Lettuce (tacos)', '28 g'), ('Guacamole', 'Guacamole (topping/side)', '113 g'),
                 ('Queso blanco', 'Queso Blanco (entreé)', '57 g'), ('Chipotle-honey vinaigrette', 'Vinaigrette', '59 ml')],
    'Sides': [('Chips (regular)', 'Chips (regular)', '113 g'), ('Chips (large)', 'Chips (large)', '170 g'), ('Guacamole on the side', 'Guacamole (topping/side)', '113 g'), ('Guacamole on the side (large)', 'Guacamole (large)', '226 g'),
              ('Queso blanco on the side', 'Queso Blanco (side)', '113 g'), ('Queso blanco on the side (large)', 'Queso Blanco (large)', '226 g')],
}.items() for n, s, size in items]
used = {(s, size) for _, _, s, size, _ in CHIPOTLE}
if used - set(sheet): fail(f'missing from the Chipotle sheet: {used - set(sheet)}')
parts = [part(n, g, {k: (t, sheet[s, size]) for k, t in sizes.items()}) for n, g, s, size, sizes in CHIPOTLE]
drinks = [k for k in sheet if k not in used]
if any(not size.endswith('ml') for _, size in drinks): fail(f'new food on the Chipotle sheet: {drinks}')
parts += [part(f'{n} ({size})', 'Drinks', {k: (1, sheet[n, size]) for k in ALL}) for n, size in drinks]
notes = ['Chipotle gives one portion size for each filling, so 3 tacos count the same filling as a burrito or bowl.',
         'Newer items like limited-time meats aren’t on Chipotle’s sheet.']
notes += [f'Chipotle lists “under 1 g” of {what} for {name.lower()}. It is counted as 0.' for name, what in under if any(n == name for n, _ in used)]
chipotle = {
    'id': 'chipotle', 'name': 'Chipotle', 'what': 'Burritos, bowls, salads and tacos', 'source': 'Chipotle Canada nutrition PDF, October 2024',
    'sizes': [['burrito', 'Burrito', 'burrito'], ['bowl', 'Bowl', 'bowl'], ['salad', 'Salad', 'salad'], ['tacos', '3 tacos', 'tacos']],
    'groups': [['Tortilla or greens', True], ['Protein', False], ['Rice', False], ['Beans', False], ['Toppings', False], ['Sides', False], ['Drinks', False]],
    'notes': notes, 'parts': parts,
}

# Domino's adds to the lists above. Sizes: [key, label, noun, size, crust, slices in a whole pizza, 1 if it counts in slices, how many to start on].
# Groups can also be 'most' (one or none) or 'fixed' (comes with the size, not shown). A part's numbers can end with the ones to use when there are no toppings.
dominos = build_your_own(dominos_pdf, fail, part)
chipotle['menu'] = menu_templates.chipotle(chipotle_meals, chipotle, fail)
dominos['menu'] = menu_templates.dominos(dominos_pdf, menus_json, dominos, fail)
data = [chipotle, dominos, whitespot_guide.builder(whitespot_pdf, fail, part), kfc_guide.builder(kfc_pdf, fail, part), keg_guide.builder(keg_json, fail, part)]
for r in data:
    keys = [p[1] + '|' + p[0] for p in r['parts']]
    if len(set(keys)) != len(keys): fail(f"{r['name']} has two ingredients with the same name")
    sizes = [s[0] for s in r['sizes']]
    if any(set(p[2]) - set(sizes) or not p[2] for p in r['parts']): fail(f"{r['name']} has an ingredient without a size")
    if {p[1] for p in r['parts']} != {g for g, _ in r['groups']}: fail(f"{r['name']} groups do not match its ingredients")
    for t in r.get('menu', []):
        if any((k if isinstance(k, str) else k[0]) not in keys for k in t[3]) or t[2] not in sizes: fail(f"{r['name']}: {t[0]} has an unknown ingredient")
with open(out, 'w', encoding='utf-8') as f: json.dump(data, f, ensure_ascii=False, separators=(',', ':'))
for r in data:
    print(f"{r['name']}: {len(r['parts'])} ingredients. Published numbers that can't be right: " + (', '.join(sorted({p[0] for p in r['parts'] if any(v[5] for v in p[2].values())})) or 'none'))
