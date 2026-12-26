"""Reads Tim Hortons Canada's nutrition guide for tools/build_menus.py. Numbers are copied as printed; anything unexpected stops the build.

The PDF is linked as "Nutrition Information" on www.timhortons.ca/nutrition-and-allergens (now the guide that says "as of July 2026").
The guide gives no weights, so the app shows none. Never use the British or American guide.
"""
import re, subprocess
from collections import defaultdict

DATED = 'This document reflects information for our products as of July 2026.'
COLUMNS = ['Calories', 'Fat', 'Saturated', 'Trans', 'Cholesterol', 'Sodium', 'Carbohydrates', 'Fibre', 'Sugars', 'Protein']
# Heading in the guide: (group in the app, what one is called)
HEADINGS = {
    'Coffee, Tea & Other Hot Beverages': None, 'Brewed Coffee': ('Hot drinks', 'drink'), 'Espresso Beverages': ('Hot drinks', 'drink'), 'Specialty Beverages': ('Hot drinks', 'drink'), 'Tea & Tea Lattes': ('Hot drinks', 'drink'),
    'Cold Beverages': None, 'Iced Coffee & Cold Brew': ('Cold drinks', 'drink'), 'Iced Lattes': ('Cold drinks', 'drink'), 'Iced Capps': ('Cold drinks', 'drink'), 'Lemonades': ('Cold drinks', 'drink'),
    'Sparkling Quenchers': ('Cold drinks', 'drink'), 'Lemonade Quenchers': ('Cold drinks', 'drink'), 'Frozen Quenchers': ('Cold drinks', 'drink'),
    'Beverage Additions': None, 'Dairy (single serving)': ('Drink extras', 'serving'), 'Sugar (single serving)': ('Drink extras', 'serving'), 'Flavoured Syrups (per pump)': ('Drink extras', 'pump'),
    'Donuts': ('Donuts', 'donut'), 'Timbits®': ('Timbits', 'Timbit'), 'Baked Goods': None, 'Muffins': ('Baked goods', 'muffin'), 'Cookies & Brownies': ('Baked goods', 'cookie'), 'Croissants': ('Baked goods', 'croissant'),
    'Tea Biscuits': ('Baked goods', 'tea biscuit'), 'Savoury Pastries': ('Baked goods', 'pastry'), 'Classic Bagels': ('Bagels', 'bagel'), 'Specialty Bagels': ('Bagels', 'bagel'), 'Bagel Toppings': ('Bagel toppings', 'serving'),
    'Breakfast': None, 'Classic Breakfast Sandwiches': ('Breakfast sandwiches', 'sandwich'), 'Bagel Breakfast Sandwiches': ('Breakfast sandwiches', 'sandwich'), 'Bagel BELT Breakfast Sandwiches': ('Breakfast sandwiches', 'sandwich'), 'Breakfast Wraps': ('More breakfast', 'wrap'),
    'Loaded Breakfast': ('More breakfast', 'order'), 'Omelette Bites (2 per serving)': ('More breakfast', 'bites'), 'Other': ('More breakfast', 'order'),
    'Lunch': None, 'Sandwiches': ('Sandwiches', 'sandwich'), 'Wraps': ('Wraps', 'wrap'), 'Loaded Wraps': ('Wraps', 'wrap'), 'Loaded Bowls': ('Bowls', 'bowl'), 'Flatbread Pizzas': ('Flatbread pizzas', 'pizza'), 'Melts': ('Melts', 'melt'),
    'Soups & Chili': ('Soups and chili', 'bowl'), 'Sides': ('Sides', 'serving'),
}
QUENCHERS = {'Sparkling Quenchers': 'sparkling', 'Lemonade Quenchers': 'lemonade', 'Frozen Quenchers': 'frozen'}  # the same names are printed under all three
# Two or more items share a heading's word but aren't one of it.
UNITS = {'Apple Fritter': 'fritter', 'Double Chocolate Brownie': 'brownie', 'Hash Brown': 'hash brown', 'Yogurt Parfait': 'parfait', 'Soup Bun': 'bun', 'Strawberry Jam Packet': 'packet', 'Raspberry Jam Packet': 'packet'}
# The app uses sentence case. These keep their capitals.
KEEP = {'BELT', 'BLT', 'Boston', 'Canadian', 'Caesar', 'English', 'French', 'London', 'Fog', 'Long', 'John', 'Venetian', 'Timbit', 'Capp', 'Craveable', "Reese's", 'Minis', 'Dream'}
BIG = r'Small|Medium|Large|X Large|Regular'

def tidy_name(raw, heading):
    m = re.fullmatch(rf'(.+?) - ({BIG})', raw)
    base, size = m.groups() if m else (raw, None)
    words = [w if w in KEEP or (i == 0 and w[0].isupper()) else w.lower() for i, w in enumerate(base.split())]
    name = ' '.join(words).replace("'", '’').replace('iced Capp', 'Iced Capp')
    details = [QUENCHERS[heading]] if heading in QUENCHERS else []
    if size: details.append({'X Large': 'extra large'}.get(size, size.lower()))
    return name + (f' ({", ".join(details)})' if details else '')

def read_guide(pdf, fail):
    """Yields (name, group, portions, per, (None, calories, protein, carbs, fat)), read twice in two ways."""
    def run(*args): return subprocess.run(['pdftotext', *args, pdf, '-'], capture_output=True, text=True, check=True).stdout
    layout = run('-layout')
    if DATED not in layout or 'Canadian Edition' not in layout: fail('this is not the July 2026 Tim Hortons Canada guide; read the new one, then update the date here')

    # First reading: each line of text, with its ten numbers in order.
    value = r'\d+(?:\.\d+)?'
    lines = [' '.join(l.split()) for l in layout.split(DATED)[1].splitlines()]
    first, heading, waiting, seen = [], None, None, []
    for line in lines:
        m = re.fullmatch(rf'(.+?)((?: {value}){{10}})', line)
        if waiting:  # the size was printed on the next line
            if not line: continue
            if not re.fullmatch(rf'(?:Syrup - )?(?:{BIG})', line): fail(f'Tim Hortons: expected a size after {waiting[1]}, found {line}')
            first.append((waiting[0], f'{waiting[1]} {line}', waiting[2])); waiting = None
        elif m:
            if heading is None or HEADINGS[heading] is None: fail(f'Tim Hortons: {line} has no heading')
            name, numbers = m.group(1), m.group(2).split()
            if name.endswith(' -') or name.endswith('Sugar Free Vanilla'): waiting = (heading, name, numbers)
            else: first.append((heading, name, numbers))
        elif line in HEADINGS: heading = line; seen.append(line)
        elif line and not re.fullmatch(r'©Tim Hortons, 2026 Canadian Edition|Menu Item|(?:(?:Saturated|Trans|Total) )?\w+ \((?:g|mg|kcal)\)', line): fail(f'Tim Hortons: a line could not be read: {line}')
    if seen != list(HEADINGS): fail(f'Tim Hortons: the headings changed: {[h for h in seen if h not in HEADINGS] or [h for h in HEADINGS if h not in seen] or "order"}')

    # Second reading: where each number stands on the page, matched to the heading of its column.
    second = []
    for page in run('-bbox').split('<page ')[1:]:
        words = [(float(a), float(b), float(c), float(d), w.replace('&amp;', '&').replace('&apos;', "'").replace('&#39;', "'")) for a, b, c, d, w in
                 re.findall(r'<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">(.*?)</word>', page)]
        tops = {w: (a + c) / 2 for a, b, c, d, w in words if w in COLUMNS and d - b > c - a}  # the headings are printed sideways
        if not tops: continue
        fats = sorted((a + c) / 2 for a, b, c, d, w in words if w == 'Fat' and d - b > c - a)
        if len(fats) != 3 or set(tops) != set(COLUMNS): fail('Tim Hortons: the columns changed')
        tops['Fat'] = fats[0]
        if sorted(tops, key=tops.get) != COLUMNS: fail('Tim Hortons: the columns moved')
        rows, last = defaultdict(dict), None
        for a, b, c, d, w in sorted(words, key=lambda word: word[1]):
            if a > tops['Calories'] - 15 and re.fullmatch(value, w):
                near = min(COLUMNS, key=lambda k: abs(tops[k] - (a + c) / 2))
                if last is None or b - last > 4: last = b  # rows are 14 apart
                if abs(tops[near] - (a + c) / 2) > 12 or near in rows[last]: fail(f'Tim Hortons: {w} is not under a heading')
                rows[last][near] = w
        for y in sorted(rows):
            if len(rows[y]) != 10: fail(f'Tim Hortons: a row has {len(rows[y])} numbers: {rows[y]}')
            second.append([rows[y][k] for k in COLUMNS])
    if [n for _, _, n in first] != second: fail('the two readings of the Tim Hortons guide disagree')

    num = lambda s: int(float(s)) if float(s).is_integer() else float(s)
    for heading, raw, numbers in first:
        group, unit = HEADINGS[heading]
        unit = UNITS.get(raw, unit)
        if raw in ('Hash Brown', 'Potato Wedges'): group = 'Sides'
        cal, fat, _, _, _, _, carbs, _, _, protein = map(num, numbers)
        per, portions = (('2 bites', [['1 bite', 0.5], ['2 bites', 1]]) if unit == 'bites' else (f'1 {unit}', [[f'1 {unit}', 1]]))
        yield tidy_name(raw, heading), group, portions, per, (None, cal, protein, carbs, fat)
