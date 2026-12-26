#!/usr/bin/env python3
"""Turns restaurants' own nutrition files for finished menu items into data/menus.json. Run only when a restaurant publishes new numbers.

  python3 -I tools/build_menus.py DOMINOS_PDF data/menus.json

Numbers are copied exactly as published. Anything unexpected stops the script; nothing is guessed. Needs pdftotext (poppler).
Where they come from:
  Domino's    cache.dominos.com/nolo/ca/en/<site version>/assets/build/market/CA/_en/pdf/Canadian-Nutrition-Guide-Final-Secure.pdf
              (the site version is in the page source of www.dominos.ca). Never use the American guide.
"""
import html, json, re, statistics, subprocess, sys

dominos_pdf, out = sys.argv[1:3]
fail = lambda msg: sys.exit('STOPPED: ' + msg)
num = lambda s: int(float(s)) if float(s).is_integer() else float(s)
NUMBER = re.compile(r'\d+(?:\.\d+)?')
run = lambda *a: subprocess.run(['pdftotext', *a, dominos_pdf, '-'], capture_output=True, text=True, check=True).stdout
if 'August 2026' not in run('-l', '1', '-layout'): fail('this is not the August 2026 Domino’s Canada guide; read the new one, then update the date here')

def odd(cal, protein, carbs, fat):
    """True when a published row can't be right: its calories are far from what its protein, carbs and fat give."""
    worked = protein * 4 + carbs * 4 + fat * 9
    return abs(cal - worked) > 30 and abs(cal - worked) > 0.3 * max(cal, worked)

def read(page):
    """Rows of a page as [height, text left of the numbers, {column: number}], and all text as (height, words)."""
    words = []
    for m in re.finditer(r'<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">(.*?)</word>', run('-f', str(page), '-l', str(page), '-bbox')):
        x0, y0, x1, y1 = map(float, m.groups()[:4])
        words.append(((y0 + y1) / 2, x0, (x0 + x1) / 2, html.unescape(m.group(5))))
    words = [w for w in words if w[3] != 'ml']  # ketchup is given in ml
    lines = []
    for w in sorted(words):
        if lines and w[0] - lines[-1][0][0] < 2.5: lines[-1].append(w)
        else: lines.append([w])
    lines = [sorted(l, key=lambda w: w[1]) for l in lines]
    # Columns: weight, calories, (calories from fat), fat, saturated, trans, cholesterol, sodium, carbs, fibre, sugar, protein
    def tail(line):
        n = 0
        while n < min(len(line), 12) and NUMBER.fullmatch(line[-1 - n][3]): n += 1
        return line[len(line) - n:]
    full = [[w[2] for w in tail(l)] for l in lines if len(tail(l)) == 12]
    if page == 20: columns = None  # this page has no "calories from fat" column
    elif not full: fail(f'page {page} has no complete rows')
    else: columns = [statistics.median(c) for c in zip(*full)]
    rows, texts = [], []
    for l in lines:
        values = tail(l)
        if len(values) < 11:
            texts.append((l[0][0], l)); continue
        if len(values) == 12:
            got = [w[3] for w in values]
            if columns is None: values, got = values[1:], got[1:]
        if len(values) == 12: row = [got[i] for i in (0, 1, 11, 8, 3)]
        else:
            if columns:  # the empty one must be "calories from fat"
                rest = columns[:2] + columns[3:]
                if any(abs(w[2] - c) > 6 for w, c in zip(values, rest)): fail(f'columns moved on page {page}: {[w[3] for w in values]}')
            row = [values[i][3] for i in (0, 1, 10, 7, 2)]
        before = [w for w in l if w not in values]
        rows.append([sum(w[0] for w in values) / len(values), tuple(num(v) for v in row)])
        texts.append((rows[-1][0], before))
    # A second reading of the page must find the same rows.
    again = [m.group(1).split() for m in (re.search(r'((?:\d+(?:\.\d+)?\s+){10,11}\d+(?:\.\d+)?)\s*$', line) for line in run('-f', str(page), '-l', str(page), '-layout').splitlines()) if m]
    if len(again) != len(rows) or sorted(float(r[1][2]) for r in rows) != sorted(float(a[-1]) for a in again) or sorted(float(r[1][3]) for r in rows) != sorted(float(a[-4]) for a in again):
        fail(f'the two readings of page {page} disagree: {len(rows)} and {len(again)} rows')
    return rows, [(y, ' '.join(w[3] for w in l), l) for y, l in texts]

FOODS = []  # [name, group, [[portion, times], ...], how the numbers are published, grams, calories, protein, carbs, fat, 1 if limited, 1 if odd]
seen = {}
def add(name, group, portions, per, values, limited=False):
    grams, cal, protein, carbs, fat = values
    if name in seen:
        if seen[name][4:9] != [grams, cal, protein, carbs, fat]: fail(f'{name} is listed twice with different numbers')
        return
    seen[name] = [name, group, [[label, round(times, 6)] for label, times in portions], per, grams, cal, protein, carbs, fat, int(limited), int(odd(cal, protein, carbs, fat))]
    FOODS.append(seen[name])

# ---- Pizzas with their crust ----
SIZES = {'S': 'small', 'M': 'medium', 'L': 'large', 'XL': 'extra large'}
ORDER = ['S', 'M', 'L', 'XL']
SERVING = re.compile(r'\b(S|M|L|XL)\s*\(1/(\d+) of pizza\)(?:\s*(\d) slices?)?')
def pizza(name, crust, serving, values, limited=False):
    size, parts, slices = serving[0], int(serving[1]), int(serving[2] or 0)
    what = f'{slices} slice{"s" if slices > 1 else ""} (1/{parts} of the pizza)' if slices else f'1/{parts} of the pizza'
    portions = [['1 slice', 1 / slices]] if slices > 1 else []
    portions += [[what, 1], [f'Whole pizza ({slices * parts} slices)' if slices else 'Whole pizza', parts]]
    add(f'{name} pizza ({SIZES[size]}, {crust})', 'Pizza', portions, what, values, limited)
def servings(page):
    rows, texts = read(page)
    marks = [(y, m.groups()) for y, t, _ in texts for m in [SERVING.search(t)] if m]
    if len(marks) != len(rows): fail(f'page {page}: {len(rows)} rows but {len(marks)} serving sizes')
    for (y, values), (at, serving) in zip(sorted(rows), sorted(marks)):
        if abs(y - at) > 6: fail(f'page {page}: no serving size beside {values}')
        yield y, serving, values

PIZZAS = {'BBQ CHICKEN BACON': 'BBQ chicken bacon', 'BROOKLYN': 'Brooklyn pepperoni', 'BUFFALO CHICKEN': 'Buffalo chicken', 'CANADIAN': 'Canadian', 'CHICKEN BACON ALFREDO': 'Chicken bacon alfredo',
          'CHICKEN BACON RANCH': 'Chicken bacon ranch', 'DELUXE': 'Deluxe', 'EXTRAVAGANZZA®': 'ExtravaganZZa', 'HAWAIIAN': 'Hawaiian', 'MEATZZA': 'MeatZZa', 'PACIFIC VEGGIE': 'Pacific veggie',
          'PEPPERONI FEAST': 'Pepperoni feast', 'PHILLY CHEESE STEAK': 'Philly cheese steak', 'SIX CHEESE': 'Six cheese', 'SPICY CHICKEN BACON RANCH': 'Spicy chicken bacon ranch', 'SPINACH & FETA': 'Spinach & feta',
          'VEGGIE': 'Veggie', 'DONAIR PIZZA*': 'Donair'}
def feasts(page, crust, expected):
    """One block per pizza; its name must be printed inside its block."""
    blocks = []
    for y, serving, values in servings(page):
        if not blocks or crust != 'New York style' or ORDER.index(serving[0]) <= ORDER.index(blocks[-1][-1][1][0]): blocks.append([])
        blocks[-1].append((y, serving, values))
    texts = read(page)[1]
    if len(blocks) != len(expected): fail(f'page {page}: {len(blocks)} pizzas, not {len(expected)}')
    for block, raw in zip(blocks, expected):
        found = [t for y, t, _ in texts if block[0][0] - 6 < y < block[-1][0] + 6 and re.match(re.escape(raw) + r'(?= (?:S|M|L|XL|G|TG) \(|\s*$)', t)]
        if not found: fail(f'page {page}: {raw} is not where it was')
        for _, serving, values in block: pizza(PIZZAS[raw], crust, serving, values, raw.endswith('*'))
    return blocks
ny = feasts(16, 'New York style', list(PIZZAS))
feasts(15, 'New York style', list(PIZZAS))  # the same table printed twice: stops if they differ
feasts(17, 'stuffed crust', [p for p in PIZZAS if p != 'BROOKLYN'])
SPICY = [('Gluten Free', 'gluten free', 1), ('Hand Tossed', 'hand tossed', 4), ('Thin Crust', 'thin crust', 3), ('New York Style', 'New York style', 3), ('Pan', 'pan', 1), ('Stuffed Crust', 'stuffed crust', 1)]
rows18 = list(servings(18)); printed = [m.group(1) for _, t, _ in read(18)[1] for m in [re.match(r'Spicy Chicken Bacon Ranch \((.*?)\)', t)] if m]
if printed != [s[0] for s in SPICY] or len(rows18) != sum(s[2] for s in SPICY): fail('page 18 changed')
for _, crust, count in SPICY:
    for _, serving, values in rows18[:count]: pizza('Spicy chicken bacon ranch', crust, serving, values)
    rows18 = rows18[count:]
# A size is flagged when it doesn't fit the pizza's two other sizes, going by how the sizes compare on the other pizzas.
full = [{s[0]: v[1] for _, s, v in b} for b in ny if len(b) == 3]
usual = {(a, b): statistics.median(f[a] / f[b] for f in full) for a in 'M L XL'.split() for b in 'M L XL'.split()}
for block, raw in zip(ny, PIZZAS):
    if len(block) != 3: continue
    cal = {s[0]: v[1] for _, s, v in block}
    for a in cal:
        if all(not 0.75 < cal[a] / cal[b] / usual[a, b] < 1.33 for b in cal if b != a): seen[f'{PIZZAS[raw]} pizza ({SIZES[a]}, New York style)'][10] = 1

# ---- Everything else: (name in the guide, name in the app, group, [whole order, how many servings it is]) ----
STUFFED = 'Stuffed cheesy bread'
SIDES = [('Cheesy Bread', 'Cheesy bread', 'Bread', None)]
SIDES += [(f'{n}" {a} Garlic Fingers', f'{b} garlic fingers ({n} inch)', 'Bread', None) for a, b in (('Cheesy', 'Cheesy'), ('Bacon', 'Bacon')) for n in (10, 12, 14, 16)]
SIDES += [(f'{n} pc order {a} Bread Bites', f'{a} bread bites ({n} piece order)', 'Bread', [f'Whole order ({n} pieces)', n / 4]) for a in ('Parmesan', 'Garlic') for n in (16, 32)]
SIDES += [('Stuffed Cheesy Bread', STUFFED, 'Bread', None), ('Bacon & Jalapeño Stuffed Cheesy Bread', f'{STUFFED} (bacon & jalapeño)', 'Bread', None), ('Pepperoni Stuffed Cheesy Bread', f'{STUFFED} (pepperoni)', 'Bread', None),
          ('Philly Steak Stuffed Cheesy Bread', f'{STUFFED} (Philly steak)', 'Bread', None), ('Spinach & Feta Stuffed Cheesy Bread', f'{STUFFED} (spinach & feta)', 'Bread', None)]
SIDES += [(f'Specialty Chicken {a}', f'Specialty chicken ({b})', 'Chicken', None) for a, b in (('Classic Hot Buffalo', 'classic hot buffalo'), ('Spicy Pineapple & Jalapeño', 'spicy pineapple & jalapeño'),
          ('Crispy Bacon & Tomato', 'crispy bacon & tomato'), ('Sweet BBQ Bacon', 'sweet BBQ bacon'), ('Chicken Parm', 'chicken parm'))]
SIDES += [('Boneless Chicken', 'Boneless chicken', 'Chicken', None), ('BBQ Wings', 'BBQ wings', 'Chicken', None), ('Hot Wings', 'Hot wings', 'Chicken', None), ('Honey Garlic Wings', 'Honey garlic wings', 'Chicken', None),
          ('Chicken Alfredo', 'Chicken alfredo pasta', 'Pasta', None), ('Chicken Carbonara', 'Chicken carbonara pasta', 'Pasta', None), ('Italian Sausage Marinara', 'Italian sausage marinara pasta', 'Pasta', None),
          ('Pasta Primavera', 'Pasta primavera', 'Pasta', None), ('Oven-Baked Creamy 5-Cheese Penne', 'Creamy 5-cheese penne (oven-baked)', 'Pasta', None), ('Oven-Baked Hot Buffalo 5-Cheese Penne', 'Hot buffalo 5-cheese penne (oven-baked)', 'Pasta', None),
          ('Chocolate Lava Cake', 'Chocolate lava cake', 'Dessert', None), ("S'mores Lava Cake", 'S’mores lava cake', 'Dessert', None)]
AFTER = [('Slice Sauce', 'Slice sauce', 'Sauce', None), ('Saputo Butter Cup', 'Butter cup', 'Sauce', None)]
POUTINES = [('Classic', 'classic'), ('BBQ Steak & Mushroom', 'BBQ steak & mushroom'), ('Bacon', 'bacon'), ('Spicy Bacon', 'spicy bacon'), ('Crispy Chicken', 'crispy chicken'), ('Buffalo Crispy Chicken', 'Buffalo crispy chicken'), ('Mango & Habanero Crispy Chicken', 'mango habanero crispy chicken')]
UNIT = {'pieces / mcx.': 'piece', 'piece / morceau': 'piece', 'Dish / plat': 'dish', 'cake / gâteau': 'cake', 'packet / paquet': 'packet', 'cup': 'cup', 'container /': 'container', 'order / commande': 'order'}
def others(page, table, skip=()):
    rows, texts = read(page)
    texts = [(y, t) for y, t, _ in texts]
    used = 0
    for y, values in sorted(rows):
        near = sorted((abs(at - y), t) for at, t in texts if abs(at - y) < 6)
        line = ' '.join(t for _, t in near)
        if any(a < y < b for a, b in skip): continue
        if 'Crushed Red Pepper' in line or 'Tomato Ketchup' in line: continue  # all zeros, and Health Canada has ketchup
        raw, name, group, whole = table[used] if used < len(table) else fail(f'page {page}: new item {line}')
        serving = re.search(r'\b(\d|1/2) (' + '|'.join(re.escape(u) for u in UNIT) + ')', line)
        if not any(t.startswith(raw) for _, t in near) or not serving: fail(f'page {page}: expected {raw}, found {line}')
        used += 1
        count, unit = serving.group(1), UNIT[serving.group(2)]
        if count == '1/2': per, portions = '1/2 order', [['1/2 order', 1], ['Whole order', 2]]
        else:
            n = int(count); per = f'{n} {unit}{"s" if n > 1 else ""}'
            portions = ([[f'1 {unit}', 1 / n]] if n > 1 else []) + [[per, 1]] + ([whole] if whole else [])
        add(name, group, portions, per, values)
    if used != len(table): fail(f'page {page}: {table[used][0]} is missing')
heights = {t: y for y, t, _ in read(19)[1]}
start, end = heights.get('BYO PASTAS') or fail('page 19 changed'), heights.get('DIPPING CUPS') or fail('page 19 changed')
others(19, SIDES + AFTER, [(start, end)])  # pasta ingredients and the dips are left out: the dips are only given as a range
others(20, [('Regular French Fries', 'French fries (regular)', 'Fries and poutine', None), ('Large French Fries', 'French fries (large)', 'Fries and poutine', None)]
       + [(f'{a} Poutine', f'Poutine ({b}, {size})', 'Fries and poutine', None) for size in ('regular', 'large') for a, b in POUTINES])

menus = [{'id': 'dominos', 'name': 'Domino’s', 'source': 'Domino’s Canada nutrition guide, August 2026', 'foods': FOODS}]
with open(out, 'w', encoding='utf-8') as f: json.dump(menus, f, ensure_ascii=False, separators=(',', ':'))
print(f'Domino’s: {len(FOODS)} items. Numbers that look wrong: ' + ', '.join(f[0] for f in FOODS if f[10]))
