// The built-in food list. data/foods.json is made by tools/build_foods.py from the official files;
// its numbers are never edited by hand.
let loading;
export function loadFoods() {
  loading ??= fetch('data/foods.json')
    .then((res) => { if (!res.ok) throw new Error(`Food list: ${res.status}`); return res.json(); })
    .then(unpack)
    .catch((err) => { loading = undefined; throw err; });
  return loading;
}

const plain = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f®]/g, '').replace(/\./g, '').replace(/[^a-z0-9%]+/g, ' ').trim();
const tidy = (n) => Math.round(n * 10) / 10;
// 0 = "1 slice", 1 = "125 ml mashed", 2 = plain "125 ml" or "75 g"
const portionRank = (name) => (/^\d+ ?(g|ml)$/i.test(name) ? 2 : /^\d+ ?(g|ml)\b/i.test(name) ? 1 : 0);

function unpack(data) {
  const { groups, measures, foods } = data.cnf;
  const everyday = foods.map(([code, name, extra, group, calories, protein, carbs, fat, m]) => {
    const portions = [];
    for (let i = 0; i < m.length; i += 2) portions.push([measures[m[i]], m[i + 1]]);
    return {
      id: `c${code}`, from: 'everyday', name, group: groups[group],
      source: `Canadian Nutrient File, Health Canada, 2026 (food ${code})`,
      calories, protein, carbs, fat, per: '100 g', portionList: portions,
      find: plain(name).split(' '), extra: plain(extra).split(' '),
    };
  });
  const { month, sections, foods: subs } = data.subway;
  const subway = subs.map(([name, section, kind, limited, grams, calories, protein, carbs, fat], i) => {
    const [group, , note] = sections[section];
    return {
      id: `s${i}`, from: 'subway', name, group, note, kind, limited: Boolean(limited), grams,
      source: `Subway Canada nutrition PDF, ${month}`,
      calories, protein, carbs, fat, per: ['serving', '6 inch', 'amount on a 6 inch'][kind],
      find: plain(name).split(' '), extra: plain(`${group} subway ${kind === 1 ? '6 inch footlong foot long sub' : ''}`).split(' '),
    };
  });
  const all = [...subway, ...everyday];
  return { all, byId: new Map(all.map((f) => [f.id, f])) };
}

// Portions to choose from. times = how many of the published amount it is.
export function portionsOf(food) {
  if (food.from === 'subway') {
    const g = food.grams;
    if (food.kind === 1) return [{ label: `6 inch (${g} g)`, times: 1 }, { label: `Footlong (${g * 2} g)`, times: 2 }];
    if (food.kind === 2) return [{ label: `Amount on a 6 inch (${g} g)`, times: 1 }, { label: `Amount on a footlong (${g * 2} g)`, times: 2 }];
    return [{ label: `1 serving (${g} g)`, times: 1 }];
  }
  const everyday = food.portionList.map(([name, g]) => ({
    label: name.replace(/\s/g, '').toLowerCase() === `${g}g` ? name : `${name} (${g < 1 ? g : tidy(g)} g)`,
    times: g / 100, rank: portionRank(name),
  }));
  everyday.sort((a, b) => a.rank - b.rank);
  if (!food.portionList.some(([, g]) => g === 100)) everyday.push({ label: '100 g', times: 1 });
  return [...everyday, { label: 'Grams (type the weight)', times: 0.01, grams: true }];
}

export function amountOf(food, portion, count) {
  const times = portion.times * count;
  return {
    calories: Math.round(food.calories * times),
    protein: tidy(food.protein * times), carbs: tidy(food.carbs * times), fat: tidy(food.fat * times),
  };
}
export const portionText = (portion, count) =>
  portion.grams ? `${count} g` : count === 1 ? portion.label : `${count} × ${portion.label}`;

// "eggs" should also find "egg", and "tomatoes" find "tomato".
const forms = (word) => (word.length < 4 || !word.endsWith('s') ? [word]
  : [word, word.slice(0, -1), ...(word.endsWith('es') ? [word.slice(0, -2)] : []), ...(word.endsWith('ies') ? [`${word.slice(0, -3)}y`] : [])]);

// Ready-to-eat foods are listed before powders and uncooked ones, unless those words were typed.
const NOT_READY = new Set(['dried', 'dry', 'powder', 'powdered', 'dehydrated', 'uncooked', 'unprepared', 'undiluted', 'substitute', 'flour', 'infant', 'babyfood']);

function score(food, tokens) {
  let total = food.find.length * 0.4 + (food.find.some((w) => NOT_READY.has(w) && !tokens.some((t) => t.some((f) => w.startsWith(f)))) ? 4 : 0) + (food.kind === 2 ? 3 : 0);
  for (const token of tokens) {
    let best = Infinity;
    for (const form of token) {
      food.find.forEach((word, i) => {
        if (word.startsWith(form)) best = Math.min(best, i + (word === form || token.includes(word) ? 0 : 3));
      });
      if (best > 20 && food.extra.some((word) => word.startsWith(form))) best = Math.min(best, 20);
    }
    if (best === Infinity) return null;
    total += best;
  }
  return total;
}

export function searchFoods(all, text, from) {
  const tokens = plain(text).split(' ').filter(Boolean).map(forms);
  const list = from === 'all' ? all : all.filter((f) => f.from === from);
  if (!tokens.length) return from === 'subway' ? list : [];
  return list.map((f) => [score(f, tokens), f]).filter(([s]) => s !== null).sort((a, b) => a[0] - b[0]).map(([, f]) => f);
}
