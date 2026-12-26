"""Menu items to start an order from, for build_restaurants.py. Only what the restaurants themselves say goes in each one:
  Domino's    the ingredient lists on pages 25 and 28 of its nutrition guide, with the finished numbers from data/menus.json
  Pita Pit    pitapit.ca/menu/created-4-you, with the finished numbers from its nutrition guide where it has them
  Chipotle    chipotle.ca/high-protein-meals
barBURRITO publishes no ingredient lists. Subway's items are in data/foods.json, made by build_foods.py.

A template: [name, kind, size it opens on, [ingredient key or [key, how much]], {size: [calories, protein, carbs, fat] for one slice or one order},
[things in it that the restaurant gives no number for], {size: name of the same item in data/menus.json}]
"""
import html, json, re, subprocess
from html.parser import HTMLParser

def words_on(page):
    out, skip = [], 0
    class Text(HTMLParser):
        def handle_starttag(self, tag, attrs):
            nonlocal skip; skip += tag in ('script', 'style')
        def handle_endtag(self, tag):
            nonlocal skip; skip -= tag in ('script', 'style')
        def handle_data(self, data):
            if not skip and data.strip(): out.append(' '.join(data.split()))
    Text().feed(open(page, encoding='utf-8').read())
    return out

def keys_of(shop): return {p[0]: p[1] + '|' + p[0] for p in shop['parts']}

def outside(text):
    """The text with everything in square brackets taken out: 'Bacon [Pork, Water], Onions' is 'Bacon , Onions'."""
    depth, out = 0, ''
    for c in text:
        if c == '[': depth += 1
        elif c == ']': depth -= 1
        elif not depth: out += c
    return out if depth == 0 else None

# ---- Domino's ----
SAYS = {
    'Pizza Cheese': 'Regular cheese', 'Pizza Sauce': 'Pizza sauce', 'BBQ Sauce': 'BBQ sauce', 'Alfredo Sauce': 'Alfredo sauce', 'Buttermilk Ranch Sauce': 'Ranch', 'Donair Sauce': 'Donair sauce', 'Hearty Marinara Sauce': 'Marinara sauce',
    'Grilled Chicken': 'Chicken', 'Ham': 'Ham', 'Bacon': 'Bacon', 'Pepperoni': 'Pepperoni', 'Italian Sausage': 'Sausage', 'Beef': 'Beef crumble', 'Philly Steak': 'Philly steak', 'Donair Meat': 'Donair meat',
    'Cheddar Cheese': 'Cheddar', 'Shredded Provolone': 'Provolone', 'Provolone Cheese': 'Provolone', 'White Processed Cheddar Cheese': 'White processed cheddar', 'Feta Cheese': 'Feta', 'Parmesan & Asiago Cheese': 'Parmesan-asiago',
    'Onions': 'Onions', 'Onion': 'Onions', 'Green Peppers': 'Green peppers', 'Tomatoes': 'Tomatoes', 'Fresh Tomatoes': 'Tomatoes', 'Mushrooms': 'Mushrooms', 'Black Olives': 'Black olives', 'Pineapple': 'Pineapple', 'Spinach': 'Spinach',
    'Roasted Red Peppers': 'Roasted red pepper', 'Jalapeño Peppers': 'Jalapeño peppers', 'Penne Pasta': None,  # the pasta itself always comes with it
}
NO_NUMBER = {'Hot Sauce': 'Hot sauce', 'Garlic & Herb Shake-On': 'Garlic and herb shake', 'Oregano Blend': 'Oregano blend'}
# As the guide heads each list, in order: (its name there, the name in data/menus.json)
PIZZAS = [('BBQ Chicken Bacon', 'BBQ chicken bacon'), ('Brooklyn', 'Brooklyn pepperoni'), ('Buffalo Chicken', 'Buffalo chicken'), ('Canadian', 'Canadian'), ('Chicken Bacon Alfredo', 'Chicken bacon alfredo'),
    ('Chicken Bacon Ranch', 'Chicken bacon ranch'), ('Deluxe', 'Deluxe'), ('ExtravaganZZa', 'ExtravaganZZa'), ('Hawaiian', 'Hawaiian'), ('MeatZZa', 'MeatZZa'), ('Pacific Veggie', 'Pacific veggie'), ('Pepperoni', 'Pepperoni feast'),
    ('Philly Cheese Steak', 'Philly cheese steak'), ('Six Cheese', 'Six cheese'), ('Spicy Chicken Bacon Ranch', 'Spicy chicken bacon ranch'), ('Spinach & Feta', 'Spinach & feta'), ('Veggie', 'Veggie'), ('Donair', 'Donair')]
PASTAS = [('Chicken Alfredo', 'Chicken alfredo pasta'), ('Chicken Carbonara', 'Chicken carbonara pasta'), ('Italian Sausage Marinara', 'Italian sausage marinara pasta'), ('Primavera', 'Pasta primavera'),
    ('Oven-Baked Creamy 5-Cheese Penne', 'Creamy 5-cheese penne (oven-baked)'), ('Oven-Baked Hot Buffalo 5-Cheese Penne', 'Hot buffalo 5-cheese penne (oven-baked)')]
CRUSTS = {'New York style': 'newyork', 'stuffed crust': 'stuffed', 'hand tossed': 'hand', 'gluten free': 'glutenfree', 'thin crust': 'thin', 'pan': 'pan'}

def dominos(pdf, menus_json, shop, fail):
    def lists(page, name_right, left, right):
        """The names down the side of a page, and the English ingredient lists beside them, both from top to bottom."""
        box = subprocess.run(['pdftotext', '-bbox-layout', '-f', str(page), '-l', str(page), pdf, '-'], capture_output=True, text=True, check=True).stdout
        names, body = [], []
        for y, line in re.findall(r'<line xMin="[\d.]+" yMin="([\d.]+)"[^>]*>(.*?)</line>', box, re.S):
            words = [(float(x), html.unescape(w)) for x, w in re.findall(r'<word xMin="([\d.]+)"[^>]*>(.*?)</word>', line)]
            if words[0][0] < name_right: names.append((float(y), ' '.join(w for x, w in words if x < left)))
            body.append((float(y), ' '.join(w for x, w in words if left <= x < right)))
        text = outside(' '.join(t for _, t in sorted(b for b in body if b[1]))) or fail(f'page {page}: brackets do not match')
        # Each list ends with its allergens: "Contains: Milk, Wheat, May contain Gluten".
        text = re.sub(r'Contains:(\s*(May contain )?(Milk|Soy|Wheat|Mustard|Egg|Sulphites|Gluten)\b,?)+', '|', text.split('EN Ingredients', 1)[1])
        return [n for _, n in sorted(names)], [[i.strip() for i in t.split(',')] for t in text.split('|')[:-1]]

    foods = {f[0]: f for m in json.load(open(menus_json, encoding='utf-8')) if m['id'] == 'dominos' for f in m['foods']}
    keys, sizes, out = keys_of(shop), {s[0]: s for s in shop['sizes']}, []
    def add(name, kind, said, by_size):
        parts, also = [], []
        for s in said:
            if s in NO_NUMBER: also.append(NO_NUMBER[s])
            elif s not in SAYS: fail(f'{name}: new ingredient {s!r}')
            elif SAYS[s] and kind == 'Pasta' and SAYS[s] in ('Regular cheese', 'Cheddar'): also.append('Pizza cheese' if s == 'Pizza Cheese' else 'Cheddar')  # no numbers for these on pasta
            elif SAYS[s]: parts.append(keys[SAYS[s]])
        numbers = {}
        for size, food in by_size.items():
            f = foods[food]
            slices = sizes[size][5] / f[2][-1][1]  # how many slices the published numbers are for
            if not f[10]: numbers[size] = [round(n / slices, 4) for n in f[5:9]]  # a number that looks wrong is not built on
        numbers = {k: [int(n) if n == int(n) else n for n in v] for k, v in numbers.items()}
        out.append([name, kind, next(iter(numbers)), parts, numbers, also, by_size])

    names, said = lists(28, 60, 100, 199)
    heads = [n for n in names if n.endswith(' Feast Pizza')]
    if heads != [f'{n} Feast Pizza' for n, _ in PIZZAS] or len(said) != len(PIZZAS): fail(f'page 28: the pizzas changed: {heads}, {len(said)} lists')
    for (_, name), items in zip(PIZZAS, said):
        by_size = {}
        for food in foods:
            m = re.fullmatch(re.escape(name) + r' pizza \((small|medium|large|extra large), (.*)\)', food)
            if m: by_size[{'extra large': 'xl'}.get(m[1], m[1]) + CRUSTS[m[2]]] = food
        if not by_size: fail(f'no finished numbers for {name}')
        add(f'{name} pizza', 'Pizza', items, by_size)
    if len([f for f in foods.values() if f[1] == 'Pizza']) != sum(len(t[6]) for t in out): fail('a finished pizza has no ingredient list')

    names, said = lists(25, 70, 150, 330)
    if list(dict.fromkeys(n for n in names if n in dict(PASTAS))) != list(dict(PASTAS)) or len(said) != len(PASTAS): fail(f'page 25: the pastas changed: {names}, {len(said)} lists')
    said[0] = said[0][-3:] if said[0][-3].endswith('Penne Pasta') else fail('page 25: the first pasta changed')  # plain penne comes first, without allergens
    said[0][0] = 'Penne Pasta'
    for (_, food), items in zip(PASTAS, said): add(food, 'Pasta', items, {'pasta': food})
    return out

# ---- Pita Pit ----
PITA_SAYS = {'Falafel': 'Falafel', 'Chicken': 'Chicken breast', 'Chicken Souvlaki': 'Chicken souvlaki', 'Bacon': 'Bacon', 'Onion': 'Onions', 'Hot Peppers': 'Hot peppers', 'Green Pepper': 'Green peppers', 'Romaine': 'Romaine lettuce', 'Tomato': 'Tomato',
    'Cucumber': 'Cucumber', 'Pickles': 'Pickles', 'Mushrooms': 'Mushrooms', 'Spinach': 'Baby spinach', 'Feta': 'Feta cheese', 'Parmesan': 'Parmesan cheese', 'Crushed Croutons': 'Croutons', 'Roasted Garlic Aioli': 'Garlic aioli', 'Caesar Dressing': 'Caesar',
    'Balsamic Dressing': 'Balsamic (gluten free)', 'Spicy Thai Sauce': 'Spicy Thai'}
PITA_NO_NUMBER = {'Cajun Seasoning': 'Cajun seasoning', 'Garlic Plus': 'Garlic Plus seasoning'}
# How the guide's tables start for the two recipes it also lists as finished items.
PITA_GUIDE = {'Zesty Chicken & Bacon': r'C4U Zesty chicken ?/ ?bacon', 'Chicken Bruschetta': r'C4U Chicken Bruschetta'}

def pitapit(page, pdf, shop, fail):
    words, keys = words_on(page), keys_of(shop)
    try: at, end = words.index('Signature Recipes') + 1, next(i for i, w in enumerate(words) if w.startswith('*Calorie count does not include pita'))
    except (ValueError, StopIteration): fail('Pita Pit changed its Created 4 You page')
    text = subprocess.run(['pdftotext', '-layout', pdf, '-'], capture_output=True, text=True, check=True).stdout
    out, rows = [], words[at:end]
    if len(rows) % 3 or not rows: fail(f'Pita Pit recipes changed: {rows}')
    for name, cals, said in zip(rows[::3], rows[1::3], rows[2::3]):
        if not re.fullmatch(r'\d+ Cals', cals): fail(f'Pita Pit recipes changed: {rows}')
        said = [s.strip() for s in said.split(',')]
        if set(said) - set(PITA_SAYS) - set(PITA_NO_NUMBER): fail(f'{name}: new ingredient in {said}')
        numbers = {}
        if name in PITA_GUIDE:
            # The guide lists each one as a pita, then a salad, then a rice bowl. Bowls start as the salad; rice is added as an ingredient.
            starts = [m.end() for m in re.finditer(PITA_GUIDE[name], text, re.I)]
            if len(starts) != 3: fail(f'{name} is in the Pita Pit guide {len(starts)} times')
            for i, sizes in enumerate((['Small', 'Regular', 'XL'], ['Small', 'Large'])):
                for size, key in zip(sizes, (['small', 'large', 'xl'], ['smallbowl', 'largebowl'])[i]):
                    m = re.search(r'\b' + size + r' +((?:[\d.]+ +){8}[\d.]+)', text[starts[i]:starts[i] + 1500]) or fail(f'{name}: no {size} row')
                    cal, fat, _, _, _, carbs, _, _, protein = map(float, m[1].split())  # calories, fat, saturated, trans, cholesterol, carbs, fibre, sugar, protein
                    if abs(cal - (protein * 4 + carbs * 4 + fat * 9)) > max(30, .15 * cal): fail(f'{name} {size}: {m[1]} does not add up')
                    numbers[key] = [int(n) if n == int(n) else n for n in (cal, protein, carbs, fat)]
        out.append([name, 'Signature recipe', 'large', ['Pita|White pita'] + [keys[PITA_SAYS[s]] for s in said if s in PITA_SAYS], numbers, [PITA_NO_NUMBER[s] for s in said if s in PITA_NO_NUMBER], {}])
    return out

# ---- Chipotle ----
CHIPOTLE_SAYS = {'Adobo Chicken': 'Chicken', 'White Rice': 'White rice (cilantro-lime)', 'Brown Rice': 'Brown rice (cilantro-lime)', 'Black Beans': 'Black beans', 'Fajita Veggies': 'Fajita veggies', 'Fresh Tomato Salsa': 'Fresh tomato salsa', 'Corn Salsa': 'Roasted chili-corn salsa',
    'Monterey Jack Cheese': 'Cheese', 'Lettuce': 'Romaine lettuce', 'Guacamole': 'Guacamole', 'Supergreens Lettuce Mix': 'Supergreens salad mix', 'Soft Flour Tortilla': 'Soft flour tortillas'}
# (as the page heads it, name here, size). The tortilla of the burrito goes without saying. One taco is the app's "3 tacos". The cup is only chicken, so it is not here.
CHIPOTLE = [('DOUBLE HIGH PROTEIN BOWL', 'Double High Protein Bowl', 'bowl'), ('HIGH PROTEIN- LOW CALORIE BOWL', 'High Protein-Low Calorie Bowl', 'salad'), ('HIGH PROTEIN-HIGH FIBER BOWL', 'High Protein-High Fibre Bowl', 'bowl'),
    ('DOUBLE HIGH PROTEIN BURRITO', 'Double High Protein Burrito', 'burrito'), ('HIGH PROTEIN TACO', 'High Protein Tacos', 'tacos')]

def chipotle(page, shop, fail):
    words, keys, by = words_on(page), keys_of(shop), {p[1] + '|' + p[0]: p[2] for p in shop['parts']}
    out = []
    for head, name, size in CHIPOTLE:
        at = [i for i in range(len(words)) if any(' '.join(words[i:i + n]) == head and re.match(r'\d+g Protein', words[i + n]) for n in (1, 2, 3))]
        if len(at) != 1: fail(f'Chipotle: {head} is on the page {len(at)} times')
        rest = words[at[0]:at[0] + 8]
        facts = next(w for w in rest if re.match(r'\d+g Protein', w))
        said = next((w for w in rest if 'Adobo Chicken,' in w), None) or fail(f'Chipotle: no ingredients for {head}')
        parts = ['Tortilla or greens|Flour tortilla'] if size == 'burrito' else []
        for s in re.split(r', and |, ', said):
            times, s = next(((n, s[len(w):]) for w, n in (('Double ', 2), ('Light ', .5), ('Extra ', 1.5)) if s.startswith(w)), (1, s))
            if s not in CHIPOTLE_SAYS: fail(f'{name}: new ingredient {s!r}')
            parts.append([keys[CHIPOTLE_SAYS[s]], times] if times != 1 else keys[CHIPOTLE_SAYS[s]])
        # Chipotle prints the protein and sometimes the calories: the ingredients have to agree with them.
        total = [sum(by[k][size][0] * by[k][size][1 + n] * t for k, t in ((p, 1) if isinstance(p, str) else p for p in parts)) for n in (0, 1)]
        times = 3 if size == 'tacos' else 1
        cal = re.search(r'(\d+) Cal', facts)
        if abs(total[1] - times * int(facts.split('g')[0])) > 1.5 or (cal and abs(total[0] - times * int(cal[1])) > 25): fail(f'{name}: its ingredients add up to {total}, but the page says {facts}')
        out.append([name, 'High protein menu', size, parts, {}, [], {}])
    return out
