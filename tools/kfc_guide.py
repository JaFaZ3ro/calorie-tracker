"""Reads KFC Canada's nutrition sheet, for build_menus.py (items to search for) and build_restaurants.py (the builder).

  The owner's copy: kfcmenucanada.com/wp-content/uploads/2026/11/KFC-Complete-Nutrition-Menu-in-PDF_November_2026_.pdf
  (KFC Canada's own sheet, "Updated: October 15, 2026", kept on a site that isn't KFC's. kfc.ca/nutrition-allergen didn't answer from here.)

Numbers are copied exactly as published, from the English half. The French half is read too, and has to differ only where NOTES says so.
Items KFC only gives a range for (100-110 calories) are left out. Anything unexpected stops the script; nothing is guessed. Needs pdftotext (poppler).
"""
import re, subprocess

SOURCE = 'KFC Canada nutrition sheet, October 15, 2026 (copy from kfcmenucanada.com)'
SANDWICHES, WINGS, SIDES, SALADS, EXTRAS, DIPS = 'Sandwiches and wraps', 'Wings and popcorn chicken', 'Fries and sides', 'Salads', 'Sandwich extras', 'Dips'
CHICKEN = [('Original Recipe', 'Original Recipe chicken'), ('Hot & Spicy', 'Hot & Spicy chicken'), ('Extra Crispy', 'Extra Crispy chicken')]
GROUPS = [*[g for _, g in CHICKEN], SANDWICHES, EXTRAS, WINGS, SIDES, SALADS, DIPS, 'Desserts', 'Drinks']
RANGE = 'range'  # left out: KFC only gives a range

def chicken(kind, group):
    # "Keel" is KFC's word for the breast; the French half says poitrine
    return [(raw, '1 piece', f'{kind} {name}', group) for raw, name in (('Keel', 'breast (keel)'), ('Rib', 'rib'), ('Drumstick', 'drumstick'), ('Wing', 'wing'), ('Thigh', 'thigh'))]
same = lambda serving, group, *names: [(raw, serving, raw.replace('®', ''), group) for raw in names]
def sized(raw, name, group, *sizes): return [(raw, f'{s} size', f'{name} ({s.lower()})', group) for s in sizes]
IL = ('Individual', 'Large')
# Every row of the English half, in its order: (name printed, serving printed, name in the app, group).
ROWS = [
    *chicken(*CHICKEN[0]), ('Original Recipe® Tender®', '1 piece', 'Original Recipe Tender', RANGE), *chicken(*CHICKEN[1]), *chicken(*CHICKEN[2]),
    ('Twister', '1 sandwich', 'Twister', RANGE), ('Spicy Twister', '1 sandwich', 'Spicy Twister', RANGE),
    *same('1 sandwich', SANDWICHES, 'Famous Chicken Sandwich', 'Spicy Famous Chicken Sandwich', 'Deluxe Famous Chicken Sandwich', 'Spicy Deluxe Famous Chicken Sandwich', 'Big Crunch®', 'Spicy Big Crunch®',
          'Deluxe Big Crunch®', 'Spicy Deluxe Big Crunch®', 'Zinger Sandwich', 'Zinger Twister', 'Deluxe Zinger'),
    ('Original Recipe® Slider', '1 sandwich', 'Original Recipe Slider', RANGE), ('Spicy Original Recipe® Slider', '1 sandwich', 'Spicy Original Recipe Slider', RANGE),
    ('Original RecipeTender Snacker Wrap, Classic', '1 sandwich', 'Snacker Wrap (classic)', RANGE), ('Original Reciper Snacker Wrap, Spicy', '1 sandwich', 'Snacker Wrap (spicy)', RANGE),
    ('Cheese', '1 slice', 'Cheese (1 slice)', EXTRAS), ('Deluxe It Up', '1 serving', 'Deluxe It Up', EXTRAS),
    *[('Hot Wings', f'{n} wings', f'Hot Wings ({n} wings)', WINGS) for n in (5, 10, 20)], *sized('Popcorn Chicken®', 'Popcorn Chicken', WINGS, 'Individual', 'Small', 'Large'),
    *sized('Seasoned French Fries', 'Seasoned French fries', SIDES, *IL), *sized('Crispy Onion Rings', 'Crispy onion rings', SIDES, *IL), *sized('Gravy', 'Gravy', SIDES, *IL),
    *sized('Original Recipe® Corn', 'Original Recipe corn', SIDES, *IL), ('Popcorn Chicken® Poutine', '1 Poutine', 'Popcorn Chicken poutine', SIDES), ('Snack Sized Poutine', '1 Poutine', 'Snack sized poutine', SIDES),
    ('Poutine', '1 Poutine', 'Poutine', SIDES), *sized('Pickle Chips', 'Pickle chips', SIDES, *IL), *sized('Mash Potatoes & Gravy', 'Mashed potatoes & gravy', SIDES, *IL), *sized('Famous Bowl', 'Famous Bowl', SIDES, 'Individual'),
    *sized('Coleslaw Salad', 'Coleslaw', SALADS, *IL), *sized('Macaroni Salad', 'Macaroni salad', SALADS, *IL),
    *[(f'{n} Dipping Sauce', '1 dip cup', f'{n} dip', DIPS) for n in ('Buttermilk Ranch', 'Sweet and Smokey BBQ', 'Carolina Honey Mustard', 'Southern Plum', 'Supercharger', 'KFC Signature')],
    ('Kentucky Hot Sauce', '1 sachet', 'Kentucky Hot Sauce (1 sachet)', DIPS), ("S'mores Brownie", '1 brownie', 'S’mores brownie', 'Desserts'),
    *[(raw, ml, f"{raw.replace('®', '')} ({ml.replace('ml', ' ml')})", 'Drinks') for ml, names in (
        ('591ml', ('Pepsi®', 'Diet Pepsi®', 'Pepsi Zero', '7 UP', 'Lipton Brisk Tea', 'Mountain Dew®', 'Mug Root Beer', 'Aquafina Water')), ('473ml', ('Bubly Blackberry', 'Bubly Lime')), ('250ml', ('Dole Orange Juice', 'Dole Apple Juice'))) for raw in names],
]
FRENCH_DIFFERS = {'Original Recipe breast (keel)', 'Original Recipe rib', 'Original Recipe drumstick', 'Spicy Big Crunch', 'Zinger Sandwich', 'Zinger Twister'}
NOTES = ['Count each thing you ate: 2 drumsticks, 1 fries. For a piece of something shared, use half.',
         'Left out, because KFC only gives a range for them (like 500 to 530 calories): the Twister, Spicy Twister, tenders, sliders and Snacker Wraps.',
         'KFC’s sheet is printed in English and in French, and six items have different numbers in the two: the Original Recipe breast, rib and drumstick, the Spicy Big Crunch, the Zinger and the Zinger Twister. The English ones are used.',
         'These numbers come from a copy of KFC Canada’s sheet on a site that isn’t KFC’s own.']

VALUE = r'\d+(?:\.\d+)?(?:-\d+(?:\.\d+)?)?'
ROW = re.compile(r'(.+?) (' + VALUE + r'(?: ' + VALUE + r'){9})')
def rows_in(pdf, how, fail):
    text = subprocess.run(['pdftotext', how, pdf, '-'], capture_output=True, text=True, check=True).stdout
    flat = re.sub(r'\s+', ' ', text)
    if 'Updated: October 15, 2026.' not in flat or 'CANADA NUTRITION INFORMATION' not in flat: fail('this is not the October 15, 2026 KFC Canada sheet; check it and update the date here')
    if how == '-raw' and 'Calories Total Fat (g) Saturated Fat (g) Trans Fat (g) Cholesterol (mg) Sodium (mg) Carbohydrates (g) Dietary Fiber (g) Sugars (g) Protein (g)' not in flat: fail('KFC columns moved')
    out = []
    for line in text.replace('\f', '\n').splitlines():
        m = ROW.fullmatch(re.sub(r'\s+', ' ', line).strip())
        if m: out.append((m[1], m[2].split()))
    return out

def read_kfc(pdf, fail):
    """[{name, group, row}], the row being serving, calories, protein, carbs, fat."""
    first, second = rows_in(pdf, '-raw', fail), rows_in(pdf, '-layout', fail)
    if first != second: fail(f'the two readings of the KFC sheet disagree: {[r for r in first if r not in second][:4]}')
    english, french = first[:len(ROWS)], [r for r in first[len(ROWS):] if 'format maxi' not in r[0]]
    if [r[0] for r in english] != [f'{raw} {serving}' for raw, serving, _, _ in ROWS]: fail(f'KFC rows changed: {[(a[0], b[:2]) for a, b in zip(english, ROWS) if a[0] != " ".join(b[:2])][:4]}')
    if len(french) != len(ROWS): fail(f'KFC French half has {len(french)} rows, not {len(ROWS)}')
    differs = {r[2] for r, a, b in zip(ROWS, english, french) if a[1] != b[1]}
    if differs != FRENCH_DIFFERS: fail(f'KFC: the English and French halves now differ for {differs}; update the note')
    num = lambda s: int(float(s)) if float(s).is_integer() else float(s)
    out = []
    for (raw, serving, name, group), (_, v) in zip(ROWS, english):
        ranged = any('-' in x for x in v)
        if ranged != (group == RANGE): fail(f'{name}: {"now a range" if ranged else "no longer a range, so it can be added"}')
        # Columns: calories, fat, saturated, trans, cholesterol, sodium, carbs, fibre, sugar, protein
        if not ranged: out.append({'name': name, 'group': group, 'row': [serving, num(v[0]), num(v[9]), num(v[6]), num(v[1])]})
    return out

def finished(pdf, fail):
    """For data/menus.json: (name, group, portions, per, values)."""
    for it in read_kfc(pdf, fail):
        serving = it['row'][0]
        per = '1 order' if serving.endswith(('size', 'Poutine', 'ml')) else serving  # the name already says the size
        yield it['name'], it['group'], [[per, 1]], per, it['row']

def builder(pdf, fail, part):
    parts = [part(it['name'], it['group'], {'order': (1, it['row'][1:])}) for it in read_kfc(pdf, fail)]
    for p in parts:  # checked as strictly as the finished items in build_menus.py
        v = p[2]['order']
        worked = v[2] * 4 + v[3] * 4 + v[4] * 9
        if p[1] != 'Drinks' and abs(v[1] - worked) > 100 and abs(v[1] - worked) > 0.2 * max(v[1], worked): v[5] = 1
    parts.sort(key=lambda p: GROUPS.index(p[1]))
    return {'id': 'kfc', 'name': 'KFC', 'what': 'Chicken, sandwiches, wings, fries and sides', 'source': SOURCE, 'sizes': [['order', 'Order', 'order']],
            'groups': [[g, False] for g in GROUPS], 'dishes': True, 'counts': True, 'notes': NOTES, 'parts': parts}
