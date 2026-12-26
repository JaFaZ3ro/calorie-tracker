"""Makes data/meals.json, the home-made meals behind "Suggest a meal". Run it again after changing a meal here or rebuilding the food list.

  python3 -I tools/build_meals.py data/foods.json data/meals.json

Only the foods, amounts and rough times are chosen here. No nutrition number is written here or in data/meals.json: the app adds them up from
data/foods.json. Everything is weighed before cooking (raw meat, dry rice, pasta and oats), so each food must be the raw or dry one in the list.
It stops if a food is missing from the list, has a different name than expected, or lacks a number.
"""
import json
import sys

foods_file, out = sys.argv[1:3]


def fail(why):
    sys.exit(f'STOPPED: {why}')


cnf = json.load(open(foods_file))['cnf']
LIST = {food[0]: food for food in cnf['foods']}

# What a food counts as. whole: mostly unprocessed (meat, fish, eggs, plain dairy, fruit, vegetables, beans, nuts, rice, oats, potatoes).
# free: oil and seasoning, which don't count towards "five ingredients or fewer" or against whole foods.
# contains: for hiding meals. Oats count as gluten, because ordinary oats are usually mixed with some wheat.
# key: (Health Canada food number, its name in the food list, the name shown, what it counts as, contains)
FOODS = {
    'oats': (1464, 'Oatmeal (dry, large flakes, Quaker)', 'large flake oats, dry', 'whole', 'gluten'),
    'milk': (61, '2% milk', '2% milk', 'whole', 'dairy'),
    'greek yogurt': (7469, 'Greek yogurt (2% fat, plain)', 'plain 2% Greek yogurt', 'whole', 'dairy'),
    'cottage cheese': (120, 'Cottage cheese (2% fat)', '2% cottage cheese', 'whole', 'dairy'),
    'feta': (108, 'Feta cheese', 'feta', 'whole', 'dairy'),
    'mozzarella': (111, 'Mozzarella cheese (partly skimmed / 17% fat)', 'part-skim mozzarella', 'whole', 'dairy'),
    'parmesan': (40, 'Parmesan cheese (hard)', 'parmesan', 'whole', 'dairy'),
    'butter': (118, 'Butter (regular)', 'butter', 'whole', 'dairy'),
    'egg': (125, 'Egg (fresh or frozen, raw)', 'egg', 'whole', 'eggs'),
    'banana': (1704, 'Banana (raw)', 'banana', 'whole', ''),
    'apple': (1696, 'Apple (raw, with skin)', 'apple', 'whole', ''),
    'blueberries': (1705, 'Blueberry (raw)', 'blueberries', 'whole', ''),
    'strawberries': (1749, 'Strawberry (raw)', 'strawberries', 'whole', ''),
    'raspberries': (1747, 'Raspberry (raw)', 'raspberries', 'whole', ''),
    'avocado': (1511, 'Avocado (raw)', 'avocado', 'whole', ''),
    'peanut butter': (6289, 'Peanut butter (natural)', 'natural peanut butter', 'whole', 'nuts'),
    'almonds': (2534, 'Almonds (dried, skins on, unroasted)', 'almonds', 'whole', 'nuts'),
    'walnuts': (2590, 'Walnuts (English or Persian)', 'walnuts', 'whole', 'nuts'),
    'spinach': (2213, 'Spinach (raw)', 'fresh spinach', 'whole', ''),
    'tomato': (2460, 'Tomato (raw, year round average)', 'tomato', 'whole', ''),
    'crushed tomatoes': (4736, 'Tomato (canned, crushed)', 'canned crushed tomatoes', 'whole', ''),
    'mushrooms': (2399, 'White mushroom (raw)', 'mushrooms', 'whole', ''),
    'red pepper': (2484, 'Sweet red pepper (raw)', 'red pepper', 'whole', ''),
    'onion': (2401, 'Onion (raw)', 'onion', 'whole', ''),
    'carrot': (2380, 'Carrot (raw)', 'carrot', 'whole', ''),
    'cucumber': (2363, 'Cucumber (raw)', 'cucumber', 'whole', ''),
    'romaine': (2116, 'Romaine lettuce', 'romaine lettuce', 'whole', ''),
    'broccoli': (2374, 'Broccoli (raw)', 'broccoli', 'whole', ''),
    'green beans': (2370, 'Green or yellow beans (raw)', 'green beans', 'whole', ''),
    'peas': (2151, 'Green peas (frozen, not prepared)', 'frozen peas', 'whole', ''),
    'corn': (2070, 'Sweet corn (canned, drained, brine pack)', 'canned corn, drained', 'whole', ''),
    'potato': (2505, 'Potato (raw, with skin)', 'potato, raw', 'whole', ''),
    'sweet potato': (2240, 'Sweet potato (raw)', 'sweet potato, raw', 'whole', ''),
    'chickpeas': (7061, 'Chickpeas (canned, drained, rinsed)', 'canned chickpeas, drained and rinsed', 'whole', ''),
    # The list has no canned, drained kidney or black beans, only canned with the liquid. Boiled ones are the same thing without it.
    'kidney beans': (6366, 'Kidney beans (boiled)', 'cooked kidney beans, drained', 'whole', ''),
    'black beans': (3377, 'Black beans (boiled)', 'cooked black beans, drained', 'whole', ''),
    'red lentils': (4869, 'Pink lentils (dry)', 'red lentils, dry', 'whole', ''),
    'edamame': (6217, 'Edamame (frozen, not prepared)', 'frozen shelled edamame', 'whole', ''),
    'tofu': (3404, 'Tofu (firm or extra firm: prepared with magnesium chloride and calcium sulphate or calcium chloride)', 'firm tofu', 'whole', ''),
    'brown rice': (4496, 'Brown rice (dry, long-grain)', 'brown rice, dry', 'whole', ''),
    'white rice': (4471, 'White rice (dry, long-grain, regular)', 'white rice, dry', 'whole', ''),
    'chicken breast': (841, 'Chicken breast (raw, skinless, boneless, no skin)', 'chicken breast, raw', 'whole', 'meat'),
    'ground beef': (2683, 'Lean ground beef (raw)', 'lean ground beef, raw', 'whole', 'meat'),
    'ground turkey': (815, 'Ground turkey (raw)', 'ground turkey, raw', 'whole', 'meat'),
    'sirloin': (6143, 'Beef top sirloin steak (raw, boneless, lean only)', 'sirloin steak, raw, fat trimmed off', 'whole', 'meat'),
    'salmon': (3182, 'Atlantic salmon (raw, farmed)', 'salmon fillet, raw', 'whole', 'fish'),
    'cod': (3194, 'Atlantic cod (raw)', 'cod fillet, raw', 'whole', 'fish'),
    'shrimp': (3211, 'Shrimp (raw)', 'peeled shrimp, raw', 'whole', 'fish'),
    'tuna': (3081, 'Tuna (canned in water, drained, light, with salt)', 'canned light tuna in water, drained', 'whole', 'fish'),
    'smoked salmon': (3050, 'Chinook salmon (smoked)', 'smoked salmon', '', 'fish'),
    'sliced turkey': (5702, 'Turkey breast (oven roasted, sliced, deli meat)', 'sliced roast turkey breast (deli)', '', 'meat'),
    'bread': (4067, 'Whole wheat bread', 'whole wheat bread', '', 'gluten'),
    'bagel': (3671, 'Bagel', 'bagel', '', 'gluten'),
    'pita': (3709, 'Pita bread (whole wheat)', 'whole wheat pita', '', 'gluten'),
    'tortilla': (4049, 'Flour tortilla (ready to cook, plain)', 'flour tortilla', '', 'gluten'),
    'rice cakes': (4124, 'Rice cakes (brown rice, plain)', 'plain rice cakes', '', ''),
    'couscous': (4420, 'Couscous (dry)', 'couscous, dry', '', 'gluten'),
    'pasta': (4515, 'Pasta (dry, spaghetti or macaroni, enriched)', 'spaghetti, dry', '', 'gluten'),
    'egg noodles': (4512, 'Egg noodles (dry, enriched)', 'egg noodles, dry', '', 'gluten eggs'),
    'rice noodles': (4888, 'Rice noodles (dry)', 'rice noodles, dry', '', ''),
    'hummus': (4870, 'Hummus', 'hummus', '', ''),
    'salsa': (1025, 'Salsa (ready to serve)', 'salsa', '', ''),
    'olive oil': (422, 'Olive oil', 'olive oil', 'free', ''),
    'canola oil': (451, 'Canola oil', 'canola oil', 'free', ''),
    'sesame oil': (424, 'Sesame oil', 'sesame oil', 'free', ''),
    'soy sauce': (3403, 'Soy sauce (shoyu, regular)', 'soy sauce', 'free', 'gluten'),
    'lemon juice': (1590, 'Lemon juice (canned or bottled)', 'lemon juice', 'free', ''),
    'garlic': (2394, 'Garlic (raw)', 'garlic', 'free', ''),
    'mustard': (4970, 'Mustard (ready to serve, yellow)', 'mustard', 'free', ''),
    'chili powder': (177, 'Chili powder', 'chili powder', 'free', ''),
    'curry powder': (183, 'Curry powder', 'curry powder', 'free', ''),
    'cumin': (182, 'Cumin seed', 'cumin', 'free', ''),
    'cinnamon': (178, 'Cinnamon (ground)', 'cinnamon', 'free', ''),
}

# Things eaten whole, by Health Canada's own weight for one: (how the food list calls it, one, several, how much one step changes it)
PIECES = {
    'egg': ('1 large egg', 'large egg', 'large eggs', 1),
    'banana': ('1 medium (18cm to 20cm long)', 'medium banana', 'medium bananas', 0.5),
    'apple': ('1 small fruit (6.9cm dia)', 'small apple', 'small apples', 0.5),
    'bread': ('1 slice', 'slice', 'slices', 1),
    'bagel': ('1 medium bagel (9-10cm dia)', 'medium bagel', 'medium bagels', 0.5),
    'pita': ('1 pita (16.5 cm dia)', 'large pita', 'large pitas', 0.5),
    'tortilla': ('1 tortilla (17.8-20cm dia)', 'medium tortilla', 'medium tortillas', 1),
    'rice cakes': ('1 cake', 'rice cake', 'rice cakes', 1),
}

# (name, rough minutes, {food: grams, or how many for the foods in PIECES}, a tip or '')
MEALS = {
    'breakfast': [
        ('Banana peanut butter porridge', 10, {'oats': 50, 'milk': 250, 'banana': 1, 'peanut butter': 15}, ''),
        ('Greek yogurt bowl with berries and almonds', 5, {'greek yogurt': 250, 'blueberries': 100, 'strawberries': 100, 'oats': 30, 'almonds': 15}, ''),
        ('Scrambled eggs and tomato on toast', 10, {'egg': 3, 'bread': 2, 'tomato': 100, 'butter': 5}, ''),
        ('Apple cinnamon overnight oats', 5, {'oats': 50, 'greek yogurt': 150, 'milk': 100, 'apple': 1, 'walnuts': 10, 'cinnamon': 1}, 'Make it the night before.'),
        ('Spinach, mushroom and feta omelette', 12, {'egg': 3, 'spinach': 50, 'mushrooms': 80, 'feta': 30, 'olive oil': 5}, ''),
        ('Smoked salmon and cottage cheese bagel', 5, {'bagel': 1, 'smoked salmon': 60, 'cottage cheese': 80, 'cucumber': 50, 'lemon juice': 5}, ''),
        ('Cottage cheese with fruit and walnuts', 5, {'cottage cheese': 250, 'strawberries': 150, 'banana': 1, 'walnuts': 15}, ''),
        ('Potato and pepper hash with eggs', 25, {'potato': 250, 'egg': 3, 'red pepper': 100, 'onion': 50, 'olive oil': 5}, ''),
    ],
    'lunch': [
        ('Tuna and chickpea salad', 10, {'tuna': 120, 'chickpeas': 150, 'cucumber': 100, 'tomato': 100, 'onion': 30, 'olive oil': 10, 'lemon juice': 15}, ''),
        ('Chicken and avocado wrap', 15, {'chicken breast': 130, 'tortilla': 1, 'avocado': 50, 'tomato': 50, 'romaine': 40, 'canola oil': 5}, ''),
        ('Turkey and avocado sandwich', 5, {'bread': 2, 'sliced turkey': 100, 'avocado': 50, 'tomato': 50, 'romaine': 20, 'mustard': 5}, ''),
        ('Red lentil and carrot soup', 35, {'red lentils': 90, 'carrot': 100, 'onion': 60, 'crushed tomatoes': 200, 'olive oil': 10, 'garlic': 5, 'cumin': 2}, ''),
        ('Chicken, brown rice and broccoli bowl', 35, {'chicken breast': 150, 'brown rice': 65, 'broccoli': 150, 'soy sauce': 15, 'sesame oil': 5}, ''),
        ('Baked potato with tuna and corn', 12, {'potato': 350, 'tuna': 100, 'corn': 60, 'greek yogurt': 50, 'mozzarella': 20}, 'Cook the potato in the microwave.'),
        ('Couscous with chickpeas and feta', 10, {'couscous': 60, 'chickpeas': 100, 'feta': 40, 'cucumber': 100, 'tomato': 100, 'olive oil': 5, 'lemon juice': 15}, ''),
        ('Boiled egg and hummus pita', 14, {'pita': 1, 'egg': 2, 'hummus': 50, 'carrot': 80, 'cucumber': 80}, ''),
        ('Shrimp and edamame noodle salad', 14, {'shrimp': 150, 'rice noodles': 50, 'edamame': 75, 'carrot': 60, 'cucumber': 80, 'soy sauce': 15, 'sesame oil': 5, 'lemon juice': 15}, ''),
    ],
    'dinner': [
        ('Baked salmon, potatoes and green beans', 30, {'salmon': 150, 'potato': 250, 'green beans': 150, 'olive oil': 5, 'lemon juice': 10}, ''),
        ('Spaghetti bolognese', 35, {'ground beef': 125, 'pasta': 75, 'crushed tomatoes': 200, 'onion': 60, 'carrot': 60, 'parmesan': 10, 'garlic': 5}, ''),
        ('Chicken and vegetable noodle stir-fry', 14, {'chicken breast': 150, 'egg noodles': 65, 'red pepper': 100, 'broccoli': 100, 'soy sauce': 15, 'garlic': 5, 'canola oil': 10}, ''),
        ('Turkey and bean chili', 35, {'ground turkey': 150, 'kidney beans': 150, 'crushed tomatoes': 200, 'onion': 60, 'red pepper': 80, 'chili powder': 5, 'olive oil': 5}, ''),
        ('Chickpea and spinach curry with rice', 30, {'chickpeas': 180, 'spinach': 100, 'crushed tomatoes': 200, 'onion': 60, 'white rice': 60, 'curry powder': 5, 'garlic': 5, 'olive oil': 5}, ''),
        ('Tofu and broccoli stir-fry with rice', 25, {'tofu': 250, 'broccoli': 150, 'red pepper': 100, 'white rice': 60, 'soy sauce': 20, 'garlic': 5, 'canola oil': 5}, ''),
        ('Sirloin steak, sweet potato and salad', 14, {'sirloin': 180, 'sweet potato': 300, 'spinach': 50, 'tomato': 100, 'olive oil': 10}, 'Cook the sweet potato in the microwave.'),
        ('Baked cod, potatoes and peas', 30, {'cod': 200, 'potato': 300, 'peas': 120, 'butter': 10, 'lemon juice': 10}, ''),
        ('Black bean and cheese quesadillas', 12, {'tortilla': 2, 'black beans': 120, 'mozzarella': 60, 'red pepper': 60, 'salsa': 60}, ''),
    ],
    'snack': [
        ('Apple with peanut butter', 3, {'apple': 1, 'peanut butter': 20}, ''),
        ('Greek yogurt with raspberries', 3, {'greek yogurt': 175, 'raspberries': 100}, ''),
        ('Cottage cheese and tomato rice cakes', 5, {'rice cakes': 2, 'cottage cheese': 120, 'tomato': 60}, ''),
        ('Warm edamame', 5, {'edamame': 150}, 'Add a pinch of salt.'),
    ],
}

used = {}
for key, (code, name, shown, kind, contains) in FOODS.items():
    food = LIST.get(code) or fail(f'{key}: food {code} is not in the food list')
    if food[1] != name: fail(f'{key}: food {code} is now called "{food[1]}", not "{name}"')
    if len(food[4:8]) != 4 or any(not isinstance(n, (int, float)) for n in food[4:8]): fail(f'{key}: food {code} is missing a number')
    if kind not in ('whole', 'free', ''): fail(f'{key}: unknown kind {kind}')
    if not set(contains.split()) <= {'meat', 'fish', 'dairy', 'eggs', 'nuts', 'gluten'}: fail(f'{key}: unknown word in {contains}')

ONE = {}
for key, (measure, *_) in PIECES.items():
    food = LIST[FOODS[key][0]]
    names = [cnf['measures'][i] for i in food[8][::2]]
    if measure not in names: fail(f'{key}: the food list no longer gives the weight of "{measure}"')
    ONE[key] = food[8][1::2][names.index(measure)]

meals, seen = [], set()
for when, rows in MEALS.items():
    for name, minutes, parts, tip in rows:
        ident = 'home-' + ''.join(c if c.isalnum() else '-' for c in name.lower().replace(',', ''))
        if ident in seen: fail(f'{name} is in the list twice')
        seen.add(ident)
        items = []
        for key, much in parts.items():
            if key not in FOODS: fail(f'{name}: no food called {key}')
            if not much > 0: fail(f'{name}: {key} has no amount')
            used[key] = True
            items.append([FOODS[key][0], round(much * ONE[key], 1) if key in PIECES else much] + ([much] if key in PIECES else []))
        kinds = [FOODS[key][3] for key in parts]
        meals.append({
            'id': ident, 'name': name, 'when': when, 'minutes': minutes, 'quick': minutes < 15, 'easy': sum(k != 'free' for k in kinds) <= 5,
            'whole': all(kinds), 'foods': items, **({'tip': tip} if tip else {}),
        })

if [len(rows) for rows in MEALS.values()] != [8, 9, 9, 4]: fail('there should be 8 breakfasts, 9 lunches, 9 dinners and 4 snacks')
if set(FOODS) - set(used): fail(f'not used in any meal: {", ".join(set(FOODS) - set(used))}')

# food number: [name shown, 1 if it counts as whole food, 1 if it is oil or seasoning, what it contains, one piece: [grams, one, several, step]]
foods = {code: [shown, int(kind == 'whole'), int(kind == 'free'), contains.split(), *([[ONE[key], *PIECES[key][1:]]] if key in PIECES else [])]
         for key, (code, _, shown, kind, contains) in FOODS.items()}
with open(out, 'w') as f:
    f.write('{"foods":{\n' + ',\n'.join(f'"{k}":{json.dumps(v, ensure_ascii=False)}' for k, v in foods.items()) + '\n},\n"meals":[\n'
            + ',\n'.join(json.dumps(m, ensure_ascii=False) for m in meals) + '\n]}\n')
print(f'{len(meals)} meals from {len(foods)} foods')
