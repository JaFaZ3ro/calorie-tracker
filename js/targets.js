// Works out a day's targets, and whether the weight trend fits them. Only sums: nothing here reads or saves anything,
// so tests/test.cjs can check it on its own. Dates are texts like 2026-12-26. Nothing is rounded before the end.

// Workouts: how many a week, how long, and how hard: [id, name, MET]. MET is how hard it is: 1 is sitting still.
export const TIMES = [0, 1, 2, 3, 4, 5, 6, 7];
export const LENGTHS = [30, 45, 60, 90];
export const EFFORTS = [['easy', 'Easy', 3.5], ['medium', 'Medium', 5], ['hard', 'Hard', 8]];
export const GOALS = [['slow', 'Lean slowly'], ['fast', 'Lean faster'], ['same', 'Maintain'], ['gain', 'Gain']];
export const STEPS = [['low', 'Mostly sitting', 1.39], ['mid', 'On my feet some of the day', 1.45], ['high', 'On my feet most of the day', 1.52], ['unknown', 'Not sure', 1.45]];
export const PER_KG = { protein: 1.87, fat: 0.8 };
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
const burnOf = (who, sessions) => sessions.reduce((sum, s) => sum + sessionBurn(s, who.kg), 0);
// One day by itself, which is how it went up to version 34. Only used for days from then.
export function calculate(who, sessions) {
  const burn = burnOf(who, sessions);
  return work(who, burn, goalChange(who.goal, burn));
}
// The same target for every day: the average of a week. week: 7 lists of sessions.
export function calculateWeek(who, week) {
  const burns = week.map((sessions) => burnOf(who, sessions));
  const average = (list) => list.reduce((a, b) => a + b, 0) / 7;
  return work(who, average(burns), average(burns.map((burn) => goalChange(who.goal, burn))));
}
// The answers about workouts, as such a week
export const weekOf = ({ times, minutes, effort }) => Array.from({ length: 7 }, (_, i) => (i < times ? [{ met: EFFORTS.find(([k]) => k === effort)[2], minutes }] : []));

// Puts the owner's own numbers in and works out the rest. Carbs take what is left, from the rounded numbers;
// if carbs are set too, calories come from the grams instead. short: calories by which protein and fat don't fit.
export function finish(base, own = {}) {
  const protein = own.protein ?? base.protein;
  const fat = own.fat ?? base.fat;
  if (own.carbs != null) return { targets: { calories: Math.round(protein * 4 + own.carbs * 4 + fat * 9), protein, carbs: own.carbs, fat }, short: 0 };
  const calories = own.calories ?? base.calories;
  const room = calories - protein * 4 - fat * 9;
  const carbs = to(room / 4, 5);
  return { targets: { calories, protein, carbs: Math.max(0, carbs), fat }, short: carbs < 0 ? Math.round(-room) : 0 };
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
