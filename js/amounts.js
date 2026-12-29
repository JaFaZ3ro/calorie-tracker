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

// What one of something weighs, when its name says so: "1 slice (30 g)" is 30 g.
function weightIn(label) {
  const m = label?.match(/(\d*\.?\d+) (g|ml)\)$/i);
  return m && Number(m[1]) > 0 ? { size: Number(m[1]), of: m[2].toLowerCase() } : null;
}
// "3 medium bananas (354 g)" is 3 of "1 medium banana (118 g)".
function onePiece(label) {
  const m = label?.match(/^(\d*)(½|\.\d+)? ([^()]*[a-z]) \((\d*\.?\d+) (g|ml)\)$/i);
  const n = m && Number(m[1] || 0) + (m[2] === '½' ? 0.5 : Number(m[2] ?? 0));
  if (!n || n === 1) return null;
  const word = n > 1 ? m[3].replace(/([^s])s$/i, '$1') : m[3];
  return { n, label: `1 ${word} (${tidyCount(m[4] / n)} ${m[5]})` };
}

// The ways the amount of a logged food can be measured, and which one it is in now. A food from the list has all its portions
// and grams, with the published numbers. Any other has its own portion, and grams if it says what it weighs.
// size and of: how much one is, so the same amount can be said in another measure when "of" is the same.
export function measuresOf(item, all) {
  const known = all && findLogged(item, all);
  if (known) {
    const mixed = known.portions.some((p) => p.of); // a label with numbers per serving and per 100 g, which don't have to agree
    return {
      at: known.at, count: known.count,
      units: known.portions.map((p) => ({
        label: p.grams ? (p.unit === 'ml' ? 'Millilitres' : 'Grams') : p.label, small: p.grams ? p.unit ?? 'g' : null, first: p.first, weight: p.grams ? null : weightIn(p.label),
        ...(!mixed ? { size: p.times, of: 'list' } : p.grams ? { size: 1, of: p.unit ?? 'g' } : weightIn(p.label) ?? { size: 1, of: p.label }),
        say: (n) => portionText(p, n), make: (n) => ({ ...item, ...amountOf(known.food, p, n), portion: portionText(p, n) }),
      })),
    };
  }
  const a = amountOn(item);
  const piece = !item.build && !item.items && onePiece(a.label);
  const own = piece ? { count: tidyCount(a.count * piece.n), label: piece.label } : a;
  const by = (n, count, portion) => (n === own.count && portion === undefined ? item : { ...item, ...scaled(item, n / count), portion });
  const weight = !item.build && !item.items && !own.unit && weightIn(own.label);
  const total = weight && Math.round(weight.size * own.count * 10) / 10;
  return {
    at: 0, count: own.count,
    units: [
      { label: own.unit === 'g' ? 'Grams' : own.unit === 'ml' ? 'Millilitres' : sayAmount(own, 1), small: own.unit ?? null, word: own.word && many(own.word), weight, unknown: own.unknown, ...(weight || { size: 1, of: 'own' }),
        say: (n) => sayAmount(own, n), make: (n) => (n === own.count ? item : piece ? by(n, own.count, sayAmount(own, n)) : withAmount(item, n)) },
      ...(weight ? [{ label: weight.of === 'g' ? 'Grams' : 'Millilitres', small: weight.of, size: 1, of: weight.of, say: (n) => `${n} ${weight.of}`, make: (n) => by(n, total, `${n} ${weight.of}`) }] : []),
    ],
  };
}
export { scaled };
