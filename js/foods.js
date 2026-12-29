// The built-in food list. data/foods.json is made by tools/build_foods.py and data/menus.json by tools/build_menus.py, from the official files;
// its numbers are never edited by hand.
import { scannedPortions } from './barcode.js';

let loading;
export function loadFoods() {
  loading ??= Promise.all(['data/foods.json', 'data/menus.json'].map((file) => fetch(file)
    .then((res) => { if (!res.ok) throw new Error(`${file}: ${res.status}`); return res.json(); })))
    .then(([data, menus]) => unpack(data, menus))
    .catch((err) => { loading = undefined; throw err; });
  return loading;
}

export const plain = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f®]/g, '').replace(/[.'’]/g, '').replace(/yogourt/g, 'yogurt').replace(/[^a-z0-9%]+/g, ' ').trim();
const mainWords = (name) => plain(name.split(' (')[0]).split(' ').length; // how many words come before the brackets
const tidy = (n) => Math.round(n * 10) / 10;
// 0 = "1 slice", 1 = "125 ml mashed", 2 = plain "125 ml" or "75 g"
const portionRank = (name) => (/^\d+ ?(g|ml)$/i.test(name) ? 2 : /^\d+ ?(g|ml)\b/i.test(name) ? 1 : 0);

function unpack(data, menus) {
  const { groups, measures, foods } = data.cnf;
  const everyday = foods.map(([code, name, extra, group, calories, protein, carbs, fat, m, official, start]) => {
    const portions = [];
    for (let i = 0; i < m.length; i += 2) portions.push([measures[m[i]], m[i + 1]]);
    return {
      id: `c${code}`, from: 'everyday', name, official, group: groups[group],
      source: `Canadian Nutrient File, Health Canada, 2026 (food ${code})`,
      calories, protein, carbs, fat, per: '100 g', portionList: portions, start,
      find: plain(name).split(' '), main: mainWords(name), extra: plain(`${official} ${extra}`).split(' '),
    };
  });
  const { month, sections, foods: subs } = data.subway;
  const subway = subs.map(([name, section, kind, limited, grams, calories, protein, carbs, fat, recipe], i) => {
    const [group, , note] = sections[section];
    return {
      id: `s${i}`, from: 'subway', name, group, note, kind, limited: Boolean(limited), grams,
      key: `${group}|${name}`, recipe: recipe.map(([part, times]) => [`s${part}`, times]),
      source: `Subway Canada nutrition PDF, ${month}`,
      calories, protein, carbs, fat, per: ['serving', '6 inch', 'amount on a 6 inch'][kind],
      find: plain(name).split(' '), main: mainWords(name), extra: plain(`${group} subway ${kind === 1 ? '6 inch footlong foot long sub' : ''}`).split(' '),
    };
  });
  // Finished items from other restaurants' menus, like a slice of pizza.
  const menuItems = menus.flatMap(({ id, name: place, source, foods: items }) => items.map(([name, group, portions, per, grams, calories, protein, carbs, fat, limited, odd], i) => ({
    id: `${id}-${i}`, from: 'menu', place, name, group, limited: Boolean(limited), odd: Boolean(odd), grams, portionList: portions, source,
    calories, protein, carbs, fat, per,
    find: plain(name).split(' '), main: mainWords(name), extra: plain(`${group} ${place}`).split(' '),
  })));
  const all = [...subway, ...menuItems, ...everyday];
  return { all, byId: new Map(all.map((f) => [f.id, f])), byKey: new Map(subway.map((f) => [f.key, f])) };
}

// A food remembered from its barcode, in the same shape as the built-in ones.
export function scannedFood(food) {
  const [per, numbers] = food.per100 ? [`100 ${food.unit}`, food.per100] : ['serving', food.serving];
  return {
    ...food, ...numbers, id: `barcode-${food.id}`, code: food.id, from: 'scanned', per, group: 'Scanned food',
    find: plain(food.name).split(' '), main: mainWords(food.name), extra: ['scanned', 'barcode', food.id],
  };
}

// Portions to choose from. times = how many of the published amount it is. first = how many of it a food opens on.
export function portionsOf(food) {
  if (food.from === 'scanned') return scannedPortions(food);
  if (food.from === 'subway') {
    const g = food.grams;
    if (food.kind === 1) return [{ label: `6 inch (${g} g)`, times: 1 }, { label: `Footlong (${g * 2} g)`, times: 2 }];
    if (food.kind === 2) return [{ label: `Amount on a 6 inch (${g} g)`, times: 1 }, { label: `Amount on a footlong (${g * 2} g)`, times: 2 }];
    return [{ label: `1 serving (${g} g)`, times: 1 }];
  }
  if (food.from === 'menu' && food.grams == null) return food.portionList.map(([label, times]) => ({ label, times })); // Tim Hortons gives no weights
  if (food.from === 'menu') return food.portionList.map(([label, times]) => ({ label: `${label}${/\)$/.test(label) ? ',' : ''} ${/\)$/.test(label) ? '' : '('}${Math.round(food.grams * times)} g${/\)$/.test(label) ? '' : ')'}`, times }));
  // start is [measure], ['g', grams] or ['ml', ml, the measure that says what a millilitre weighs], from tools/food_portions.py.
  const [kind, much, weighed] = food.start;
  const everyday = food.portionList.map(([name, g], i) => ({
    label: name.replace(/\s/g, '').toLowerCase() === `${g}g` ? name : `${name} (${g < 1 ? g : tidy(g)} g)`,
    times: g / 100, rank: portionRank(name), first: i === kind ? 1 : null,
  }));
  everyday.sort((a, b) => a.rank - b.rank);
  if (!food.portionList.some(([, g]) => g === 100)) everyday.push({ label: '100 g', times: 1 });
  if (kind === 'ml') {
    const [name, g] = food.portionList[weighed];
    everyday.push({ label: 'Millilitres (type the amount)', times: g / Number(name.match(/(\d+) ?ml\b/i)[1]) / 100, grams: true, unit: 'ml', first: much });
  }
  return [...everyday, { label: 'Grams (type the weight)', times: 0.01, grams: true, first: kind === 'g' ? much : null }];
}

export function amountOf(food, portion, count) {
  const times = portion.times * count;
  const from = portion.of ?? food;
  const part = (k) => (from[k] == null ? null : tidy(from[k] * times)); // a number the label doesn't give stays unknown, never 0
  return { calories: Math.round(from.calories * times), protein: part('protein'), carbs: part('carbs'), fat: part('fat') };
}
export const portionText = (portion, count) =>
  portion.grams ? `${count} ${portion.unit ?? 'g'}` : count === 1 ? portion.label : `${count} × ${portion.label}`;

// "eggs" should also find "egg", and "tomatoes" find "tomato".
export const forms = (word) => (word.length < 4 || !word.endsWith('s') ? [word]
  : [word, word.slice(0, -1), ...(word.endsWith('es') ? [word.slice(0, -2)] : []), ...(word.endsWith('ies') ? [`${word.slice(0, -3)}y`] : [])]);

// Ready-to-eat foods are listed before powders and uncooked ones, unless those words were typed.
const NOT_READY = new Set(['dried', 'dry', 'powder', 'powdered', 'dehydrated', 'uncooked', 'unprepared', 'undiluted', 'substitute', 'flour', 'infant', 'babyfood']);
const PRODUCE = /^(Fruits|Vegetables)/;

function score(food, tokens) {
  const typed = (w) => tokens.some((t) => t.some((f) => w.startsWith(f)));
  let total = food.find.length * 0.3 + (food.kind === 2 ? 3 : 0);
  if ([...food.find, ...food.extra].some((w) => NOT_READY.has(w) && !typed(w))) total += 4;
  // "apple" should find an apple before apple juice, and a raw one before a canned one; for meat, a cooked one first.
  // The last word says what a food is: "2% milk" is milk, "milk crackers" are not.
  const main = food.find.slice(0, food.main);
  const last = main.findLastIndex ? main.findLastIndex(typed) : main.map(typed).lastIndexOf(true);
  total += last < 0 ? 6 : (last + 1 - main.filter(typed).length) * 2 + (main.length - 1 - last) * 4;
  if (food.official && food.find.includes('raw')) total += PRODUCE.test(food.group) ? -2 : 1;
  for (const token of tokens) {
    let best = Infinity;
    for (const form of token) {
      food.find.forEach((word, i) => {
        if (word.startsWith(form)) best = Math.min(best, (i < food.main ? 0 : 4 + i * 0.1) + (word === form || token.includes(word) ? 0 : 3));
      });
      if (best > 20 && food.extra.some((word) => word.startsWith(form))) best = Math.min(best, 20);
    }
    if (best === Infinity) return null;
    total += best;
  }
  return total;
}

export function searchFoods(all, text) {
  const tokens = plain(text).split(' ').filter(Boolean).map(forms);
  if (!tokens.length) return [];
  return all.map((f) => [score(f, tokens), f]).filter(([s]) => s !== null).sort((a, b) => a[0] - b[0]).map(([, f]) => f);
}

/* ---------- Building a Subway order from its ingredients ---------- */

export const SIZES = [['six', '6 inch'], ['foot', 'Footlong'], ['wrap', 'Wrap'], ['salad', 'Salad']];
export const PART_GROUPS = [
  ['Bread', 'Bread'], ['Protein topping', 'Meat and protein'], ['Cheese topping', 'Cheese'],
  ['Vegetable topping', 'Veggies'], ['Sauce or add-on', 'Sauces'],
];
export const SALAD_BASE = 'Salad|Veggie Delite®';
export const WRAP_BREAD = 'Bread|Wrap';
export const ITALIAN = 'Bread|Italian';

// The size a menu item comes in, or null if Subway gives no ingredient amounts for that kind of item.
export function sizeOfMenu(food) {
  if (food?.from !== 'subway') return null;
  if (food.kind === 1 && food.group !== 'Bread') return 'six';
  if (food.group === 'Wrap' || food.group === 'Breakfast wrap') return 'wrap';
  if (food.group === 'Salad' || food.group === 'Limited time or regional salad') return 'salad';
  return null;
}
export function partsIn(all, group, size) {
  return all.filter((f) => f.from === 'subway' && f.group === group
    && (group !== 'Bread' ? f.kind === 2 : f.name !== 'Ciabatta' && f.key !== WRAP_BREAD && (size !== 'foot' || f.kind === 1)));
}
// The PDF says: double everything for a footlong, and double the sauces for a salad.
const timesFor = (size, food) => (size === 'foot' || (size === 'salad' && food.group === 'Sauce or add-on') ? 2 : 1);

export const recipeParts = (menu, byId) => Object.fromEntries(menu.recipe.map(([id, times]) => [byId.get(id).key, times]));

const COUNTED = ['calories', 'protein', 'carbs', 'fat', 'grams'];
// build = { size, menu: key of the menu item it started from or null, parts: { ingredient key: how much } }
// Without a menu item: the ingredients added up. With one: Subway's number for it, plus or minus what was changed.
export function totalOfBuild(build, { byId, byKey }) {
  const menu = build.menu && byKey.get(build.menu);
  const usual = menu ? recipeParts(menu, byId) : {};
  const out = {};
  for (const n of COUNTED) {
    let sum = menu ? menu[n] * (build.size === 'foot' ? 2 : 1) : 0;
    for (const key of new Set([...Object.keys(usual), ...Object.keys(build.parts)])) {
      const food = byKey.get(key);
      sum += food[n] * timesFor(build.size, food) * ((build.parts[key] ?? 0) - (usual[key] ?? 0));
    }
    out[n] = Math.max(0, n === 'calories' ? Math.round(sum) : tidy(sum));
  }
  return out;
}

export const howMuch = (n) => ({ 0.5: 'Half', 1: 'Regular', 1.5: '1½ times', 2: 'Double', 3: 'Triple' }[n] ?? `${n} times`);
export const LEVELS = [0, 0.5, 1, 1.5, 2, 3];
export const PIECES = [...LEVELS, 4, 5, 6, 7, 8, 9, 10, 11, 12]; // KFC: things are counted, like 2 drumsticks
export const countOf = (n) => (n === 0.5 ? '½' : n === 1.5 ? '1½' : String(n));
// "double Cheese", or at KFC "2 × Drumstick".
export const howManyOf = (name, n, shop) => (n === 1 ? name : shop.counts ? `${countOf(n)} × ${name}` : `${howMuch(n).toLowerCase()} ${name}`);

export function describeBuild(build, { byId, byKey }) {
  const size = SIZES.find(([k]) => k === build.size)[1];
  const { grams, ...numbers } = totalOfBuild(build, { byId, byKey });
  const label = (key, n) => `${n === 1 ? '' : `${howMuch(n).toLowerCase()} `}${byKey.get(key).name}`;
  const menu = build.menu && byKey.get(build.menu);
  const usual = menu ? recipeParts(menu, byId) : {};
  const list = [];
  for (const key of Object.keys(usual)) if (!build.parts[key]) list.push(`no ${byKey.get(key).name}`);
  for (const [key, n] of Object.entries(build.parts)) if (n && n !== usual[key] && key !== SALAD_BASE && key !== WRAP_BREAD) list.push(label(key, n));
  const meats = Object.keys(build.parts).filter((k) => build.parts[k] && byKey.get(k).group === 'Protein topping').map((k) => byKey.get(k).name);
  const what = { wrap: 'wrap', salad: 'salad' }[build.size] ?? 'sub';
  return {
    name: menu ? `Subway ${menu.name} (${menu.group.toLowerCase()}${list.length ? ', your way' : ''})` : `Subway ${what}: ${meats.join(' + ') || 'no meat'}`,
    portion: `${size} (${grams} g)${list.length ? `: ${list.join('; ')}` : ''}`,
    source: byKey.get(ITALIAN).source + (list.length ? ', added up from the ingredients you chose' : ''),
    ...numbers,
  };
}

/* ---------- Building an order from the other restaurants ---------- */

// data/restaurants.json is made by tools/build_restaurants.py from the restaurants' own numbers, never by hand.
// Subway has its own builder above, because its PDF also covers menu items and footlongs.
export const isShop = (id) => /^[a-z]+$/.test(id ?? '') && !['new', 'edit', 'item', 'idea'].includes(id);
let loadingShops;
export function loadShops() {
  loadingShops ??= fetch('data/restaurants.json')
    .then((res) => { if (!res.ok) throw new Error(`Restaurants: ${res.status}`); return res.json(); })
    .then((shops) => shops.map((shop) => {
      const parts = shop.parts.map(([name, group, sizes, inside = '', listed = 0]) => ({ key: `${group}|${name}`, name, group, sizes, inside, listed: listed === 1 })); // inside: words for what it contains, if the restaurant lists that
      // Menu items to start from: what goes in each, and the restaurant's own number for it in the sizes it gives one.
      const menu = (shop.menu ?? []).map(([name, group, size, recipe, numbers, also, foods]) => ({ name, group, size, numbers, also, foods, parts: Object.fromEntries(recipe.map((k) => (typeof k === 'string' ? [k, 1] : k))) }));
      return { ...shop, parts, menu, byKey: new Map(parts.map((p) => [p.key, p])) };
    }))
    .catch((err) => { loadingShops = undefined; throw err; });
  return loadingShops;
}

// What one regular helping of an ingredient adds, in the size being made. alone: nothing else is on the pizza, so more cheese goes on.
export function helping(part, size, alone = false) {
  const numbers = part.sizes[size];
  const [times] = numbers;
  const [calories, protein, carbs, fat] = (alone && numbers[6]) || numbers.slice(1, 5);
  return { calories: calories * times, protein: protein * times, carbs: carbs * times, fat: fat * times };
}
export const looksWrong = (part, size) => part.sizes[size][5] === 1; // the restaurant's own number can't be right

// How much of a pizza was eaten, in its slices. Thin crust is counted in parts of the pizza, as the guide does.
export function eatenText(size, n) {
  const [, , , , , whole, sliced] = size;
  if (n === whole) return `Whole pizza${sliced ? ` (${whole} slices)` : ''}`;
  return sliced ? `${n} of ${whole} slices` : `${n}/${whole} of the pizza`;
}
const isAlone = (parts, shop) => !Object.keys(parts).some((k) => shop.byKey.get(k).group === shop.main);

// The menu item an order started from.
export const startOf = (order, shop) => shop.menu.find((m) => m.name === order.menu);
const comesWith = (key, shop) => shop.groups.some(([g, one]) => one === 'fixed' && g === shop.byKey.get(key).group); // the crust, which the size decides
// What the item it started from has in this size.
export const usualParts = (start, size, shop) => Object.fromEntries(Object.entries(start.parts).filter(([k]) => shop.byKey.get(k).sizes[size]));
export function isChanged(order, shop) {
  const usual = usualParts(startOf(order, shop), order.size, shop);
  const now = Object.entries(order.parts).filter(([k]) => !comesWith(k, shop));
  return now.length !== Object.keys(usual).length || now.some(([k, n]) => usual[k] !== n);
}

// order = { shop, size, parts: { ingredient key: how much }, eaten: slices, only for a pizza, menu: name of the menu item it started from, if any }
// From scratch: the ingredients added up. From a menu item the restaurant gives a number for in that size: that number, plus or minus what was changed.
export function totalOfOrder(order, shop) {
  const start = order.menu && startOf(order, shop);
  const own = start?.numbers[order.size];
  const keys = ['calories', 'protein', 'carbs', 'fat'];
  const out = Object.fromEntries(keys.map((k, i) => [k, own ? own[i] : 0]));
  const count = (parts, sign) => {
    for (const [key, n] of Object.entries(parts)) {
      if (own && comesWith(key, shop)) continue; // already in the restaurant's number
      const one = helping(shop.byKey.get(key), order.size, !own && isAlone(parts, shop)); // taking toppings off a finished pizza never adds cheese
      for (const k of keys) out[k] += one[k] * n * sign;
    }
  };
  count(order.parts, 1);
  if (own) count(usualParts(start, order.size, shop), -1);
  const all = (k) => Math.max(0, out[k] * (order.eaten ?? 1));
  return { calories: Math.round(all('calories')), protein: tidy(all('protein')), carbs: tidy(all('carbs')), fat: tidy(all('fat')) };
}

export function describeOrder(order, shop) {
  const start = order.menu && startOf(order, shop);
  const changed = start && isChanged(order, shop);
  const own = start?.numbers[order.size];
  const size = shop.sizes.find(([k]) => k === order.size);
  const [, label, noun] = size;
  const chosen = shop.parts.filter((p) => order.parts[p.key]);
  const main = shop.main ?? 'Protein';
  const mains = chosen.filter((p) => p.group === main || shop.dishes).map((p) => (shop.counts ? howManyOf(p.name, order.parts[p.key], shop) : p.name)); // White Spot, KFC and The Keg: everything in it
  return {
    name: start ? `${shop.name} ${start.name} (${noun.replace(/ pizza$/, '')}${changed ? ', your way' : ''})`.replace(' (pasta)', '').replace('(pasta, ', '(') : `${shop.name} ${shop.dishes ? '' : `${noun}: `}${mains.slice(0, 4).join(' + ') || `no ${main.toLowerCase()}`}${mains.length > 4 ? ` + ${mains.length - 4} more` : ''}`,
    portion: `${shop.dishes ? '' : `${label}${order.eaten ? `, ${eatenText(size, order.eaten).replace(/^W/, 'w')}` : ''}: `}${chosen.map((p) => howManyOf(p.name, order.parts[p.key], shop)).join('; ')}`,
    source: shop.source + (own ? (changed ? ', plus or minus your changes' : '') : shop.dishes ? ', added up from what you chose' : ', added up from the ingredients you chose'),
    ...totalOfOrder(order, shop),
  };
}
