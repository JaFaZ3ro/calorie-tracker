// How much of a food was eaten: reading it from the words on a logged food, and working out the numbers for another amount.
// Pure functions, no saving.
import { portionsOf, amountOf, portionText } from './foods.js';

const NUMBERS = ['calories', 'protein', 'carbs', 'fat'];
const COUNTED = /^(serving|scoop|cup|slice|piece|egg|bar|bottle|can|bowl|glass|handful|spoon|tablespoon|teaspoon|cookie|packet|pack|container|portion|helping|order|tub|pouch|wrap|sandwich|plate|box|banana|apple)$/i;
const many = (word) => (/(ch|sh|x|ss)$/i.test(word) ? `${word}es` : `${word}s`);
const single = (word) => [word, word.replace(/s$/i, ''), word.replace(/es$/i, '')].find((w) => COUNTED.test(w));
export const tidyCount = (n) => Math.round(n * 100) / 100;

// "150 g" is 150 of g, "2 scoops" is 2 of scoop, "2 × 1 slice (30 g)" is 2 of that slice. Anything else is one of what it says.
export function readAmount(text) {
  const t = (text ?? '').trim();
  if (!t) return { count: 1, word: 'serving', unknown: true };
  let m = t.match(/^(\d*\.?\d+) ?(g|ml)$/i);
  if (m && Number(m[1]) > 0) return { count: Number(m[1]), unit: m[2].toLowerCase() };
  m = t.match(/^(\d*\.?\d+) × ([^]+)$/);
  if (m && Number(m[1]) > 0) return { count: Number(m[1]), label: m[2] };
  m = t.match(/^(\d*\.?\d+) ([a-z]+)$/i);
  if (m && Number(m[1]) > 0 && single(m[2])) return { count: Number(m[1]), word: single(m[2]) };
  return { count: 1, label: t };
}
export function sayAmount(a, n) {
  if (a.unit) return `${n} ${a.unit}`;
  if (a.word) return `${n} ${n === 1 ? a.word : many(a.word)}`;
  return n === 1 ? a.label : `${n} × ${a.label}`;
}

// A restaurant order remembers its ingredients for one, and in "times" how many of it were eaten.
export function amountOn(item) {
  if (!item.build) return readAmount(item.portion);
  const count = item.times ?? 1;
  const start = `${count} × `;
  return { count, label: count !== 1 && item.portion?.startsWith(start) ? item.portion.slice(start.length) : item.portion ?? '1 order' };
}

const scaled = (numbers, by) => Object.fromEntries(NUMBERS.map((k) => [k, numbers[k] == null ? null : k === 'calories' ? Math.round(numbers[k] * by) : Math.round(numbers[k] * by * 10) / 10]));

// The same food in another amount. A number that isn't known stays unknown.
export function withAmount(item, n) {
  const a = amountOn(item);
  if (n === a.count) return item;
  const { times, ...rest } = item;
  const by = n / a.count;
  return {
    ...rest, ...scaled(item, by), portion: sayAmount(a, n), ...(item.build && n !== 1 && { times: n }),
    ...(item.items && { items: item.items.map((i) => withAmount(i, tidyCount(amountOn(i).count * by))) }),
  };
}

export const loggedName = (food) => (food.from === 'subway' ? `Subway ${food.name} (${food.group.toLowerCase()})` : food.place ? `${food.place} ${food.name}` : food.name);

// The food in the list that a logged food came from, with the portion and how many of it. Null when it isn't there, or when
// its published numbers no longer match what was logged: then the logged numbers are the ones to go by.
export function findLogged(item, all) {
  if (!item.source || !item.portion || item.build || item.items) return null;
  const code = item.source.match(/\(food (\w+)\)$/)?.[1];
  const food = all.find((f) => (code ? f.id === `c${code}` : f.source === item.source && loggedName(f) === item.name));
  if (!food) return null;
  const portions = portionsOf(food);
  const order = portions.map((p, at) => [p, at]).sort(([a], [b]) => Boolean(b.grams) - Boolean(a.grams));
  for (const [p, at] of order) {
    const count = p.grams ? Number(item.portion.match(/^(\d*\.?\d+) \w+$/)?.[1]) : item.portion === p.label ? 1 : item.portion.endsWith(` × ${p.label}`) ? Number(item.portion.slice(0, -p.label.length - 3)) : 0;
    if (!(count > 0) || portionText(p, count) !== item.portion) continue;
    const numbers = amountOf(food, p, count);
    if (NUMBERS.every((k) => (numbers[k] ?? null) === (item[k] ?? null))) return { food, portions, at, count };
  }
  return null;
}
