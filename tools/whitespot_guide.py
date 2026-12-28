"""Reads White Spot's nutrition guide, for build_menus.py (finished items to search for) and build_restaurants.py (the builder).

  craft-assets.whitespot.ca/documents/WS-Nutrition-Guide-Mar-2026-v3.pdf  (printed inside: effective as of April 2026)

White Spot publishes finished dishes and the things you can add, not what goes in a dish. So an order is a dish plus what is added to it.
Numbers are copied exactly as published. Anything unexpected stops the script; nothing is guessed. Needs pdftotext (poppler).
"""
import html, re, subprocess

SOURCE = 'White Spot nutrition guide, April 2026'
SECTIONS = [['breakfast', 'Breakfast', 'breakfast'], ['burger', 'Burgers', 'burger'], ['sandwich', 'Sandwiches', 'sandwich'], ['salad', 'Salads', 'salad'],
            ['pasta', 'Pasta and bowls', 'pasta or bowl'], ['classic', 'Spot Classics', 'dinner'], ['starter', 'Just starters and sides', 'starters and sides'], ['pirate', 'Pirate Pak', 'Pirate Pak']]
DISH = 'Dish'
GROUPS = [[DISH, 'most'], ['Starters', False], ['Sides', False], ['Breakfast sides', False], ['Pirate Pak sides', False], ['Chicken, fish and prawns', False], ['Toppings', False], ['Sauces and dips', False], ['Desserts', False], ['Drinks', False]]
GROWN = [k for k, _, _ in SECTIONS if k != 'pirate']
ALL = [*GROWN, 'pirate']

# Every row of the guide, in its order: (name printed, words printed beside it, name in the app, group, where it can be picked). None: left out, for the reason given in NOTES or beside it.
d = lambda raw, beside, name, where: (raw, beside, name, DISH, [where])
s = lambda raw, beside, name, group, where=GROWN: (raw, beside, name, group, where)
again = lambda raw, beside, name, group: (raw, beside, name, group, 'again')  # printed again: must be the same as the first time
PAGES = [
    [d('5 GRAIN OATMEAL', 'Mixed Fruit', '5 grain oatmeal (with mixed fruit)', 'breakfast'), d('BIG DENVER OMELETTE', 'Only', 'Big Denver omelette', 'breakfast'), d('BRAISED BEEF BENNY', 'Only', 'Braised beef benny', 'breakfast'),
     d('CHARRED TOMATO & SPINACH BENEDICT', 'Only', 'Charred tomato & spinach benedict', 'breakfast'), d('CHEESESTEAK HASH', 'No Toast', 'Cheesesteak hash (no toast)', 'breakfast'), d('CLASSIC BENEDICT', 'Only', 'Classic benedict', 'breakfast'),
     d('NAT’S HEARTY BREAKFAST', 'With Toast', 'Nat’s hearty breakfast (with toast, no potatoes or meat)', 'breakfast'),
     ('Choice of protein', 'Bacon', None, 'swapped', 'Back bacon (3 slices)'), ('Choice of protein', 'Back Bacon', None, 'swapped', 'Bacon (4 slices)'), again('Choice of protein', 'Sausage', 'Sausage (3 links)', 'Breakfast sides'),
     d('NAT’S PANCAKES', 'Strawberry Topping & Whipped Cream', 'Nat’s pancakes (with strawberry topping & whipped cream)', 'breakfast'), d('NAT’S WAFFLE', 'Strawberry Topping & Whipped Cream', 'Nat’s waffle (with strawberry topping & whipped cream)', 'breakfast'),
     d('PRAWN & AVOCADO BOWL', 'Only', 'Prawn & avocado bowl', 'breakfast'), d('THE BC SUNNY START', 'Only', 'BC Sunny Start', 'breakfast'), d('THE BC SUNNY START', 'Without Sauce', 'BC Sunny Start (no sauce)', 'breakfast'),
     d('TURKEY & AVOCADO BREAKFAST WRAP', 'Pico de Gallo', 'Turkey & avocado breakfast wrap (with pico de gallo)', 'breakfast'),
     *[s(raw, beside, name, 'Breakfast sides') for raw, beside, name in (
         ('BACK BACON', '3 Slices', 'Back bacon (3 slices)'), ('BACON', '4 Slices', 'Bacon (4 slices)'), ('SAUSAGE', '3 Links', 'Sausage (3 links)'), ('SIDE OF SMASHBROWN POTATOES', '', 'Smashbrown potatoes'), ('SHREDDED HASHBROWNS', '', 'Shredded hashbrowns'),
         ('SIDE OF FRUIT', '', 'Fruit'), ('SIDE OF SCRAMBLED EGGS', '', 'Scrambled eggs'))],
     ('SUBSTITUTE EGG WHITES', '', None, 'left out', None),
     *[s(raw, beside, name, 'Breakfast sides') for raw, beside, name in (
         ('ENGLISH MUFFIN', 'Buttered', 'English muffin (buttered)'), ('WHITE TOAST', '2 slices, Buttered', 'White toast (2 slices, buttered)'), ('SOURDOUGH TOAST', '2 slices, Buttered', 'Sourdough toast (2 slices, buttered)'),
         ('MULTIGRAIN TOAST', '2 slices, Buttered', 'Multigrain toast (2 slices, buttered)'))]],
    [*[s(raw, beside, name, 'Starters') for raw, beside, name in (
         ('CHEESY BACON PEROGIES', '', 'Cheesy bacon perogies'), ('CHICKEN WINGS', 'No Sauce', 'Chicken wings (no sauce)'), ('CLAM CHOWDER', 'Bowl (10 fl oz)', 'Clam chowder (bowl)'))],
     s('CLAM CHOWDER', '1 Pack of Crackers', 'Crackers (1 pack)', 'Sides'),
     *[s(raw, beside, name, 'Starters') for raw, beside, name in (
         ('COCONUT PRAWNS', 'Pineapple Sambal', 'Coconut prawns (with pineapple sambal)'), ('CRISPY TOFU', '', 'Crispy tofu'), ('DIPPIN’ CHICKEN', 'No Sauce', 'Dippin’ chicken (no sauce)'))],
     s('DIPPIN’ CHICKEN', 'Add Half Caesar', 'Half Caesar salad', 'Sides'),
     *[s(raw, beside, name, 'Starters') for raw, beside, name in (
         ('MINI YORKIES', '', 'Mini Yorkies'), ('ONION RINGS', 'No Sauce', 'Onion rings (no sauce)'), ('SOUTHWEST CHICKEN QUESADILLA', 'Only', 'Southwest chicken quesadilla'))],
     s('SOUTHWEST CHICKEN QUESADILLA', 'Sour Cream', 'Sour cream', 'Sauces and dips'), s('SOUTHWEST CHICKEN QUESADILLA', 'Pico de Gallo', 'Pico de gallo', 'Sauces and dips'),
     s('SWEET POTATO FRIES', 'No Sauce', 'Sweet potato fries', 'Sides'), s('THE SPOT’S POUTINE', '', 'Spot’s poutine', 'Starters'), s('THE SPOT’S ZOO STICKS', 'No Sauce', 'Spot’s zoo sticks (no sauce)', 'Starters'), s('VEGGIE BEEF', 'Bowl (10 fl oz)', 'Veggie beef soup (bowl)', 'Starters'),
     again('VEGGIE BEEF', '1 Pack of Crackers', 'Crackers (1 pack)', 'Sides'),
     *[s('SAUCES & DIPS', raw, name, 'Sauces and dips', ALL) for raw, name in (('Honey Mustard', 'Honey mustard'), ('Plum Sauce', 'Plum sauce'), ('BBQ Sauce', 'BBQ sauce'), ('Chipotle Mayo', 'Chipotle mayo'), ('Zoo Dip', 'Zoo dip'), ('Frank’s Red Hot', 'Frank’s RedHot'))],
     d('CHICKEN CAESAR WRAP', 'Only', 'Chicken Caesar wrap', 'sandwich'), d('NAT’S LOADED BEEF DIP', 'Only', 'Nat’s loaded beef dip', 'sandwich'), d('NAT’S ORIGINAL BEEF DIP', 'Only', 'Nat’s original beef dip', 'sandwich'),
     d('THE WHITE SPOT CLUB', 'Only', 'White Spot club', 'sandwich'), d('THE WHITE SPOT CLUB', 'Without Sauce', 'White Spot club (no sauce)', 'sandwich'),
     d('TOASTED SHRIMP SANDWICH', 'Only', 'Toasted shrimp sandwich', 'sandwich'), d('TOASTED SHRIMP SANDWICH', 'Without Sauce', 'Toasted shrimp sandwich (no sauce)', 'sandwich'),
     again('ADD HALF CAESAR', '', 'Half Caesar salad', 'Sides'), s('ADD HALF SPOT SALAD', '', 'Half Spot salad', 'Sides'), s('ADD PLATTER (FRIES & COLESLAW)', '', 'Platter (fries & coleslaw)', 'Sides', ['sandwich'])],
    [d('AVOCADO IMPOSSIBLE ™ BURGER', 'Only', 'Avocado Impossible burger', 'burger'), d('AVOCADO IMPOSSIBLE ™ BURGER', 'Vegan - GF Bun', 'Avocado Impossible burger (vegan, gluten friendly bun, no ranch)', 'burger'),
     *[d(raw, 'Only', name, 'burger') for raw, name in (
         ('BACON CHEDDAR BIGGER BURGER', 'Bacon cheddar bigger burger'), ('BC CHICKEN BURGER', 'BC chicken burger'), ('BRIE & MUSHROOM VEGGIE BURGER', 'Brie & mushroom veggie burger'), ('CRISPY FISH BURGER', 'Crispy fish burger'), ('DOUBLE DOUBLE', 'Double Double burger'),
         ('PACIFIC NORTHWEST STEELHEAD BURGER', 'Pacific Northwest steelhead burger'), ('MONTY MUSHROOM BIGGER BURGER', 'Monty mushroom bigger burger'), ('TEX MEX CHICKEN BURGER', 'Tex Mex chicken burger'), ('THE LEGENDARY BURGER', 'Legendary burger'))],
     s('ADD CLASSIC PLATE', '', 'Classic plate', 'Sides'), s('ADD COLESLAW', '1 Scoop', 'Coleslaw (1 scoop)', 'Sides'), s('ADD FRIES', '', 'Fries', 'Sides'), again('ADD HALF CAESAR', '', 'Half Caesar salad', 'Sides'), again('ADD HALF SPOT SALAD', '', 'Half Spot salad', 'Sides'),
     s('ADD SIDE OF MASHED POTATOES', '', 'Mashed potatoes', 'Sides'), again('ADD SWEET POTATO FRIES', '', 'Sweet potato fries', 'Sides'),
     *[s('ADD TOPPINGS', raw, name, 'Toppings') for raw, name in (('Cheese – 1 Slice', 'Cheese (1 slice)'), ('Bacon – 2 Slices', 'Bacon (2 slices)'), ('Mushrooms, Sautéed', 'Sautéed mushrooms'), ('Gravy', 'Gravy'))],
     ('GLUTEN FRIENDLY BUN', '', None, 'left out', None),
     s('SAUCES & DIPS', 'Triple O Sauce', 'Triple O sauce', 'Sauces and dips', ALL), again('SAUCES & DIPS', 'Honey Mustard', 'Honey mustard', 'Sauces and dips'), again('SAUCES & DIPS', 'Chipotle Mayo', 'Chipotle mayo', 'Sauces and dips')],
    [*[d(raw, beside, name, 'pirate') for raw, beside, name in (
         ('PIRATE CHICKEN TENDERS', '', 'Pirate chicken tenders'), ('PIRATE FISH', '', 'Pirate fish'), ('PIRATE GRILLED CHEESE', '', 'Pirate grilled cheese'), ('PIRATE HOOK BACON', 'With Fruit & Toast', 'Pirate Hook with bacon (with fruit & toast)'),
         ('PIRATE HOOK SAUSAGE', 'With Fruit & Toast', 'Pirate Hook with sausage (with fruit & toast)'), ('PIRATE HAMBURGER', '', 'Pirate hamburger'), ('PIRATE MAC & CHEESE', '', 'Pirate mac & cheese'), ('PIRATE SPAGHETTI & MEAT SAUCE', 'No Bread', 'Pirate spaghetti & meat sauce (no bread)'))],
     *[s('ADD ' + raw, beside, name, 'Pirate Pak sides', ['pirate']) for raw, beside, name in (
         ('APPLE SLICES', '3 oz', 'Apple slices (3 oz)'), ('CHOCOLATE GOLD COIN', '', 'Chocolate gold coin'), ('FRENCH FRIES', '3 oz', 'Pirate fries (3 oz)'), ('GRAPES', '3 oz', 'Grapes (3 oz)'), ('PIRATE CAESAR SALAD', '', 'Pirate Caesar salad'),
         ('PIRATE TOSSED SALAD', '', 'Pirate tossed salad'), ('STEAMED BROCCOLI', '3 oz', 'Steamed broccoli (3 oz)'), ('STEAMED CARROTS', '3 oz', 'Steamed carrots (3 oz)'), ('SWEET POTATO FRIES', '3 oz', 'Pirate sweet potato fries (3 oz)'), ('VEGGIES & DIP', 'With Zoo Dip', 'Veggies & dip (with Zoo dip)'))]],
    [d('CAESAR SALAD', 'No Bread', 'Caesar salad (no bread)', 'salad'), d('SOUTHWEST CHICKEN SALAD', '', 'Southwest chicken salad', 'salad'), d('THAI CHICKEN SALAD', '', 'Thai chicken salad', 'salad'), d('THE SPOT’S SALAD', 'No Bread', 'Spot’s salad (no bread)', 'salad'),
     *[s('ADD ' + raw, '', name, 'Chicken, fish and prawns') for raw, name in (('CHARGRILLED CHICKEN', 'Chargrilled chicken'), ('BAKED STEELHEAD', 'Baked steelhead'), ('GARLIC PRAWNS', 'Garlic prawns'))],
     d('CHARRED TOMATO & GARLIC PRAWN SPAGHETTI', 'No Bread', 'Charred tomato & garlic prawn spaghetti (no bread)', 'pasta'), d('SPINACH & MUSHROOM FETTUCCINE ALFREDO', 'No Bread', 'Spinach & mushroom fettuccine alfredo (no bread)', 'pasta'),
     d('PRAWN PANANG CURRY', '', 'Prawn Panang curry', 'pasta'), d('SPAGHETTI BOLOGNESE', 'No Bread', 'Spaghetti Bolognese (no bread)', 'pasta'), d('TERIYAKI CHICKEN RICE BOWL', '', 'Teriyaki chicken rice bowl', 'pasta'),
     s('SIDE OF GARLIC BREAD', 'With Garlic Butter', 'Garlic bread (with garlic butter)', 'Sides'),
     *[again('ADD ' + raw, '', name, 'Chicken, fish and prawns') for raw, name in (('CHARGRILLED CHICKEN', 'Chargrilled chicken'), ('BAKED STEELHEAD', 'Baked steelhead'), ('GARLIC PRAWNS', 'Garlic prawns'))]],
    [d('BABY BACK RIBS', 'Full Rack', 'Baby back ribs (full rack)', 'classic'), d('BABY BACK RIBS', 'Half Rack', 'Baby back ribs (half rack)', 'classic'), d('CAJUN CHICKEN DINNER', '', 'Cajun chicken dinner', 'classic'), d('CAJUN CHICKEN & RIBS', '', 'Cajun chicken & ribs', 'classic'),
     d('CHICKEN, BROCCOLI & CHEESE', 'With Rice', 'Chicken, broccoli & cheese (with rice)', 'classic'), d('FISH & CHIPS', 'Fries & Coleslaw', 'Fish & chips (with fries & coleslaw)', 'classic'), s('FISH & CHIPS', 'Side Tartar', 'Tartar sauce', 'Sauces and dips'),
     d('OVEN ROASTED SALMON', '', 'Oven roasted salmon', 'classic'), d('SIRLOIN STEAK DINNER', '', 'Sirloin steak dinner', 'classic'), d('TRADITIONAL TURKEY DINNER', '', 'Traditional turkey dinner', 'classic'),
     s('ADD PLATTER (FRIES & COLESLAW)', '', 'Platter (fries & coleslaw)', 'Sides', ['classic']), s('ADD GARLIC MUSHROOMS', '', 'Garlic mushrooms', 'Sides'), again('ADD GARLIC PRAWNS', '', 'Garlic prawns', 'Chicken, fish and prawns'),
     s('APPLE PIE', 'With Ice Cream', 'Apple pie (with ice cream)', 'Desserts'), s('PEANUT BUTTER FUDGE CHEESECAKE', '', 'Peanut butter fudge cheesecake', 'Desserts'), s('PUMPKIN PIE', '', 'Pumpkin pie', 'Desserts'),
     s('WHITE SPOT BERRY CHEESECAKE', 'With Strawberry Topping & Whipped Cream', 'Berry cheesecake (with strawberry topping & whipped cream)', 'Desserts'),
     s('COCA-COLA, COKE, SODA', '12 fl oz', 'Coca-Cola (12 fl oz)', 'Drinks', ALL), s('NAT’S BEST SHAKES IN TOWN', 'Small', 'Milkshake (small)', 'Drinks', ALL), s('NAT’S BEST SHAKES IN TOWN', 'Large', 'Milkshake (large)', 'Drinks', ALL)],
]
NOTES = [
    'White Spot gives numbers for finished dishes and for what you can add, not for what goes in a dish. So things can be added here, but not taken off.',
    'The gluten friendly bun and the egg whites are left out. They take the place of something in the dish, and White Spot gives no number for what comes out.',
    'White Spot’s guide lists bacon and back bacon twice, with the names swapped the second time. The app uses the names in its list of sides.',
    'The platter of fries and coleslaw has two numbers in the guide: 444 calories with sandwiches and 418 with Spot Classics. Each is used where the guide lists it.',
]
HEADINGS = ['Serving', 'Calories', 'Total', 'Saturated', 'Trans', 'Cholesterol', 'Sodium', 'Carbohydrate', 'Dietary', 'Sugars', 'Protein', 'A', 'C', 'Calcium', 'Iron']
NUMBER = re.compile(r'(?:\d+)?(?:\.\d+)?')
num = lambda x: int(float(x)) if float(x).is_integer() else float(x)

def read_whitespot(pdf, fail):
    """[{'name', 'group', 'where': {section: (grams, calories, protein, carbs, fat)}}], in the guide's order."""
    run = lambda *args: subprocess.run(['pdftotext', *args, pdf, '-'], capture_output=True, text=True, check=True).stdout
    text = run('-layout')
    if text.count('effective as of April 2026') != len(PAGES): fail('this is not the April 2026 White Spot guide; read the new one, then update the date here')
    second = sorted(tuple(m.group(1).split()) for l in text.splitlines() for m in [re.search(r'((?:(?:\d*\.)?\d+\s+){14}(?:\d*\.)?\d+)$', l.strip())] if m)
    first, items = [], {}
    for page, (part, expected) in enumerate(zip(run('-bbox').split('<page ')[1:], PAGES), 1):
        words = []
        for m in re.finditer(r'<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">(.*?)</word>', part):
            x0, y0, x1, y1 = map(float, m.groups()[:4]); words.append(((x0 + x1) / 2, (y0 + y1) / 2, html.unescape(m.group(5)), y1 - y0 > (x1 - x0) * 1.2))
        # The headings stand on their side; in the first table on each page they give the place of each column.
        heads = {}
        for x, y, t, up in words:
            t = t.lstrip('*')
            if x > 240 and t in HEADINGS and (up or len(t) < 6) and t not in heads: heads[t] = x
        places = [heads.get(h) for h in HEADINGS]
        if None in places or places != sorted(places): fail(f'the White Spot columns moved on page {page}: {heads}')
        foot = [y for _, y, t, _ in words if t == 'cooked']  # the small print about the ribs has numbers in it
        cells = [(min(range(15), key=lambda i: abs(places[i] - x)), y, t) for x, y, t, _ in words if x > places[0] - 12 and t and NUMBER.fullmatch(t) and y < 735 and not any(abs(y - f) < 4 for f in foot)]
        rows = [(y, t) for col, y, t in sorted(cells, key=lambda c: c[1]) if col == 1]
        grid = [[None] * 15 for _ in rows]
        for col, y, t in cells:
            gap, at = min((abs(y - ry), i) for i, (ry, _) in enumerate(rows))
            if gap > 5 or grid[at][col] is not None: fail(f'page {page}: {t} belongs to no clear row')
            grid[at][col] = t
        if any(None in g for g in grid): fail(f'page {page}: a White Spot row is missing a number: {[g for g in grid if None in g][:2]}')
        if len(rows) != len(expected): fail(f'page {page} of the White Spot guide has {len(rows)} rows, not {len(expected)}')
        edge = 169  # the names are left of this, what is beside them right of it
        for i, ((y, _), g, (raw, beside, name, group, where)) in enumerate(zip(rows, grid, expected)):
            sharing = [ry for (ry, _), e in zip(rows, expected) if e[0] == raw and abs(ry - y) < 45]
            middle = (min(sharing) + max(sharing)) / 2  # a name stands in the middle of its rows
            near = lambda left, right, at, gap: {t for x, wy, t, _ in words if left < x < right and abs(wy - at) < gap}
            if not set(raw.split()) <= near(0, places[0] - 14, middle, 14): fail(f'page {page}: {raw} is not where it was')
            if not set(beside.split()) <= near(edge, places[0] - 14, y, 14 if len(sharing) == 1 else 5): fail(f'page {page}: {raw}: “{beside}” is not where it was')
            first.append(tuple(g))
            row = tuple(num(g[c]) for c in (0, 1, 10, 7, 2))
            if group == 'left out': continue
            if group == 'swapped': items.setdefault(('Breakfast sides', where), {'swapped': row}); continue
            it = items.setdefault((group, name), {})
            it.setdefault('name', name); it.setdefault('group', group); it.setdefault('where', {})
            if where == 'again':
                before = next(iter(it['where'].values()), None)
                if before and before != row: fail(f'{name} now has two different numbers: {before} and {row}')
                it['again'] = row
                continue
            if any(k in it['where'] for k in where): fail(f'{name} is listed twice')
            it['where'].update(dict.fromkeys(where, row))
    # The two bacons are printed twice, once under each other's names. If White Spot mends that, the note about it has to go.
    for it in items.values():
        rows = set(it['where'].values())
        if it.get('again', it.get('swapped')) not in (None, *rows): fail(f"{it['name']}: the guide's two numbers no longer match")
    split = sorted(set(first) - set(second))  # one row is printed at two heights, so plain text can't read it
    if len(split) != 1 or sorted([*second, *split]) != sorted(first): fail(f'the two readings of the White Spot guide disagree: {split[:4]}')
    return list(items.values())

def finished(pdf, fail):
    """For data/menus.json: (name, group, portions, per, values)."""
    kind = dict((k, label) for k, label, _ in SECTIONS)
    for it in read_whitespot(pdf, fail):
        for section, row in ({next(iter(it['where'])): next(iter(it['where'].values()))} if len(set(it['where'].values())) == 1 else it['where']).items():
            name = it['name'] if len(set(it['where'].values())) == 1 else it['name'][:-1] + f', with {kind[section]})'
            yield name, kind[section] if it['group'] == DISH else it['group'], [['1 order', 1]], '1 order', row

def builder(pdf, fail, part):
    rows = read_whitespot(pdf, fail)
    parts = [part(it['name'], it['group'], {k: (1, row[1:]) for k, row in it['where'].items()}) for it in rows]
    for p in parts:  # whole dishes are checked as strictly as the finished items in build_menus.py
        for v in p[2].values():
            _, cal, protein, carbs, fat = v[:5]
            worked = protein * 4 + carbs * 4 + fat * 9
            if abs(cal - worked) > 100 and abs(cal - worked) > 0.2 * max(cal, worked): v[5] = 1
    order = [g for g, _ in GROUPS]
    parts.sort(key=lambda p: order.index(p[1]))
    return {'id': 'whitespot', 'name': 'White Spot', 'what': 'Burgers, breakfast, sandwiches, salads, pasta and dinners', 'source': SOURCE, 'sizes': SECTIONS, 'first': 'burger', 'groups': GROUPS, 'main': DISH, 'dishes': True, 'notes': NOTES, 'parts': parts}
