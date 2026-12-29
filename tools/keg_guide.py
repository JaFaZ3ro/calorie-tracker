"""Reads The Keg's nutrition page, for build_menus.py (finished items to search for) and build_restaurants.py (the builder).

  thekeg.com/en/nutrition-and-allergen-information, saved with:  node tools/keg_page.cjs keg.json

The Keg publishes finished dishes, sides and things to add, not what goes in a dish. So an order is a dish plus what is added to it.
Numbers are copied exactly as published. Anything unexpected stops the script; nothing is guessed.
Where the same thing is printed more than once with different calories, and its weight, protein, carbs and fat the same, the printed one that fits its protein, carbs and fat best is used.
"""
import json, re

READ = '2026-12-29'
SOURCE = 'The Keg nutrition page, December 2026'
SECTIONS = [['steak', 'Steaks and prime rib', 'steak'], ['main', 'Mains and bowls', 'main'], ['handheld', 'Burgers and sandwiches', 'burger or sandwich'], ['salad', 'Salads', 'salad'],
            ['starter', 'Just starters and sides', 'starters and sides'], ['kids', 'Kids', 'kids meal']]
DISH = 'Dish'
GROUPS = [[DISH, 'most'], ['Sides', False], ['Add to your meal', False], ['Starters', False], ['Kids sides', False], ['Desserts', False], ['Kids desserts and drinks', False]]
ADD, START, KSIDE, SWEET, KSWEET = [g for g, _ in GROUPS[2:]]
GROWN = [k for k, _, _ in SECTIONS if k != 'kids']
ALL = [*GROWN, 'kids']

# Every row of the page, in its order: (name printed, name in the app, group, where it can be picked).
d = lambda raw, name, where: (raw, name, DISH, [where])
side = lambda raw, name, where=GROWN: (raw, name, 'Sides', where)
start = lambda raw, name: (raw, name, START, GROWN)
add = lambda raw, name: (raw, name, ADD, GROWN)
STEAKS = {'Prime Rib 10 oz': 'Prime rib (10 oz)', 'Prime Rib 14 oz': 'Prime rib (14 oz)', 'Prime Rib 18 oz': 'Prime rib (18 oz)', 'Top Sirloin - 6 oz': 'Top sirloin (6 oz)', 'Top Sirloin 8 oz': 'Top sirloin (8 oz)',
          'Filet Mignon 7 oz': 'Filet mignon (7 oz)', 'Filet Mignon 10 oz': 'Filet mignon (10 oz)', 'Teriyaki Sirloin 8 oz': 'Teriyaki sirloin (8 oz)', 'Bone-In Rib Steak - 20oz': 'Bone-in rib steak (20 oz)',
          'New York Striploin 12 oz': 'New York striploin (12 oz)', 'Baseball Top Sirloin 12 oz': 'Baseball top sirloin (12 oz)', 'Blue Cheese Filet - 7 oz': 'Blue cheese filet (7 oz)', 'Blue Cheese Filet - 10 oz': 'Blue cheese filet (10 oz)',
          'Peppercorn New York 12 oz': 'Peppercorn New York striploin (12 oz)', 'Sirloin Oscar - 8 oz': 'Sirloin Oscar (8 oz)', 'Sirloin Oscar - 6 oz': 'Sirloin Oscar (6 oz)', 'Steak & Lobster - 6 oz': 'Steak & lobster (6 oz sirloin)',
          'Steak & Lobster - 8 oz': 'Steak & lobster (8 oz sirloin)', '6 oz Sirloin + Crab': 'Sirloin & crab (6 oz sirloin)', 'Sirloin & Crab 8 oz': 'Sirloin & crab (8 oz sirloin)', 'KEG Steak Platter (Select Locations)': 'Keg steak platter (to share)'}
again = {'Teryiaki Sirloin 8 oz': 'Teriyaki sirloin (8 oz)', 'Sirloin 6 oz': 'Top sirloin (6 oz)', 'Sirloin - 6 oz': 'Top sirloin (6 oz)', 'Sirloin 8 oz': 'Top sirloin (8 oz)', **STEAKS}
steaks = lambda *raws: [d(raw, again[raw], 'steak') for raw in raws]
BOWLS = [d(f'Keg Teriyaki Bowl - {raw}', f'Teriyaki bowl ({raw.lower().replace("fable", "Fable")})', 'main') for raw in ('Fable Mushroom', 'Chicken', 'Salmon', 'Prime Rib')]
BITES, TARTARE, DIP, SOUP, WINGS = start('Prime Rib Bites', 'Prime rib bites'), start('Tuna Tartare', 'Tuna tartare'), start('Smoked Gouda Spinach Dip', 'Smoked gouda spinach dip'), start('French Onion Soup', 'French onion soup'), start('Three Pepper Wings', 'Three pepper wings')
CALAMARI, COCKTAIL, SCALLOPS, TACOS = start('Calamari', 'Calamari'), start('Shrimp Cocktail', 'Shrimp cocktail'), start('Scallops & Bacon', 'Scallops & bacon'), start('Tuna Tacos', 'Tuna tacos')
SALADS = lambda iceberg: [d('KEG Caesar Salad', 'Caesar salad', 'salad'), d(f'{iceberg} Wedge Salad with Blue Cheese', 'Iceberg wedge salad (with blue cheese)', 'salad'), d('Iceberg Wedge Salad with Dill Ranch', 'Iceberg wedge salad (with dill ranch)', 'salad')]
SIRLOIN4, SHRIMP = add('Add 4 oz Sirloin', 'Sirloin (4 oz)'), 'Grilled jumbo shrimp (5 pieces)'
CHICKEN = 'Grilled chicken breast (5 oz)'
BURGER, PRIME_RIB_SANDWICH = 'Keg burger (no side)', d('Prime Rib Sandwich', 'Prime rib sandwich', 'handheld')
MAC = side('Keg Mac + Cheese', 'Mac & cheese')
PAGE = {
    'APPETIZERS': [start('Baked Garlic Shrimp', 'Baked garlic shrimp'), CALAMARI, DIP, start('Escargot', 'Escargot'), start('Garlic Cheese Toast', 'Garlic cheese toast'), start('Mushrooms Neptune', 'Mushrooms Neptune'), SCALLOPS, COCKTAIL, TARTARE,
                   side('Table Bread with Butter', 'Table bread (with butter)'), start('Baked Brie with Seasonal Topper', 'Baked brie (with seasonal topper)'), BITES, start('Truffle Fries', 'Truffle fries')],
    'SALADS + SOUPS': [*SALADS('Iceberg'), d('Mixed Greens', 'Mixed greens salad', 'salad'), SOUP, SIRLOIN4, add('Add Grilled Jumbo Shrimp - 5 pc', SHRIMP), add('Add 5 oz Grilled Chicken Breast', CHICKEN)],
    'KEG STEAKS + PRIME RIB': steaks(*STEAKS),
    'ACCOMPANIMENTS': [side('Mushroom Rice', 'Mushroom rice'), side('Baked Potato - Plain', 'Baked potato (plain)'), side('Baked Potato with Butter', 'Baked potato (with butter)'), side('Baked Potato with Sour Cream', 'Baked potato (with sour cream)'),
                       side('Baked Potato Works', 'Baked potato (the works)'), side('Keg Fries with Ketchup', 'Fries (with ketchup)', ALL), side('Seasonal Vegetables', 'Seasonal vegetables', ALL), side('Garlic Mashed Potatoes', 'Garlic mashed potatoes'),
                       side('Twice Baked Potato', 'Twice baked potato'), side('Seasonal Vegetables - Beets & Green Beans', 'Beets & green beans'), side('Side Caesar Salad', 'Side Caesar salad', ALL),
                       side('Side Iceberg Wedge Salad with Blue Cheese', 'Side iceberg wedge salad (with blue cheese)'), side('Side Iceberg Wedge Salad with Dill Ranch', 'Side iceberg wedge salad (with dill ranch)'),
                       side('Side Mixed Greens Salad', 'Side mixed greens salad'), side('Side Roasted Vegetable Salad (Select Locations)', 'Side roasted vegetable salad')],
    'SHAREABLE SIDES': [MAC, side('Sautéed Mushrooms', 'Sautéed mushrooms')],
    'KEG CLASSICS': steaks('Prime Rib 10 oz', 'Filet Mignon 7 oz', 'Teryiaki Sirloin 8 oz', 'Sirloin 6 oz', 'Sirloin 8 oz', 'Baseball Top Sirloin 12 oz', 'New York Striploin 12 oz', 'Filet Mignon 10 oz'),
    'ADD TO YOUR MEAL': [add('Add Béarnaise Sauce to Any Steak', 'Béarnaise sauce'), add('Add Lobster Tail to Any Steak', 'Lobster tail'), add('Add Whiskey Peppercorn Sauce', 'Whiskey peppercorn sauce'), add('Add Seafood Oscar', 'Seafood Oscar'),
                         add('Grilled Jumbo Shrimp', SHRIMP), add('Add Snow Crab Cluster', 'Snow crab cluster')],
    'MAINS': [d('BBQ Pork Ribs', 'BBQ pork ribs', 'main'), d('Mushroom Truffle Chicken', 'Mushroom truffle chicken', 'main'), d('Blackened Chicken (excludes Seasonal Vegetables)', 'Blackened chicken (no seasonal vegetables)', 'main'),
              d('KEG Burger (excludes side)', BURGER, 'handheld'), d('Pistachio Crusted Salmon', 'Pistachio crusted salmon', 'main'), d('Honey Mustard Glazed Salmon', 'Honey mustard glazed salmon', 'main'),
              d('2 Lobster Tail Dinner with Mushroom Rice (excludes Seasonal Vegetables)', 'Lobster tail dinner (2 tails, with mushroom rice, no seasonal vegetables)', 'main'), PRIME_RIB_SANDWICH, *BOWLS],
    'CASUAL BITES': [WINGS, *[start(f'Loaded Nachos - {raw}', f'Loaded nachos ({raw.lower()})') for raw in ('Cheese', 'Chicken', 'Braised Beef')], PRIME_RIB_SANDWICH, d('Prime Rb Sliders', 'Prime rib sliders', 'handheld'),
                     d('KEG Burger', BURGER, 'handheld'), TARTARE, DIP, TACOS, d('KEG Steak Platter', 'Keg steak platter (to share)', 'steak')],
    'KIDS': [d('Mini KEG Burger', 'Mini Keg burger', 'kids'), d('Kids Chicken Strips', 'Kids chicken strips', 'kids'), d('Kids Cheesy Noodles', 'Kids cheesy noodles', 'kids'), d('Kids Sirloin 4 oz', 'Kids sirloin (4 oz)', 'kids'),
             ('Kids Plate', 'Kids plate', KSIDE, ['kids']), side('Kids Fries', 'Fries (with ketchup)', ALL), side('Kids Side - Sautéed Vegetables', 'Seasonal vegetables', ALL), side('Kids Side - Caesar Salad', 'Side Caesar salad', ALL),
             *[(raw, name, KSWEET, ['kids']) for raw, name in (('Kids Ice Cream - Vanilla with Chocolate Ripple', 'Kids ice cream (vanilla with chocolate ripple)'), ('Kids Ice Cream with Caramel Sauce', 'Kids ice cream (with caramel sauce)'),
               ('Ice Cream with Chocolate Topping', 'Kids ice cream (with chocolate topping)'), ('Burst of Berry Smoothie', 'Burst of Berry smoothie'), ('Just Peachy Smoothie', 'Just Peachy smoothie'))]],
    'DESSERT': [(raw, name, SWEET, ALL) for raw, name in (('Billy Miner Pie', 'Billy Miner pie'), ('Cheesecake - Plain', 'Cheesecake (plain)'), ('Cheesecake with Raspberry Topping', 'Cheesecake (with raspberry topping)'), ('Crème Brûlée', 'Crème brûlée'),
                ('KEG Dessert Platter', 'Dessert platter (to share)'), ('Seasonal Sorbet - Chocolate', 'Chocolate sorbet'))],
    'HAPPY HOUR': [d('Prime Rb Slider', 'Prime rib slider (happy hour)', 'handheld'), SCALLOPS, WINGS, TARTARE, d('KEG Burger', BURGER, 'handheld'), PRIME_RIB_SANDWICH, MAC, TACOS],
    'LUNCH (SELECT LOCATIONS ONLY)': [COCKTAIL, CALAMARI, TARTARE, start('Sizzling Shrimp', 'Sizzling shrimp'), SOUP, DIP, *SALADS('Iceber'), add('Add Grilled Seasoned Chicken Breast - 5 oz', CHICKEN), SIRLOIN4, add('Add Grilled Jumbo Shrimp - 5 pc', SHRIMP),
              d('Cobb Salad', 'Cobb salad', 'salad'), d('Baja Steak Salad', 'Baja steak salad', 'salad'), d('Santa Fe Chicken Salad', 'Santa Fe chicken salad', 'salad'),
              *steaks('Sirloin - 6 oz', 'Top Sirloin 8 oz', 'Teriyaki Sirloin 8 oz', 'Prime Rib 10 oz', 'New York Striploin 12 oz', 'Filet Mignon 7 oz'),
              d('KEG Burger', BURGER, 'handheld'), d('Open-Faced Steak Sandwich', 'Open-faced steak sandwich', 'handheld'), PRIME_RIB_SANDWICH, d('Fried Chicken Sandwich', 'Fried chicken sandwich', 'handheld'), d('KEG BLT Sandwich', 'BLT sandwich', 'handheld'),
              d('4 oz Steak Frites', 'Steak frites (4 oz)', 'steak'), d('6 oz Steak Frites', 'Steak frites (6 oz)', 'steak'), d('Fish & Chips', 'Fish & chips', 'main'), *BOWLS, BITES],
    'HOLIDAY FEATURES MENU 2026': [side('Add On Yorkshire Pudding', 'Yorkshire pudding (holiday 2026)'), d('Kansas City Striploin', 'Kansas City striploin (holiday 2026)', 'steak')],
}
# Printed with different calories in different places, everything else the same. If The Keg changes one, the note about them has to be checked.
DIFFER = {'Prime rib (10 oz)', 'Keg burger (no side)', 'Prime rib sandwich', 'Scallops & bacon', 'Keg steak platter (to share)', SHRIMP, 'Seasonal vegetables'}
NOTES = [
    'The Keg gives numbers for finished dishes, sides and things to add, not for what goes in a dish. So things can be added here, but not taken off.',
    'Steaks and prime rib are listed on their own, also the ones that come as a Keg Classic. Add your salad and side to count the whole plate.',
    'For most mains and sandwiches The Keg doesn’t say if a side is included. Where it says one isn’t, the name says so.',
    'The Keg prints some things more than once with different calories: 10 oz prime rib, the burger, the prime rib sandwich, scallops & bacon, the steak platter, grilled shrimp and seasonal vegetables. The app uses the printed number that fits the protein, carbs and fat best.',
    'Some items are only at some restaurants or only at lunch. Drinks aren’t on The Keg’s page, except two for kids.',
]
# Words for what is in a dish, so Never suggest can hide it: what The Keg lists as allergens, and the meat its name leaves out.
ALLERGENS = {'milk': 'milk', 'egg': 'egg', 'eggs': 'egg', 'fish': 'fish', 'anchovy': 'anchovy', 'crustaceans': 'seafood shellfish', 'molluscs': 'seafood shellfish', 'tree nuts': 'nut', 'wheat': 'wheat', 'barley': 'barley', 'rye': 'rye', 'oats': 'oats',
             'soy': 'soy', 'mustard': 'mustard', 'sesame': 'sesame', 'sesame seeds': 'sesame', 'sulphites': 'sulphites'}
MEAT = [(r'sirloin|filet|striploin|prime rib|rib steak|burger|steak', 'beef steak'), (r'cobb|wedge|the works|twice baked', 'bacon'), (r'cobb', 'chicken'), (r'onion soup', 'beef')]
HEAD = {'Serving Size': 11, 'Calories': 12, 'Fat': 13, 'Saturated Fat': 14, 'Trans Fatty Acid': 15, 'Carbohydrates': 16, 'Dietary Fibre': 17, 'Sugar': 18, 'Protein': 19, 'Cholesterol': 20, 'Sodium': 21, 'Potassium': 22, 'Calcium': 23, 'Iron': 24}
num = lambda x: int(float(x)) if float(x).is_integer() else float(x)
worked = lambda row: row[2] * 4 + row[3] * 4 + row[4] * 9

def read_keg(saved, fail):
    """[{'name', 'group', 'where', 'row': (grams, calories, protein, carbs, fat), 'inside'}], in the page's order."""
    page = json.load(open(saved, encoding='utf-8'))
    if page['read'] != READ: fail(f"The Keg's page was saved on {page['read']}, not {READ}; check what changed, then update the dates in keg_guide.py")
    rows = page['values']
    printed = [(r[1], r[9].strip()) for r in rows]
    expected = {(section, raw) for section, items in PAGE.items() for raw, *_ in items}
    if set(printed) != expected or len(printed) != sum(map(len, PAGE.values())): fail(f"The Keg's items changed: {sorted(set(printed) ^ expected)[:8]}")
    # The page puts each number under its own label. Read it again from there, so a moved column can't slip through.
    lines = [l.strip() for l in page['text'].split('\n') if l.strip()]
    starts = [i for i, l in enumerate(lines) if l == 'Serving Size']
    shown = []
    for i in starts:
        name = lines[i - 2] if lines[i - 1].startswith('ALLERGENS') else lines[i - 1]
        labels, values = lines[i:i + 28:2], lines[i + 1:i + 29:2]
        if set(labels) != set(HEAD): fail(f"The Keg's page shows {name} differently: {labels}")
        shown.append((name, *[re.sub(r' (g|mg|cals)$', '', dict(zip(labels, values))[h]) for h in HEAD]))
    if sorted(shown) != sorted((r[9].strip(), *[r[c].strip() for c in HEAD.values()]) for r in rows): fail("the two readings of The Keg's page disagree")
    items, seen = {}, {}
    for r in rows:
        nth = seen.setdefault(r[1], {}); nth[r[9].strip()] = 1
        _, name, group, where = next(x for x in PAGE[r[1]] if x[0] == r[9].strip())
        if any(not re.fullmatch(r'\d+(\.\d+)?', r[c].strip()) for c in (11, 12, 13, 16, 19)): fail(f'a number of {name} could not be read: {r[11:20]}')
        row, rest = tuple(num(r[c]) for c in (11, 12, 19, 16, 13)), tuple(r[c].strip() for h, c in HEAD.items() if h not in ('Calories', 'Sugar', 'Calcium'))  # sugar and calcium, which the app doesn't use, are off by a little here and there
        listed = re.sub(r'^Contains:?\s*', '', r[25].strip()) if len(r) > 25 else ''
        found = [w.strip(' .\\').lower() for w in listed.split(',') if w.strip(' .\\')]
        if set(found) - set(ALLERGENS): fail(f'{name}: new allergen {set(found) - set(ALLERGENS)}')
        inside = ' '.join(dict.fromkeys([*(ALLERGENS[w] for w in found), *(words for is_, words in MEAT if re.search(is_, name, re.I))]))
        it = items.setdefault(name, {'name': name, 'group': group, 'where': where, 'rows': [], 'rest': rest, 'inside': inside, 'listed': bool(found)})
        if (it['group'], it['where'], it['rest'], it['inside']) != (group, where, rest, inside): fail(f'{name} is printed twice, and more than its calories differ')
        it['rows'].append(row)
    differ = {n for n, it in items.items() if len(set(it['rows'])) > 1}
    if differ != DIFFER: fail(f'other items are now printed with different calories: {sorted(differ ^ DIFFER)}')
    for it in items.values(): it['row'] = min(it['rows'], key=lambda row: abs(row[1] - worked(row)))
    return list(items.values())

def finished(saved, fail):
    """For data/menus.json: (name, group, portions, per, values)."""
    kind = {k: label for k, label, _ in SECTIONS}
    for it in read_keg(saved, fail):
        yield it['name'], kind[it['where'][0]] if it['group'] == DISH else it['group'], [['1 order', 1]], '1 order', it['row']

def builder(saved, fail, part):
    parts = []
    for it in read_keg(saved, fail):
        p = part(it['name'], it['group'], {k: (1, it['row'][1:]) for k in it['where']})
        for v in p[2].values():  # whole dishes are checked as strictly as the finished items in build_menus.py
            gap, most = abs(it['row'][1] - worked(it['row'])), max(it['row'][1], worked(it['row']))
            if gap > 100 and gap > 0.2 * most: v[5] = 1
        parts.append([*p, it['inside'], int(it['listed'])])
    order = [g for g, _ in GROUPS]
    parts.sort(key=lambda p: order.index(p[1]))
    return {'id': 'keg', 'name': 'The Keg', 'title': 'Build Your Keg Meal', 'what': 'Steaks, prime rib, seafood, burgers, salads and sides', 'source': SOURCE, 'sizes': SECTIONS, 'first': 'steak', 'groups': GROUPS, 'main': DISH, 'dishes': True,
            'notes': NOTES, 'parts': parts}
