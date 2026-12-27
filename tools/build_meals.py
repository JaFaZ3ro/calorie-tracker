"""Makes data/meals.json, the home-made meals behind "Suggest a meal" and "Plan my meals". Run it again after changing a meal here or rebuilding the food list.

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
    'paprika': (196, 'Paprika', 'paprika', 'free', ''),
    'oregano': (195, 'Oregano (ground)', 'dried oregano', 'free', ''),
    'ginger': (2091, 'Ginger root (raw)', 'fresh ginger', 'free', ''),
    'lime juice': (1595, 'Lime juice (canned or bottled)', 'lime juice', 'free', ''),
    'cocoa': (4223, 'Cocoa (powder, unsweetened)', 'unsweetened cocoa', 'free', ''),
    'maple syrup': (6175, 'Maple syrup (prepackaged)', 'maple syrup', 'whole', ''),
    'honey': (4294, 'Honey (strained or extracted)', 'honey', 'whole', ''),
    'pineapple': (5394, 'Pineapple (canned in juice, drained)', 'canned pineapple in juice, drained', 'whole', ''),
    'cabbage': (2361, 'Cabbage (raw)', 'cabbage', 'whole', ''),
    'cheddar': (119, 'Cheddar cheese (mild)', 'cheddar', 'whole', 'dairy'),
    'chicken thigh': (853, 'Chicken thigh (raw, no skin)', 'skinless chicken thigh, raw', 'whole', 'meat'),
    'pork tenderloin': (1931, 'Pork tenderloin (raw, lean only)', 'pork tenderloin, raw', 'whole', 'meat'),
    'ground pork': (6119, 'Lean ground pork (raw)', 'lean ground pork, raw', 'whole', 'meat'),
    'bacon': (1936, 'Bacon (raw)', 'bacon, raw', '', 'meat'),
    'ham': (1148, 'Ham (cooked, sliced, deli meat)', 'sliced ham (deli)', '', 'meat'),
    'beef broth': (927, 'Beef broth (ready to serve)', 'beef broth, ready to serve', '', 'meat'),
    'coconut milk': (2565, 'Coconut milk (canned)', 'canned coconut milk', 'whole', ''),
    'pesto': (7591, 'Pesto (ready to serve, refrigerated)', 'pesto', '', 'dairy nuts'),
    'penne': (4516, 'Pasta (dry, whole wheat, spaghetti or macaroni)', 'whole wheat pasta, dry', '', 'gluten'),
    'english muffin': (3902, 'Multigrain English muffin', 'multigrain English muffin', '', 'gluten'),
    'naan': (6606, 'Naan bread', 'naan', '', 'gluten dairy'),
    'burger bun': (3986, 'Hamburger or hot dog bun (multigrain)', 'multigrain burger bun', '', 'gluten'),
    'asparagus': (1990, 'Asparagus (raw)', 'asparagus', 'whole', ''),
    'cauliflower': (2385, 'Cauliflower (raw)', 'cauliflower', 'whole', ''),
    'zucchini': (2225, 'Zucchini (raw)', 'zucchini', 'whole', ''),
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
    'english muffin': ('1 muffin', 'muffin', 'muffins', 1),
    'naan': ('1 small', 'small naan', 'small naans', 0.5),
    'burger bun': ('1 roll', 'bun', 'buns', 1),
    'bacon': ('1 medium slice', 'medium slice', 'medium slices', 1),
}

# The most that one meal may hold when it is made bigger, in grams or pieces. A big day is filled by more than eggs or oil.
MOST = {
    'egg': 5, 'banana': 2, 'apple': 2, 'bread': 4, 'bagel': 2, 'pita': 2, 'tortilla': 4, 'rice cakes': 5, 'english muffin': 2, 'naan': 2, 'burger bun': 2, 'bacon': 4,
    'milk': 500, 'greek yogurt': 400, 'cottage cheese': 400, 'feta': 75, 'mozzarella': 100, 'cheddar': 75, 'parmesan': 30, 'butter': 15,
    'peanut butter': 45, 'almonds': 40, 'walnuts': 40, 'avocado': 120, 'hummus': 100, 'pesto': 50, 'coconut milk': 150, 'maple syrup': 40, 'honey': 40,
    'olive oil': 15, 'canola oil': 15, 'sesame oil': 10, 'soy sauce': 30, 'lemon juice': 30, 'lime juice': 30, 'garlic': 10, 'ginger': 15, 'mustard': 15, 'cocoa': 15,
    'chili powder': 8, 'curry powder': 10, 'cumin': 4, 'cinnamon': 3, 'paprika': 5, 'oregano': 3, 'salsa': 150,
    'chicken breast': 300, 'chicken thigh': 300, 'ground beef': 275, 'ground turkey': 300, 'ground pork': 275, 'pork tenderloin': 300, 'sirloin': 300,
    'salmon': 275, 'cod': 350, 'shrimp': 300, 'tuna': 240, 'smoked salmon': 120, 'sliced turkey': 200, 'ham': 150, 'tofu': 400,
    'potato': 700, 'sweet potato': 600, 'white rice': 160, 'brown rice': 160, 'pasta': 175, 'penne': 175, 'egg noodles': 160, 'rice noodles': 130, 'couscous': 150,
    'oats': 120, 'red lentils': 150, 'chickpeas': 300, 'kidney beans': 300, 'black beans': 240, 'edamame': 250,
    'broccoli': 250, 'spinach': 150, 'onion': 120, 'cabbage': 250, 'crushed tomatoes': 400, 'asparagus': 300, 'cauliflower': 400, 'zucchini': 400, 'mushrooms': 250,
}

# (name, rough minutes, {food: grams, or how many for the foods in PIECES}, a short tip)
MEALS = {
    'morning': [  # eggs, oats and yogurt: a plan starts with one of these
        ('Banana peanut butter porridge', 10, {'oats': 50, 'milk': 250, 'banana': 1, 'peanut butter': 15}, 'Cook the oats in the milk, then stir in the peanut butter.'),
        ('Greek yogurt bowl with berries and almonds', 5, {'greek yogurt': 250, 'blueberries': 100, 'strawberries': 100, 'oats': 30, 'almonds': 15}, 'Frozen berries work too.'),
        ('Scrambled eggs and tomato on toast', 10, {'egg': 3, 'bread': 2, 'tomato': 100, 'butter': 5}, 'Cook the eggs slowly and take them off just before they set.'),
        ('Apple cinnamon overnight oats', 5, {'oats': 50, 'greek yogurt': 150, 'milk': 100, 'apple': 1, 'walnuts': 10, 'cinnamon': 1}, 'Make it the night before.'),
        ('Spinach, mushroom and feta omelette', 12, {'egg': 3, 'spinach': 50, 'mushrooms': 80, 'feta': 30, 'olive oil': 5}, 'Brown the mushrooms before the eggs go in.'),
        ('Smoked salmon and cottage cheese bagel', 5, {'bagel': 1, 'smoked salmon': 60, 'cottage cheese': 80, 'cucumber': 50, 'lemon juice': 5}, 'Toast the bagel first so it stays crisp.'),
        ('Cottage cheese with fruit and walnuts', 5, {'cottage cheese': 250, 'strawberries': 150, 'banana': 1, 'walnuts': 15}, 'Add the walnuts last so they stay crunchy.'),
        ('Potato and pepper hash with eggs', 25, {'potato': 250, 'egg': 3, 'red pepper': 100, 'onion': 50, 'olive oil': 5}, 'Cut the potato small so it cooks faster.'),
        ('Breakfast burrito with black beans', 12, {'tortilla': 2, 'egg': 3, 'black beans': 80, 'cheddar': 20, 'salsa': 60}, 'Warm the tortillas first so they don’t crack.'),
        ('Banana oat cottage cheese pancakes', 14, {'oats': 60, 'cottage cheese': 150, 'egg': 2, 'banana': 1, 'maple syrup': 20, 'canola oil': 5}, 'Blend it all smooth, then fry small ones.'),
        ('Bacon, egg and cheese muffin', 12, {'english muffin': 1, 'egg': 2, 'bacon': 1, 'cheddar': 20, 'tomato': 60}, 'Put the cheese on the hot egg so it melts.'),
        ('Chocolate peanut butter overnight oats', 5, {'oats': 60, 'milk': 200, 'greek yogurt': 125, 'cocoa': 8, 'peanut butter': 15, 'honey': 10}, 'Make it the night before.'),
        ('Eggs in spicy tomato sauce with toast', 20, {'egg': 3, 'crushed tomatoes': 250, 'red pepper': 100, 'onion': 60, 'bread': 2, 'olive oil': 5, 'garlic': 5, 'cumin': 2, 'chili powder': 2}, 'Crack the eggs into the simmering sauce and put a lid on.'),
        # low in carbs
        ('Ham, cheddar and pepper omelette', 10, {'egg': 3, 'ham': 60, 'cheddar': 25, 'red pepper': 50, 'butter': 5}, 'Soften the pepper before the eggs go in.'),
        ('Smoked salmon scramble with asparagus', 12, {'egg': 3, 'smoked salmon': 60, 'asparagus': 120, 'butter': 5}, 'Fold the salmon in at the end so it stays soft.'),
        ('Bacon and eggs with spinach and avocado', 14, {'egg': 3, 'bacon': 2, 'spinach': 60, 'avocado': 50}, 'Wilt the spinach in the pan after the bacon.'),
    ],
    'main': [
        ('Tuna and chickpea salad', 10, {'tuna': 120, 'chickpeas': 150, 'cucumber': 100, 'tomato': 100, 'onion': 30, 'olive oil': 10, 'lemon juice': 15}, 'Good cold, so it packs well.'),
        ('Chicken and avocado wrap', 15, {'chicken breast': 130, 'tortilla': 1, 'avocado': 50, 'tomato': 50, 'romaine': 40, 'canola oil': 5}, 'Slice the chicken thin so it cooks fast.'),
        ('Turkey and avocado sandwich', 5, {'bread': 2, 'sliced turkey': 100, 'avocado': 50, 'tomato': 50, 'romaine': 20, 'mustard': 5}, 'Pack the tomato on its own if you eat it later.'),
        ('Red lentil and carrot soup', 35, {'red lentils': 90, 'carrot': 100, 'onion': 60, 'crushed tomatoes': 200, 'olive oil': 10, 'garlic': 5, 'cumin': 2}, 'Simmer until the lentils fall apart. It freezes well.'),
        ('Chicken, brown rice and broccoli bowl', 35, {'chicken breast': 150, 'brown rice': 65, 'broccoli': 150, 'soy sauce': 15, 'sesame oil': 5}, 'Start the rice first, it takes the longest.'),
        ('Baked potato with tuna and corn', 12, {'potato': 350, 'tuna': 100, 'corn': 60, 'greek yogurt': 50, 'mozzarella': 20}, 'Cook the potato in the microwave.'),
        ('Couscous with chickpeas and feta', 10, {'couscous': 60, 'chickpeas': 100, 'feta': 40, 'cucumber': 100, 'tomato': 100, 'olive oil': 5, 'lemon juice': 15}, 'Pour boiling water on the couscous, cover it and wait 5 minutes.'),
        ('Boiled egg and hummus pita', 14, {'pita': 1, 'egg': 2, 'hummus': 50, 'carrot': 80, 'cucumber': 80}, 'Boil the eggs the night before to save time.'),
        ('Shrimp and edamame noodle salad', 14, {'shrimp': 150, 'rice noodles': 50, 'edamame': 75, 'carrot': 60, 'cucumber': 80, 'soy sauce': 15, 'sesame oil': 5, 'lemon juice': 15}, 'Rinse the noodles in cold water so they don’t stick.'),
        ('Baked salmon, potatoes and green beans', 30, {'salmon': 150, 'potato': 250, 'green beans': 150, 'olive oil': 5, 'lemon juice': 10}, 'Start the potatoes 15 minutes before the salmon.'),
        ('Spaghetti bolognese', 35, {'ground beef': 125, 'pasta': 75, 'crushed tomatoes': 200, 'onion': 60, 'carrot': 60, 'parmesan': 10, 'garlic': 5}, 'The sauce freezes well, so make extra.'),
        ('Chicken and vegetable noodle stir-fry', 14, {'chicken breast': 150, 'egg noodles': 65, 'red pepper': 100, 'broccoli': 100, 'soy sauce': 15, 'garlic': 5, 'canola oil': 10}, 'Cut everything before you turn on the heat.'),
        ('Turkey and bean chili', 35, {'ground turkey': 150, 'kidney beans': 150, 'crushed tomatoes': 200, 'onion': 60, 'red pepper': 80, 'chili powder': 5, 'olive oil': 5}, 'Even better the next day. It freezes well.'),
        ('Chickpea and spinach curry with rice', 30, {'chickpeas': 180, 'spinach': 100, 'crushed tomatoes': 200, 'onion': 60, 'white rice': 60, 'curry powder': 5, 'garlic': 5, 'olive oil': 5}, 'Fry the curry powder for a minute before the tomatoes go in.'),
        ('Tofu and broccoli stir-fry with rice', 25, {'tofu': 250, 'broccoli': 150, 'red pepper': 100, 'white rice': 60, 'soy sauce': 20, 'garlic': 5, 'canola oil': 5}, 'Pat the tofu dry so it browns.'),
        ('Sirloin steak, sweet potato and salad', 14, {'sirloin': 180, 'sweet potato': 300, 'spinach': 50, 'tomato': 100, 'olive oil': 10}, 'Cook the sweet potato in the microwave.'),
        ('Baked cod, potatoes and peas', 30, {'cod': 200, 'potato': 300, 'peas': 120, 'butter': 10, 'lemon juice': 10}, 'The cod is done when it flakes with a fork.'),
        ('Black bean and cheese quesadillas', 12, {'tortilla': 2, 'black beans': 120, 'mozzarella': 60, 'red pepper': 60, 'salsa': 60}, 'Use a dry pan on medium heat until the cheese melts.'),
        ('Chicken burrito bowl', 30, {'chicken breast': 150, 'white rice': 60, 'black beans': 100, 'corn': 50, 'salsa': 80, 'avocado': 40, 'romaine': 40, 'lime juice': 10, 'cumin': 2}, 'Cook extra chicken and rice for another day.'),
        ('Beef and broccoli rice bowl', 25, {'sirloin': 150, 'broccoli': 200, 'white rice': 70, 'soy sauce': 20, 'honey': 10, 'garlic': 5, 'ginger': 5, 'sesame oil': 5}, 'Slice the steak thin and cook it hot and fast.'),
        ('Burger bowl with potatoes', 30, {'ground beef': 140, 'potato': 300, 'romaine': 80, 'tomato': 100, 'onion': 30, 'cheddar': 15, 'mustard': 10, 'paprika': 2}, 'Cut the potatoes small and roast them until crisp.'),
        ('Salmon, avocado and cucumber rice bowl', 25, {'salmon': 140, 'white rice': 70, 'cucumber': 100, 'avocado': 40, 'edamame': 50, 'soy sauce': 15, 'lime juice': 10}, 'Add the avocado and cucumber last, so they stay cold.'),
        ('Turkey taco bowl', 25, {'ground turkey': 150, 'white rice': 60, 'corn': 60, 'salsa': 100, 'romaine': 60, 'cheddar': 20, 'chili powder': 5, 'cumin': 2}, 'Brown the turkey well before the spices go in.'),
        ('Pork egg roll bowl', 20, {'ground pork': 130, 'cabbage': 200, 'carrot': 60, 'white rice': 65, 'soy sauce': 20, 'garlic': 5, 'ginger': 5}, 'Like the filling of an egg roll, over rice. There is no egg in it.'),
        ('Chicken fried rice', 25, {'chicken breast': 130, 'white rice': 70, 'egg': 1, 'peas': 80, 'carrot': 60, 'soy sauce': 20, 'canola oil': 5, 'garlic': 5}, 'Cold leftover rice fries best.'),
        ('Pineapple ginger chicken with rice', 25, {'chicken breast': 160, 'pineapple': 120, 'red pepper': 100, 'white rice': 65, 'soy sauce': 20, 'ginger': 8, 'garlic': 5, 'canola oil': 5}, 'Add the pineapple at the end so it keeps its shape.'),
        ('Chicken pesto pasta', 20, {'chicken breast': 140, 'penne': 80, 'pesto': 25, 'spinach': 60, 'tomato': 100}, 'Stir in the pesto off the heat.'),
        ('Cheesy turkey pasta bake', 40, {'ground turkey': 130, 'penne': 75, 'crushed tomatoes': 200, 'spinach': 60, 'mozzarella': 40, 'garlic': 5, 'oregano': 1}, 'Take the pasta out a little early, it keeps cooking in the oven.'),
        ('Beef noodle soup', 25, {'sirloin': 150, 'rice noodles': 70, 'beef broth': 500, 'cabbage': 80, 'carrot': 60, 'ginger': 8, 'garlic': 5, 'lime juice': 15, 'soy sauce': 10}, 'Slice the steak very thin; the hot broth cooks it.'),
        ('Peanut chicken noodles', 20, {'chicken breast': 140, 'egg noodles': 65, 'peanut butter': 25, 'cabbage': 80, 'carrot': 60, 'soy sauce': 15, 'lime juice': 15, 'honey': 5, 'garlic': 5}, 'Loosen the peanut butter with a spoon of hot noodle water.'),
        ('Pork and apple skillet with potatoes', 30, {'pork tenderloin': 160, 'apple': 1, 'potato': 300, 'onion': 60, 'cabbage': 80, 'mustard': 10, 'olive oil': 10}, 'Let the pork rest a few minutes before you slice it.'),
        ('Roast chicken thighs with sweet potato', 40, {'chicken thigh': 180, 'sweet potato': 300, 'broccoli': 150, 'olive oil': 10, 'paprika': 2, 'garlic': 5}, 'Everything goes on one tray.'),
        ('Steak fajitas', 20, {'sirloin': 150, 'tortilla': 2, 'red pepper': 120, 'onion': 80, 'salsa': 60, 'greek yogurt': 30, 'canola oil': 5, 'lime juice': 10, 'chili powder': 3, 'cumin': 2}, 'Use a very hot pan and don’t crowd it.'),
        ('Coconut shrimp curry with rice', 25, {'shrimp': 200, 'coconut milk': 80, 'white rice': 70, 'red pepper': 100, 'spinach': 60, 'curry powder': 5, 'garlic': 5, 'ginger': 5}, 'Add the shrimp last, they only need a few minutes.'),
        ('Maple mustard salmon with potatoes', 30, {'salmon': 150, 'potato': 280, 'broccoli': 150, 'maple syrup': 15, 'mustard': 10}, 'Mix the maple syrup and mustard, then brush it on before baking.'),
        ('Chicken naan pizza', 20, {'naan': 1, 'chicken breast': 110, 'crushed tomatoes': 60, 'mozzarella': 40, 'red pepper': 60, 'spinach': 20, 'oregano': 1}, 'Cook the chicken first, then bake until the cheese bubbles.'),
        ('Turkey burger', 20, {'ground turkey': 150, 'burger bun': 1, 'cheddar': 20, 'tomato': 60, 'romaine': 30, 'onion': 20, 'mustard': 10}, 'Press a dent in the middle so it stays flat.'),
        ('Fish tacos with slaw', 20, {'cod': 180, 'tortilla': 3, 'cabbage': 100, 'greek yogurt': 40, 'avocado': 40, 'lime juice': 15, 'canola oil': 5, 'chili powder': 2}, 'Mix the slaw first so it softens while the fish cooks.'),
        ('Ham, cheddar and apple toastie', 10, {'bread': 2, 'ham': 75, 'cheddar': 30, 'apple': 1, 'mustard': 5}, 'Slice the apple thin so it warms through.'),
        # low in carbs
        ('Chicken, avocado and feta salad', 14, {'chicken breast': 170, 'romaine': 100, 'avocado': 60, 'feta': 30, 'cucumber': 80, 'olive oil': 10, 'lemon juice': 10}, 'Leftover chicken works well here.'),
        ('Cheeseburger lettuce wraps', 14, {'ground beef': 180, 'romaine': 80, 'cheddar': 30, 'tomato': 60, 'onion': 20, 'mustard': 10}, 'Use the biggest lettuce leaves, two at a time.'),
        ('Baked salmon with asparagus and feta', 20, {'salmon': 180, 'asparagus': 200, 'feta': 25, 'olive oil': 5, 'lemon juice': 10}, 'It all goes on one tray.'),
        ('Steak with mushrooms and green beans', 14, {'sirloin': 220, 'mushrooms': 120, 'green beans': 120, 'butter': 10, 'olive oil': 5, 'garlic': 5}, 'Fry the mushrooms in the steak pan while the steak rests.'),
        ('Zucchini noodles with turkey and tomato sauce', 20, {'ground turkey': 190, 'zucchini': 200, 'crushed tomatoes': 100, 'parmesan': 20, 'olive oil': 10, 'garlic': 5, 'oregano': 1}, 'Warm the zucchini for only a minute or two, or it goes watery.'),
        ('Roast chicken thighs with cauliflower', 40, {'chicken thigh': 220, 'cauliflower': 220, 'parmesan': 15, 'olive oil': 12, 'paprika': 2, 'garlic': 5}, 'Add the parmesan for the last 10 minutes.'),
        ('Garlic butter shrimp with zucchini', 12, {'shrimp': 220, 'zucchini': 200, 'butter': 10, 'olive oil': 8, 'parmesan': 15, 'garlic': 5, 'lemon juice': 10}, 'The shrimp are done as soon as they turn pink.'),
        ('Coconut chicken curry with cauliflower', 25, {'chicken breast': 180, 'coconut milk': 100, 'cauliflower': 180, 'spinach': 60, 'canola oil': 5, 'curry powder': 5, 'garlic': 5, 'ginger': 5}, 'Cut the cauliflower small so it cooks in the sauce.'),
    ],
    'small': [
        ('Apple with peanut butter', 3, {'apple': 1, 'peanut butter': 20}, 'Easy to take with you.'),
        ('Greek yogurt with raspberries', 3, {'greek yogurt': 175, 'raspberries': 100}, 'Frozen raspberries work too.'),
        ('Cottage cheese and tomato rice cakes', 5, {'rice cakes': 2, 'cottage cheese': 120, 'tomato': 60}, 'Put it together just before you eat, so it stays crisp.'),
        ('Warm edamame', 5, {'edamame': 150}, 'Add a pinch of salt.'),
        ('Banana berry smoothie', 5, {'milk': 250, 'banana': 1, 'strawberries': 100, 'greek yogurt': 100}, 'Frozen berries make it cold and thick.'),
        ('Peanut butter, banana and honey toast', 5, {'bread': 1, 'peanut butter': 15, 'banana': 0.5, 'honey': 5}, 'Good an hour or two before training.'),
        ('Cottage cheese with pineapple', 3, {'cottage cheese': 175, 'pineapple': 120}, 'Canned pineapple in juice works too.'),
        ('Milk and banana shake', 3, {'milk': 300, 'banana': 1}, 'A frozen banana makes it thicker.'),
        # low in carbs
        ('Avocado with tuna and lemon', 5, {'tuna': 80, 'avocado': 75, 'lemon juice': 5}, 'Mash it all together, or fill the avocado half.'),
        ('Boiled eggs with cucumber and feta', 12, {'egg': 2, 'cucumber': 80, 'feta': 20}, 'Boil a few eggs at once; they keep for days in the fridge.'),
        ('Cheddar, almonds and cucumber', 3, {'cheddar': 35, 'almonds': 15, 'cucumber': 80}, 'Easy to pack.'),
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
            if not 0 < much <= MOST.get(key, 1e9): fail(f'{name}: {key} has no amount, or more than MOST allows')
            used[key] = True
            items.append([FOODS[key][0], round(much * ONE[key], 1) if key in PIECES else much] + ([much] if key in PIECES else []))
        kinds = [FOODS[key][3] for key in parts]
        meals.append({
            'id': ident, 'name': name, 'when': when, 'minutes': minutes, 'quick': minutes < 15, 'easy': sum(k != 'free' for k in kinds) <= 5,
            'whole': all(kinds), 'foods': items, 'tip': tip,
        })

if [len(rows) for rows in MEALS.values()] != [16, 47, 11]: fail('there should be 16 morning meals, 47 mains and 11 small ones')
if len({code for code, *_ in FOODS.values()}) != len(FOODS): fail('two foods share a number')
if set(MOST) - set(FOODS): fail(f'MOST names foods that are not used: {set(MOST) - set(FOODS)}')
if set(FOODS) - set(used): fail(f'not used in any meal: {", ".join(set(FOODS) - set(used))}')

# food number: [name shown, 1 if it counts as whole food, 1 if it is oil or seasoning, what it contains, one piece: [grams, one, several, step] or null, the most in one meal or null]
foods = {code: [shown, int(kind == 'whole'), int(kind == 'free'), contains.split(), [ONE[key], *PIECES[key][1:]] if key in PIECES else None, MOST.get(key)]
         for key, (code, _, shown, kind, contains) in FOODS.items()}
with open(out, 'w') as f:
    f.write('{"foods":{\n' + ',\n'.join(f'"{k}":{json.dumps(v, ensure_ascii=False)}' for k, v in foods.items()) + '\n},\n"meals":[\n'
            + ',\n'.join(json.dumps(m, ensure_ascii=False) for m in meals) + '\n]}\n')
print(f'{len(meals)} meals from {len(foods)} foods')
