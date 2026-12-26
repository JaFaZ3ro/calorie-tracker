"""Chooses the amount each everyday food opens on: ml for liquids, one piece for things eaten whole, grams for the rest.

Only the starting choice is made here. Every weight still comes from Health Canada's own measures, so no nutrition number changes.
start_for() gives [index] to open on that measure, ['g', 75] to open on typed grams, or ['ml', 250, index] to open on
typed millilitres, where the measure at that index says how much a millilitre weighs.
"""
import re

PLAIN_G = re.compile(r'^(\d+(?:\.\d+)?) ?g$', re.I)
PLAIN_ML = re.compile(r'^(\d+) ?ml$', re.I)
ANY_ML = re.compile(r'(\d+) ?ml\b', re.I)
has = lambda pattern, text: re.search(pattern, text, re.I)

# Not poured as they are: powders and dry mixes, unless the name says they were made up.
def is_dry(details):
    return has(r'\b(powder|dry|dehydrated|cubed|cube|crystals|granules|mix|not prepared)\b', details) and not has(r'\b(made|prepared|brewed|diluted|reconstituted|ready)\b|with (whole|2%|1%|skim|low fat)? ?milk|(water|whisky) .*added', details.replace('not prepared', ''))

# How many ml a liquid opens on, or None if it isn't one.
def liquid(name, group):
    base, _, details = name.partition(' (')
    if is_dry(details) or base.endswith('powder'): return None
    if group == 'Beverages':
        if has('concentrate', details) and not has(r'made|prepared|(?<!not )diluted|water|from concentrate', details): return 60
        if has(r'whisky|whiskey|\brum\b|vodka$|\bgin\b|liqueur|tequila|brandy', base) and not has('sour|cooler', base): return 45
        if has(r'dessert wine|\bsake\b|energy shot|espresso|daiquiri|margarita|whisky sour|cooking wine', name): return 60 if has('shot|espresso|cooking', name) else 90
        if has(r'\bwine\b|sangria|martini|cocktail$|pina colada', base) and not has('cooler|clam|cranberry', base): return 150
        if has(r'\bcola|soda|ginger ale|root beer|tonic|soft drink', name) and not has('scotch|pina', name): return 355
        if has(r'beer|cider|cooler|hard lemonade|malt beverage', base): return 341
        if has(r'syrup', base): return 250 if has('made with', details) else 15
        if has(r'cocoa powder|drink mix|flavour mix', base) and not has('with|made', details): return None
        return 250
    if group == 'Dairy and Egg Products':
        if has(r'cheese|yogurt(?! drink)|^egg|omelet|sour cream|^butter$|whipped|frozen yogurt|dessert', base):
            return 60 if has(r'cheese (sauce|fondue)', base) else 250 if has('eggnog', base) else None
        if has('chocolate syrup', base): return 250 if has('made with', details) else 15
        if has(r'evaporated|condensed|table cream|whipping cream|light cream|half and half|cream substitute|whitener|butter oil', base): return 15
        if has(r'milk|kefir|yogurt drink|eggnog|milkshake|whey', base): return 250
        return None
    if group == 'Fats and Oils':
        if has(r'spread|margarine|shortening|tallow|lard|\bfat$|drippings|cocoa butter|lecithin', base) and not has('sandwich', base): return None
        return 15
    if group == 'Soups, Sauces and Gravies':
        if has(r'\bdip$|wasabi|horseradish|adobo', base): return None
        if has(r'soup|broth|stock|chowder|gumbo|borscht|consomm', base) and not has('soup base', base): return 250
        if has(r'gravy|white sauce|cheese sauce|nacho|cheese and salsa|hollandaise|peanut sauce|enchilada|pesto|b[ée]arnaise|curry', base): return 60
        if has(r'pasta|spaghetti|ros[ée]|cream sauce|alfredo', base): return 125
        if has(r'salsa', base): return 30
        return 15
    if group == 'Fruits and fruit juices':
        if has(r'(lemon|lime) juice$', base): return 15
        if has(r'concentrate, not diluted', details): return 60
        return 250 if has(r'juice$|nectar$|smoothie', base) or has(r'(^|, )(juice|nectar)(,|\)|$)', details) else None
    if group == 'Vegetables and Vegetable Products':
        if has(r'ketchup', base): return 15
        if has(r'^(carrot|tomato|vegetable|tomato and vegetable) juice', base): return 250
        return 125 if base == 'Tomato sauce' else 60 if base == 'Pizza sauce' else None
    if group == 'Nuts and Seeds':
        return 250 if base == 'Coconut water' else 60 if base in ('Coconut milk', 'Coconut cream') else None
    if group == 'Sweets':
        if has(r'^nuts in|hazelnut|coated|cand(y|ies)|bar\b', base): return None
        return 15 if has(r'syrup$|^honey|molasses|topping$|dulce de leche', base) else None
    if group == 'Spices and Herbs':
        return 15 if has('vinegar', base) else 5 if has(r'extract|^mustard$', base) and not has('seed', name) else None
    if group == 'Legumes and Legume Products':
        return 15 if has(r'whitener|soy sauce', base) else 250 if has(r'^soy (milk|beverage)|^liquid', base) else None
    if group == 'Babyfoods': return 125 if has(r'juice|formula', base) else None
    if group == 'Fast Foods': return 250 if has(r'smoothie|shake|coffee|hot chocolate|cola|juice', base) else None
    return None

# Measures that are one natural helping, best first, with the lightest and heaviest that still make sense.
PIECES = {
    'Baked Products': (8, 230, [r'^1 (medium|regular)\b', r'^1 medium', r'^1 slice$', r'^1 slice, medium', r'^1 slice \(', r'^1 thin slice',
        r'^1 doughnut', r'^1 fritter', r'^1 (cookie|muffin|roll|bar|tortilla|round|snack cake|sweet roll|bun|tart|donut|crepe|crêpe|turnover|bagel|pie|stick|danish|hush ?puppy|square|sandwich|pastry|doughnut|biscuit|waffle|toast|cone|croissant|section|triple|rectangle)\b', r'^1 pancake', r'^1 piece', r'^1 small bagel',
        r'^1/8 (pie|cake|ring)', r'^1/6 pie', r'^1/(9|10|12) cake', r'^1/8 crust', r'^1/6 crust', r'^1 shell', r'^1 serving$', r'^(3|4|5|6) (medium )?(crackers|cookies)', r'^2 medium cookies', r'^4 toasts', r'^10 saltines', r'^15 (small )?crackers', r'^2 biscuits', r'^1 small$', r'^1 large$', r'^1 mini', r'^1 cracker', r'^1/2 pita']),
    'Fast Foods': (15, 450, [r'^1 (burger|sandwich|sub|hotdog|taco|burrito|croissant|biscuit|muffin|quesadilla|sundae|cone|pastry|slice|stick|tortilla)\b', r'^1/[68] of', r'^1 medium', r'^1 regular', r'^6 pieces', r'^1 piece', r'^(5|2) sticks', r'^8-9 rings', r'^5 hush', r'^2 large eggs', r'^2 (slices|burritos)', r'^1 small', r'^10 pieces', r'^20 strips', r'^15-20', r'^1 serving$']),
    'Mixed Dishes': (20, 450, [r'^1 (sandwich|burrito|turnover|roll|quesadilla|patty|samosa|fajita|enchilada|medium)\b', r'^1/[684] ', r'^1 piece', r'^1 (square|stick)', r'^3 pierogies', r'^(6|5|3) pieces', r'^1 order', r'^1 package$', r'^1 small']),
    'Snacks': (8, 130, [r'^1 (bar|square|cake|packet|pretzel|medium|strip)\b', r'^1 small bag', r'^1 large']),
    'Sweets': (8, 130, [r'^1 (bar|pop|pudding cup|sandwich|cone|square|patty|peanut butter cup|piece|stick)\b', r'^1 (small|regular|medium)$']),
    'Breakfast cereals': (15, 350, [r'^1 (packet|pouch|biscuit)', r'^2 (biscuits|muffets)']),
    'Sausages and Luncheon meats': (20, 160, [r'^1 (sausage|link|wiener|patty|cheesefurter|jumbo|stick)', r'^1 (regular|thick wiener|large link)']),
    'Legumes and Legume Products': (25, 160, [r'^1 (patty|link|wiener|fillet)']),
    'Finfish and Shellfish Products': (25, 150, [r'^1 (cake|fritter)$']),
    'Babyfoods': (5, 180, [r'^1 small container', r'^1 (cookie|rusk|piece)', r'^2 cookies', r'^1 large container', r'^1 frozen']),
    'Soups, Sauces and Gravies': (2, 60, [r'^1 packet', r'^1 cube', r'^1 individual', r'^1 unprepared']),
    'Beverages': (1, 60, [r'^1 (envelope|scoop|serving|packet|portion)', r'^2 heaping', r'^2 Table']),
    'Spices and Herbs': (.3, 5, [r'^1 packet']),
}
SPOONED = [(r'^protein powder', 60), (r'^nuts in syrup', 15), (r'^(jams?|jelly|orange marmalade|marmalade|apple butter|maple butter|tomato paste)\b', 15), (r'icing|glaze|sour cream', 30), (r'sweetener|sugar$|fructose', 5)]
MEAT = {'Poultry Products', 'Beef Products', 'Pork Products', 'Lamb, Veal and Game'}
# For solids Health Canada gives no gram serving for: the volume whose weight is used instead.
USUAL_ML = {'Mixed Dishes': 250, 'Cereals, Grains and Pasta': 125, 'Breakfast cereals': 250, 'Soups, Sauces and Gravies': 15, 'Spices and Herbs': 5, 'Beverages': 15, 'Fats and Oils': 15, 'Nuts and Seeds': 60, 'Babyfoods': 60, 'baby cereal': 15}

def piece(name, group, measures):
    base, _, details = name.partition(' (')
    if group == 'Mixed Dishes' and has(r'\b(dry|mix|unprepared)\b', name): return None
    low, high, wanted = PIECES.get(group, (0, 0, []))
    if group == 'Dairy and Egg Products':
        if has(r'^egg\b|\begg$|omelet', base): low, high, wanted = 10, 200, [r'^1 large egg', r'^1 egg$', r'^10 eggs$', r'^1 yolk', r'^1 (slice|piece|serving)', r'^2 (large )?eggs', r'^2 egg yolks', r'^3 egg whites', r'^4 egg yolks', r'^1 medium egg']
        elif has('cheese', base): low, high, wanted = 15, 60, [r'^1 (regular )?slice', r'^1 stick'] if has('processed|slice|string|product|imitation', name) else []
    elif group == 'Fruits and fruit juices' and not has(r'canned|dried|dehydrated|frozen|stewed|juice|cooked', details):
        low, high, wanted = 30, 380, [r'^1 medium', r'^1 fruit', r'^1 [a-z]+ \(', r'^1 (medium )?wedge', r'^1/2 (medium|fruit)', r'^1 (slice|stalk|small|large)', r'^2 (medium )?(fruits?|figs)', r'^1/4 fruit', r'^1/8 fruit', r'^1/10 fruit']
    elif group == 'Vegetables and Vegetable Products' and not has(r'canned|dried|dehydrated|frozen|slices|chopped|mashed|sprout', details):
        low, high, wanted = 40, 280, [r'^1 medium(?! leaf)', r'^1 potato medium', r'^1 potato \(6', r'^1 potato', r'^1 ear, medium', r'^1 (carrot|pepper|tomato|onion|parsnip|beet|pancake|eggplant)\b', r'^1 (small|large)$'] if not has(r'^(squash|pumpkin|cabbage|broccoli|rutabaga)', base) else []
    elif group in MEAT or group == 'Pork Products':
        if has('bacon', base): low, high, wanted = 5, 40, [r'^1 slice cooked', r'^2 slices', r'^3 slices', r'^1 (medium )?slice']
        elif has(r'patty|patties|nugget|breaded|burger|strips|corn dog|stick', name): low, high, wanted = 15, 180, [r'^1 (patty|piece|stick)', r'^5 pieces']
    for pattern in wanted:
        for i, (label, grams) in enumerate(measures):
            if has(pattern, label) and low <= grams <= high and not has(r'liquid|\bdough\b|food guide|package\b(?<!^1 package)', label): return i
    return None

def start_for(name, group, measures):
    ml = liquid(name, group)
    if ml:
        # What does a millilitre weigh? The amount closest to 250 ml says it best; else a can or bottle.
        poured = [(abs(int(m[1]) - 250), i) for i, (label, _) in enumerate(measures) if (m := PLAIN_ML.match(label))]
        poured = poured or [(0, i) for i, (label, _) in enumerate(measures) if (m := ANY_ML.search(label)) and int(m[1]) > 0 and has(r'^1 (can|bottle|container)', label)]
        for _, i in sorted(poured):
            weighs = measures[i][1] / int(ANY_ML.search(measures[i][0])[1])
            if .68 <= weighs <= 1.7: return ['ml', ml, i]
    base = name.partition(' (')[0]
    i = piece(name, group, measures)
    if i is not None: return [i]
    if base.endswith((' fat', 'blubber', 'Ghee')) or has(r'(^|, )fat(,|\)|$)(?! sugar)', name.partition(' (')[2]): return ['g', 10] # pure fat, used by the spoon
    if group == 'Dairy and Egg Products' and base.lower().endswith('yogurt'): return ['g', 175]
    servings = [float(m[1]) for label, _ in measures if (m := PLAIN_G.match(label))]
    if group == 'Spices and Herbs' and not has('fresh', name): servings = []
    if servings:
        if group == 'Dairy and Egg Products' and has('cheese', name) and 30 in servings: g = 30
        else: g = max(servings)
        return ['g', int(g) if g == int(g) else g]
    if group == 'Babyfoods' and has('cereal', base): group = 'baby cereal' if not has('made with|ready', name) else 'made up'
    if group == 'Dairy and Egg Products' and has('cheese', name) and not has('ricotta|fondue|sauce', name): return ['g', 30]
    want = next((ml for pattern, ml in SPOONED if has(pattern, base)), USUAL_ML.get(group, 125))
    volumes = [(abs(int(m[1]) - want), i) for i, (label, _) in enumerate(measures) if (m := ANY_ML.match(label))]
    if volumes:
        grams = measures[min(volumes)[1]][1]
        return ['g', 5 * round(grams / 5) if grams >= 20 else round(grams) if grams >= 10 else round(grams, 1) or .1]
    guide = [m[1] for label, _ in measures if (m := re.search(r'food guide serving = (\d+)g', label))]
    return ['g', int(guide[0]) if guide else 100]
