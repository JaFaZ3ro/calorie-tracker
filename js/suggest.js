// "Suggest a meal": works out what this meal should be, and which ideas come closest. Everything happens on the phone.
// Home-made meals are in data/meals.json, made by tools/build_meals.py. No number is guessed: an idea with a missing one is left out.
import {
  loadFoods, loadShops, portionsOf, amountOf, plain, forms, sizeOfMenu, recipeParts, totalOfBuild, describeBuild,
  looksWrong, eatenText, totalOfOrder, describeOrder, ITALIAN,
} from './foods.js';

export const MEALTIMES = [['breakfast', 'Breakfast', 0.25], ['lunch', 'Lunch', 0.3], ['dinner', 'Dinner', 0.35], ['snack', 'Snack', 0.1]];
const KEYS = ['calories', 'protein', 'carbs', 'fat'];
const tidy = (n) => Math.round(n * 10) / 10;
// Steak (no cheese) becomes steak, for "double steak". Names of places and people keep their capital.
const small = (name) => name.replace(/ \(.*\)$/, '').replace('-Style', '-style').replace(/^(?!Mexican|Caesar|Swiss|Italian|Parmesan|Fresh Fit)[A-Z](?=[a-z])/, (c) => c.toLowerCase());

export function mealAt(hour) {
  return hour < 11 ? 'breakfast' : hour < 15 ? 'lunch' : hour < 21 ? 'dinner' : 'snack';
}

/* ---------- What this meal should be ---------- */

// What is left today, shared across this meal and the later ones. Meals already passed don't count, eaten or skipped.
// now: what the clock says, so something small in the morning leaves room for the rest of the day.
// A target that was never set stays null.
export function shareOut(targets, eaten, meal, now = meal) {
  const at = MEALTIMES.findIndex(([k]) => k === meal);
  const from = Math.min(at, MEALTIMES.findIndex(([k]) => k === now));
  const part = MEALTIMES[at][2] / MEALTIMES.slice(from).reduce((sum, [, , n]) => sum + n, 0);
  const left = Object.fromEntries(KEYS.map((k) => [k, targets[k] == null ? null : tidy(targets[k] - eaten[k])]));
  const share = Object.fromEntries(KEYS.map((k) => [k, left[k] == null ? null : Math.max(0, left[k] * part)]));
  return { left, share };
}

// What the meal is for. Each one but the first asks one thing: at least, or at most, this part of the calories.
export const FOCUS = {
  day: null,
  protein: { of: 'protein', least: 0.3 }, carbs: { of: 'carbs', least: 0.55 },
  lowcarb: { of: 'carbs', most: 0.25 }, lowfat: { of: 'fat', most: 0.2 },
};
const PER = { protein: 4, carbs: 4, fat: 9 };

export const CALORIE_RANGE = [200, 1000]; // the ends of the slider
// Where the calories start before the owner changes them: this meal's part of what is left, to the nearest 50.
export function startCalories(targets, eaten, now) {
  const { left, share } = shareOut(targets, eaten, now);
  const [least, most] = CALORIE_RANGE;
  return left.calories <= 0 ? least : Math.min(most, Math.max(least, Math.round(share.calories / 50) * 50));
}

// What a meal of this many calories should be. Protein, carbs and fat follow what is left today.
// Calories past what is left follow the day's targets instead. Protein never gets more than 45% of the meal, so it stays possible.
export function aimFor(calories, focus, targets, eaten) {
  const left = Object.fromEntries(KEYS.map((k) => [k, targets[k] == null ? null : tidy(targets[k] - eaten[k])]));
  const room = Math.max(0, left.calories);
  const aim = { calories, focus, ...(targets.marks && { marks: true }) };
  for (const k of ['protein', 'carbs', 'fat']) {
    aim[k] = left[k] == null ? null : Math.max(0, left[k]) * (room ? Math.min(1, calories / room) : 1) + Math.max(0, calories - room) * targets[k] / targets.calories;
  }
  if (aim.protein != null) aim.protein = Math.min(aim.protein, calories * 0.45 / 4);
  if (aim.carbs != null && aim.fat != null) {
    const rest = calories - (aim.protein ?? 0) * 4;
    const asked = aim.carbs * 4 + aim.fat * 9;
    if (asked > rest) { aim.carbs *= rest / asked; aim.fat *= rest / asked; }
  }
  const want = FOCUS[focus];
  if (want) aim.want = { k: want.of, least: want.least != null, part: want.least ?? want.most, grams: calories * (want.least ?? want.most) / PER[want.of] };
  return { left, share: aim };
}
// Checked against the calories asked for and the meal's own, so a bigger or smaller meal is still what it says.
const missed = (n, { k, least, part, grams }) => { const own = n.calories * part / PER[k]; return Math.max(0, least ? Math.max(grams, own) - n[k] : n[k] - Math.min(grams, own)); };

// How far a meal is from its share: 0 is perfect. Everything is in calories, so grams of protein, carbs and fat can be compared.
// Protein counts most, then going over on calories, then being close on carbs and fat.
// With a focus, such as high carb, that comes first, then the calories, then some protein. The rest is free.
export function distance(n, share) {
  const short = share.protein == null ? 0 : Math.max(0, share.protein - n.protein) * 4;
  const over = Math.max(0, n.calories - share.calories);
  const below = Math.max(0, share.calories - n.calories);
  const size = Math.max(150, share.calories);
  if (share.want) return (4 * missed(n, share.want) * PER[share.want.k] + 3 * over + 2 * below + (share.want.k === 'protein' ? 0 : short)) / size;
  if (share.marks) { // protein and carbs are the least, fat is the most: more of one or less of the other is fine
    return (4 * short + 3 * over + 6 * Math.max(0, share.carbs - n.carbs) + 13.5 * Math.max(0, n.fat - share.fat) + below) / size;
  }
  const away = (k, per) => (share[k] == null ? 0 : Math.abs(n[k] - share[k]) * per);
  const under = share.focus || share.carbs == null || share.fat == null ? below : 0; // else carbs and fat already say so
  return (4 * short + 3 * over + away('carbs', 4) + away('fat', 9) + under) / size;
}

// What is off by enough to mention. An idea with nothing off fits well.
export function whatIsOff(n, share) {
  const off = [];
  const gap = (k) => n[k] - share[k];
  const { want } = share;
  if (want && missed(n, want) >= 0.5) off.push(`${Math.round(missed(n, want))} g ${want.least ? 'short' : 'over'} on ${want.k}`);
  if (!want && share.protein != null && -gap('protein') > Math.max(5, share.protein * 0.15)) off.push(`${Math.round(-gap('protein'))} g short on protein`);
  if (gap('calories') > Math.max(25, share.calories * 0.05)) off.push(`${Math.round(gap('calories')).toLocaleString()} calories over`);
  for (const [k, least] of want ? [] : [['carbs', 12], ['fat', 6]]) {
    if (share[k] == null || (share.marks && (k === 'carbs' ? gap(k) > 0 : gap(k) < 0))) continue;
    if (Math.abs(gap(k)) > Math.max(least, share[k] * 0.25)) off.push(`${Math.round(Math.abs(gap(k)))} g ${gap(k) > 0 ? 'over' : 'short'} on ${k}`);
  }
  if (-gap('calories') > (share.focus ? Math.max(50, share.calories * 0.1) : Math.max(120, share.calories * 0.25))) off.push(`${Math.round(-gap('calories')).toLocaleString()} calories under`);
  return off;
}

/* ---------- Never suggest ---------- */

export const GROUPS = [['meat', 'Meat'], ['fish', 'Fish'], ['dairy', 'Dairy'], ['eggs', 'Eggs'], ['nuts', 'Nuts'], ['gluten', 'Gluten']];
export const groupOf = (word) => ({ egg: 'eggs', nut: 'nuts', seafood: 'fish' }[plain(word)] ?? GROUPS.find(([k]) => k === plain(word))?.[0]);
// The words that put a restaurant's ingredient, or a food in a saved meal, in a group. Restaurants don't say, so this errs towards hiding.
const WORDS = Object.fromEntries(Object.entries({
  meat: `meat meats chicken steak beef bacon ham turkey pork sausage pepperoni salami meatball barbacoa carnitas donair shawarma souvlaki gyro brisket
    rib ribs chorizo prosciutto wing lamb veal duck club blt bmt cuts meatzza extravaganzza rancher poutine gravy bolognese hamburger burger hot-dog wiener
    pastrami teriyaki-crunch pizza-sub loaded belt chili supreme-stack`,
  fish: 'fish tuna salmon steelhead cod shrimp prawn crab lobster anchovy anchovies sardine trout halibut tilapia haddock squid scallop clam mussel oyster sushi seafood caesar',
  dairy: `cheese cheesy cheddar mozzarella parmesan feta provolone swiss halloumi milk butter yogurt cream creamy queso crema tzatziki ranch alfredo asiago jack
    whey ricotta latte cappuccino caesar custard croissant icing ice-cream donair-sauce pizza lasagna quesadilla kefir pesto meatball`,
  eggs: `egg mayo mayonnaise aioli omelette omelet frittata quiche caesar ranch custard ancho-chipotle bang-bang burrito-sauce jalapeno-eclipse special-sauce
    southwest-sauce sandwich-sauce pancake waffle meatball`,
  nuts: 'nut peanut almond walnut pecan cashew hazelnut pistachio macadamia nutella pesto granola praline energy-bar parfait reeses',
  gluten: `bread toast bagel pita tortilla pasta spaghetti macaroni penne noodle couscous flour wheat oat oatmeal porridge barley rye crust pizza sandwich sub wrap
    burrito quesadilla soft-shell croissant muffin bun roll cookie cake donut doughnut scone cracker croutons flatbread ciabatta italian multigrain breaded crispy crunchy
    crunch falafel patty meatball strips soy-sauce teriyaki granola pancake waffle beer lasagna pie cereal`,
}).map(([k, list]) => [k, list.trim().split(/\s+/).map((w) => w.replace('-', ' '))]));
// Words that sound like a group but aren't one.
const NOT = {
  dairy: /\b(peanut|almond|nut|cashew|apple) butter\b|\bbutter(nut|head)\b|\b(soy|oat|almond|coconut|rice) (milk|cream|yogurt)\b|\bvegan\b.*|\bcream of tartar\b/g,
  eggs: /\bvegan\b.*/g, meat: /\b(veggie|cheese|egg) loaded\b|\bsweet chili\b|\bchili (powder|sauce|flakes?|peppers?|lime)\b|\bvegan\b.*|\bmeatless\b.*/g, fish: /\bvegan\b.*/g,
  gluten: /.*\bgluten free\b.*|\brice noodles?\b|\b(crispy )?corn tortillas?\b|\bhard shell\b/g, nuts: /\bnut free\b/g,
};

const same = (a, b) => a === b || forms(a).some((x) => forms(b).includes(x));
// Whole words only, but "mushroom" also finds "mushrooms" and the other way round.
function mentions(text, word) {
  const has = text.split(' ');
  const want = plain(word).split(' ').filter(Boolean);
  return want.length > 0 && has.some((_, i) => want.every((w, j) => has[i + j] && same(has[i + j], w)));
}
const inGroup = (text, group) => { const t = text.replace(NOT[group], ' '); return WORDS[group].some((w) => mentions(t, w)); };

// texts: the name and each ingredient. groups: known for certain, for home-made meals. secret: the restaurant doesn't say what is in it.
export function isHidden({ texts, groups, secret }, never) {
  const all = texts.map(plain);
  return never.some((word) => {
    const group = groupOf(word);
    if (!group) return all.some((t) => mentions(t, word));
    if (groups) return groups.includes(group);
    if (all.some((t) => inGroup(t, group))) return true;
    if (!secret) return false;
    const says = (pattern) => all.some((t) => pattern.test(t));
    return group === 'gluten' ? !says(/gluten free/) : ['dairy', 'eggs'].includes(group) && !says(/vegan/);
  });
}

/* ---------- Home-made meals ---------- */

let loading;
export function loadHomeMeals() {
  loading ??= Promise.all([
    fetch('data/meals.json').then((res) => { if (!res.ok) throw new Error(`Meals: ${res.status}`); return res.json(); }), loadFoods(),
  ]).then(([{ foods, meals }, list]) => meals.map((m) => ({
    ...m,
    foods: m.foods.map(([code, g, count]) => {
      const food = list.byId.get(`c${code}`);
      const [name, wholeFood, free, contains, one, most] = foods[code];
      // An amount is in grams, or a count of whole things like eggs. step: how much one tap changes it.
      const normal = one ? count : g;
      const step = one ? one[3] : normal >= 100 ? 10 : normal >= 15 ? 5 : 1;
      return { food, name, wholeFood, free, contains, one, most: most ?? Infinity, normal, step, lean: !free && food.calories >= 50 && food.protein * 4 / food.calories >= 0.3 };
    }),
  }))).catch((err) => { loading = undefined; throw err; });
  return loading;
}
export const gramsOf = (part, amount) => (part.one ? part.one[0] * amount : amount);
export function amountText(part, amount) {
  if (!part.one) return `${amount} g`;
  const count = `${Math.floor(amount) || ''}${amount % 1 ? '½' : ''}`;
  return `${count} ${part.one[amount > 1 ? 2 : 1]} (${Math.round(gramsOf(part, amount))} g)`;
}
// The foods of a home-made meal, ready to log, with their own numbers and source.
export const homeItems = (meal, amounts) => meal.foods.flatMap((part, i) => (amounts[i] > 0 ? [{
  name: part.name[0].toUpperCase() + part.name.slice(1), portion: amountText(part, amounts[i]), source: part.food.source,
  ...amountOf(part.food, { times: 0.01 }, gramsOf(part, amounts[i])),
}] : []));
export const addUp = (items) => Object.fromEntries(KEYS.map((k) => [k, tidy(items.reduce((sum, i) => sum + i[k], 0))]));
const SCALES = [0.5, 0.75, 1, 1.25, 1.5];
const BIG = [...SCALES, 1.75, 2, 2.25, 2.5]; // for when the owner asks for a big meal
export const scaled = (part, by) => Math.min(part.most, Math.max(part.step, Math.ceil(tidy(part.normal * by / part.step) - 0.5) * part.step));

/* ---------- Takeaway ---------- */

export const PLACES = [['subway', 'Subway'], ['chipotle', 'Chipotle'], ['dominos', 'Domino’s'], ['jjbean', 'JJ Bean'], ['tims', 'Tim Hortons'], ['whitespot', 'White Spot'], ['kfc', 'KFC'], ['keg', 'The Keg']];
const MAIN = ['lunch', 'dinner'];
const TIMES = { morning: ['breakfast'], main: MAIN, small: ['snack'] }; // home-made meals only know these three
const SUGARY = /cookie|brownie/i;

// Which meals a finished item suits. Things like dips suit none.
function timesOf(place, group, name) {
  if (place === 'tims') {
    if (/^Drink extras|^Bagel toppings/.test(group)) return [];
    if (/drinks$/.test(group)) return /protein/i.test(name) ? ['snack'] : []; // the others are mostly sugar or milk
    if (/^Chili/.test(name)) return [...MAIN, 'snack'];
    if (/^Bagels/.test(group) || (group === 'Baked goods' && !SUGARY.test(name)) || /parfait|bites/i.test(name)) return ['breakfast', 'snack'];
    if (/breakfast/i.test(group)) return ['breakfast'];
    return /^(Donuts|Timbits|Baked goods|Sides|Soups)/.test(group) ? ['snack'] : MAIN;
  }
  if (/^Breakfast/.test(group) || (place === 'jjbean' && group === 'Meals' && /breakfast|parfait/i.test(name))) return /parfait/i.test(name) ? ['breakfast', 'snack'] : ['breakfast'];
  if (place === 'jjbean') return group === 'Meals' ? MAIN : group === 'Baking' && !SUGARY.test(name) ? ['breakfast', 'snack'] : ['snack'];
  if (place === 'dominos') return group === 'Chicken' ? MAIN : group === 'Sauce' ? [] : ['snack'];
  if (group === 'Snackwich') return [...MAIN, 'snack'];
  if (/^(Dessert|Side|Soup)/.test(group)) return ['snack'];
  return /^(Bread|Sauce|Seasoning|Vegetable|Cheese|Protein)/.test(group) ? [] : MAIN;
}

// The simple changes a person could ask for: double the meat, or leave one thing off.
function changesTo(parts, info) {
  const out = [];
  for (const [key, n] of Object.entries(parts)) {
    const { name, group } = info(key);
    if (/^Protein/.test(group) && n < 2) out.push({ key, to: 2, says: `double ${small(name)}` });
    if (/^(Cheese topping|Sauces?|Spreads|Rice|Beans|Sauce or add-on)$/.test(group) || /cheese|sour cream|guacamole|queso|croutons|\brice\b|\bbeans\b/i.test(name)) out.push({ key, to: 0, says: `no ${small(name)}` });
  }
  return out;
}
const changed = (parts, { key, to }) => { const next = { ...parts }; if (to) next[key] = to; else delete next[key]; return next; };

// Tries the order as it is, then the best one change, then the best second change. A change has to earn its place.
function bestOrder(parts, info, numbersOf, cost, simple) {
  let best = { parts, says: [], n: numbersOf(parts) };
  if (!best.n) return null;
  best.cost = cost(best.n);
  for (let round = 0; !simple && round < 2; round++) {
    const from = best;
    for (const change of changesTo(from.parts, info)) {
      if (from.says.some((s) => s.key === change.key)) continue;
      const next = changed(from.parts, change);
      const n = numbersOf(next);
      const c = n && cost(n) + 0.05 * (round + 1);
      if (n && c < best.cost) best = { parts: next, says: [...from.says, change], n, cost: c };
    }
    if (best === from) break;
  }
  return best;
}
const numbersIn = ({ calories, protein, carbs, fat }) => ({ calories, protein, carbs, fat });
export const complete = (n) => KEYS.every((k) => Number.isFinite(n[k]));

function* subwayIdeas(list, cost, simple) {
  const source = list.byKey.get(ITALIAN).source;
  for (const f of list.all) {
    if (f.from !== 'subway' || f.limited) continue;
    const times = timesOf('subway', f.group, f.name);
    if (!times.length) continue;
    const base = sizeOfMenu(f);
    const idea = { place: 'subway', times, name: `Subway ${f.name}`, texts: [f.name, f.group, f.note ?? ''], secret: !f.recipe.length, source };
    if (!base) {
      for (const i of foodIdeas(f, idea, cost)) yield { ...i, kind: `${f.group.split(',')[0]}, ${i.kind}` };
      continue;
    }
    const parts = recipeParts(f, list.byId);
    const texts = [...idea.texts, ...Object.keys(parts).map((k) => list.byKey.get(k).name)];
    if (Object.keys(parts).some((k) => list.byKey.get(k).limited)) continue;
    for (const size of base === 'six' ? ['six', 'foot'] : [base]) {
      const buildOf = (p) => ({ size, menu: f.key, parts: p });
      const best = bestOrder(parts, (k) => list.byKey.get(k), (p) => numbersIn(totalOfBuild(buildOf(p), list)), cost, simple);
      yield { ...idea, texts, key: `s-${f.name}`, type: 'order', build: buildOf(best.parts), numbers: best.n, cost: best.cost, says: best.says.map((s) => s.says),
        kind: base === 'six' ? `${size === 'six' ? '6 inch' : 'Footlong'} ${small(f.group)}` : f.group.replace(/^Limited time or regional salad$/, 'Salad'), source: describeBuild(buildOf(best.parts), list).source };
    }
  }
}

function* foodIdeas(f, idea, cost) {
  for (const [i, portion] of portionsOf(f).entries()) {
    if (portion.grams) continue;
    const numbers = amountOf(f, portion, 1);
    if (complete(numbers) && (numbers.calories >= 100 || /^Soup/.test(f.group))) yield { ...idea, key: f.id, // one wing or one mini cookie is not a meal
      type: 'food', food: f.id, portion: i, numbers, cost: cost(numbers), says: [], kind: portion.label };
  }
}

function* shopIdeas(shop, cost, simple) {
  for (const item of shop.menu) {
    const pizza = item.group === 'Pizza';
    for (const size of shop.sizes) {
      const [id, label, noun, , , all = 1] = size;
      const own = item.numbers[id];
      if (id !== item.size && !own) continue;
      if (!own && (pizza || item.also.length)) continue; // something in it has no number
      const parts = { ...item.parts };
      for (const [group, one] of shop.groups) { // a burrito needs a tortilla, and only one
        const inSize = shop.parts.filter((p) => p.group === group && p.sizes[id]);
        if (one === true) { if (!inSize.some((p) => parts[p.key])) { for (const k of Object.keys(parts)) if (shop.byKey.get(k).group === group) delete parts[k]; if (inSize.length) parts[inSize[0].key] = 1; } }
      }
      const missing = Object.keys(parts).filter((k) => !shop.byKey.get(k)?.sizes[id]);
      if (missing.length && !own) continue;
      for (const k of missing) delete parts[k];
      const texts = [item.name, ...Object.keys(item.parts), ...Object.keys(parts), ...item.also].map((k) => k.split('|').pop());
      for (let eaten = 1; eaten <= (pizza ? Math.min(4, all) : 1); eaten++) {
        const orderOf = (p) => ({ shop: shop.id, size: id, parts: p, ...(all > 1 && { eaten }), menu: item.name });
        const numbersOf = (p) => {
          if (Object.keys(p).some((k) => looksWrong(shop.byKey.get(k), id))) return null;
          const n = numbersIn(totalOfOrder(orderOf(p), shop));
          return complete(n) ? n : null;
        };
        const best = bestOrder(parts, (k) => shop.byKey.get(k), numbersOf, cost, simple || shop.id === 'dominos');
        if (!best) continue;
        const order = orderOf(best.parts);
        const said = describeOrder(order, shop);
        yield { place: shop.id, times: pizza && eaten === 1 ? [...MAIN, 'snack'] : MAIN, key: `${shop.id}-${item.name}`, type: 'order', build: order, numbers: best.n, cost: best.cost, texts, source: said.source,
          name: `${shop.name} ${item.name}`,
          says: best.says.map((s) => s.says),
          kind: noun === 'pasta' ? 'Pasta' : `${label.replace(/^3 tacos$/, 'Three tacos')}${all > 1 ? `, ${eatenText(size, eaten)}` : ''}` };
      }
    }
  }
}

// White Spot and The Keg: a dish as it comes, or with one thing beside it. White Spot doesn't say what goes in a dish, so where the name leaves out
// meat, eggs or nuts that may well be in there, the words here let Never suggest hide it.
const BESIDE = { breakfast: ['Breakfast sides|Fruit', 'Breakfast sides|Scrambled eggs', 'Breakfast sides|Back bacon (3 slices)'],
  salad: ['Chicken, fish and prawns|Chargrilled chicken', 'Chicken, fish and prawns|Baked steelhead', 'Chicken, fish and prawns|Garlic prawns'],
  other: ['Sides|Fries', 'Sides|Coleslaw (1 scoop)', 'Sides|Half Caesar salad', 'Sides|Half Spot salad', 'Sides|Mashed potatoes'] };
const INSIDE = [[/legendary|double double|bigger/i, 'beef'], [/benedict|benny|hash|hearty|sunny/i, 'egg'], [/classic benedict|denver|sunny/i, 'ham'], [/cheesesteak/i, 'beef cheese'], [/thai|panang|curry/i, 'peanut'], [/burger/i, 'mayo']];
// The Keg lists its steaks alone, so they can have any side. For most of the rest it doesn't say if a side is included, so none is added. It lists allergens (inside).
const KEG_SIDES = ['Garlic mashed potatoes', 'Baked potato (plain)', 'Beets & green beans', 'Seasonal vegetables', 'Side Caesar salad', 'Side mixed greens salad', 'Mushroom rice', 'Fries (with ketchup)'].map((s) => `Sides|${s}`);
const KEG_BESIDE = { steak: KEG_SIDES, salad: ['Grilled chicken breast (5 oz)', 'Sirloin (4 oz)', 'Grilled jumbo shrimp (5 pieces)'].map((s) => `Add to your meal|${s}`) };
function besideOf(shop, size, dish) {
  if (shop.id === 'keg') return /frites|to share/.test(dish.name) || (size === 'salad' && /cobb|baja|santa fe/i.test(dish.name)) ? [] : /no side/.test(dish.name) ? KEG_SIDES : KEG_BESIDE[size] ?? [];
  return BESIDE[size] ?? (size === 'pasta' ? BESIDE.salad : /with fries/.test(dish.name) ? [] : BESIDE.other);
}
function* dishIdeas(shop, cost, simple) {
  for (const [size] of shop.sizes) {
    if (['pirate', 'kids'].includes(size)) continue; // for children
    for (const dish of shop.parts.filter((p) => p.group === shop.main && p.sizes[size])) {
      for (const beside of [null, ...(simple ? [] : besideOf(shop, size, dish))]) {
        const parts = [dish.key, ...(beside ? [beside] : [])];
        if (parts.some((k) => looksWrong(shop.byKey.get(k), size))) continue;
        const build = { shop: shop.id, size, parts: Object.fromEntries(parts.map((k) => [k, 1])) };
        const numbers = numbersIn(totalOfOrder(build, shop));
        const extra = beside && shop.byKey.get(beside).name;
        yield { place: shop.id, times: size === 'breakfast' ? ['breakfast'] : MAIN, key: `${shop.id}-${dish.name}`, type: 'order', build, numbers, cost: cost(numbers) + (beside ? 0.05 : 0), secret: parts.some((k) => !shop.byKey.get(k).listed),
          texts: [dish.name, ...(extra ? [extra] : []), ...parts.map((k) => shop.byKey.get(k).inside), ...(shop.id === 'keg' ? [] : INSIDE).filter(([is]) => is.test(dish.name)).map(([, words]) => words)], source: describeOrder(build, shop).source,
          name: `${shop.name} ${dish.name}`, says: extra ? [small(extra)] : [], kind: shop.sizes.find(([k]) => k === size)[1] };
      }
    }
  }
}

// KFC: a sandwich, some chicken or a bowl, as it is or with one side. Everything there is chicken or comes with gravy, whatever its name says.
const KFC_SIDES = ['Fries and sides|Seasoned French fries (individual)', 'Fries and sides|Original Recipe corn (individual)', 'Fries and sides|Mashed potatoes & gravy (individual)', 'Salads|Coleslaw (individual)'];
const KFC_PIECES = [{ 'breast (keel)': 1 }, { drumstick: 2 }, { drumstick: 3 }, { drumstick: 1, thigh: 1 }, { 'breast (keel)': 1, drumstick: 1 }];
function* kfcIdeas(shop, cost, simple) {
  const mains = shop.parts.filter((p) => p.group === 'Sandwiches and wraps' || /^(Hot Wings \((5|10) wings|Popcorn Chicken \(small|Popcorn Chicken poutine|Snack sized poutine|Famous Bowl)/.test(p.name)).map((p) => ({ [p.key]: 1 }));
  for (const kind of ['Original Recipe', 'Hot & Spicy', 'Extra Crispy']) for (const pieces of KFC_PIECES) mains.push(Object.fromEntries(Object.entries(pieces).map(([name, n]) => [`${kind} chicken|${kind} ${name}`, n])));
  for (const main of mains) {
    for (const beside of [null, ...(simple || /poutine|Bowl/.test(Object.keys(main)[0]) ? [] : KFC_SIDES)]) {
      const build = { shop: shop.id, size: 'order', parts: { ...main, ...(beside && { [beside]: 1 }) } };
      if (Object.keys(build.parts).some((k) => looksWrong(shop.byKey.get(k), 'order'))) continue;
      const numbers = numbersIn(totalOfOrder(build, shop));
      const said = describeOrder({ ...build, parts: main }, shop);
      yield { place: shop.id, times: MAIN, key: `${shop.id}-${said.name}`, type: 'order', build, numbers, cost: cost(numbers) + (beside ? 0.05 : 0), secret: true,
        texts: ['chicken', ...Object.keys(build.parts).map((k) => k.split('|').pop())], source: describeOrder(build, shop).source, name: said.name, says: beside ? [small(shop.byKey.get(beside).name)] : [], kind: 'KFC order' };
    }
  }
}

const ideasFrom = (shop) => (shop.counts ? kfcIdeas : shop.dishes ? dishIdeas : shopIdeas);

/* ---------- Saved Meals ---------- */

// Restaurant ingredients are read from the order itself, so "no cheese" in its description doesn't count as cheese.
export const textsOf = (item) => [item.name, ...(item.build ? Object.keys(item.build.parts).filter((k) => item.build.parts[k]).map((k) => k.split('|').pop()) : [(item.portion ?? '').replace(/\bno [^;,+]*/gi, '')])];
export const placeOf = (item) => (item.build ? item.build.shop ?? 'subway' : PLACES.find(([, name]) => item.name.startsWith(`${name} `))?.[0]);

/* ---------- Choosing ---------- */

// wish = { calories, focus: a key of FOCUS, kind: 'takeaway' | 'home' | 'either', quick, easy, whole }
// Gives every idea that matches, best first, in threes that differ from each other.
export async function findIdeas({ wish, targets, eaten, names = [], saved = [], never = [], closed = [], now = 'dinner', aim = null }) {
  // aim: exactly what one meal of a plan should be, in place of the calories the owner chose. Then wish.meal says which meal it is.
  closed = closed.filter((id) => PLACES.some(([k]) => k === id)); // one that is gone from the app can't be switched back on
  const { left, share } = aim ? { left: aim, share: aim } : aimFor(wish.calories, wish.focus ?? 'day', targets, eaten);
  const meal = aim ? wish.meal : wish.calories <= 350 ? 'snack' : now === 'snack' ? 'dinner' : now;
  const cost = (n) => distance(n, share);
  const [list, shops, home] = await Promise.all([loadFoods(), loadShops(), loadHomeMeals()]);
  const best = new Map();
  const put = (idea) => {
    if (isHidden(idea, never)) return;
    let { cost: c } = idea;
    if (names.some((n) => n.toLowerCase().startsWith(idea.name.toLowerCase()))) c += 0.15; // had it today
    if (!(best.get(idea.key)?.cost <= c)) best.set(idea.key, { ...idea, cost: c });
  };
  // Lunches and dinners can stand in for each other. A main meal also does for a few calories, or in the morning, if the owner chose the calories.
  const suits = (times) => (times.includes(meal) ? 0 : !times.some((t) => MAIN.includes(t)) ? null
    : MAIN.includes(meal) ? 0.08 : !aim || (meal === 'snack' && share.calories > 350) ? 0.1 : null);

  if (wish.kind !== 'takeaway') {
    const scales = !aim && share.calories > 700 ? BIG : SCALES;
    for (const dish of home) {
      const extra = suits(TIMES[dish.when]) ?? (dish.when !== 'small' && (!aim || meal !== 'snack') ? 0.1 : null); // at home, eggs can be dinner
      if (extra === null || (wish.quick && !dish.quick) || (wish.easy && !dish.easy) || (wish.whole && !dish.whole)) continue;
      const texts = [dish.name, ...dish.foods.map((p) => p.name)];
      const groups = [...new Set(dish.foods.flatMap((p) => p.contains))];
      // The meat, fish, eggs or yogurt can change by a different amount than the rest, but not wildly.
      for (const a of scales) for (const b of scales) {
        if (Math.abs(a - b) > 0.5) continue;
        const amounts = dish.foods.map((p) => scaled(p, p.lean ? a : b));
        const numbers = addUp(homeItems(dish, amounts));
        if (complete(numbers)) put({ key: dish.id, type: 'home', name: dish.name, texts, groups, meal: dish, amounts, numbers, says: [], minutes: dish.minutes, source: 'Canadian Nutrient File, Health Canada, 2026',
          resized: amounts.some((n, i) => n !== dish.foods[i].normal), cost: cost(numbers) + extra + 0.06 * (Math.abs(a - 1) + Math.abs(b - 1)) });
      }
    }
  }
  if (wish.kind !== 'home' && !wish.whole) {
    const offer = (ideas) => { for (const idea of ideas) { const extra = suits(idea.times); if (extra !== null) put({ ...idea, cost: idea.cost + extra }); } };
    if (!closed.includes('subway')) offer(subwayIdeas(list, cost));
    for (const shop of shops) if (!closed.includes(shop.id)) offer(ideasFrom(shop)(shop, cost));
    for (const f of list.all) {
      const place = f.place && PLACES.find(([, name]) => name === f.place)?.[0];
      if (!place || shops.some((s) => s.dishes && s.id === place) || closed.includes(place) || f.odd || f.limited || ['Pizza', 'Pasta'].includes(f.group)) continue;
      offer(foodIdeas(f, { place, times: timesOf(place, f.group, f.name), name: `${f.place} ${f.name}`, texts: [f.name, f.group], secret: true, source: f.source }, cost));
    }
  }
  // Saved Meals have no time or list of what is processed, so they can't be checked against Quick, Easy or Whole foods.
  const unread = [];
  for (const m of saved) {
    if (m.kind && wish.kind !== 'either' && m.kind !== wish.kind) continue;
    if (wish.whole || ((wish.quick || wish.easy) && m.kind !== 'takeaway')) continue;
    if (!m.items.length || m.items.some((i) => closed.includes(placeOf(i)))) continue;
    if (!m.items.every(complete)) { unread.push(m.name); continue; }
    const numbers = addUp(m.items);
    put({ key: `saved-${m.id}`, type: 'saved', name: m.name, saved: m, texts: [m.name, ...m.items.flatMap(textsOf)], numbers, says: [], source: [...new Set(m.items.map((i) => i.source ?? 'typed in by you'))].join('; '), cost: cost(numbers) - 0.15 });
  }

  // Three at a time: not two from the same restaurant while there is something else.
  const rest = [...best.values()].sort((a, b) => a.cost - b.cost);
  const ideas = [];
  while (rest.length) {
    const three = [];
    while (three.length < 3 && rest.length) {
      const next = rest.findIndex((r) => !three.some((x) => x.name === r.name || (x.place && x.place === r.place)));
      const near = next >= 0 && rest[next].cost - rest[0].cost < 0.35;
      three.push(...rest.splice(near ? next : 0, 1));
    }
    ideas.push(...three);
  }
  const after = (n) => Object.fromEntries(KEYS.map((k) => [k, left[k] == null ? null : tidy(left[k] - n[k])]));
  return { left, share, unread, ideas: ideas.map((i) => ({ ...i, after: after(i.numbers), off: whatIsOff(i.numbers, share) })) };
}

// Is there anything at all that this word would hide? For telling the owner about a typing mistake.
export async function countHidden(word, saved) {
  const all = new Map();
  const none = () => 0;
  const [list, shops, home] = await Promise.all([loadFoods(), loadShops(), loadHomeMeals()]);
  for (const m of home) all.set(m.id, { texts: [m.name, ...m.foods.map((p) => p.name)], groups: [...new Set(m.foods.flatMap((p) => p.contains))] });
  for (const i of [...subwayIdeas(list, none, true), ...shops.flatMap((s) => [...ideasFrom(s)(s, none, true)])]) all.set(i.key, i);
  for (const f of list.all) if (f.place && !shops.some((s) => s.dishes && s.name === f.place) && !['Pizza', 'Pasta'].includes(f.group)) all.set(f.id, { texts: [f.name, f.group], secret: true });
  for (const m of saved) all.set(m.id, { texts: [m.name, ...m.items.flatMap(textsOf)] });
  return [...all.values()].filter((i) => isHidden(i, [word])).length;
}
