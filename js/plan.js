// "Plan my meals": picks a whole day of meals that together come close to the day's targets. Everything happens on the phone.
// Only home-made meals and the owner's own Saved Meals are picked. A restaurant comes in when the owner swaps one in.
import { loadHomeMeals, homeItems, addUp, scaled, isHidden, distance, textsOf, placeOf, complete } from './suggest.js';

export const COUNTS = [3, 4, 5, 6];
export const MOST_SCOOPS = 2; // in a day, one for each meal at most
// One scoop of the owner's protein powder, from its label. It can be changed on the phone.
export const POWDER = { calories: 135, protein: 28, carbs: 2, fat: 2 };
const KEYS = ['calories', 'protein', 'carbs', 'fat'];
const SIZES = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.25, 2.5];
// What each place in the day is: a plan starts with eggs, oats or yogurt, and the fifth and sixth are smaller.
const SHAPES = { 3: ['first', 'full', 'full'], 4: ['first', 'full', 'full', 'full'], 5: ['first', 'full', 'small', 'full', 'full'], 6: ['first', 'full', 'small', 'full', 'small', 'full'] };
const SUITS = { first: { morning: 0, main: 0.5 }, full: { main: 0, morning: 0.1 }, small: { small: 0, morning: 0.12 } };
const SMALL = 0.5; // a small one is about half of a full one

export const powderItem = (powder, scoops) => ({
  name: 'Protein powder', portion: `${scoops === 1 ? '1 scoop' : `${scoops} scoops`}, in water or stirred in`, source: 'Your protein powder’s label',
  ...Object.fromEntries(KEYS.map((k) => [k, Math.round(powder[k] * scoops * 10) / 10])),
});
export const totalOf = (meals) => addUp(meals.flatMap((m) => m.items));
export const shapeOf = (count) => SHAPES[count];
// What one meal should be, if the day is spread evenly.
export function shareOf(targets, count, at) {
  const weights = SHAPES[count].map((s) => (s === 'small' ? SMALL : 1));
  const part = weights[at] / weights.reduce((a, b) => a + b, 0);
  return { ...Object.fromEntries(KEYS.map((k) => [k, targets[k] == null ? null : targets[k] * part])), ...(targets.marks && { marks: true }) };
}

// Every size a home-made meal can be, with and without a scoop. A scoop only goes to a meal that is light on protein.
function sizesOf(meal, share, powder) {
  const out = [];
  const light = share.protein == null ? 30 : share.protein * 0.8;
  for (const a of SIZES) for (const b of SIZES) {
    if (Math.abs(a - b) > 0.5) continue;
    const amounts = meal.foods.map((p) => scaled(p, p.lean ? a : b));
    const n = addUp(homeItems(meal, amounts));
    if (!complete(n)) return [];
    const odd = 0.03 * Math.max(0, Math.max(a, b) - 1.5) + 0.16 * Math.abs(a - b) + 0.05 * Math.max(0, 0.75 - Math.min(a, b));
    out.push({ amounts, scoops: 0, n, odd: uneven(n, share) + odd });
    if (powder && n.protein < light) {
      const more = Object.fromEntries(KEYS.map((k) => [k, n[k] + powder[k]]));
      out.push({ amounts, scoops: 1, n: more, odd: uneven(more, share) + odd + 0.04 });
    }
  }
  return out;
}
// Something is held against a meal that is far from its even part of the day, or has next to no protein.
const uneven = (n, share) => 0.5 * Math.max(0, Math.abs(n.calories - share.calories) / share.calories - 0.15) + (share.protein ? 0.3 * Math.max(0, 0.6 - n.protein / share.protein) : 0);

const homeChoice = (meal) => ({ key: meal.id, name: meal.name, kind: meal.when, meal, slow: !meal.quick, texts: [meal.name, ...meal.foods.map((p) => p.name)], groups: [...new Set(meal.foods.flatMap((p) => p.contains))] });
const savedChoice = (m) => {
  const n = addUp(m.items);
  return { key: `saved-${m.id}`, name: m.name, kind: n.calories < 350 ? 'small' : 'main', saved: m, n, texts: [m.name, ...m.items.flatMap(textsOf)] };
};
// The meals a plan may use. Saved Meals from a restaurant wait until the owner asks for takeaway.
async function choices({ saved, never, quick }) {
  const home = (await loadHomeMeals()).filter((m) => !quick || m.quick).map(homeChoice);
  const own = quick ? [] : saved.filter((m) => m.kind !== 'takeaway' && m.items.length && m.items.every(complete) && !m.items.some(placeOf)).map(savedChoice);
  return [...home, ...own].filter((c) => !isHidden(c, never));
}
const powderFor = (powder, never) => (powder?.use === false || isHidden({ texts: ['protein powder', 'whey'], groups: ['dairy'] }, never) ? null : { ...POWDER, ...powder });

// Turns a choice at one size into what the plan keeps: its own copy of the foods and numbers.
function made(choice, size, powder) {
  if (choice.saved) return { key: choice.key, type: 'saved', name: choice.name, items: choice.saved.items };
  const { meal } = choice;
  return { key: choice.key, type: 'home', name: choice.name, minutes: meal.minutes, amounts: size.amounts, scoops: size.scoops,
    items: [...homeItems(meal, size.amounts), ...(size.scoops ? [powderItem(powder, size.scoops)] : [])] };
}

// A scoop is only worth having if the day would be short of protein without it.
const spare = (n, scoops, targets, powder) => (scoops && targets.protein && n.protein - powder.protein >= targets.protein ? 0.5 * scoops : 0);

// What keeps a plan from being a good day: the lines are hard, so just missing one counts too.
const missedMarks = (n, t) => (t.marks ? 0.4 * ((n.protein < t.protein) + (n.carbs < t.carbs) + (n.fat > t.fat)) : 0);

// The best plan for a list of places. fixed: meals that must stay as they are; same: meals that stay, but may change size.
function solve({ places, pool, targets, powder, liking, tries, random }) {
  const count = places.length;
  const sizes = new Map();
  const sizesFor = (c, at) => {
    const id = `${c.key}|${places[at].shape}`;
    if (!sizes.has(id)) sizes.set(id, c.saved ? [{ n: c.n, scoops: 0, odd: uneven(c.n, places[at].share) }] : sizesOf(c.meal, places[at].share, powder));
    return sizes.get(id);
  };
  const options = places.map((p, at) => (p.fixed ? [{ c: p.fixed, size: { n: p.fixed.n, scoops: p.fixed.scoops ?? 0 }, cost: 0 }]
    : (p.same ? [p.same] : pool.filter((c) => SUITS[p.shape][c.kind] != null)).flatMap((c) => sizesFor(c, at).map((size) => ({ c, size, cost: size.odd + (p.same ? 0 : SUITS[p.shape][c.kind] + (liking.get(c.key) ?? 0)) })))));
  if (options.some((o) => !o.length)) return null;
  const keep = new Set(places.flatMap((p) => (p.fixed || p.same ? [(p.fixed ?? p.same).key] : [])));
  let best = null;
  for (let t = 0; t < tries; t++) {
    const day = options.map((o) => o[Math.floor(random() * o.length)]);
    let cost = Infinity;
    for (let better = true; better;) {
      better = false;
      for (let at = 0; at < count; at++) {
        const rest = day.filter((_, i) => i !== at);
        const sum = Object.fromEntries(KEYS.map((k) => [k, rest.reduce((s, o) => s + o.size.n[k], 0)]));
        const others = rest.reduce((s, o) => s + o.cost, 0);
        const taken = new Set(rest.map((o) => o.c.key));
        const scoops = rest.reduce((s, o) => s + o.size.scoops, 0);
        const slow = rest.filter((o) => o.c.slow).length;
        const n = {};
        for (const o of options[at]) {
          if (taken.has(o.c.key) || (keep.has(o.c.key) && options[at].length > 1 && !places[at].same && !places[at].fixed)) continue;
          if (scoops + o.size.scoops > MOST_SCOOPS) continue;
          for (const k of KEYS) n[k] = sum[k] + o.size.n[k];
          const total = 5 * distance(n, targets) + others + o.cost + 0.4 * Math.max(0, slow + (o.c.slow ? 1 : 0) - 2) + spare(n, scoops + o.size.scoops, targets, powder) + missedMarks(n, targets);
          if (total < cost - 1e-9) { cost = total; day[at] = o; better = true; }
        }
      }
    }
    if (cost < (best?.cost ?? Infinity) && new Set(day.map((o) => o.c.key)).size === count && day.reduce((s, o) => s + o.size.scoops, 0) <= MOST_SCOOPS) best = { cost, day: [...day] };
  }
  return best;
}

// A new plan. before: the plan it replaces; its kept meals stay, though their amounts may change. avoid: meals from the last plans.
// Gives null when what is left out leaves too few meals.
export async function planDay({ targets, count, quick = false, saved = [], never = [], powder: own, before = [], avoid = [], random = Math.random }) {
  const pool = await choices({ saved, never, quick });
  const powder = powderFor(own, never);
  const liking = new Map(pool.map((c) => [c.key, random() * 0.3 + (avoid.includes(c.key) ? 0.5 : 0)]));
  const kept = before.filter((m) => m.keep);
  const places = SHAPES[count].map((shape, at) => ({ shape, share: shareOf(targets, count, at) }));
  await seat(kept, places, before.length === count ? before : null);
  const found = solve({ places, pool, targets, powder, liking, tries: 16, random });
  return found && finish(found, places, powder);
}
// Puts the meals that stay in their places: the same one if the number of meals is the same, else the first that suits.
async function seat(kept, places, before) {
  const home = new Map((await loadHomeMeals()).map((m) => [m.id, m]));
  for (const m of kept) {
    let at = before ? before.indexOf(m) : -1;
    if (at < 0) at = places.findIndex((p) => !p.taken && (home.get(m.key)?.when === 'morning') === (p.shape === 'first') && (home.get(m.key)?.when === 'small') === (p.shape === 'small'));
    if (at < 0) at = places.findLastIndex((p) => !p.taken);
    if (at < 0) return; // more kept than there is room for
    const meal = m.type === 'home' && home.get(m.key);
    Object.assign(places[at], { taken: true, was: m }, meal ? { same: homeChoice(meal) } : { fixed: { ...m, n: addUp(m.items) } });
  }
}
const finish = ({ day }, places, powder) => day.map((o, at) => {
  const { was, fixed } = places[at];
  return fixed ? was : { ...made(o.c, o.size, powder), ...(was?.keep && { keep: true }) };
});

// The same meals with new amounts, after a swap or when the day's targets changed. still: places that must not change at all.
export async function refit({ targets, meals, powder: own, never = [], still = [], random = Math.random }) {
  const powder = powderFor(own, never);
  const places = SHAPES[meals.length].map((shape, at) => ({ shape, share: shareOf(targets, meals.length, at) }));
  await seat(meals, places, meals);
  for (const at of still) Object.assign(places[at], { same: undefined, fixed: { ...meals[at], n: addUp(meals[at].items) } });
  const found = solve({ places, pool: [], targets, powder, liking: new Map(), tries: 6, random });
  return found ? finish(found, places, powder) : meals;
}

// Other meals for one place, best first, each at the size that suits it.
export async function othersFor({ targets, meals, at, quick = false, saved = [], never = [], powder: own }) {
  const powder = powderFor(own, never);
  const shape = SHAPES[meals.length][at];
  const share = shareOf(targets, meals.length, at);
  const taken = new Set(meals.map((m) => m.key));
  const used = meals.reduce((s, m, i) => s + (i === at ? 0 : m.scoops ?? 0), 0);
  return (await choices({ saved, never, quick })).filter((c) => !taken.has(c.key)).flatMap((c) => {
    const list = c.saved ? [{ n: c.n, scoops: 0, odd: 0 }] : sizesOf(c.meal, share, used < MOST_SCOOPS && powder);
    if (!list.length) return [];
    const best = list.map((size) => ({ size, cost: distance(size.n, share) + size.odd })).reduce((a, b) => (b.cost < a.cost ? b : a));
    return [{ ...made(c, best.size, powder), numbers: best.size.n, cost: best.cost + (SUITS[shape][c.kind] ?? 0.6) }];
  }).sort((a, b) => a.cost - b.cost);
}

// Is something on the Never suggest list in this meal? The list may have changed since the plan was made.
export async function isAvoided(m, never) {
  const meal = m.type === 'home' && (await loadHomeMeals()).find((x) => x.id === m.key);
  if (meal && isHidden(homeChoice(meal), never)) return true;
  if (m.scoops && !powderFor({}, never)) return true;
  return !meal && isHidden({ texts: [m.name, ...m.items.flatMap(textsOf)] }, never);
}
