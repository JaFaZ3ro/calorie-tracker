#!/usr/bin/env python3
"""Turns the restaurants' own nutrition files into data/restaurants.json. Run only when a restaurant publishes new numbers.

  python3 -I tools/build_restaurants.py CHIPOTLE_PDF BARBURRITO_HTML BARBURRITO_JS PITAPIT_PDF DAY_READ DOMINOS_PDF data/menus.json CHIPOTLE_MEALS_HTML PITAPIT_MEALS_HTML WHITESPOT_PDF data/restaurants.json

Numbers are copied exactly as published. Anything unexpected stops the script; nothing is guessed. Needs pdftotext (poppler).
Where they come from:
  Chipotle    chipotle.ca/content/dam/chipotle/menu/nutrition/CA-Nutrition-Facts-Paper-Menu-3-2025.pdf
  barBURRITO  barburrito.ca/nutrition-information and its js/nutrition-calculator.js (how much goes in each size)
  Pita Pit    the Nutritionals & Allergen Guide linked from pitapit.ca/nutrition
  Domino's    the guide build_menus.py uses; read by dominos_guide.py
  White Spot  the guide build_menus.py uses; read by whitespot_guide.py
  Menu items to start from: see menu_templates.py. Run build_menus.py first if the Domino's guide is new.
Subway is not here: it is in data/foods.json, made by build_foods.py.
"""
import hashlib, html, json, os, re, subprocess, sys
from html.parser import HTMLParser

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from dominos_guide import build_your_own
import menu_templates, whitespot_guide

chipotle_pdf, bar_html, bar_js, pita_pdf, day_read, dominos_pdf, menus_json, chipotle_meals, pita_meals, whitespot_pdf, out = sys.argv[1:12]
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

# ---- barBURRITO: the numbers behind its own nutrition calculator ----
RULES = 'fa403017f14f61519a4fb0422b26142748a90f130036269898ed9d6de783e646'  # the rules below were read from this exact file
if hashlib.sha256(open(bar_js, 'rb').read()).hexdigest() != RULES: fail('barBURRITO changed how its calculator adds up; read the new nutrition-calculator.js and update the rules here')
class Form(HTMLParser):
    def __init__(self):
        super().__init__(); self.item = None; self.size = None; self.rows = {}; self.label = None; self.names = {}
    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == 'fieldset':
            if 'data-item-fieldset' in a: self.item, self.size = a['data-item-fieldset'], None
            elif 'data-item-tortilla-size' in a: self.size = a['data-item-tortilla-size']
        elif tag == 'input' and 'data-calories' in a:
            key = (self.item, a['name'], a['value'])
            if key in self.rows: fail(f'barBURRITO lists {key} twice')
            self.rows[key] = tuple(num(a['data-' + k]) for k in ('calories', 'protein', 'carbs', 'fat')); self.names[key] = a['id']
        elif tag == 'label' and a.get('for') in self.names.values(): self.label = a['for']
    def handle_data(self, data):
        if self.label:
            key = next(k for k, v in self.names.items() if v == self.label)
            self.names[key] = data.strip(); self.label = None
form = Form(); form.feed(open(bar_html, encoding='utf-8').read())
if len(form.rows) != 131: fail(f'barBURRITO now lists {len(form.rows)} rows, not 131; check what changed')
BAR_SIZES = [['small', 'Small burrito', 'small burrito'], ['regular', 'Regular burrito', 'regular burrito'], ['large', 'Large burrito', 'large burrito'],
             ['bowl', 'Bowl', 'bowl'], ['quesadilla', 'Quesadilla', 'quesadilla'], ['tacos', '3 tacos', 'tacos']]
FORM = {'small': 'burritos', 'regular': 'burritos', 'large': 'burritos', 'bowl': 'burritos', 'quesadilla': 'quesadillas', 'tacos': 'tacos'}
TORTILLA = {'small': 'small', 'regular': 'regular', 'large': 'large', 'bowl': 'bowl', 'quesadilla': 'regular', 'tacos': '3tacos'}
def bar_times(size, field, value):  # from nutrition-calculator.js
    if field == 'select_protein':
        if value == 'bang bang shrimp' and size in ('small', 'large', 'bowl'): return None
        if size == 'tacos' and value == 'fish': return 3
        return {'small': 1, 'regular': 2, 'large': 3, 'bowl': 2, 'quesadilla': 2, 'tacos': 2}[size]
    if field == 'select_base_toppings': return {'small': 1, 'regular': 1.5, 'large': 2, 'bowl': 1.5, 'quesadilla': 2, 'tacos': 1.5}[size]
    if field.startswith('select_tortilla'): return 3 if size == 'tacos' else 1
    return 1
BAR_GROUPS = {'select_protein': 'Protein', 'select_base_toppings': 'Beans, rice and cheese', 'select_additional_toppings': 'Toppings', 'select_sauces': 'Sauces',
              'select_included': 'Comes with tacos', 'combo': 'Make it a combo'}
COMBO = {'W/ Chips': 'Chips', 'W/ Fries': 'Fries', 'W/ Extreme Chips': 'Extreme chips', 'W/ Extreme Fries': 'Extreme fries'}
bar = {}
for size, _, _ in BAR_SIZES:
    for (item, field, value), row in form.rows.items():
        if item != FORM[size]: continue
        if field.startswith('select_tortilla'):
            if field != 'select_tortilla_' + TORTILLA[size] or value == 'none': continue
            group = 'Tortilla'
        else: group = BAR_GROUPS.get(field) or fail(f'new barBURRITO choice {field}')
        times = bar_times(size, field, value)
        name = form.names[item, field, value]
        name = COMBO.get(name, name[:1] + name[1:].lower().replace('bbq', 'BBQ'))
        if group == 'Tortilla' and 'shell' not in name: name += ' tortilla'
        if times: bar.setdefault((group, name), {})[size] = (times, row)
barburrito = {
    'id': 'barburrito', 'name': 'barBURRITO', 'what': 'Burritos, bowls, quesadillas and tacos', 'source': f'barBURRITO nutrition calculator, read {day_read}',
    'sizes': BAR_SIZES, 'groups': [['Tortilla', True]] + [[g, False] for g in BAR_GROUPS.values()],
    # In a burrito or bowl, its calculator halves each kind of beans when both are chosen.
    'share': [[f'Beans, rice and cheese|{b} beans' for b in ('Pinto', 'Black')], ['small', 'regular', 'large', 'bowl']],
    'notes': [], 'parts': [part(n, g, v) for (g, n), v in bar.items()],
}
if not all(any(p[1] + '|' + p[0] == k for p in barburrito['parts']) for k in barburrito['share'][0]): fail('barBURRITO beans renamed')
barburrito['parts'].sort(key=lambda p: [g for g, _ in barburrito['groups']].index(p[1]))

# ---- Pita Pit: the "Build your own" pages ----
text = layout(pita_pdf)
if 'Revision date: August 20, 2026' not in text: fail('this is not the August 20, 2026 Pita Pit guide; check it and update the date here')
rows, names, section, page_now = [], [], None, None   # rows: [section, page, y, size, numbers]
number = re.compile(r'<?\d+(?:\.\d+)?')
all_lines = lines_of(pita_pdf, 3)
sizes_seen = [w for l in all_lines for w in l]
for l in all_lines:
    joined = ' '.join(w[4] for w in l)
    m = re.match(r'(BUILD YOUR OWN|CREATED FOR YOU|SNACKS|COOKIES|SMOOTHIES|JUST FRUIT)( - ([A-Z ]+))?', joined)
    if m: section = m.group(3) if m.group(1) == 'BUILD YOUR OWN' and m.group(3) else None; continue
    if not section: continue
    vals = [w for w in l if w[1] > 215 * 0.72 and number.fullmatch(w[4])]
    if len(vals) >= 13 and all(number.fullmatch(w[4]) for w in vals[-13:]):
        vals = vals[-13:]
        rows.append([section, l[0][0], vals[0][2], vals[0][1], tuple(w[4] for w in vals)])
plain_rows = []
for line in text[text.index('BUILD YOUR OWN - PITA BREAD'):text.index('SNACKS & SIDES')].splitlines():
    m = re.search(r'((?:<?\d+(?:\.\d+)?\s+){12}<?\d+(?:\.\d+)?)(?=\s+[A-Z]|\s*$)', line)
    if m: plain_rows.append(tuple(m.group(1).split()))
if sorted(r[4] for r in rows) != sorted(plain_rows): fail(f'the two readings of the Pita Pit guide disagree: {len(rows)} and {len(plain_rows)} rows, {sorted(set(r[4] for r in rows) ^ set(plain_rows))[:4]}')
# Each row's size is written beside it, and an ingredient's name is centred over its rows, which can run onto the next page.
SIZE = {'Small': 0, 'Large': 1, 'XL': 2, 'EA': 0}
items, taken = [], set()
for section, page, y, left, vals in rows:
    near = sorted((w for w in sizes_seen if w[0] == page and w[4] in SIZE and w[1] < left and abs(w[2] - y) < 20), key=lambda w: abs(w[2] - y))
    if not near or near[0] in taken: fail(f'no clear size for a Pita Pit row on page {page + 1}: {vals}')
    taken.add(near[0])
    under_it = [w for w in sizes_seen if w[0] == page and near[0][1] - 20 < w[1] < near[0][3] + 6 and 5 < w[2] - near[0][2] < 18 and number.fullmatch(w[4])]
    # When a row is split between two pages, its amount is at the top of the next one.
    under_it = under_it or [w for w in sizes_seen if w[0] == page + 1 and near[0][1] - 20 < w[1] < near[0][3] + 6 and w[2] < 130 and number.fullmatch(w[4])]
    amount = num(under_it[0][4]) if under_it else None  # ounces or pieces
    size = SIZE[near[0][4]]
    if not items or items[-1]['section'] != section or size in items[-1]['rows'] or section == 'PITA BREAD':
        items.append({'section': section, 'rows': {}, 'spans': {}, 'words': [], 'amounts': {}})
    it = items[-1]; it['amounts'][size] = amount
    # Columns: calories, fat, saturated, trans, cholesterol, carbs, fibre, sugar, protein, sodium, potassium, calcium, iron
    if any(vals[i].startswith('<') for i in (0, 1, 5, 8)): fail(f'“under” value in the Pita Pit guide: {vals}')
    it['rows'][size] = (num(vals[0]), num(vals[8]), num(vals[5]), num(vals[1]))
    low, high, _ = it['spans'].get(page, (y, y, 0))
    it['spans'][page] = (min(low, y), max(high, y), near[0][1] - 20)
pages = {p for it in items for p in it['spans']}
for w in sizes_seen:
    if w[0] not in pages: continue
    home = [(abs((s[0] + s[1]) / 2 - w[2]), n) for n, it in enumerate(items) for p, s in it['spans'].items() if p == w[0] and s[0] - 13 < w[2] < s[1] + 13 and w[3] < s[2] + 18 and w[4] not in SIZE]
    if home: items[min(home)[1]]['words'].append(w)
NAMES = {  # the guide's name: the everyday one, where they differ
    'Pita White': 'White pita', 'Pita Whole Wheat': 'Whole wheat pita', 'Pita Gluten- Free': 'Gluten-free pita', 'Bread Pita blend': 'Pita blend bread',
    'Southwest chicken': 'Southwest chicken', 'BBQ Rib Patty': 'BBQ rib patty', 'Ham Black Forest Sliced': 'Black Forest ham', 'Black Beans Patty': 'Black bean patty',
    'Spinach Baby': 'Baby spinach', 'Lettuce Romaine': 'Romaine lettuce', 'Lettuce Iceberg': 'Iceberg lettuce', 'Avocado Pulp': 'Avocado', 'Jalapenos': 'Jalapeños',
    'Balsamic Gluten Free': 'Balsamic (gluten free)', 'BBQ': 'BBQ sauce', 'Smoky BBQ': 'Smoky BBQ', 'Spicy Thai': 'Spicy Thai', 'Donair': 'Donair sauce', 'Teriyaki': 'Teriyaki sauce',
}
GROUP = {'PITA BREAD': 'Pita', 'RICE': 'Rice', 'PROTEINS': 'Protein', 'TOPPINGS': 'Toppings', 'SPREADS': 'Spreads', 'SAUCES': 'Sauces'}
PITAS, BOWLS = ('small', 'large', 'xl'), ('smallbowl', 'largebowl')
def off(it, size):
    """True when a size's calories don't fit the amounts and calories printed for this ingredient's other sizes."""
    a, rows = it['amounts'], it['rows']
    others = [n for n in rows if n != size and a[n] and a[size]]
    wrong = [n for n in others if abs(rows[size][0] - rows[n][0] * a[size] / a[n]) > max(30, 0.3 * rows[n][0] * a[size] / a[n])]
    return len(wrong) * 2 > len(others)
parts, rice = [], {}
for it in items:
    raw = ' '.join(w[4] for w in sorted((w for w in it['words'] if not re.fullmatch(r'[\d.]+', w[4])), key=lambda w: (w[0], round(w[2] / 4), w[1])))
    if not raw: fail(f'a Pita Pit ingredient has no name: {it["rows"]}')
    group = GROUP.get(it['section']) or fail(f"new Pita Pit section {it['section']}")
    name = NAMES.get(raw, raw[:1] + raw[1:].lower().replace('za’atar', 'Za’atar'))
    if group == 'Pita': by_size = {k: (1, it['rows'][0]) for k in PITAS}  # one pita whatever the size: its XL menu pitas have about 28 g more carbs than their fillings
    else:
        by_size = {k: (1, it['rows'][i]) for i, k in enumerate(PITAS) if i in it['rows']}
        bowls = {k: (1, it['rows'][i]) for i, k in enumerate(BOWLS) if i in it['rows']}
        if raw == 'Rice for Pitas': rice.update(by_size); continue
        if raw == 'Rice for Bowls': rice.update(bowls); by_size, name = rice, 'Rice'
        else: by_size |= bowls
    if raw == 'Chipotle crunch sauce':
        if {r[0] for r in it['rows'].values()} != {980}: fail('Pita Pit changed its Chipotle crunch sauce; see if it can be used now')
        continue  # left out: 980 calories in half an ounce is impossible
    parts.append(part(name, group, by_size))
    for n, k in [*enumerate(PITAS), *enumerate(BOWLS)]:
        if group != 'Pita' and name != 'Rice' and k in parts[-1][2] and off(it, n): parts[-1][2][k][5] = 1
if len(rice) != 5: fail('Pita Pit rice changed')
pitapit = {
    'id': 'pitapit', 'name': 'Pita Pit', 'what': 'Pitas, salad bowls and rice bowls', 'source': 'Pita Pit nutrition guide, August 20, 2026',
    'sizes': [['small', 'Small pita', 'small pita'], ['large', 'Regular pita', 'regular pita'], ['xl', 'XL pita', 'XL pita'], ['smallbowl', 'Small bowl', 'small bowl'], ['largebowl', 'Large bowl', 'large bowl']],
    'groups': [['Pita', True]] + [[g, False] for g in list(GROUP.values())[1:]], 'notes': ['Chipotle crunch sauce is left out. Pita Pit’s guide lists 980 calories in half an ounce, which can’t be right.'], 'parts': parts,
}
# Domino's adds to the lists above. Sizes: [key, label, noun, size, crust, slices in a whole pizza, 1 if it counts in slices, how many to start on].
# Groups can also be 'most' (one or none) or 'fixed' (comes with the size, not shown). A part's numbers can end with the ones to use when there are no toppings.
dominos = build_your_own(dominos_pdf, fail, part)
chipotle['menu'] = menu_templates.chipotle(chipotle_meals, chipotle, fail)
pitapit['menu'] = menu_templates.pitapit(pita_meals, pita_pdf, pitapit, fail)
dominos['menu'] = menu_templates.dominos(dominos_pdf, menus_json, dominos, fail)
guide = re.sub(r'\s+', ' ', layout(pita_pdf))
if not all(re.search(size + ' ' + row + ' ', guide) for size, row in (('Small', '660 50 8'), ('Large', '1320 100 16'))): fail('Pita Pit changed its Chicken Bruschetta rice bowl; see if the note about it still holds')
pitapit['notes'].append('Chicken Bruschetta as a rice bowl: Pita Pit’s guide prints 660 calories for a small and 1,320 for a large. That is more than its salad and its rice together (510 and 1,030), which is what the app adds up.')
barburrito['notes'].append('barBURRITO doesn’t publish what goes in its menu items, so there are none to start from. If you have a usual order, build it once and tap Save as a meal.')
data = [chipotle, barburrito, pitapit, dominos, whitespot_guide.builder(whitespot_pdf, fail, part)]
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
