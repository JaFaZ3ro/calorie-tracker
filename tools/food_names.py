"""Turns Health Canada's catalogue names into everyday ones. Only names change, never numbers.

    Banana, raw                                   ->  Banana (raw)
    Cheese, cheddar, reduced fat                  ->  Cheddar cheese (reduced fat)
    Chicken, broiler, breast, meat, roasted       ->  Chicken breast (roasted, no skin)

The rule for every food: what you would call it first, then the details in brackets, how it is cooked or stored first.
Details that rarely matter are left out, but come back when two foods would otherwise share a name.
"""
import collections, re

def split(text):
    """Splits at commas, but not at commas inside brackets."""
    out, depth, cur = [], 0, ''
    for ch in text:
        if ch == '(': depth += 1
        if ch == ')': depth = max(0, depth - 1)
        if ch == ',' and not depth: out.append(cur.strip()); cur = ''
        else: cur += ch
    return [s for s in out + [cur.strip()] if s]

bare = lambda s: re.sub(r'\s+', ' ', re.sub(r'\s*\([^()]*\)', '', s)).strip()  # without bracketed synonyms
low = lambda s: s if s[:2] == s[:2].upper() or PROPER.match(s) or re.search(r'[a-z] [A-Z]|[a-z][A-Z]', s) else s[:1].lower() + s[1:]
cap = lambda s: s[:1].upper() + s[1:]
PROPER = re.compile(r"(M&M|Reese|Rolo|Starburst|Skittles|York|After Eight|Hershey|Weetabix|Compliments|Kashi|Robin Hood|Barbara|Equal|Splenda|Creamsicle|Red River|Hawaiian|Deluxe|Italian|French|Greek|Swiss|Canad|Chinese|Japanese|Indian|Mexican|Spanish|Atlantic|Pacific|New Zealand|Indigenous|Vitamin|Quaker|Kellogg|Post\b|General|Nature|President|Rogers|Jordans|Boston|Irish|Russian|Caesar|Thousand|Alfredo|Asian|American|European|Bavarian|Polish|Montreal|Black Forest|English|Dutch|Hungarian|Genoa|Vienna|Manhattan|New England|Nissin|Clif|Rice Krisp|Sunchips|Valencia|Virginia|Welsh|Worcestershire|Tex Mex|Balkan|Mediterranean|Granny|Golden Del|Red Del|Gala|Fuji|Bartlett|Brussels|Kung|Salisbury|Oktoberfest|Scotch)")

# Left out unless needed to tell two foods apart.
NOISE = {s.lower() for s in '''all classes|broiler|mixed species|common|commercial|all types|all stages|composite cuts|composite|mature seeds|jarred|
Canadian|Indigenous|ready to eat|ready-to-eat|separable|unspecified|total edible|not further specified|domesticated|raw or frozen|jarred or frozen|
jarred and frozen|whole cut|wholesale cuts|variety meats and by-products|refrigerated and/or shelf-stable|all commercial varieties|fluid|table|
household|bottled|all varieties|domestic|type|immature seeds|uncooked mix|fortified|0mm (0) trim|0mm trim|3mm (1/8) trim|3mm trim (1/8'')|3mm trim|
meat|total|unspecified oil|liquid from coconut'''.replace('\n', '').split('|')}

DETAILS = {  # catalogue wording: plain wording
    'lean and fat': 'with fat', 'separable lean and fat': 'with fat', 'lean': 'lean only', 'separable lean only': 'lean only',
    'meat and skin': 'with skin', 'meat only': 'no skin', 'flesh and skin': 'with skin', 'flesh': 'no skin', 'boiled with skin': 'boiled, with skin',
    'boiled without skin': 'boiled, no skin', 'without skin': 'no skin', 'without peel': 'no peel', 'with peel': 'with peel',
    'solids and liquid': 'with the liquid', 'drained solids': 'drained', 'drained solids with bone': 'drained, with bone', 'solid and liquid': 'with the liquid',
    'water pack': 'in water', 'juice pack': 'in juice', 'syrup pack': 'in syrup', 'light syrup pack': 'in light syrup', 'heavy syrup pack': 'in heavy syrup',
    'extra heavy syrup pack': 'in extra heavy syrup', 'extra light syrup pack': 'in extra light syrup', 'extra heavy syrup': 'in extra heavy syrup', 'heavy syrup': 'in heavy syrup',
    'baked or broiled': 'baked or broiled', 'unprepared': 'not prepared', 'water added': 'made with water', 'prepared with water': 'made with water',
    'dry mix': 'from a mix', 'ready-to-serve': 'ready to serve', 'ready-to-drink': 'ready to drink', 'ready to drink': 'ready to drink', 'ready-to-heat': 'ready to heat',
    'ready-to-bake / fry': 'ready to cook', 'ready-to-bake': 'ready to bake', 'dehydrated (low moisture)': 'dehydrated', 'salt added': 'with salt', 'with salt': 'with salt',
    'added salt': 'with salt', 'unsalted': 'no salt', 'without salt': 'no salt', 'no salt added': 'no salt', 'sugar added': 'with sugar', 'added sugar': 'with sugar',
    'no added sugar': 'no added sugar', 'vitamin c added': 'with vitamin C', 'added vitamin c': 'with vitamin C', 'with added vitamin c': 'with vitamin C',
    'without added vitamin c': 'no added vitamin C', 'without vitamin c': 'no added vitamin C', '2% m.f. milk added': 'made with 2% milk', 'whole milk added': 'made with whole milk',
    'mixed species': 'mixed kinds', 'composite cuts': 'mixed cuts', 'composite': 'average', 'all classes': 'any type', 'broiler': 'young bird', 'meat': 'meat only',
    'unblanched': 'skins on', 'blanched': 'skins off', '0mm (0) trim': 'outer fat trimmed off', '0mm trim': 'outer fat trimmed off', '3mm (1/8) trim': 'thin edge of fat',
    "3mm trim (1/8'')": 'thin edge of fat', '3mm trim': 'thin edge of fat', 'calorie-reduced': 'reduced calorie', 'low calorie': 'low calorie', 'frozen concentrate': 'frozen concentrate',
    'undiluted': 'not diluted', 'mature seeds': 'mature beans', 'immature seeds': 'fresh beans', 'no fat added': 'no added fat', 'unheated': 'not heated', 'pre-cooked': 'pre-cooked',
    'thick/regular crust': 'thick or regular crust', 'sulphured': 'with sulphites', 'commercial': 'store-bought', 'domesticated': 'farm-raised', 'fluid': 'liquid',
    'indigenous': 'Indigenous food', 'heated in oven': 'oven heated', 'all flavours': 'any flavour', 'chocolate flavour': 'chocolate', 'vanilla flavoured': 'vanilla',
    'fruit flavoured': 'fruit flavour', 'fruit flavour': 'fruit flavour', 'all stages': 'any stage', 'glutinous': 'sticky', 'ready to eat': 'ready to eat', 'extra lean': 'extra lean',
    'liquid from coconut': '', 'table': 'table', 'household': 'household', 'all types': 'any type', 'canadian': 'Canadian', 'restaurant prepared': 'restaurant', 'common': 'common type',
    'jarred': 'in a jar', 'separable fat': 'fat only', 'full-fat': 'full fat', 'oil-roasted': 'oil roasted', 'hashed brown': 'hash brown', 'fortied with calcium and iron': 'fortified with calcium and iron',
}
COOKED = r"(raw|cooked|boiled|steamed|baked|broiled|roasted|braised|stewed|simmered|fried|grilled|toasted|poached|scrambled|microwaved|sautéed|stir-fried|pan-fried|deep-fried|french-fried|smoked|pickled|cured|canned|frozen|dried|dry|dehydrated|heated|reheated|uncooked|not cooked|not prepared|prepared|fresh|sprouted|boiled or steamed|baked or broiled|dry roasted|oil roasted|breaded and fried|batter dipped|flour coated|rotisserie|brewed|instant|powder|powdered|condensed|unbaked|not heated|aged|mashed|candied|puree|ready to (?:serve|drink|heat|cook|bake)|frozen concentrate|not diluted|diluted|made with .*|from a mix|dry mix|liquid|pre-cooked|homemade|restaurant|chilled|with the liquid|drained|refrigerated)"
STATE = re.compile(rf'^{COOKED}\b', re.I)
LAST = re.compile(r'\b(salt|sodium|sugar|sweeten|unsweeten|vitamin|fortified|calcium|enriched|fibre|salted)', re.I)
BRAND = re.compile(r"^(Quaker|Kellogg's|Post|General Mills|Nature's Path|President's Choice|Blue Menu|Rogers|Robin Hood|Barbara's Bakery|Jordans|Compliments|Kashi|Dare|Christie|Nabisco|Our Compliments|Nestlé|Hershey.*|Clif.*|Weetabix|Dorset|Weetabix|Compliments|Kashi|Robin Hood|Barbara|Equal|Splenda|Reddi Wip|Cracker Barrel|Purity|Dan-D-Pak|Bob's Red Mill|Sunny Boy|Red River|Cream of Wheat|Roger's)$", re.I)
VARIETY = re.compile(r'^(red|green|yellow|white|purple|black|blue|orange|pink|golden|brown|sweet|sour|wild|baby|savoy|napa|chinese|japanese|asian|french|scotch|hot|jalapeno|banana|serrano|ancho|chili|hungarian|pasilla|shiitake|enoki|oyster|straw|portabella|maitake|chanterelle|morel|welsh|spring|young green|sun-dried|russet|curly|bosc|bartlett|red anjou|green anjou|granny smith|golden delicious|red delicious|gala|fuji|zante|medjool|japanese style|thompson seedless|ripe|concord|horned|cherry|grape|seedless|navel|valencia|pink or red|leaf|romaine|iceberg|butterhead|boston|english|common|garden|swede|prairie|tart|purple passion|california|florida|prickly|new zealand|globe|daikon|oriental|hawaiian style|white icicle|green or red|hot chili|red or white|savoy|purple-fleshed|butter|dandelion|cos)$', re.I)
ORGAN = re.compile(r'^(liver|heart|kidneys?|tongue|brains?|lungs|spleen|pancreas|thymus|tripe|suet|ears|feet|tail|jowl|stomach|skin|fat|blubber|eggs|roe|blood|intestines?|marrow|giblets|gizzard|neck|back|breast|wing|thigh|leg|drumstick|ribs|head|bones?|cheeks?|flippers?|nose|hooves|meat, dried)$', re.I)

COUNTRY = {'mexican', 'asian dish', 'indian dish'}
def meat(animal, s):
    """Beef, pork, veal and lamb: the most exact cut, without the larger section it comes from."""
    s, extra = list(s), []
    for w in list(s):
        if animal == 'lamb' and w == 'frozen': s.remove(w); continue  # all New Zealand lamb is sold frozen
        if w.lower() in ('new zealand', 'canadian', 'milk-fed', 'grain-fed'): s.remove(w); extra.append(w)
    if not s: return animal, extra
    a = s[0].lower()
    if a == 'ground': 
        if len(s) > 1 and s[1] in ('lean', 'extra lean', 'regular', 'medium'): return f'{s[1]} ground {animal}', s[2:] + extra
        return f'ground {animal}', s[1:] + extra
    if a == 'cured':
        b = s[1] if len(s) > 1 else ''
        if bare(b).lower() in ('ham', 'bacon', 'corned beef', 'salt pork', 'back bacon', 'pastrami', 'ham patties', 'breakfast strips', 'dried beef'): return bare(b), s[2:] + extra
        return f'cured {animal} {b}'.strip(), s[2:] + extra
    if a in ('mechanically deboned', 'mechanically separated'): return animal, s + extra
    primal = {'hip', 'chuck', 'loin', 'rib', 'shoulder', 'leg', 'flank', 'brisket', 'leg (round)', 'sirloin', 'foreshank'}
    if a in primal and len(s) > 1 and re.search(r'roast\b|steak|chop|tenderloin|ribs|eye|strip loin|osso buco|cutlet|kabob|scallopini', s[1]) and s[1] not in ('roasted',):
        cut, rest = bare(s[1]), s[2:]
        if cut == 'tenderloin' and rest and rest[0] in ('roast', 'steak'): cut += ' ' + rest.pop(0)
        if cut in ('centre cut',): cut = re.search(r'\((.*?)\)', s[1]).group(1)
        return f'{animal} {cut}', rest + extra
    if a in ('composite cuts', 'lean and fat', 'separable fat', 'wholesale cuts'):
        if len(s) > 1 and re.search('stewing|steak/roast', s[1]): return ('stewing beef' if 'stewing' in s[1] else f'{animal} steak or roast'), [s[0]] + s[2:] + extra
        return animal, s + extra
    if a in ('oriental style', 'pickled', 'variety meats and by-products'): return animal, s + extra
    if a.startswith('cubed for'): return f'{animal} cubes', [bare(s[0]).replace('cubed ', '')] + s[1:] + extra
    if a == 'side ribs centre cut (spareribs)': return f'{animal} spareribs', s[1:] + extra
    return f'{animal} {bare(s[0])}', s[1:] + extra

def poultry(bird, s):
    s = list(s)
    if s and s[0].startswith('cornish'): return 'cornish game hen', s[1:]
    birds = [w for w in s if w in ('all classes', 'broiler', 'roasting', 'stewing', 'capon', 'hen', 'tom', 'domesticated') or w.startswith(('wild', 'young duckling', 'duckling'))]
    s = [w for w in s if w not in birds]
    names = {'roasting': 'roasting bird', 'stewing': 'stewing bird', 'hen': 'from a hen', 'tom': 'from a tom'}
    birds = [names.get(b, bare(b)) for b in birds]
    name = bird
    if s:
        m = re.match(r'(light meat|dark meat|light or dark meat)\b\s*(.*)', s[0])
        if m: name, s[0] = f'{bird} {m.group(1)}', {'': 'no skin', 'only': 'no skin', 'and skin': 'with skin'}.get(m.group(2), m.group(2))
        elif s[0] in ('breast', 'wing', 'thigh', 'leg', 'drumstick', 'back', 'neck', 'liver', 'heart', 'gizzard', 'giblets', 'feet', 'bacon', 'skin only', 'skin', 'fat', 'egg', 'separable fat', 'giblets and neck'):
            name = f"{bird} {s[0].replace(' only', '').replace('separable ', '')}"; s = s[1:]
        elif s[0] == 'ground': name = f'ground {bird}'; s = s[1:]
        elif s[0].startswith('sautéed with almonds'): name = 'almond chicken'; s = s[1:]
    if 'meat' in s and 'skin' in s: s = [w for w in s if w not in ('meat', 'skin')]; s = ['with skin, giblets and neck' if w == 'giblets and neck' else w for w in s]
    s = ['no skin' if w == 'meat' else w for w in s]
    return name, s + birds

def produce(head, s):
    front = []
    while s and VARIETY.match(bare(s[0])) and len(front) < 2: front.append(bare(s[0])); s = s[1:]
    front = ['' if w == 'common' else w for w in front]
    return ' '.join(low(w) for w in front + [low(head)] if w), s

HEADS = {'yogourt (yogurt)': 'yogurt', 'yogourt (yogurt) beverage': 'yogurt drink', 'doughnut (donut)': 'donut', 'icing (frosting)': 'icing', 'wiener (frankfurter)': 'wiener',
         'wiener (cheesefurter)': 'cheese wiener', 'okra (gumbo)': 'okra', 'jew\'s ear (cloud or wood ear)': 'wood ear mushroom', 'dessert topping (non dairy)': 'whipped topping',
         'coffee whitener (non dairy)': 'coffee whitener', 'milkshake (fast food)': 'fast food milkshake', 'waterchestnuts': 'water chestnuts', 'jujube (chinese date)': 'jujube',
         'leeks (bulb and lower-leaf portion)': 'leeks', 'coconut milk (liquid from grated meat and water)': 'coconut milk', 'coconut cream (liquid from grated meat)': 'coconut cream',
         'coconut water (liquid from coconut)': 'coconut water', 'roll (kaiser)': 'kaiser roll', 'tomato ketchup (catsup)': 'ketchup', 'crusteceans': 'crustaceans', 'deli-meat': 'deli-meat', 'deli meat': 'deli-meat',
         'chickpeas (garbanzo beans, bengal gram)': 'chickpeas', 'wonton wrapper (egg roll wrapper)': 'wonton wrapper', 'meal replacement (cereal)': 'meal replacement cereal',
         'tangerine (mandarin) juice': 'tangerine juice', 'tangerine (mandarin)': 'tangerine', 'broccoli raab (rapini)': 'rapini', 'soy sauce (made with soy and wheat)': 'soy sauce',
         'dulce de leche (caramelized milk)': 'dulce de leche', 'candied foods': 'candied', 'candied': 'candied', 'grape leaves (vine leaves)': 'grape leaves', 'tomato products': 'tomato', 'chickpea flour (besan)': 'chickpea flour',
         'non-alcoholic': 'non-alcoholic', 'pasta (spaghetti macaroni)': 'pasta', 'coconut meat': 'coconut'}

FISH_KIND = re.compile(r'^(salmon|trout|tuna|mackerel|cod|herring|ocean perch|perch|pike|halibut|eel|pollock|catfish|sunfish|whitefish|smelt|sea bass|bass|flatfish|mullet|haddock|pickerel|sturgeon|sardine|roe|caviar|char|rockfish|crab|shrimp|lobster|clam|oyster|mussel|scallop|snail|squid)', re.I)
ENDS = {'cheese': 'cheese', 'cookie': 'cookie', 'cracker': 'crackers', 'cake': 'cake', 'pie': 'pie', 'muffin': 'muffin', 'pancake': 'pancake', 'waffle': 'waffle', 'bagel': 'bagel',
        'roll': 'roll', 'bread': 'bread', 'sausage': 'sausage', 'sauce': 'sauce', 'gravy': 'gravy', 'icing': 'icing', 'donut': 'donut', 'cake mix': 'cake mix', 'danish pastry': 'danish',
        'english muffin': 'English muffin', 'pie crust': 'pie crust', 'dip': 'dip', 'burrito': 'burrito', 'egg roll': 'egg roll', 'taquito': 'taquito', 'tamale': 'tamale', 'turnover': 'turnover',
        'vinegar': 'vinegar', 'milkshake': 'milkshake', 'fast food milkshake': 'fast food milkshake', 'pizza': 'pizza', 'wiener': 'wiener', 'malted milk': 'malted milk', 'fish oil': 'oil', 'juice drink': 'juice drink', 'sweet roll': 'sweet roll',
        'croissant': 'croissant', 'biscuit': 'biscuit', 'pâté': 'pâté', 'strudel': 'strudel', 'yogurt drink': 'yogurt drink', 'sports drink': 'sports drink', 'vitamin water': 'vitamin water',
        'toaster pastry': 'toaster pastry', 'lemonade': 'lemonade', 'meat stick': 'meat stick', 'beverage mix': 'drink mix', 'drink': 'drink', 'energy drink': 'energy drink', 'cheesecake': 'cheesecake',
        'squash': 'squash', 'granola bar': 'granola bar', 'candied': 'candied', 'pasta mix': 'pasta mix', 'meatless': '', 'sandwich': 'sandwich', 'salad': 'salad', 'seasoning mix': 'seasoning mix', 'peas': 'peas', 'beans': 'beans'}
ALONE = re.compile(r'(\bcheese|cookies?|crackers?|cake|pie|muffin|bread|sausage|sauce|dressing|gravy|soup|salsa|mustard|mayonnaise|pesto|guacamole|bannock|brownie|macaroon|gingerbread|shortcake|toast|matzo|crispbread|focaccia|paratha|naan|chapati|roti|tourtiere|curds|biscuit|challah|wafers?|kielbasa|chorizo|merguez|wurst|fruitcake|square|cruller|adobo fresco|salami|wrap|burger|bun|dough|drink|beverage|ladyfingers?|shortbread|bar|cornbread|bagel|waffle crips|pudding|baklava|matzo)$', re.I)

# Catalogue names the rules cannot read: (start of the official name, everyday name). What follows is kept as details.
SPECIAL = [(re.compile('^' + a, re.I), b) for a, b in [
    (r'Fast foods, submarine sandwich on white bread, turkey, roast beef and ham with', 'Turkey, roast beef and ham submarine sandwich::with'), (r'Milkshake \(fast food\), (\w+)', r'\1 milkshake, fast food'), (r'Deli-meat, salami \((Hungarian|Genoa)\)', r'\1 salami, deli meat'), (r'Fish, flatfish \(.*?\)', 'Flounder, sole or plaice::'), (r'Tangerine,? \(mandarin\) juice', 'Mandarin or tangerine juice'), (r'Tangerine,? \(mandarin\)', 'Mandarin or tangerine'),
    (r'Pitahaya \(.*?\)', 'Dragon fruit'), (r'Carambola \(.*?\)', 'Star fruit'), (r'Potato, boiled without skin, flesh', 'Potato, boiled without skin'), (r'Potato, boiled with skin, flesh', 'Potato, boiled in its skin then peeled'), (r'Potato, boiled with skin, skin only', 'Potato skin, boiled'), (r'Vegetable oil, corn, peanut and olive', 'Corn, peanut and olive oil::'), (r'Deli-meat, chicken breast \(honey glazed\)', 'Honey glazed chicken breast, deli meat'), (r'Soybeans, mature seeds, sprouted(?:, bean sprouts)?', 'Soybean sprouts'), (r'Peas, mature seeds, sprouted', 'Pea sprouts'), (r'Lentils, sprouted', 'Lentil sprouts'),
    (r'Pizza, partially skimmed cheese and (\w+)', r'Cheese and \1 pizza, part-skim cheese'), (r'Pizza, partially skimmed cheese', 'Cheese pizza, part-skim cheese'), (r'Pizza, soy and dairy free cheeses', 'Pizza, soy and dairy free cheeses'),
    (r'Wheat, vital wheat gluten', 'Vital wheat gluten'), (r'Grains, wheat, kamut khorasan', 'Kamut wheat'), (r'Rice, white and wild', 'White and wild rice'), (r'Game meat, boar, wild', 'Wild boar'), (r"Rice, cheese flavour", 'Cheese-flavoured rice'),
    (r'Breakfast, scrambled eggs & sausage with hashed brown potatoes', 'Scrambled eggs and sausage with hash browns, frozen meal'), (r'Chinese dish, beef and vegetable', 'Beef and vegetable stir fry, Chinese dish'),
    (r'Rice, spanish rice mix', 'Spanish rice, dry mix'), (r'Rice, spanish rice$', 'Spanish rice'), (r'Grains, rice, white with pasta and seasonings', 'White rice with pasta and seasonings'),
    (r'Frozen entree, pasta, tomato-based sauce \(.*?\)', 'Pasta with tomato-based sauce, includes pomodoro / arrabiata / marinara, frozen meal'), (r'Turnover, meat and cheese with tomato sauce', 'Meat and cheese turnover, with tomato sauce'),
    (r'Turnover, filled with egg, meat and cheese', 'Egg, meat and cheese turnover::'), (r'Beef, mechanically deboned', 'Beef, mechanically deboned'),
    (r'Frozen entree, Asian dish, beef, rice and vegetables', 'Beef with rice and vegetables, Asian dish, frozen meal'), (r'Pork, wholesale cuts, backfat', 'Pork back fat'), (r'Pork, wholesale cuts, belly', 'Pork belly'), (r'Pork, separable fat', 'Pork fat'),
    (r'Fast foods, breakfast, potatoes, hashed brown', 'Hash browns, fast food'), (r'Frozen entree, potatoes, scalloped, +with ham in a creamy sauce', 'Scalloped potatoes with ham, in a creamy sauce, frozen meal'),
    (r'Sweet roll, cheese', 'Cheese sweet roll'), (r'Bread, cheese', 'Cheese bread'), (r'Bread, sprouted wheat', 'Sprouted wheat bread,'), (r'Bar, milk and cereal', 'Milk and cereal bar'), (r'Cracker, roasted vegetable', 'Roasted vegetable crackers'),
    (r'Cracker, multigrain and multiseed', 'Multigrain and multiseed crackers'), (r'Pie, fried, fruit', 'Fried fruit pie'), (r'Pie, fried, cherry', 'Fried cherry pie'), (r'Pie, fried, lemon', 'Fried lemon pie'), (r'Cookie, turnover', 'Turnover cookie'),
    (r'Milk, fluid, human \(breast milk\)', 'Breast milk'), (r'Milk, fluid, flavours not chocolate or strawberry, 1% M.G.', '1% flavoured milk, not chocolate or strawberry'), (r'Alcohol, table wine, all \(.*?\)', 'Table wine, any type, 11.5% alcohol'),
    (r'Alcohol, table wine, light', 'Light wine'), (r'Alcohol, dessert wine, (sweet|dry)', r'Dessert wine, \1'), (r'Beverage mix, chocolate flavour', 'Chocolate drink mix'), (r'Beverage mix, carob flavour', 'Carob drink mix'), (r'Juice, cocktail, cranberry', 'Cranberry cocktail'),
    (r'Dessert, frozen, juice with cream', 'Frozen juice bar with cream'), (r'Dessert, frozen, juice, orange', 'Frozen orange juice bar'), (r'Dessert, frozen, pop, with', 'Ice pop, with'), (r'Drink, breakfast type, orange', 'Orange breakfast drink'),
    (r'Drink, (fruit|chocolate|orange|lemonade|fruit punch) flavour', r'\1-flavoured drink'), (r'Beverage, shake, high protein', 'Protein shake'), (r'Candies, bars / chips, (.*?chocolate)', r'\1 bar or chips'), (r'Candies, caramel$', 'Caramel candy'), (r'Candies, caramels, chocolate flavour roll', 'Chocolate caramel roll candy'),
    (r'Sweets, syrup, corn light', 'Light corn syrup'), (r'Dessert, frozen, ices, water, fruit', 'Fruit water ice'), (r'Dessert, frozen, ices, water, lime', 'Lime water ice'), (r'Dessert, frozen, ices, Italian', 'Italian ice'), (r'Dessert, rennin, tablets', 'Rennet tablets'),
    (r'Sweets, butter, ', 'Maple butter, '), (r'Dessert, frozen, made with skim milk, chocolate', 'Chocolate frozen dessert, made with skim milk'), (r'Candies, chocolate coated, reduced sugar', 'Chocolate coated candy, reduced sugar'),
    (r"Candies, Reese's, Fast Break", "Reese's Fast Break"), (r"Candies, Reese's, ", "Reese's "), (r'Sweets, chocolate, semisweet, made with butter', 'Semisweet chocolate, made with butter'), (r'Candies, chocolate, dark', 'Dark chocolate'), (r'Candies, chocolate, ', 'Chocolate, '),
    (r'Carbonated drinks, chocolate', 'Chocolate soda, soft drink'), (r'Soup \(sauce\), stock, cream', 'Cream sauce or soup base'), (r'Deli-meat, composite', 'Deli meat, average of several kinds'), (r'Guinea, ', 'Guinea hen, '), (r'Beans, legumes, mung \(green gram\)', 'Mung beans'),
    (r'Pasta, vermicelli, made from soy', 'Soy vermicelli noodles'), (r'Agutuk, Indigenous, fish/berry with seal oil \(.*', 'Agutuk / Alaskan ice cream, fish and berry with seal oil'), (r'Agutuk, Indigenous, fish with shortening \(.*', 'Agutuk / Alaskan ice cream, fish with shortening'),
    (r'Game meat, Indigenous, agutuk, meat-caribou \(.*', 'Agutuk / Alaskan ice cream, caribou meat'), (r'Snacks, peas, roasted', 'Roasted peas'), (r'Corn, dried, yellow', 'Yellow corn, dried'), (r'Chicken nuggets, macaroni in cheese sauce', 'Chicken nuggets, frozen meal, macaroni in cheese sauce'),
    (r'Nuts, simulated product', 'Imitation nuts'), (r'Energy bar, snack, Clif Kid Zbar', 'Clif Kid Zbar energy bar'), (r'Cheese food, imitation', 'Imitation cheese food'), (r'Spread, 20% butter / 80% canola oil', 'Butter and canola oil spread, 20% butter / 80% canola oil'),
    (r'Sandwich, wrap, chicken with vegetables and cheese', 'Chicken wrap with vegetables and cheese'), (r"Bread, 'fry bread', made with lard \(Navajo\)", 'Fry bread, made with lard, Navajo'), (r'Frybread, ', 'Fry bread, '), (r'Bagel, plain \(with onion, poppy seed and/or sesame seed\)', 'Bagel'),
    (r'Fast foods, breakfast, bagel, with (ham|egg), (.*)', r'Bagel with \1, \2::fast food'), (r'Biscuit, plain/buttermilk', 'Biscuit'), (r'Vegetables, mixed', 'Mixed vegetables'), (r'Vegetables, asian mix', 'Asian mixed vegetables'), (r'Vegetables, broccoli and cauliflower', 'Broccoli and cauliflower'),
    (r'Tortilla, ready-to-bake / fry, (corn|flour|whole grain \(whole wheat\)|whole wheat)', r'\1 tortilla, ready to cook'), (r'Gooseberry raw', 'Gooseberry, raw'), (r'Cherry sour, red', 'Cherry, sour, red'), (r'Cheese, (?:cream cheese product)', 'Cream cheese product'), (r'Cheese, strings', 'String cheese'), (r'Cheese, curds', 'Cheese curds'),
    (r'Cheese, parmesan fondue', 'Parmesan fondue'), (r'Cheese, mozzarella/pizza mozzarella \((.*?)\)', r'Mozzarella cheese, \1'), (r'Cheese, Tex Mex blend', 'Tex Mex cheese blend'), (r'Cheese, Italian style blend', 'Italian-style cheese blend'), (r'Cheese, pizza blend', 'Pizza cheese blend'), (r'Cheese, cheddar and mozzarella blend', 'Cheddar and mozzarella cheese blend'), (r'Cheese, limburger', 'Limburger cheese'), (r'Cheese, cheddar or colby type', 'Cheddar or colby cheese'),
    (r'Yogourt \(yogurt\) parfait, with fruit and granola', 'Yogurt parfait with fruit and granola'), (r'Non-alcoholic, wine', 'Non-alcoholic wine'), (r'Carbonated drinks, pepper type', 'Pepper-type soda, soft drink'), (r'Energy drink, shot', 'Energy shot'), (r'Energy drink, coffee flavours', 'Coffee energy drink'), (r'Energy drink, tea flavoured', 'Tea energy drink'), (r'Juice drink, cranberry-apple low calorie', 'Cranberry-apple juice drink, low calorie'),
    (r'Plant-Based Beverage, Almond and Coconut Beverage, Plain, Unsweetened, Fortified, refrigerated', 'Almond and coconut milk, plain, unsweetened, fortified, refrigerated, plant-based'), (r'Dairy and Plant-based beverage, dairy and soy protein beverage', 'Dairy and soy protein drink'), (r'Tea and Plant-based beverage, tea and soy protein beverage', 'Tea and soy protein drink'), (r'Malted milk, natural flavour', 'Malted milk, plain flavour'), (r'Malted milk, chocolate flavour', 'Chocolate malted milk'), (r'Vitamin water, tropical citrus flavour', 'Tropical citrus vitamin water'), (r'Vitamin water, lemon/orange flavours', 'Lemon or orange vitamin water'), (r'Sports drink, (\S+) flavour', r'\1 sports drink'),
    (r'Candies, bars, Bit-O-Honey candy chews', 'Bit-O-Honey candy chews'), (r"Candies, bars, (Hershey's Milk Chocolate) with almonds", r'\1 bar with almonds'), (r'Candies, gelatin pop', 'Gelatin pop'), (r'Sweets, topping, nuts in syrup', 'Nuts in syrup, dessert topping'), (r'Icing \(frosting\), glaze', 'Glaze'), (r'Sweetener, herbal extract powder from Stevia leaves', 'Stevia sweetener, powder'), (r'Sweetener, brown sugar substitute', 'Brown sugar substitute'), (r'Sweetener, (\w+)', r'\1 sweetener'),
    (r'Babyfood, yogourt \(yogurt\), fruit flavours', 'Yogurt baby food, fruit'), (r'Animal fat, Indigenous, (\w+(?: seal)?),? oil', r'\1 oil, Indigenous'), (r'Salad dressing, buttermilk as main ingredient', 'Buttermilk dressing, mostly buttermilk'), (r'Salad dressing, blue or roquefort cheese(?: dressing)?', 'Blue cheese dressing'), (r'Sauce, cheese sauce mix', 'Cheese sauce mix'), (r'Gravy, brown instant', 'Instant brown gravy'), (r'Gravy, instant (\w+)', r'Instant \1 gravy'), (r'Gravy, unspecified', 'Gravy'), (r'Dip, cream cheese base', 'Cream cheese dip'),
    (r'Sausage, breakfast links or rounds', 'Breakfast sausage, links or rounds'), (r'Meat stick, mixed meats', 'Mixed meat stick'), (r'Pork, cured, bacon bits', 'Bacon bits'), (r'Vegetables?, belgium endive', 'Belgian endive'), (r"Jew's ear \(.*?\)", 'Wood ear mushroom'), (r'Drumstick \(horseradish-tree.*?\)', 'Moringa / drumstick tree'), (r'Squash, summer, zucchini in tomato juice', 'Zucchini in tomato juice'), (r'Tomato, red, ripe', 'Tomato'), (r'Tomato products, canned,? (paste|puree|sauce)', r'Tomato \1, canned'), (r'Lettuce, cos or romaine', 'Romaine lettuce'), (r'Lettuce, red leaf', 'Red leaf lettuce'), (r'Lettuce, looseleaf', 'Leaf lettuce'), (r'Lettuce, spring mix \(mesclun\)', 'Spring mix lettuce'), (r'Onion, spring \(green\) or scallion \(.*?\)', 'Green onion or scallion'), (r'Pepper, chili, green', 'Green chili pepper'),
    (r'Meatless, soy burger patty', 'Soy burger patty'), (r'Tofu, regular', 'Tofu'), (r'Fish, dolphinfish \(mahimahi\)', 'Mahi-mahi / dolphinfish'), (r'Fish, pickerel, walleye-pickerel \(yellow pike\)', 'Walleye / yellow pickerel'), (r'Fish, battered and fried', 'Fish, battered and fried'), (r'Fish, (drum|spot|butterfish|croaker|ling|roe|pout|cusk|sheepshead|scup|turbot|sauger|goldeye)\b(?: \([^()]*\))?', lambda m: {'drum': 'Drum fish', 'spot': 'Spot fish', 'roe': 'Fish roe', 'ling': 'Ling fish', 'pout': 'Pout fish'}.get(m.group(1).lower(), m.group(1))),
    (r'Stew, moose', 'Moose stew'), (r'Stew or soup, caribou', 'Caribou stew or soup'), (r'Snacks, corn-based, extruded, puffs or twists', 'Corn puffs or twists'), (r'Snacks, corn-based, extruded', 'Corn snacks'), (r'Snacks, corn-based', 'Corn snacks'), (r'Snacks, oriental mix', 'Oriental snack mix'),
    (r'Fast foods, entree, shrimp', 'Fried shrimp, fast food'), (r'Frozen entree, pasta, fettucine', 'Fettuccine, frozen meal'), (r'Turkey, light or dark meat', 'Turkey light or dark meat'), (r'Pancake, plain \(includes buttermilk\)', 'Pancake, plain or buttermilk'), (r'Pie crust, standard[ -]type', 'Pie crust'), (r'Pie crust, cookie-type', 'Cookie-crumb pie crust'), (r'Doughnut \(donut\), cake-type', 'Cake donut'), (r'Doughnut \(donut\), yeast-leavened', 'Yeast donut'), (r'Cookie, chocolate or sugar cookie sandwich', 'Chocolate or sugar sandwich cookie'), (r'Cracker, assorted mix', 'Assorted crackers'), (r'Cracker, baguette type', 'Baguette-style crackers'), (r'Cracker, pretzel type', 'Pretzel-style crackers'), (r'Cracker, pita style', 'Pita-style crackers'),
    (r'Sandwich, vegetarian burger \(veggie burger\) \+ vegetables \+ mayonnaise', 'Veggie burger, with vegetables and mayonnaise'), (r'Chop suey', 'Chop suey'), (r'Frozen entree, Asian dish, vegetables? fried rice', 'Vegetable fried rice, frozen meal'), (r'Crusteceans', 'Crustaceans'), (r'Babyfood, cereal, ready[- ]to[- ]eat', 'Baby cereal, ready to eat'), (r'Puff pastry', 'Puff pastry'),
    (r'Lamb, New Zealand, frozen, composite', 'Lamb, New Zealand, mixed cuts'), (r'Poultry food products, (chicken|turkey), (flaked|canned|boned)', r'\1, \2'), (r'Beans, snap(?: \(Italian, green or yellow\))?, yellow', 'Yellow beans'), (r'Grapefruit, pink or red or white', 'Grapefruit, pink / red / white'),
    (r'Fast foods, dessert, ice cream', 'Ice cream, fast food'), (r'Fast foods, egg, ', 'Egg, fast food, '), (r'Artichoke \(Globe.*?\)', 'Artichoke'), (r'Gourd, (\w+)( \(.*?\))?', r'\1 gourd'), (r'Waxgourd \(.*?\)', 'Winter melon / wax gourd'), (r'Balsam-pear \(.*?\)', 'Bitter melon'), (r'Yambean \(jicama\)', 'Jicama'), (r'Rutabaga \(swede\)', 'Rutabaga'), (r'Cowpeas \(black-eyed peas\)', 'Black-eyed peas, fresh'), (r'Deli-meat, prosciutto \((.*?)\) dry-cured', 'Prosciutto, dry-cured, deli meat'),
]]
WITH = re.compile(r'^(.+?) (with(?:out)? .+) (cake|bread|cookies?|muffin|pie|soup|sweet roll|English muffin|dip|salad|pizza|candy bar|sandwich|crackers|dressing|topping|icing)$')
MAIN_FIX = {k.lower(): v for k, v in {
    'Cheese and mushrooms pizza': 'Cheese and mushroom pizza', 'Cheese and vegetables pizza': 'Cheese and vegetable pizza', 'Canneloni with cheese filling': 'Cannelloni with cheese filling', 'Canneloni with cheese and spinach filling': 'Cannelloni with cheese and spinach filling', 'Tourtiere pie': 'Tourtiere',
    'Chapati or roti bread': 'Chapati or roti', 'Monterey jack cheese': 'Monterey Jack cheese', 'Swiss cheese': 'Swiss cheese', 'Processed swiss cheese product': 'Processed Swiss cheese product', 'Fudgesicle bar': 'Fudgesicle', 'Popsicle pop': 'Popsicle', 'Reesesticks': 'Reesesticks', 'Esophagus whitefish': 'Whitefish esophagus', 'Pumpkin seed sunfish': 'Pumpkinseed sunfish',
    'Belgium endive': 'Belgian endive', 'Pink red or white grapefruit': 'Pink, red or white grapefruit', 'French cruller': 'French cruller', 'Mashed potato': 'Mashed potatoes', 'Coldcuts submarine sandwich': 'Cold cuts submarine sandwich', 'Hot chili pepper': 'Hot chili pepper', 'Broadbeans': 'Fava beans', 'Beef kidneys': 'Beef kidney', 'Milk crackers': 'Milk crackers', 'Ladyfingers': 'Ladyfinger', 'Ice cream bar or stick': 'Ice cream bar', 'Potato puff': 'Potato puffs', 'Sweet potato puff': 'Sweet potato puffs', 'M&M\'s': "M&M's",
}.items()}

def name_parts(official, group):
    for pattern, plain in SPECIAL:
        m = pattern.match(official)
        if m:
            text = m.expand(plain) if isinstance(plain, str) else plain(m)
            if '::' in text: return text.split('::')[0], split(text.split('::')[1] + official[m.end():])
            s = split(text + official[m.end():])
            head = s[0].lower().split(' /')[0]
            if s[0].lower() != official.split(',')[0].lower() and not head in ('cherry', 'gooseberry', 'crustaceans', 'lamb', 'guinea hen', 'tofu', 'chicken', 'turkey', 'grapefruit'):
                return join_with(bare(s[0].replace(' / ', ' or ')), s[1:]) if group in ('Fast Foods', 'Mixed Dishes') else (bare(s[0].replace(' / ', ' or ')), s[1:])
            official = ', '.join(s); break
    main, details = sort_name(official.replace('dry Robin Hood', 'dry, Robin Hood'), group)
    if group.startswith('Legumes') and 'boiled' in details: details = [d for d in details if d != 'dry']
    m = WITH.match(main)
    if m and group != 'Babyfoods': main = f'{m.group(1)} {m.group(3)} {m.group(2)}'
    if group in ('Fast Foods', 'Mixed Dishes'): main, details = join_with(main, details)
    return MAIN_FIX.get(main.lower(), main), details

def join_with(main, details):
    """'Bagel with egg', 'cheese and ham'  ->  'Bagel with egg, cheese and ham'"""
    if ' with ' in main and ' and ' not in main.split(' with ', 1)[1]:
        for i, d in enumerate(details[:4]):
            if re.match('with|from|no |made|frozen|fast', d) or d.lower() in DETAILS: break
            if re.search(r'\band ', d): return f"{main}, {', '.join(details[:i + 1])}", details[i + 1:]
    return main, details

def sort_name(official, group):
    s = split(re.sub(r'\)\)', ')', official.replace('Sausage. ', 'Sausage, ').replace('syrup. table', 'syrup, table')))
    head = s[0].lower(); head = HEADS.get(head, bare(head) if head not in HEADS else head); rest = s[1:]
    r0 = rest[0] if rest else ''; r = bare(r0).lower()
    proper = bare(s[0]) if head == bare(s[0]).lower() else head

    if head in ('beef', 'pork', 'veal', 'lamb'): return meat(head, rest)
    if head in ('chicken', 'turkey', 'duck', 'goose', 'pheasant', 'quail', 'poultry', 'guinea hen', 'squab', 'emu', 'ostrich'):
        if head == 'goose' and any('Canada goose' in x for x in rest): head = 'Canada goose'; rest = [x for x in rest if 'Canada goose' not in x]
        if head in ('emu', 'ostrich') and rest and not STATE.match(rest[0]): return (f'ground {head}' if r == 'ground' else f'{head} {r}'), rest[1:]
        return poultry(head, rest)
    if head == 'game meat':
        ind = [w for w in rest if w == 'Indigenous']; rest = [w for w in rest if w != 'Indigenous']
        animal = {'deer (venison)': 'venison', 'caribou (reindeer)': 'caribou'}.get(rest[0], bare(rest[0])); rest = rest[1:]
        kind = []
        while rest and not STATE.match(rest[0]) and not ORGAN.match(bare(rest[0])) and rest[0].lower() not in NOISE and rest[0] not in DETAILS and len(kind) < 1: kind.append(rest.pop(0))
        if rest and ORGAN.match(bare(rest[0])): return f'{animal} {bare(rest[0])}', kind + rest[1:] + ind
        if kind and re.search(r'roast|steak|round|loin|rib|chuck|shoulder|stew|ground|flank|skirt|eggs|broth|soup|skin|heart|meat', kind[0]):
            return (f'ground {animal}' if kind[0] == 'ground' else f'{animal} {bare(kind[0])}'), rest + ind
        return animal, kind + rest + ind
    if head in ('fish', 'mollusks', 'crustaceans'):
        if not rest: return proper, []
        sp, rest = re.sub(r' \((?!whit|wolf)[^)]*\)', '', r0), rest[1:]
        sp = {'hake (whiting)': 'whiting', 'catfish (wolffish)': 'wolffish', 'cisco (lake herring, tullibee)': 'cisco'}.get(r0, bare(sp))
        ind = [w for w in rest if w == 'Indigenous']; rest = [w for w in rest if w != 'Indigenous']
        if rest and FISH_KIND.match(sp) and not STATE.match(rest[0]) and rest[0].lower() not in NOISE and rest[0].lower() not in DETAILS and not ORGAN.match(rest[0]) and rest[0].lower() not in ('wild', 'farmed', 'eggs', 'light', 'surimi', 'meat', 'fresh', 'whole', 'imitation', 'black and red', 'large'):
            v = bare(rest[0]); rest = rest[1:]
            sp = v if sp.split()[-1].lower() in v.lower() else f'{v} {sp}'
        if rest and ORGAN.match(rest[0]): sp = f'{sp} {rest[0]}'; rest = rest[1:]
        return sp, rest + ind
    if head == 'soup':
        if not rest: return 'soup', []
        if r == 'cream' and len(rest) > 1: return f'cream of {bare(rest[1])} soup', rest[2:]
        if r in ('broth', 'stock') and len(rest) > 1 and not STATE.match(rest[1]) and rest[1].lower() not in DETAILS: return f'{bare(rest[1])} {r}', rest[2:]
        if r in ('broth', 'stock', 'scotch broth', 'bouillon cubes and granules') or r.endswith('chowder'): return bare(r0), rest[1:]
        if r == 'nissin': return 'ramen noodle soup', [w for w in rest[1:] if w != 'ramen noodles'] + ['Nissin']
        if r == 'ramen noodles': return 'ramen noodle soup', rest[1:]
        return f'{bare(r0)} soup', re.findall(r'\(((?:with|and) [^()]*)\)', r0) + rest[1:]
    if head == 'cereal':
        hot = r == 'hot'
        if r in ('hot', 'ready to eat', 'ready-to-eat') and len(rest) > 1: rest = rest[1:]
        n = rest[0]; rest = rest[1:]; more = []
        if n.startswith('oats (oatmeal)'):
            if rest and rest[0].startswith('instant:'): rest = ['instant', rest[0][8:].strip().replace(' & ', ' and ')] + rest[1:]
            return 'oatmeal', rest
        if n == 'Oatmeal Crisp. various flavours': n = 'Oatmeal Crisp: various flavours'
        if n == 'Selects' and rest: n = f'Selects: {rest.pop(0)}'
        if ':' in n:
            n, m = (x.strip() for x in n.split(':', 1))
            if m[:1].isupper() and n.lower() not in ('granola', 'muesli') and not re.match('With|Various', m): n = m if m.lower().startswith(n.lower()) else f'{n} {m}'
            elif n.lower() in ('granola', 'muesli') and not m.lower().startswith(('with', 'various', 'organic', 'supreme')): n = f'{m} {n.lower()}'
            else: more = [m]
        more += re.findall(r'\(([^()]*)\)', n)
        n = bare(n)
        return (n if re.search(r'cereal|granola|muesli|oatmeal|cream of wheat|porridge', n, re.I) else f'{n} cereal'), more + rest
    if head == 'babyfood':
        kind, rest = r, rest[1:]
        rest = [w for w in rest if w not in ('jarred', 'jarred or frozen', 'jarred and frozen')]
        if kind in ('mixed fruit with oatmeal cereal', 'vegetables and fruit', 'vegetable and grain') or not rest: return f'{kind} baby food', rest
        x = bare(rest[0])
        if kind in ('cereal', 'juice', 'dessert') and kind not in x: x = f'{x} {kind}'
        if kind == 'yogourt': x = f'{x} yogurt'
        return f'{x} baby food', rest[1:] + ([] if kind in ('cereal', 'juice', 'dessert', 'yogourt') else [kind])
    if head == 'cheese':
        if r in ('processed', 'processed product'):
            k = [w for w in rest[1:] if w in ('cheddar', 'swiss', 'swiss (emmental)', 'american or cheddar', 'mozzarella', 'pimento')]
            return ' '.join(['processed'] + [bare(x) for x in k[:1]] + ['cheese' + (' product' if 'product' in r else '')]), [w for w in rest[1:] if w not in k[:1]]
        if r == 'cream': return 'cream cheese', rest[1:]
        if r0.startswith(('low fat', 'calorie-reduced')): return 'cheese', rest
        if 'M.F.' in r0: rest = [r0] + [re.search(r'\((.*?)\)', r0).group(1)] + rest[1:]
    if head == 'milk':
        rest = [w for w in rest if w != 'fluid']; t = ' '.join(rest)
        if rest and rest[0] in ('condensed', 'evaporated'): return f'{rest[0]} milk', rest[1:]
        if rest and rest[0].startswith('dry'): return 'milk powder', [rest[0].replace('dry', '').strip()] * (rest[0] != 'dry') + rest[1:]
        if 'buttermilk' in rest: rest.remove('buttermilk'); return 'buttermilk', rest
        front = []
        for a, b in (('goat', 'goat'), ('sheep', 'sheep'), ('human', 'human'), ('chocolate', 'chocolate'), ('strawberry', 'strawberry')):
            if a in rest: rest.remove(a); front.append(b)
        lead = ''
        for w in list(rest):
            m = re.match(r'^(\d(?:\.\d+)?%) M\.F\.$', w)
            if w == 'skim' : lead = 'skim'; rest.remove(w)
            elif w in ('partly skimmed',): rest.remove(w)
            elif w == 'whole': lead = 'whole'; rest.remove(w)
            elif m and not lead: lead = m.group(1); rest.remove(w)
        return ' '.join([lead] * bool(lead) + front + ['milk']), rest
    if head == 'cream':
        if r == 'whipped': return 'whipped cream', rest[1:]
        if r == 'cereal': return 'half and half cream', rest[1:]
        if r == 'substitute': return 'cream substitute', rest[1:]
        if r: return f'{bare(r0)} cream', ([re.search(r'\((.*?)\)', r0).group(1)] if '(' in r0 else []) + rest[1:]
    if head == 'egg':
        if r in ('duck', 'goose', 'quail', 'turkey'): return f'{r} egg', rest[1:]
        if r == 'chicken':
            rest = rest[1:]
            if rest and re.match('western omelet', rest[0], re.I): return 'western omelet', rest[1:]
            part = next((w for w in rest if w in ('white', 'yolk')), None)
            if part: rest.remove(part)
            rest = [re.sub('^boiled in shell$', 'boiled', w) for w in rest if w != 'whole']
            return f'egg {part}' if part else 'egg', rest
    if head == 'yogurt':
        if r in ('tofu', 'goat', 'soy'): return f'{r} yogurt', rest[1:]
        if re.search('greek|balkan', r): return f"{bare(r0).replace(' style', '')} yogurt", ([m.group(1)] if (m := re.search(r'\((.*?)\)', r0)) else []) + rest[1:]
        if r0.startswith('rich'): return 'Mediterranean yogurt', ['rich'] + rest[1:]
    if head == 'plant-based beverage':
        n = re.sub(' beverage$', ' milk', bare(r0)); return n, rest[1:] + ['plant-based']
    if head == 'vegetable oil':
        if r in ('cocoa butter', 'cooking spray', 'soybean lecithin'): return r, rest[1:]
        return f'{bare(r0)} oil', rest[1:]
    if head == 'fish oil': return f'{bare(r0)} oil', ['fish oil'] + rest[1:]
    if head == 'animal fat':
        if r == 'indigenous': return bare(rest[1]) + ('' if 'fat' in rest[1] or 'grease' in rest[1] else ' fat'), rest[2:] + ['Indigenous']
        return r if re.search('tallow|lard|grease', r) else f'{r} fat', rest[1:]
    if head == 'salad dressing':
        n = re.sub(r' dressing$', '', bare(r0)); rest = rest[1:]
        if n == 'creamy': return 'creamy salad dressing', rest
        if n.startswith('mayonnaise'): return ('mayonnaise' if n == 'mayonnaise' else 'mayonnaise-type dressing'), rest
        return f'{n} dressing', rest
    if head == 'deli-meat':
        n = bare(r0); return (n if n not in ('chicken', 'composite', 'beef') else f'{n} deli meat'), rest[1:] + ['deli meat']
    if head == 'nuts' or head == 'seeds' or head == 'spices':
        n = bare(r0); fix = {'brazilnuts': 'brazil nuts', 'beechnuts': 'beech nuts', 'pilinuts-canarytree': 'pili nuts', 'cashew nuts': 'cashews', 'pistachio nuts': 'pistachios', 'macadamia': 'macadamia nuts', 'filberts or hazelnuts': 'hazelnuts',
            'sunflower seed kernels': 'sunflower seeds, shelled', 'pumpkin and squash seed kernels': 'pumpkin seeds, shelled', 'pumpkin and squash seeds': 'pumpkin seeds', 'sesame seed kernels': 'sesame seeds, shelled', 'pepper': 'pepper', 'sesame butter': 'tahini'}
        n = fix.get(n, n); extra = []
        if n.endswith(', shelled'): n = n[:-9]; extra = ['shelled']
        if n == 'pepper' and len(rest) > 1: 
            v = bare(rest[1]); return ('cayenne pepper' if 'cayenne' in rest[1] else f'{v} pepper'), rest[2:] + ['spice']
        return n, extra + rest[1:] + (['spice'] if head == 'spices' and n in ('ginger', 'parsley', 'basil', 'thyme', 'mace', 'savory', 'sage') else [])
    if head == 'grains':
        n, rest = bare(r0), rest[1:]
        if n in ('rice', 'corn', 'wheat') and rest and re.match('(white|brown|wild|red|black|yellow)$', rest[0]): return f'{rest[0]} {n}', rest[1:]
        if rest and rest[0] == 'flour': return f'{n} flour', rest[1:]
        return n, rest
    if head == 'pasta':
        if r in ('spaghetti', 'macaroni', 'rice noodles', 'vermicelli', 'noodles', 'egg noodles', 'chinese noodles', 'japanese noodles', 'mung beans noodles'):
            return {'mung beans noodles': 'mung bean noodles'}.get(r, bare(r0)), rest[1:]
        if not r: return 'pasta', rest[1:] + ['spaghetti or macaroni']
        if r == 'corn': return 'corn pasta', rest[1:]
        if '(' in s[0]: return 'pasta', rest + ['spaghetti or macaroni']
        return 'pasta', rest
    if head == 'candies':
        n = bare(r0)
        if n.startswith('bars') and len(rest) > 1:
            x, more = rest[1], rest[2:]
            if x.lower() == 'milk chocolate' or x.lower().startswith(('milk chocolate', 'dark chocolate', 'white chocolate')): return f'{x} bar', more
            return (x if re.search(r'\bbar', x, re.I) else f'{x} candy bar'), more
        if n in ('hard',): return 'hard candy', rest[1:]
        if n in ('fudge', 'caramels', 'fondant') and False: return n, rest[1:]
        return n, rest[1:]
    if head == 'sweets' or head == 'candied':
        n, more = bare(r0), rest[1:]
        if head == 'candied':
            return (f'candied {n}' if 'maraschino' not in n else n), more
        if n in ('syrup', 'sugars', 'honey', 'topping', 'molasses', 'fruit butters', 'jams and preserves', 'pie fillings', 'gelatin') and more:
            x = bare(more[0]); more = more[1:]
            if n == 'syrup': return (x if 'syrup' in x else f'{x} syrup'), more
            if n == 'sugars': return (x if 'sugar' in x or x in ('fructose', 'glucose', 'dextrose') else f'{x} sugar'), more
            if n == 'topping': return (x if re.search('topping|sauce|cream', x) else f'{x} topping'), more
            if n == 'fruit butters': return f'{x} butter', more
            if n == 'jams and preserves':
                if x.startswith('marmalade'): return (f'{bare(more[0])} marmalade' if more and more[0] in ('orange',) else 'marmalade'), more[1:] if more and more[0] == 'orange' else more
                return x if re.search('jam|jell', x) else f'jam or preserves', ([] if re.search('jam|jell', x) else [x]) + more
            if n == 'pie fillings': return f"{x.replace('canned ', '')} pie filling", (['canned'] if 'canned' in x else []) + more
            return n, [x] + more
        return n, more
    if head == 'snacks':
        n, more = bare(r0), rest[1:]
        return n, more
    if head == 'dessert':
        n, more = bare(r0), rest[1:]
        if n == 'frozen' and more:
            k, more = bare(more[0]), more[1:]
            k = {'frozen yogourt': 'frozen yogurt'}.get(k, k)
            if k in ('ice cream', 'frozen yogurt', 'sherbet', 'sorbet', 'gelato') and more and re.search('^(vanilla|chocolate|strawberry|orange|french vanilla|fruit)$', more[0]): return f'{more[0]} {k}', more[1:]
            return k, more
        if n == 'frozen yogourt': 
            if more and more[0] in ('vanilla', 'chocolate'): return f'{more[0]} frozen yogurt', more[1:]
            return 'frozen yogurt', more
        if n in ('pudding', 'mousse', 'rennin', 'flan') and more and not STATE.match(more[0]) and more[0] not in DETAILS and not more[0].startswith(('all flav', 'ready', 'dry mix')):
            return f"{bare(more[0])} {'rennet dessert' if n == 'rennin' else n}", more[1:]
        return {'rennin': 'rennet dessert', 'gelatin': 'jello-style gelatin dessert', 'gelatin dry mix': 'jello-style gelatin dessert'}.get(n, n), (['from a mix'] if 'dry mix' in n else []) + more
    if head == 'fast foods':
        if r in ('breakfast', 'dessert', 'entree', 'mexican', 'sandwiches and burgers', 'side dish', 'sandwich') and len(rest) > 1: rest = rest[1:]
        n, more = bare(rest[0]), rest[1:]
        if n == 'pizza' and more: return f'{bare(more[0])} pizza' if len(more[0]) < 45 else 'pizza', (more[1:] if len(more[0]) < 45 else more) + ['fast food']
        if n == 'chicken' and more and more[0].startswith('breaded'):
            cut = next((w for w in more if w in ('wing', 'thigh', 'drumstick', 'breast', 'leg')), '')
            return f'fried chicken {cut}'.strip(), [w for w in more if w != cut] + ['fast food']
        if n == 'potato' and more: return ('french fries' if 'french' in more[0] else f'{more[0]} potato' if more[0] in ('mashed', 'baked') else 'potato'), [more[0].replace('french-fried', 'fried')] * (more[0] not in ('french-fried', 'mashed', 'baked')) + more[1:] + ['fast food']
        if n == 'sundae' and more: return f'{bare(more[0])} sundae', more[1:] + ['fast food']
        if n.startswith('submarine sandwich'): return (f"{bare(more[0]).split(' with ')[0]} submarine sandwich" if more else 'vegetarian submarine sandwich'), ([ 'with ' + more[0].split(' with ', 1)[1]] if more and ' with ' in more[0] else []) + more[1:] + ['white bread', 'fast food']
        return n, more + ['fast food']
    if head == 'frozen entree':
        if r in ('pasta', 'asian dish', 'indian dish') and len(rest) > 1: rest = rest[1:]
        n, more = rest[0], rest[1:]
        if r == 'pasta' and re.match('(chicken|vegetables|meat|beef|seafood|shrimp)', n) and 'pasta' not in n: n = f'pasta with {n}'
        elif more and ' with ' not in n and re.search(r'^(?!in ).*(rice|vegetables|pasta)$', more[0]) and 'rice' not in n: n = f'{n} with {more.pop(0)}'
        return n, more + ['frozen meal']
    if head in ('chinese dish', 'mexican', 'indian', 'beverage', 'poultry food products', 'leavening agent', 'meatless', 'sweetener'):
        n, more = bare(r0), rest[1:]
        if head == 'meatless': return f'meatless {n}', more
        if head == 'indian': return ('Indian bread' if n == 'bread' and not more else f'{bare(more[0])} bread' if n == 'bread' else n), more[1:] if n == 'bread' else more
        if head == 'chinese dish': 
            if n == 'soup' and more: return f'{bare(more[0])} soup', more[1:] + ['Chinese dish']
            return n, more + ['Chinese dish']
        if n == 'yeast' and more and more[0].startswith("baker"): return "baker's yeast", more[1:]
        return n, more + (['sweetener'] if head == 'sweetener' else [])
    if head == 'alcohol':
        n, more = bare(r0), rest[1:]
        abv = re.findall(r'(\d+% alcohol) by volume', r0)
        if n in ('cocktail', 'liqueur') and more: return (bare(more[0]) if n == 'cocktail' else f'{bare(more[0])} liqueur'), more[1:] + ([n] if n == 'cocktail' else [])
        if n in ('table wine', 'dessert wine', 'wine') and more: return f"{bare(more[0])} {'wine' if n != 'dessert wine' else 'dessert wine'}", more[1:]
        if n == 'rice': return 'sake', more + ['rice wine']
        return n, abv + more
    if head == 'carbonated drinks':
        n = bare(r0); return (n if re.search('soda|water|beer|ale|cola', n) else f'{n} soda'), rest[1:] + ['soft drink']
    if head in ('tea', 'coffee'):
        if r in ('green', 'black', 'oolong', 'chamomile', 'hibiscus', 'tundra'): return f'{bare(r0)} tea', rest[1:]
        if r == 'chai latte': return 'chai latte', rest[1:]
        if rest and rest[0] == 'instant with chicory': return 'instant coffee with chicory', rest[1:]
        return head, rest
    if head == 'juice': return (r0 if re.search('cocktail', r0) and r != 'cocktail' else f'{bare(r0)} juice'), rest[1:]
    if head == 'beans':
        fix = {'snap': 'green or yellow beans', 'legumes': 'beans', 'baked': 'baked beans', 'liquid from stewed kidney beans': 'liquid from stewed kidney beans', 'black turtle': 'black turtle beans', 'chili': 'chili beans', 'mungo': 'mungo beans (urad)'}
        n, more = fix.get(r, f'{bare(r0)} beans'), rest[1:]
        if any('sprouted' in w for w in more): return f'{r} bean sprouts', [w for w in more if 'sprout' not in w]
        if n == 'green or yellow beans' and more and more[0] in ('green', 'yellow'): return f'{more[0]} beans', more[1:]
        return n, (['Fordhook'] if 'fordhook' in r0 else []) + more
    if head == 'peas':
        fix = {'edible-podded': 'snow peas', 'mature seeds': 'peas', 'green': 'green peas'}
        return fix.get(r, f'{bare(r0)} peas'), ([r0] if r == 'mature seeds' else []) + rest[1:]
    if head == 'squash':
        if r in ('summer', 'winter') and len(rest) > 1 and not STATE.match(rest[1]) and not rest[1].startswith('all var'):
            n = bare(rest[1]); return (n if n in ('zucchini',) or 'squash' in n else f'{n} squash'), rest[2:]
        return f'{r} squash', rest[1:]
    if head == 'potato':
        fix = {'french-fried': 'french fries', 'hashed-brown': 'hash browns', 'hashed brown': 'hash browns', 'mashed': 'mashed potatoes', 'scalloped': 'scalloped potatoes', 'au gratin': 'au gratin potatoes', "o'brien": "O'Brien potatoes"}
        if r in fix: return fix[r], rest[1:]
        if r == 'skin': return 'potato skin', rest[1:]
        return produce('potato', rest)
    if head == 'tortilla': return 'tortilla', rest
    if head == 'margarine': return 'margarine', rest
    if head == 'butter': return ('ghee' if 'ghee' in ' '.join(rest) else 'butter'), ([] if 'ghee' in ' '.join(rest) else rest)
    if head == 'granola bar': return ('cereal bar' if r == 'cereal bar' else 'granola bar'), rest[1:] if r == 'cereal bar' else rest
    if head == 'hot chocolate': return 'hot chocolate', rest
    if head == 'soybean' and rest:
        if r == 'fermented products' and len(rest) > 1: return bare(rest[1]), rest[2:]
        return f'soybean {r}', rest[1:]
    if head == 'soybeans' and 'edamame' in official: return 'edamame', [w for w in rest if 'edamame' not in w]
    if head == 'black-eyed peas': return 'black-eyed peas', [w for w in rest]
    if head == 'seaweed': return f'{bare(r0)} seaweed', rest[1:]
    if head == 'cherries' and r == 'tart': return 'tart cherries', rest[1:]
    if head == 'fruit salad' and r == 'tropical': return 'tropical fruit salad', rest[1:]
    if head == 'olive':
        return ('green olives' if 'green' in rest else 'ripe black olives'), [w for w in rest if w not in ('green', 'ripe')]
    if head == 'raisin': return {'golden seedless': 'golden raisins', 'seedless': 'raisins', 'seeded': 'seeded raisins'}.get(r, 'raisins'), rest[1:] + (['seedless'] if r == 'seedless' else [])
    if head == 'milkshake' and r in ('not chocolate', 'flavours not chocolate'): return 'milkshake', rest
    if head in ENDS and rest and not STATE.match(r0) and r0.lower() not in DETAILS and not re.match(r'(all flav|regular\b|plain\b|low|reduced|fat free|with |light\b|not |unsalt|mini\b|partially|made |various|multigrain and|soy and|flavours|caffeine|sugar free|chewy|crunchy|with|shelf|2%|1%|homemade)', r0, re.I):
        end, n = ENDS[head], bare(r0)
        n = {'french': 'French', 'wheat': 'wheat', 'saltine': 'saltine', 'standard snack-type': 'snack', 'plain/buttermilk': 'plain or buttermilk', 'blue or roquefort cheese': 'blue cheese', 'hamburger / hot dog': 'hamburger or hot dog', 'dinner': 'dinner'}.get(n.lower(), n)
        if head == 'bread' and n in ('Indian', 'pita') and len(rest) > 1:
            if n == 'Indian': return (f'{bare(rest[1])}'), ['Indian bread'] + rest[2:]
        if head == 'roll' and n == 'hamburger or hot dog': end = 'bun'
        if head == 'sauce' and n in ('mustard', 'salsa', 'pesto', 'horseradish', 'pasta') : end = '' if n != 'pasta' else 'sauce'
        if head == 'sandwich' and n == 'wrap': return 'wrap', rest[1:]
        if ALONE.search(n) and not (head in ('pizza', 'burrito', 'danish pastry', 'croissant', 'pasta mix', 'toaster pastry', 'taquito', 'tamale') or (head == 'sauce' and 'cheese' in n and not n.endswith('sauce')) or (head == 'cracker' and n in ('cheese',)) or (head == 'pie')): end = ''
        return f'{n} {end}'.strip(), ([m.group(1)] if (m := re.search(r'\(((?:with|without|no|\d)[^()]*)\)', r0)) else []) + rest[1:]
    return produce(proper, rest) if rest else (bare(official) or official, [])

def tidy_detail(d):
    d = re.sub(r'\s+', ' ', re.sub(r'\basian\b', 'Asian', re.sub(r' and$', '', d)))
    d = d.strip(' _') if d != 'dry mix_' else d
    if d == 'dry mix_': return 'dry mix'
    if re.fullmatch(r'\([^()]*\)', d): d = d[1:-1]
    if d.lower() in DETAILS: return DETAILS[d.lower()]
    d = re.sub(r'\byogourt \(yogurt\)|\byogourt\b', 'yogurt', d)
    d = re.sub(r'(\d) ?- ?(\d)', r'\1 to \2', d) if 'M.F.' in d else d
    d = re.sub(r'(\d(?:\.\d+)?%) M\.F\.', r'\1 fat', d)
    d = re.sub(r'2% fat milk', '2% milk', d); d = re.sub(r'1% fat milk', '1% milk', d)
    d = re.sub(r'^prepared with\b', 'made with', d)
    d = re.sub(r'(\d+(?:\.\d+)?%) alcohol by volume', r'\1 alcohol', d)
    d = re.sub(r'\bseparable ', '', d); d = re.sub(r'(\w)-(cooked|roasted)\b', r'\1-\2', d)
    d = re.sub(r"^0mm.*trim.*", 'outer fat trimmed off', d); d = re.sub(r"^3mm.*trim.*", 'thin edge of fat', d)
    d = re.sub(r'\s*\(((?:frosting|commercial|yogurt|baloney)[^()]*)\)', '', d)
    d = re.sub(r'\s*\(([^()]*)\)', lambda m: ' / ' + m.group(1) if len(m.group(1)) < 26 and ',' not in m.group(1) else ': ' + m.group(1), d)
    return d.strip(' ,/')

def assemble(main, details):
    inside = re.findall(r'\(([^()]*)\)', main)
    if inside: main, details = bare(main), inside + list(details)
    if 'meat only' in details and any('skin and breading removed' in d for d in details): details = [d for d in details if d != 'meat only']
    out, lows = [], [d.lower() for d in details]
    if 'dry mix' in lows and any(d in ('unprepared', 'dry', 'powder') for d in lows): details = ['dry mix_' if d.lower() == 'dry mix' else d for d in details if d.lower() not in ('unprepared', 'dry', 'powder')]
    if 'dry mix' in lows and not any(re.search(r'prepared|added|with .*milk|baked|cooked', d) for d in lows): details = ['dry mix_' if d.lower() == 'dry mix' else d for d in details]
    if 'frozen meal' in lows: details = [d for d in details if d.lower() != 'frozen']
    if any(re.search(r'roasted|braised|broiled|fried|stewed|simmered|grilled|baked|boiled|microwaved|steamed|scrambled|poached|pre-cooked', d) for d in lows): details = [d for d in details if d.lower() != 'cooked']
    for d in details:
        for p in [tidy_detail(d)]:
            if p and p.lower() not in (x.lower() for x in out) and p.lower() != main.lower(): out.append(low(p))
    cookings = [d for d in out if len(d) < 22 and re.match(r'^(boiled|steamed|cooked|baked|roasted|fried|microwaved|oven heated|heated)', d)]
    if 'frozen' in out and cookings and not any(d.startswith(('not ', 'uncooked', 'raw')) for d in out):
        out.remove('frozen'); out[out.index(cookings[0])] = f'{cookings[0]} from frozen'
    pack = next((d for d in out if re.match(r'in (water|juice|syrup|light|heavy|extra)', d)), None)
    if pack and 'canned' in out: out.remove(pack); out[out.index('canned')] = f'canned {pack}'
    rank = lambda d: 4 if BRAND.match(d) else 3 if LAST.search(d) else 0 if STATE.match(d) else 1
    out.sort(key=rank)
    main = cap(re.sub(r'\s+', ' ', re.sub(r'\b[Yy]ogourt\b', 'yogurt', re.sub(r'\s*\(yogurt\)', '', main))).strip())
    main = main.replace(' / ', ' or ')
    name = main + (f" ({', '.join(out)})" if out else '')
    return re.sub(r'\b(florida|california|alaska|greek|japanese|swiss|vienna|bermuda|european|american|chinese|asian|mexican|italian|canadian)\b', lambda m: m.group(1).capitalize(), name)

def friendly_names(foods):
    """foods: list of (code, official name, food group). Gives back {code: everyday name}, all different."""
    parts = {code: name_parts(official, group) for code, official, group in foods}
    official = {code: o for code, o, _ in foods}
    hidden = {}
    for code, (main, det) in parts.items():
        keep = [d for d in det if d.lower() not in NOISE]
        hidden[code] = [d for d in det if d.lower() in NOISE]
        if not keep and hidden[code] and hidden[code][-1].lower() == 'raw or frozen': keep = [hidden[code].pop()]
        parts[code] = (main, keep)
    names = {c: assemble(*parts[c]) for c in parts}
    def clashes():
        by = collections.defaultdict(list)
        for c, n in names.items(): by[n.lower()].append(c)
        return [cs for cs in by.values() if len(cs) > 1]
    for cs in clashes():  # bring back the left-out details that differ
        for c in cs:
            others = [set(map(str.lower, hidden[o])) for o in cs if o != c]
            back = [d for d in hidden[c] if any(d.lower() not in o for o in others)]
            names[c] = assemble(parts[c][0], parts[c][1] + back)
    for cs in clashes():  # then the bracketed words and any other wording that differs
        for c in cs:
            mine = re.split(r'[,()]\s*', official[c]); others = [set(x.strip().lower() for x in re.split(r'[,()]\s*', official[o])) for o in cs if o != c]
            back = [w.strip() for w in mine if w.strip() and any(w.strip().lower() not in o for o in others)]
            names[c] = assemble(parts[c][0], parts[c][1] + back)
    return names, clashes()
