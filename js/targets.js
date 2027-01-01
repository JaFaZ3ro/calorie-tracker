// Works out a day's targets, and whether the weight trend fits them. Only sums: nothing here reads or saves anything,
// so tests/test.cjs can check it on its own. Dates are texts like 2026-12-26. Nothing is rounded before the end.

// The kinds of workout the profile asks about. efforts: [id, name, MET]. MET is how hard it is: 1 is sitting still.
// Medium gym, sprints and matches are the owner's own numbers. The rest is from the 2024 Adult Compendium of Physical Activities (pacompendium.com), with its code.
export const MOST_TIMES = 7;
export const WORKOUTS = [
  { id: 'run', name: 'Running', minutes: 40, efforts: [['easy', 'Easy jog', 7.5], ['steady', 'Steady', 8.5], ['fast', 'Fast', 9.3]], // 12020, 12030 (5 mph), 12050 (6 mph)
    note: 'Steady is about 7:30 a km. Fast is about 6:15 a km or quicker.' },
  { id: 'gym', name: 'Gym, hypertrophy', minutes: 50, efforts: [['light', 'Light', 3.5], ['medium', 'Medium', 5], ['hard', 'Hard', 6]], // 02054, 02050
    note: 'Light is long rests, medium a normal session, hard is heavy with short rests.' },
  { id: 'sprints', name: 'Sprints and conditioning', minutes: 35, efforts: [['usual', 'Usual', 8]] },
  { id: 'match', name: 'Matches', minutes: 80, efforts: [['usual', 'Usual', 8.3]], note: 'Count the minutes you play.' },
  { id: 'cardio', name: 'Walks and bike rides', minutes: 45, efforts: [['ride', 'Easy ride', 4.3], ['walk', 'Brisk walk', 4.8], ['fast', 'Steady ride', 8]], // 01015, 17200, 01030
    note: 'Only the ones you do as a workout. Everyday walking is already in your normal day.' },
];
export const GOALS = [['slow', 'Lean slowly'], ['fast', 'Lean faster'], ['same', 'Maintain'], ['gain', 'Gain']];
export const STEPS = [['low', 'Mostly sitting', 1.39], ['mid', 'On my feet some of the day', 1.45], ['high', 'On my feet most of the day', 1.52], ['unknown', 'Not sure', 1.45]];
export const PER_KG = { protein: 1.87, fat: 0.8 }; // fat by weight is only for days from up to version 35
export const FAT_PART = 0.3; // since then: the most fat is this part of the calories
// What makes sense to type: [least, most]
export const LIMITS = { age: [18, 100], cm: [120, 230], kg: [35, 300], bodyfat: [3, 60], proteinPerKg: [0.5, 4], fatPerKg: [0.3, 3], met: [1, 20], minutes: [1, 600] };

const to = (n, step) => Math.round(n / step) * step;
const dayNumber = (date) => { const [y, m, d] = date.split('-').map(Number); return Date.UTC(y, m - 1, d) / 864e5; };

export function ageOn(born, date) {
  const [[y, m, d], [Y, M, D]] = [born, date].map((x) => x.split('-').map(Number));
  return Y - y - (M < m || (M === m && D < d) ? 1 : 0);
}

/* ---------- One day ---------- */

// ten Haaf 2014, in calories a day
export const restingBurn = ({ kg, cm, age, male }) => (49.940 * kg + 2459.053 * (cm / 100) - 34.014 * age + 799.257 * (male ? 1 : 0) + 122.502) / 4.184;
// Cunningham, from body fat. Only shown beside the other one, never used.
export const crossCheck = ({ kg, bodyfat }) => (bodyfat == null ? null : 500 + 22 * kg * (1 - bodyfat / 100));
// MET - 1, because the baseline already holds what you burn at rest in that time
export const sessionBurn = ({ met, minutes }, kg) => (met - 1) * kg * (minutes / 60);

export function goalChange(goal, burn) {
  if (goal === 'same') return 0;
  if (goal === 'gain') return 250;
  const deficit = burn <= 0 ? 550 : burn < 400 ? 400 : 350;
  return -deficit * (goal === 'fast' ? 1.4 : 1);
}

// who: { male, age, cm, kg, bodyfat, steps, goal, proteinPerKg, fatPerKg, offset }
const work = (who, burn, change) => {
  const resting = restingBurn(who);
  const factor = (STEPS.find(([k]) => k === who.steps) ?? STEPS[3])[2];
  const baseline = resting * factor;
  const maintenance = baseline + burn;
  const calories = to(maintenance + change + who.offset, 10);
  const floored = calories < resting; // never below resting burn unless the owner sets it
  return {
    resting, check: crossCheck(who), factor, baseline, burn, maintenance, change, offset: who.offset, floored,
    calories: floored ? Math.ceil(resting / 10) * 10 : calories,
    protein: to(who.proteinPerKg * who.kg, 5), fat: to(who.fatPerKg * who.kg, 5),
  };
};
const mostFat = (calories) => to(calories * FAT_PART / 9, 5);
const burnOf = (who, sessions) => sessions.reduce((sum, s) => sum + sessionBurn(s, who.kg), 0);
// One day by itself, which is how it went up to version 34. Only used for days from then.
export function calculate(who, sessions) {
  const burn = burnOf(who, sessions);
  return work(who, burn, goalChange(who.goal, burn));
}
// The same target for every day: the average of a week. week: 7 lists of sessions.
// marks: protein and carbs are the least, fat is the most (from version 36).
export function calculateWeek(who, week, marks = false) {
  const burns = week.map((sessions) => burnOf(who, sessions));
  const average = (list) => list.reduce((a, b) => a + b, 0) / 7;
  const out = work(who, average(burns), average(burns.map((burn) => goalChange(who.goal, burn))));
  return marks ? { ...out, fat: mostFat(out.calories), marks } : out;
}
const metOf = (id, effort) => WORKOUTS.find((k) => k.id === id).efforts.find(([k]) => k === effort)[2];
// The answers about workouts, { run: { times, minutes, effort } }, as such a week. The hardest go first, each on the day with the least so far, so rest days stay only if there are fewer than 7.
export function weekOf(workouts) {
  const days = Array.from({ length: 7 }, () => ({ load: 0, sessions: [] }));
  const all = Object.entries(workouts).flatMap(([id, { times, minutes, effort }]) => Array(times).fill({ met: metOf(id, effort), minutes }));
  const load = (s) => (s.met - 1) * s.minutes;
  for (const s of all.sort((a, b) => load(b) - load(a))) {
    const day = days.reduce((least, d) => (d.load < least.load ? d : least));
    day.sessions.push(s); day.load += load(s);
  }
  return days.map((d) => d.sessions);
}
// What one kind of workout adds to a day, averaged over the week
export const averageBurn = (id, { times, minutes, effort }, kg) => times * sessionBurn({ met: metOf(id, effort), minutes }, kg) / 7;

// Puts the owner's own numbers in and works out the rest. Carbs take what is left, from the rounded numbers;
// if carbs are set too, calories come from the grams instead. short: calories by which protein and fat don't fit.
export function finish(base, own = {}) {
  const protein = own.protein ?? base.protein;
  const calories = own.calories ?? base.calories;
  const fat = own.fat ?? (base.marks && own.carbs == null ? mostFat(calories) : base.fat);
  const marks = base.marks && protein > 0 && fat > 0 && { marks: true };
  if (own.carbs != null) return { targets: { calories: Math.round(protein * 4 + own.carbs * 4 + fat * 9), protein, carbs: own.carbs, fat, ...marks }, short: 0 };
  const room = calories - protein * 4 - fat * 9;
  const carbs = to(room / 4, 5);
  return { targets: { calories, protein, carbs: Math.max(0, carbs), fat, ...marks }, short: carbs < 0 ? Math.round(-room) : 0 };
}

/* ---------- A good day ---------- */

export const SPARE = 200; // calories over the goal that are still fine; one more is a blowout
// Whether targets the owner typed can be marks too
export const canMark = (t) => t?.calories > 0 && t.protein > 0 && t.fat > 0 && t.carbs != null;
// Hard lines: protein and carbs reached, fat not passed, and not too many calories. unknown: grams that some food has no number for.
// good is null if that makes it impossible to tell. Checked at a tenth of a gram, which is what the app shows.
export function judge(total, targets, unknown = []) {
  const gap = (k) => Math.round((total[k] - targets[k]) * 10) / 10;
  const [misses, unsure] = [[], []];
  for (const k of ['protein', 'carbs']) if (gap(k) < 0) (unknown.includes(k) ? unsure : misses).push({ k, by: -gap(k) });
  if (gap('fat') > 0) misses.push({ k: 'fat', by: gap('fat') });
  else if (unknown.includes('fat')) unsure.push({ k: 'fat' });
  const over = Math.round(total.calories) - Math.round(targets.calories);
  if (over > SPARE) misses.push({ k: 'calories', by: over });
  return { good: misses.length ? false : unsure.length ? null : true, misses, unsure };
}

/* ---------- The last 7 days ---------- */

export const WEEK_NEEDS = 4; // days with food, before there is an average
const BUFFER = 100; // this many calories or more over the target is too much; the weight trend uses the same
const FAR_UNDER = 300; // and this many or more under is too little, or a meal that wasn't logged
// days: { eaten: totals, or null if nothing was logged, targets }. Only days with both count, so the average and its target are about the same days.
export function averageWeek(days) {
  const counted = days.filter((d) => d.eaten && d.targets?.calories > 0);
  if (counted.length < WEEK_NEEDS) return { count: counted.length };
  const average = (of) => counted.reduce((sum, d) => sum + of(d), 0) / counted.length;
  const all = (of) => Object.fromEntries(['calories', 'protein', 'carbs', 'fat'].map((k) => [k, counted.every((d) => of(d)[k] != null) ? average((d) => of(d)[k]) : null]));
  const [eaten, target] = [all((d) => d.eaten), all((d) => d.targets)];
  const diff = Math.round(eaten.calories) - Math.round(target.calories);
  return { count: counted.length, eaten, target, diff, high: diff >= BUFFER, low: diff <= -FAR_UNDER };
}

/* ---------- Weight ---------- */

// The average of the weigh-ins in the 7 days up to a date
export function weekAverage(weights, date) {
  const end = dayNumber(date);
  const near = weights.filter((w) => { const n = end - dayNumber(w.date); return n >= 0 && n < 7; });
  return { count: near.length, kg: near.length ? near.reduce((sum, w) => sum + w.kg, 0) / near.length : null };
}

// How fast weight is changing, in kg a day: the straight line that fits best
function slope(weights) {
  const xs = weights.map((w) => dayNumber(w.date));
  const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;
  const [mx, my] = [mean(xs), mean(weights.map((w) => w.kg))];
  return weights.reduce((sum, w, i) => sum + (xs[i] - mx) * (w.kg - my), 0) / xs.reduce((sum, x) => sum + (x - mx) ** 2, 0);
}

export const KCAL_PER_KG = 7700;
// Does the weight trend fit the targets? It only suggests; the owner decides.
// days: { date, calories (the target), maintenance (with the offset in it), eaten (null if nothing was logged) }. since: when the offset last changed.
export function calibrate({ today, since, weights, days }) {
  const now = dayNumber(today);
  const mine = weights.filter((w) => w.date >= since && w.date <= today).sort((a, b) => (a.date < b.date ? -1 : 1));
  if (!mine.length) return { state: 'none' };
  const start = dayNumber(mine[0].date);
  if (now - start < 21) return { state: 'early', left: 21 - (now - start) };
  const from = Math.max(start + 7, now - 28); // week 1 is mostly water
  const recent = mine.filter((w) => dayNumber(w.date) >= from);
  if (recent.length < 8 || dayNumber(recent.at(-1).date) - dayNumber(recent[0].date) < 10) return { state: 'few', count: recent.length };
  const meals = days.filter((d) => dayNumber(d.date) >= from && d.date < today);
  const logged = meals.filter((d) => d.eaten != null);
  if (meals.length < 10 || logged.length < meals.length * 0.8) return { state: 'food', logged: logged.length, of: meals.length };
  const average = (list, of) => list.reduce((sum, d) => sum + of(d), 0) / list.length;
  const actual = slope(recent);
  const goal = average(meals, (d) => d.calories - d.maintenance) / KCAL_PER_KG;
  const trend = { actual: actual * 7, goal: goal * 7 }; // kg a week
  const drift = average(logged, (d) => d.eaten - d.calories);
  if (Math.abs(drift) > 100) return { state: 'drift', drift, ...trend };
  const gap = (goal - actual) * KCAL_PER_KG;
  if (Math.abs(gap) < 100) return { state: 'fine', ...trend };
  return { state: 'suggest', change: Math.sign(gap) * (Math.abs(gap) > 200 ? 200 : 150), ...trend };
}
// Worth working the targets out again once the average is this far from the weight they were made with
export const isFarOff = (average, kg) => average.count >= 3 && Math.abs(average.kg - kg) >= 4;
