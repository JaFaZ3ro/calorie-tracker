"""Reads Domino's Canada nutrition guide, for build_menus.py (finished items) and build_restaurants.py (build your own)."""
import html, re, statistics, subprocess

num = lambda s: int(float(s)) if float(s).is_integer() else float(s)
NUMBER = re.compile(r'\d+(?:\.\d+)?')

def open_guide(dominos_pdf, fail):
    run = lambda *a: subprocess.run(['pdftotext', *a, dominos_pdf, '-'], capture_output=True, text=True, check=True).stdout
    if 'August 2026' not in run('-l', '1', '-layout'): fail('this is not the August 2026 Domino’s Canada guide; read the new one, then update the date here')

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
    return run, read

# ---- Build your own: one page per size and crust ----
# [key, page, size, crust, the name printed for the crust, slices or parts in a whole pizza, how many of those the numbers are for, True if the guide counts in slices]
PAGES = [
    ('personalhand', 2, 'Personal', 'Hand tossed', 'Hand Tossed', '1/2', 4, 2, True),
    ('smallhand', 5, 'Small', 'Hand tossed', 'Hand Tossed', '1/6', 6, 1, True),
    ('smallthin', 4, 'Small', 'Thin', 'Crunchy Thin', '1/4', 4, 1, False),
    ('smallglutenfree', 3, 'Small', 'Gluten free', 'Gluten Free', '1/3', 6, 2, True),
    ('mediumhand', 7, 'Medium', 'Hand tossed', 'Hand Tossed', '1/8', 8, 1, True),
    ('mediumthin', 6, 'Medium', 'Thin', 'Crunchy Thin', '1/4', 4, 1, False),
    ('mediumpan', 8, 'Medium', 'Pan', 'Pan', '1/8', 8, 1, True),
    ('mediumnewyork', 9, 'Medium', 'New York style', 'New York Style', '1/6', 6, 1, True),
    ('mediumstuffed', 10, 'Medium', 'Stuffed', 'Parmesan Stuffed Crust', '1/8', 8, 1, True),
    ('largehand', 12, 'Large', 'Hand tossed', 'Hand Tossed', '1/8', 8, 1, True),
    ('largethin', 12, 'Large', 'Thin', 'Crunchy Thin', '1/8', 8, 1, False),
    ('largenewyork', 11, 'Large', 'New York style', 'New York Style', '1/6', 6, 1, True),
    ('xlhand', 13, 'Extra large', 'Hand tossed', 'Hand Tossed', '1/10', 10, 1, True),
    ('xlnewyork', 14, 'Extra large', 'New York style', 'New York Style', '1/6', 6, 1, True),
]
SAUCES = {'Pizza Sauce': 'Pizza sauce', 'Alfredo Sauce': 'Alfredo sauce', 'BBQ Sauce': 'BBQ sauce', 'Garlic Parmesan White Sauce': 'Garlic parmesan sauce', 'Hearty Marinara': 'Marinara sauce', 'Ranch': 'Ranch', 'Donair Sauce': 'Donair sauce'}
CHEESES = {'Light Cheese': 'Light cheese', 'Regular Cheese': 'Regular cheese', 'Extra Cheese': 'Extra cheese'}
TOPPINGS = {
    'Pepperoni': 'Pepperoni', 'Brooklyn Pepperoni': 'Brooklyn pepperoni', 'Ham': 'Ham', 'Bacon': 'Bacon', 'Chicken': 'Chicken', 'Sausage': 'Sausage', 'Beef Crumble': 'Beef crumble', 'Philly Steak': 'Philly steak', 'Donair': 'Donair meat',
    'Mushrooms': 'Mushrooms', 'Green Peppers': 'Green peppers', 'Onions': 'Onions', 'Tomatoes': 'Tomatoes', 'Black Olives': 'Black olives', 'Green Olives': 'Green olives', 'Pineapple': 'Pineapple', 'Spinach': 'Spinach',
    'Roasted Red Pepper': 'Roasted red pepper', 'Banana Peppers': 'Banana peppers', 'Jalapeño Peppers': 'Jalapeño peppers',
    'Cheddar Cheese': 'Cheddar', 'White Processed Cheddar Cheese': 'White processed cheddar', 'Feta Cheese': 'Feta', 'Provolone Cheese': 'Provolone', 'Shredded Parmesan-Asiago': 'Parmesan-asiago', 'Cheddar/Mozzarella Blend': 'Cheddar and mozzarella',
}
ALSO = {'Bacon Strip Crumble': 'Bacon', 'Shredded Parmesan Asiago': 'Shredded Parmesan-Asiago', 'Hearty Marinara Sauce': 'Hearty Marinara'}  # the same thing, worded differently on some pages
# Page 13 prints these beside another topping's numbers (beef has the olives' numbers, tomatoes have donair's, green olives have none), so they are left out.
SHIFTED = {'Banana Peppers', 'Beef Crumble', 'Black Olives', 'Cheddar Cheese', 'Chicken', 'Feta Cheese', 'Green Peppers', 'Ham', 'Spinach', 'Tomatoes', 'Donair', 'Green Olives'}
# Garbled rows that can't be right, also left out: (page, name): the numbers as printed (weight, calories, protein, carbs, fat).
GARBLED = {(9, 'Bacon'): (9, 40, 3, 12, 2.5), (10, 'Pizza Sauce'): (15, 10, 8, 1, 2), (2, 'Shredded Parmesan-Asiago'): (7, 25, 26, 12, 2)}

def build_your_own(dominos_pdf, fail, part):
    run, read = open_guide(dominos_pdf, fail)
    names = sorted(['Penne Noodles', *SAUCES, *CHEESES, *TOPPINGS, *ALSO], key=len, reverse=True)
    def named(page, top=0, bottom=9999):
        """The rows of a page in order, as [(name as printed, numbers)], with None for a row that has no ingredient's name beside it."""
        rows, texts = read(page)
        rows = sorted(r for r in rows if top < r[0] < bottom)
        labels = [(at, n) for at, t, _ in texts for n in names if re.match(re.escape(n) + r'(?=\*|\s*/|\s*$|\s+1 Dish)', t.strip(' "'))]
        # The closest pairs first, and each printed name is used once, so a row can't borrow its neighbour's name.
        pairs, by_row, used = sorted((abs(at - y), i, at, n) for i, (y, _) in enumerate(rows) for at, n in labels if abs(at - y) < 9), {}, set()
        for _, i, at, n in pairs:
            if i not in by_row and at not in used: by_row[i] = n; used.add(at)
        out = [(by_row.get(i), v) for i, (_, v) in enumerate(rows)]
        return [(ALSO.get(n, n), v) for n, v in out]

    sizes, found = [], {}
    def add(name, group, key, times, values, alone=None):
        spec = found.setdefault((group, name), {})
        if key in spec: fail(f'{name} is listed twice for {key}')
        spec[key] = (times, values[1:], alone and list(alone[1:]))
    for key, page, size, crust, printed, share, whole, per, sliced in PAGES:
        text = ' '.join(run('-f', str(page), '-l', str(page), '-layout').split())
        if not re.search(re.escape(printed) + ' ?- ?serving size is ' + re.escape(share) + r'\b', text, re.I) or size.lower() not in text.lower(): fail(f'page {page} is not the {size} {crust} pizza')
        rows = named(page)
        crusts = [v for n, v in rows if n is None]
        # On page 12 two crusts share the rest of the page; hand tossed is printed first.
        if len(crusts) != (2 if page == 12 else 1): fail(f'page {page}: {len(crusts)} rows without a known name')
        rows = [r for r in rows if r[0]]
        at = [i for i, (n, _) in enumerate(rows) if n in CHEESES]
        if [rows[i][0] for i in at] != list(CHEESES) * 2 or at != list(range(at[0], at[0] + 6)): fail(f'page {page}: the cheese rows moved')
        sauces, tops = rows[:at[0]], rows[at[-1] + 1:]
        if {n for n, _ in sauces} != ({'Pizza Sauce', 'BBQ Sauce', 'Hearty Marinara'} if page == 2 else set(SAUCES)): fail(f'page {page}: the sauces changed: {[n for n, _ in sauces]}')
        if len(tops) < 22 or any(n not in TOPPINGS for n, _ in tops) or len({n for n, _ in tops}) != len(tops): fail(f'page {page}: the toppings changed: {[n for n, _ in tops]}')
        garbled = len(re.findall(r'\b0\d\b(?=[^\n]*\n)', run('-f', str(page), '-l', str(page), '-layout')))
        if bool(garbled) != any(p == page for p, _ in GARBLED): fail(f'page {page}: numbers starting with 0 where there were none before, or the other way around')
        times = 1 / per
        times = int(times) if times == 1 else times
        label = f'{size} {crust[:1].lower() + crust[1:] if crust[:3] != "New" else crust}{" crust" if crust == "Stuffed" else ""} pizza'
        sizes.append([key, label, label[:1].lower() + label[1:], size, crust, whole, int(sliced), whole if size == 'Personal' else 1])
        add(f'{crust} crust', 'Base', key, times, crusts[1 if key == 'largethin' else 0])
        for n, v in sauces + tops:
            if page == 13 and n in SHIFTED: continue
            if (page, n) in GARBLED:
                if v != GARBLED[page, n]: fail(f'page {page}: {n} was fixed; use it now')
                continue
            add((SAUCES | TOPPINGS)[n], 'Sauce' if n in SAUCES else 'Toppings', key, times, v)
        # Domino's puts on less cheese when there are other toppings, so there are two sets of numbers.
        for i in range(3): add(CHEESES[rows[at[i]][0]], 'Cheese', key, times, rows[at[i + 3]][1], rows[at[i]][1])
    beef = next(v for n, v in named(13) if n == 'Beef Crumble')
    if beef != (11, 15, 0, 0, 1.5): fail('Domino’s changed page 13; see if its toppings now line up')

    heights = {t: y for y, t, _ in read(19)[1]}
    rows = named(19, heights.get('BYO PASTAS') or fail('page 19 changed'), heights.get('DIPPING CUPS') or fail('page 19 changed'))
    if rows[0] != ('Penne Noodles', (156, 250, 8, 51, 1.5)) or [n for n, _ in rows[1:3]] != ['Alfredo Sauce', 'Hearty Marinara'] or len(rows) != 26 or any(n is None for n, _ in rows[1:]): fail(f'the pasta table changed: {rows}')
    sizes.append(['pasta', 'Pasta', 'pasta', 'Pasta', '', 1, 0, 1])
    add('Penne', 'Base', 'pasta', 1, rows[0][1])
    for n, v in rows[1:]: add((SAUCES | TOPPINGS)[n], 'Sauce' if n in SAUCES else 'Toppings', 'pasta', 1, v)

    order = {n: i for i, n in enumerate([*SAUCES.values(), *CHEESES.values(), *TOPPINGS.values()])}
    groups = [['Base', 'fixed'], ['Sauce', 'most'], ['Cheese', 'most'], ['Toppings', False]]
    parts = []
    for (group, name), spec in sorted(found.items(), key=lambda x: ([g for g, _ in groups].index(x[0][0]), order.get(x[0][1], 0))):
        parts.append(part(name, group, {k: (t, row) for k, (t, row, _) in spec.items()}))
        for k, (_, _, alone) in spec.items():
            if alone: parts[-1][2][k].append(alone)
    return {
        'id': 'dominos', 'name': 'Domino’s', 'what': 'Pizza and pasta', 'source': 'Domino’s Canada nutrition guide, August 2026',
        'sizes': sizes, 'first': 'mediumhand', 'usual': ['Sauce|Pizza sauce', 'Cheese|Regular cheese'], 'main': 'Toppings', 'groups': groups,
        'many': 'Domino’s gives numbers for one topping. It says they change when you add more, but not by how much, so this total is rougher.',
        'notes': [
            'With other toppings on, Domino’s uses less cheese. The app switches to those numbers for you.',
            'For a pizza on their menu, like Hawaiian, search for it in Add Food instead. Those numbers are for the finished pizza.',
            'Extra large hand tossed has fewer toppings here. Domino’s guide prints 12 of them, like ham and chicken, beside another topping’s numbers.',
            'Pizza sauce on stuffed crust, bacon on medium New York style, and parmesan-asiago on a personal pizza are left out because their numbers are garbled in the guide. Marinara is a close match for the sauce.',
            'Donair and green olives are only at some Domino’s. Dips are left out because the guide only gives a range.'],
        'parts': parts,
    }
