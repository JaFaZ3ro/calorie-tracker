import * as db from './db.js';
import {
  loadFoods, searchFoods, portionsOf, amountOf, portionText,
  SIZES, PART_GROUPS, LEVELS, PIECES, countOf, howManyOf, SALAD_BASE, WRAP_BREAD, ITALIAN, sizeOfMenu, partsIn, recipeParts, totalOfBuild, howMuch, describeBuild,
  scannedFood, isShop, loadShops, helping, looksWrong, eatenText, startOf, usualParts, totalOfOrder, describeOrder, plain,
} from './foods.js';
import { measuresOf, amountOn, withAmount, scaled, tidyCount, loggedName } from './amounts.js';
import { PLACES, GROUPS, groupOf, mealAt, CALORIE_RANGE, startCalories, aimFor, findIdeas, countHidden, homeItems, amountText, loadHomeMeals } from './suggest.js';
import { COUNTS, POWDER, powderItem, totalOf, shapeOf, shareOf, planDay, refit, othersFor, isAvoided } from './plan.js';
import { WORKOUTS, MOST_TIMES, GOALS, STEPS, PER_KG, LIMITS, KCAL_PER_KG, ageOn, calculate, calculateWeek, weekOf, averageBurn, finish, weekAverage, calibrate, isFarOff, averageWeek, WEEK_NEEDS, FAT_PART, SPARE, canMark, judge } from './targets.js';
import { tidyCode, typedCode, startCamera, stopCamera, askOpenFoodFacts, isComplete, labelStart, fromLabel, scannedPortions } from './barcode.js';

const APP = 'calorie-tracker';
const MACROS = [['protein', 'Protein'], ['carbs', 'Carbs'], ['fat', 'Fat']];
const NUMBERS = ['calories', 'protein', 'carbs', 'fat'];
// Colour choices. The colours themselves are at the top of css/styles.css; --top is repeated here for the phone's status bar.
const THEMES = [['pine', 'Pine', '#17493a'], ['berry', 'Berry', '#7a1f4b'], ['sea', 'Sea', '#0b5563'], ['clay', 'Clay', '#a0351d'], ['violet', 'Violet', '#4b3594'], ['charcoal', 'Charcoal', '#2b2f38']];
const GRAMS = MACROS.map(([k]) => k);
// Calories from grams: 4 for protein, 4 for carbs, 9 for fat. Null unless all three are known.
const caloriesFrom = ({ protein, carbs, fat }) => ([protein, carbs, fat].every(Number.isFinite) ? Math.round(protein * 4 + carbs * 4 + fat * 9) : null);
const MAX = 100000;
const $screen = document.getElementById('screen');
const $toast = document.getElementById('toast');

/* ---------- Small helpers ---------- */

// Builds a page element. Text always goes in as plain text, never as HTML.
function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value == null || value === false) continue;
    if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
    else if (key === 'style') el.style.cssText = value;
    else el.setAttribute(key, value === true ? '' : value);
  }
  el.append(...children.flat().filter((c) => c != null && c !== false));
  return el;
}

// One line icon, drawn on a 24 by 24 square.
function icon(d) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  const path = document.createElementNS(ns, 'path');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  path.setAttribute('d', d);
  svg.append(path);
  return svg;
}

const theme = () => document.documentElement.dataset.theme ?? THEMES[0][0];
function showTheme(id) {
  const [name, , colour] = THEMES.find(([k]) => k === id) ?? THEMES[0];
  document.documentElement.dataset.theme = name;
  document.querySelector('meta[name=theme-color]').content = colour;
}

const whole = (n) => Math.round(n).toLocaleString();
const grams = (n) => n.toLocaleString(undefined, { maximumFractionDigits: 1 });
const add = (entries, key) => entries.reduce((sum, e) => sum + (e[key] ?? 0), 0);
const totalsOf = (entries) => Object.fromEntries(NUMBERS.map((k) => [k, add(entries, k)]));

const owner = (name) => (name.endsWith('’s') ? name : `${name}’s`); // White Spot’s, but not Domino’s’s
const small = (name) => name.replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase()); // Ham becomes ham, BBQ sauce stays
const pad = (n) => String(n).padStart(2, '0');
const dayKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const toDate = (key) => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d); };
const isDay = (key) => typeof key === 'string' && /^\d{4}-\d\d-\d\d$/.test(key) && dayKey(toDate(key)) === key;
const longDay = (key) => toDate(key).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
function dayName(key) {
  const now = new Date();
  if (key === dayKey(now)) return 'Today';
  if (key === dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1))) return 'Yesterday';
  return toDate(key).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
}

// Reads what was typed. Blank gives null; anything that is not a sensible number gives NaN.
// "1,200" is one thousand two hundred, "12,5" is twelve and a half.
function readNumber(text) {
  let t = text.trim();
  if (!t) return null;
  t = /^\d{1,3}(,\d{3})+(\.\d*)?$/.test(t) ? t.replaceAll(',', '') : t.replace(',', '.');
  return /^(\d+\.?\d*|\.\d+)$/.test(t) && Number(t) <= MAX ? Number(t) : NaN;
}

let toastTimer;
function toast(message, action) {
  clearTimeout(toastTimer);
  $toast.replaceChildren(h('span', {}, message));
  if (action) {
    $toast.append(h('button', { type: 'button', onclick: () => { $toast.hidden = true; action.run(); } }, action.label));
  }
  $toast.hidden = false;
  toastTimer = setTimeout(() => { $toast.hidden = true; }, action ? 8000 : 4000);
}

// Wraps button actions so a failure is always shown instead of silently losing something.
const guard = (fn, message) => async (...args) => {
  try { await fn(...args); } catch (err) { console.error(err); toast(message); }
};

/* ---------- Today, or any single day ---------- */

let justAdded = null;

// How much of the day's calories have been eaten. Past the target, the bar is full and the part over is split off in another colour.
const dayBar = (eaten, goal) => {
  const most = Math.max(eaten, goal) || 1;
  const part = (name, n) => n > 0 && h('i', { class: name, style: `width:${n / most * 100}%` });
  return h('div', { class: 'bar daybar', 'aria-hidden': 'true' }, part('eaten', Math.min(eaten, goal)), part('over', eaten - goal)); // the numbers beside it say the same
};

// The last 7 finished days, oldest first. Today isn't in it: until dinner it would only pull the average down.
async function lastWeek() {
  const cheats = await db.getSetting('cheat');
  const days = await Promise.all([7, 6, 5, 4, 3, 2, 1].map(async (n) => {
    const date = shiftDay(dayKey(), -n);
    const [entries, { targets }] = await Promise.all([db.entriesOn(date), planOn(date)]);
    const cheat = isCheat(cheats, date);
    return { date, cheat, eaten: entries.length && !cheat ? totalsOf(entries) : null, targets, verdict: !cheat && verdictOn(entries, targets) };
  }));
  const judged = days.filter((d) => d.verdict && d.verdict.good !== null);
  return { days, ...averageWeek(days), good: judged.filter((d) => d.verdict.good).length, judged: judged.length };
}
// Was it a good day? Only for days with marks (targets.marks), which began with version 36, and only with food logged.
const verdictOn = (entries, targets) => (entries.length && targets?.marks ? judge(totalsOf(entries), targets, GRAMS.filter((k) => entries.some((e) => e[k] == null))) : null);
const missText = ({ k, by }) => (k === 'calories' ? `${whole(by)} calories over` : `${k} ${grams(by)} g ${k === 'fat' ? 'over' : 'short'}`);
const verdictText = ({ good, misses, unsure }) => (good ? 'Good day' : good === null ? `Can’t tell: some food has no number for ${listed(unsure.map((u) => u.k))}` : `Missed: ${listed(misses.map(missText))}`);
const verdictLine = (v) => h('span', { class: v.good ? 'verdict good' : 'verdict' }, verdictText(v));
// How far the average is from its target: red when it is well over, amber when it is far under, green in between. The + or − says the same without the colour.
const offTag = ({ diff, high, low }) => h('span', { class: high ? 'tag high' : low ? 'tag low' : 'tag' }, diff ? signed(diff) : '±0');
const offWords = ({ diff }) => (diff ? `${whole(Math.abs(diff))} ${diff > 0 ? 'over' : 'under'} your average target` : 'exactly your average target');

/* ---------- Cheat days ---------- */

// The owner picked these words. The jokes are about the streak and the vegetables, never about the owner.
const CHEERS = [
  'Enjoy it! Nobody ever looked back fondly on the night they skipped dessert.',
  'Good call. Life’s too short to weigh the birthday cake.',
  'Go be with your people. The chicken and rice will still be here tomorrow.',
  'One day won’t undo your hard work. Have the fries.', // only on the first day
  'Permission granted, not that you needed it. Have fun!',
  'Food is for sharing too. Put the phone down and enjoy it.',
];
const NUDGES = { // from this many in a row
  4: 'Four in a row! At this point it’s less of a cheat day and more of a lifestyle. Back on track tomorrow?',
  5: 'Day five. Your vegetables have filed a missing persons report.',
  6: 'Six days! The broccoli has started seeing other people.',
  7: 'A full week. We’re calling that a holiday. Hope it was a good one! Ready when you are.',
};
// Nothing is counted on a cheat day: its food is hidden everywhere but never deleted, so turning it off brings it back.
// The setting "cheat" is { date: { on, updatedAt } }. One that was turned off stays in it, so an old backup can't turn it on again.
const isCheat = (cheat, date) => cheat?.[date]?.on === true;
const cheatsInARow = (cheat, date) => (isCheat(cheat, date) ? 1 + cheatsInARow(cheat, shiftDay(date, -1)) : 0);

async function setCheat(date, plans) {
  const cheat = await inTurn(async () => {
    const now = { ...await db.getSetting('cheat') };
    now[date] = { on: !isCheat(now, date), updatedAt: Date.now() };
    await db.putSetting('cheat', now);
    return now;
  });
  const on = isCheat(cheat, date);
  await refresh(); // not inside inTurn: drawing the day waits for its turn too
  if (!on) return toast('Cheat day turned off');
  if (date !== dayKey()) return toast('Marked as a cheat day');
  const row = cheatsInARow(cheat, date);
  if (row >= 4) return cheatMessage(NUDGES[Math.min(row, 7)], plans);
  let n = ((await db.getSetting('cheer') ?? -1) + 1) % CHEERS.length; // each time the next one
  if (n === 3 && row > 1) n = 4;
  await db.putSetting('cheer', n);
  cheatMessage(CHEERS[n]);
}
function cheatMessage(words, plans) {
  document.querySelector('dialog.message')?.remove();
  const box = h('dialog', { class: 'message', 'aria-label': 'Cheat day', onclose: () => box.remove(), onclick: (e) => { if (e.target === box) box.close(); } },
    h('div', {}, h('p', {}, words), h('div', { class: 'btns' },
      plans && h('a', { class: 'btn main', href: `#dayplan/${tomorrow()}`, onclick: () => box.close() }, 'Plan tomorrow'),
      h('button', { type: 'button', class: plans ? 'btn' : 'btn main', onclick: () => box.close() }, plans ? 'Close' : 'Thanks'))));
  document.body.append(box);
  box.showModal();
}
window.addEventListener('hashchange', () => document.querySelector('dialog.message')?.close());

// What is left today and the meters, inside the coloured top. week: only on Today, and only with enough days in it.
/* ---------- Supplements ---------- */

// The setting "supplements" is the owner's list, [{ id, name, removed, updatedAt }], and "taken" is { date: { id: { on, updatedAt } } }.
// The list is for every day, past and coming; what was taken is for each day by itself. They are only ticked off: nothing is added to the day's calories. A removed one stays in the list, so earlier days keep their ticks.
const USUAL = ['Creatine', 'Vitamin D', 'Omega-3', 'Magnesium', 'Multivitamin', 'Zinc'];
const isTaken = (taken, date, id) => taken?.[date]?.[id]?.on === true;
const sameName = (a, b) => plain(a) === plain(b);
const changeSupplements = (change) => inTurn(async () => {
  const list = (await db.getSetting('supplements') ?? []).map((s) => ({ ...s }));
  change(list);
  await db.putSetting('supplements', list);
});
const addSupplement = (name) => changeSupplements((list) => {
  const now = { name, updatedAt: Date.now() };
  const gone = list.find((s) => s.removed && sameName(s.name, name)); // back again, with the ticks it had
  if (gone) { delete gone.removed; Object.assign(gone, now); return; }
  const id = plain(name).slice(0, 60); // the same on every phone, so a backup doesn't bring it in twice
  list.push({ id: id && !list.some((s) => s.id === id) ? id : crypto.randomUUID(), ...now });
});
// Folded it is one line of switches without names. The arrow unfolds the names, two beside each other, and that is remembered on this phone.
function supplementTicks(all, taken, date, open) {
  const list = (all ?? []).filter((s) => !s.removed || isTaken(taken, date, s.id));
  const change = (text) => h('a', { href: '#supplements', 'aria-label': text === 'Edit' && 'Edit supplements' }, text);
  if (!list.length) return date === dayKey() && h('div', { class: 'supplements unfolded' }, change('Add supplements'));
  const done = h('span', { class: 'sr', 'aria-live': 'polite' });
  const count = () => { done.textContent = `${buttons.filter((b) => b.getAttribute('aria-checked') === 'true').length} of ${list.length} taken`; };
  const buttons = list.map((s) => {
    const button = h('button', { type: 'button', role: 'switch', 'aria-checked': String(isTaken(taken, date, s.id)), onclick: async () => {
      const on = button.getAttribute('aria-checked') !== 'true';
      const show = (now) => { button.setAttribute('aria-checked', String(now)); count(); };
      show(on);
      try {
        await inTurn(async () => {
          const now = await db.getSetting('taken') ?? {};
          await db.putSetting('taken', { ...now, [date]: { ...now[date], [s.id]: { on, updatedAt: Date.now() } } });
        });
      } catch (err) { console.error(err); show(!on); toast('Not saved. Try again.'); }
    } }, h('i', {}), h('span', {}, s.name));
    return button;
  });
  count();
  const fold = h('button', { class: 'unfold', type: 'button', 'aria-label': 'Names of the supplements', 'aria-expanded': String(open), onclick: guard(async () => {
    open = !open;
    box.classList.toggle('unfolded', open);
    fold.setAttribute('aria-expanded', String(open));
    await db.putSetting('supplementsOpen', open);
  }, 'Not saved. Try again.') }, icon('M6 9.5l6 6 6-6'));
  const box = h('div', { class: `supplements${open ? ' unfolded' : ''}`, role: 'group', 'aria-label': 'Supplements' }, h('div', { class: 'switches' }, buttons), h('div', { class: 'side' }, fold, change('Edit')), done);
  return box;
}
async function supplementsScreen() {
  const list = (await db.getSetting('supplements') ?? []).filter((s) => !s.removed);
  const has = (name) => list.some((s) => sameName(s.name, name));
  const failed = 'Not saved. Try again.';
  const put = async (name) => { await addSupplement(name); dirty = false; await refresh(); toast(`Added ${name}`); };
  const usual = USUAL.filter((name) => !list.some((s) => `${plain(s.name)} `.startsWith(`${plain(name)} `))); // "Omega-3, 2 capsules" is omega-3 too
  const form = h('form', { novalidate: true, onsubmit: guard(async (event) => {
    event.preventDefault();
    clearErrors(form);
    const name = form.elements.supplement.value.trim();
    if (!plain(name)) return showError(form, 'supplement', 'Type a name, like creatine.');
    if (has(name)) return showError(form, 'supplement', 'That is already on your list.');
    await put(name);
  }, failed) }, h('div', { class: 'addword' }, field('Add your own', 'supplement', '', null, { maxlength: 60, autocapitalize: 'sentences', enterkeyhint: 'done', placeholder: 'Like creatine, 5 g' }), h('button', { class: 'btn', type: 'submit' }, 'Add')));
  const row = (s) => {
    const li = h('li', {});
    const plainRow = () => li.replaceChildren(h('span', { class: 'name' }, s.name),
      h('button', { class: 'x', type: 'button', 'aria-label': `Rename ${s.name}`, onclick: () => { li.replaceChildren(rename()); li.querySelector('input').focus(); } }, 'Rename'),
      h('button', { class: 'x', type: 'button', 'aria-label': `Remove ${s.name}`, onclick: guard(async () => {
        await changeSupplements((all) => Object.assign(all.find((x) => x.id === s.id), { removed: true, updatedAt: Date.now() }));
        await refresh();
        toast(`Removed ${s.name}`, { label: 'Undo', run: guard(async () => {
          await changeSupplements((all) => { const one = all.find((x) => x.id === s.id); delete one.removed; one.updatedAt = Date.now(); });
          if (!dirty) refresh();
        }, 'Could not bring it back.') });
      }, failed) }, 'Remove'));
    const rename = () => {
      const box = h('form', { novalidate: true, onsubmit: guard(async (event) => {
        event.preventDefault();
        clearErrors(box);
        const name = box.elements.rename.value.trim();
        if (!plain(name)) return showError(box, 'rename', 'Type a name, like creatine.');
        if (list.some((x) => x !== s && sameName(x.name, name))) return showError(box, 'rename', 'That is already on your list.');
        await changeSupplements((all) => Object.assign(all.find((x) => x.id === s.id), { name, updatedAt: Date.now() }));
        dirty = false;
        await refresh();
      }, failed) }, h('div', { class: 'addword' }, field('New name', 'rename', s.name, null, { maxlength: 60, autocapitalize: 'sentences', enterkeyhint: 'done' }), h('button', { class: 'btn', type: 'submit' }, 'Save')));
      return box;
    };
    plainRow();
    return li;
  };
  return [
    h('div', { class: 'head' }, h('h1', { tabindex: -1 }, 'Your Supplements'), h('p', { class: 'soft' }, 'They show on every day, to switch on when you’ve taken them.')),
    list.length > 0 && h('ul', { class: 'words mine' }, list.map(row)),
    usual.length > 0 && h('div', { class: 'field usual' }, h('span', {}, 'Tap to add'), h('div', { class: 'pick' }, usual.map((name) => h('button', { type: 'button', 'aria-label': `Add ${name}`, onclick: guard(() => put(name), failed) }, name)))),
    form,
    h('p', { class: 'empty soft' }, 'Switching one on doesn’t add calories. If yours has some that matter, like a protein shake, log it as a food too.'),
  ];
}

// On a day that has ended it only says what was eaten, so nothing is left or over (final). On a cheat day there are no numbers at all.
function summary(total, wanted, week, final, cheat, verdict) {
  const beside = wanted?.calories > 0 && (week?.judged ? h('a', { class: 'weekly', href: '#history', 'aria-label': `Good days: ${week.good} of the last ${week.judged} with food. Open History` }, h('span', { class: 'soft' }, 'Good days'), h('b', {}, `${week.good} of ${week.judged}`))
    : week?.eaten && h('a', { class: 'weekly', href: '#history', 'aria-label': `7-day average: ${whole(week.eaten.calories)} calories, ${offWords(week)}. Open History` },
      h('span', { class: 'soft' }, '7-day average'), h('span', {}, h('b', {}, whole(week.eaten.calories)), offTag(week))));
  if (wanted?.marks && !final) return marksSummary(total, wanted, beside);
  const targets = final ? null : wanted;
  const goal = targets?.calories;
  const left = goal ? Math.round(goal) - Math.round(total.calories) : null;
  return h('div', { class: 'left' },
    h('div', { class: 'leftrow' },
      cheat ? h('p', { class: 'bigword' }, 'Nothing is counted') : h('div', {}, h('p', { class: 'big' }, whole(goal ? Math.abs(left) : total.calories)),
        h('p', { class: 'bigword' }, final ? 'calories eaten' : !goal ? 'calories' : left < 0 ? 'calories over' : 'calories left')),
      h('div', { class: 'leftside' },
        beside,
        goal > 0 && h('p', { class: 'soft' }, `${whole(total.calories)} of ${whole(goal)} eaten`))),
    goal > 0 && dayBar(total.calories, goal),
    !cheat && verdict && h('p', {}, verdictLine(verdict)),
    !cheat && h('div', { class: 'macros' }, MACROS.map(([key, label]) => {
      const t = targets?.[key];
      return h('div', {}, label, h('div', {}, h('b', {}, grams(total[key])), h('span', {}, t ? ` / ${grams(t)} g` : ' g')),
        t > 0 && h('div', { class: 'bar' }, h('i', { style: `width:${Math.min(100, total[key] / t * 100)}%` })),
        t > 0 && h('small', {}, `${grams(Math.abs(Math.round((t - total[key]) * 10) / 10))} g ${total[key] > t ? 'over' : 'left'}`));
    })));
}

// Protein and carbs to reach and fat to stay under, with the calories as one small line.
function marksSummary(total, targets, beside) {
  const over = Math.round(total.calories) - Math.round(targets.calories);
  return h('div', { class: 'left' },
    h('div', { class: 'macros marks' }, MACROS.map(([k, label]) => {
      const gap = Math.round((total[k] - targets[k]) * 10) / 10;
      const most = k === 'fat';
      return h('div', {}, label, h('div', {}, h('b', {}, grams(total[k])), ' g'), h('span', {}, `${most ? 'at most' : 'at least'} ${grams(targets[k])} g`),
        h('div', { class: most && gap > 0 ? 'bar toomuch' : 'bar' }, h('i', { style: `width:${targets[k] ? Math.min(100, total[k] / targets[k] * 100) : 100}%` })),
        h('small', {}, !most && gap >= 0 ? [icon('M5 12.5l4.5 4.5L19 7.5'), 'Reached'] : gap > 0 ? h('span', { class: 'tag high' }, `${grams(gap)} g over`) : `${grams(Math.abs(gap))} g ${most ? 'left' : 'to go'}`));
    })),
    h('div', { class: 'leftrow small' }, h('div', {}, h('p', { class: 'soft' }, 'Calories'), h('p', {}, `${whole(total.calories)} of ${whole(targets.calories)} eaten`, over > 0 && over <= SPARE && `, ${whole(over)} over`, over > SPARE && h('span', { class: 'tag high' }, `${whole(over)} over`))), beside),
    dayBar(total.calories, targets.calories));
}

const macroLine = (e) => MACROS.filter(([k]) => e[k] != null).map(([k, label]) => `${label} ${grams(e[k])}`).join(', ');
const detailLines = (e) => [e.portion && h('div', { class: 'detail' }, e.portion), h('div', { class: 'detail' }, macroLine(e))];

/* ---------- The day's foods, by meal ---------- */

// A day is Meal 1, Meal 2 and so on: three to start with, more when they are added or have food in them.
const START_MEALS = 3;
const MOST_MEALS = 12;
const OLD_SECTIONS = { breakfast: 1, lunch: 2, dinner: 3, snacks: 4 }; // what the meals were called up to version 18; food logged then keeps the old word
const isSection = (s) => (Number.isInteger(s) && s >= 1 && s <= MOST_MEALS) || Object.hasOwn(OLD_SECTIONS, s ?? '');
const mealName = (n) => `Meal ${n}`;
let addTo = null; // the meal whose + was tapped, until the food is added
// Food from before there were sections goes by the time it was added, if that was on the day itself. Otherwise nothing is known.
const byClock = (ms) => ({ breakfast: 1, lunch: 2, dinner: 3, snack: 4 })[mealAt(new Date(ms).getHours())];
const sectionOf = (e) => OLD_SECTIONS[e.section] ?? e.section ?? (dayKey(new Date(e.createdAt)) === e.date ? byClock(e.createdAt) : null);
const lastMeal = (entries) => Math.max(0, ...entries.map((e) => sectionOf(e) ?? 0));
// Where a new food goes: the meal whose + was tapped. Otherwise, for today, the same meal as the food logged within the last hour,
// or else the next one. "fresh" always takes the next one.
async function sectionFor(date, fresh = false) {
  if (addTo && !fresh) return { section: addTo };
  if (date !== dayKey()) return {};
  const entries = (await db.entriesOn(date)).filter(sectionOf);
  const latest = entries.reduce((a, b) => (a && a.createdAt >= b.createdAt ? a : b), null);
  const since = latest && Date.now() - latest.createdAt;
  return { section: !fresh && latest && since >= 0 && since < 3600000 ? sectionOf(latest) : Math.min(MOST_MEALS, lastMeal(entries) + 1) };
}
const addedText = (name, entry) => `Added ${name}${entry.section ? ` to ${mealName(sectionOf(entry))}` : ''}`;

// Empty meals the owner added to a day. Meals with food in them show by themselves.
async function setMeals(date, count) {
  const kept = Object.entries(await db.getSetting('mealCounts') ?? {}).filter(([d]) => d >= shiftDay(dayKey(), -30));
  await db.putSetting('mealCounts', { ...Object.fromEntries(kept), [date]: count });
  await refresh();
}

const toastDeleted = (entry) => toast(`Deleted ${entry.name}`, {
  label: 'Undo',
  run: guard(async () => { await db.putEntry(entry); if (!dirty) refresh(); }, 'Could not bring it back. Add it again.'),
});
async function moveTo(id, section) {
  const entry = await db.getEntry(id);
  if (!entry || sectionOf(entry) === section) return;
  await db.putEntry({ ...entry, section, updatedAt: Date.now() });
  justAdded = id;
  await refresh();
  $screen.querySelector(`[data-id="${id}"] .grip`)?.focus({ preventScroll: true });
  toast(`Moved to ${mealName(section)}`, { label: 'Undo', run: guard(async () => { await db.putEntry(entry); if (!dirty) refresh(); }, 'Could not move it back.') });
}

// Drags a food by its grip. Web drag and drop doesn't work by touch on iPhones, so this follows the finger itself.
// Near the top or bottom of the screen the page scrolls along.
function dragBy(grip, li, id) {
  let drag = null;
  let dragged = false;
  const move = guard((section) => moveTo(id, section), 'Not moved. Try again.');
  const over = () => {
    const parts = [...li.closest('.dayparts').querySelectorAll('.daypart[data-section]')];
    const gap = (p) => { const b = p.getBoundingClientRect(); return Math.max(b.top - drag.y, drag.y - b.bottom, 0); };
    const near = parts.reduce((a, b) => (gap(b) < gap(a) ? b : a));
    for (const p of parts) p.classList.toggle('over', p === near);
    drag.section = Number(near.dataset.section);
  };
  const step = () => {
    if (!drag?.ghost) return;
    const bottom = (document.querySelector('.dock') ?? document.querySelector('.tabs')).getBoundingClientRect().top;
    const push = drag.y < 90 ? drag.y - 90 : drag.y > bottom - 60 ? drag.y - bottom + 60 : 0;
    if (push) window.scrollBy(0, Math.max(-14, Math.min(14, push / 5)));
    drag.ghost.style.top = `${drag.y - drag.grab}px`;
    over();
    drag.frame = requestAnimationFrame(step);
  };
  const end = (drop) => {
    if (!drag) return;
    const { ghost, section, frame } = drag;
    drag = null;
    if (!ghost) return;
    cancelAnimationFrame(frame);
    ghost.remove();
    dirty = false;
    li.classList.remove('lifted');
    const board = li.closest('.dayparts');
    board.classList.remove('moving');
    board.querySelector('.over')?.classList.remove('over');
    if (drop) move(section); else applyUpdate();
  };
  grip.addEventListener('pointerdown', (e) => {
    dragged = false;
    if (!e.isPrimary || e.button) return;
    grip.setPointerCapture(e.pointerId);
    drag = { from: e.clientY, x: e.clientX, y: e.clientY };
  });
  grip.addEventListener('pointermove', (e) => {
    if (!drag) return;
    drag.y = e.clientY;
    if (drag.ghost || Math.hypot(e.clientX - drag.x, e.clientY - drag.from) < 6) return;
    dragged = true;
    dirty = true; // no update or redraw in the middle of this
    const box = li.getBoundingClientRect();
    drag.grab = drag.from - box.top;
    drag.ghost = h('div', { class: 'ghost', 'aria-hidden': 'true', style: `left:${box.left}px;width:${box.width}px` }, li.querySelector('.name').textContent);
    document.body.append(drag.ghost);
    li.classList.add('lifted');
    li.closest('.dayparts').classList.add('moving');
    step();
  });
  grip.addEventListener('pointerup', () => end(true));
  grip.addEventListener('pointercancel', () => end(false));
  grip.addEventListener('lostpointercapture', () => end(false));
  return () => { const was = dragged; dragged = false; return was; };
}

// One food: only its name, with the rest behind Details. Tapping the grip instead of dragging it asks where to move the food.
function foodRow(e, count) {
  const panel = h('div', { class: 'more', hidden: true });
  const show = (button, what) => {
    const open = button.getAttribute('aria-expanded') !== 'true';
    for (const b of [grip, details]) b.setAttribute('aria-expanded', String(open && b === button));
    panel.hidden = !open;
    panel.replaceChildren(...(open ? what() : []).filter(Boolean));
  };
  const grip = h('button', { class: 'grip', type: 'button', 'aria-expanded': 'false', 'aria-label': `Move ${e.name}`, onclick: () => {
    if (wasDrag()) return;
    show(grip, () => [h('div', { class: 'detail' }, 'Move to'), h('div', { class: 'pick', role: 'group', 'aria-label': 'Move to' }, Array.from({ length: Math.min(MOST_MEALS, count + 1) }, (_, i) => i + 1).filter((id) => id !== sectionOf(e)).map((id) => h('button', { type: 'button', onclick: guard(() => moveTo(e.id, id), 'Not moved. Try again.') }, id > count ? 'New meal' : mealName(id))))]);
  } }, icon('M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01'));
  const details = h('button', { class: 'x peek', type: 'button', 'aria-expanded': 'false', 'aria-label': `Details of ${e.name}`, onclick: () => show(details, () => [h('div', { class: 'detail' }, `${whole(e.calories)} calories`), ...detailLines(e), h('a', { class: 'x', href: `#edit/${e.id}` }, e.items ? 'Change what’s in it' : e.portion ? 'Change the amount' : 'Add the amount')]) }, 'Details');
  const li = h('li', { class: e.id === justAdded ? 'new' : null, 'data-id': e.id }, grip,
    h('a', { href: `#edit/${e.id}`, 'aria-label': `Edit ${e.name}` }, h('span', { class: 'name' }, e.name)), details, panel);
  const wasDrag = dragBy(grip, li, e.id);
  return li;
}

// Opens the foods of one meal as a new saved meal, to name and keep. The day itself doesn't change.
const saveAsMeal = (list, date) => startMeal({ to: dayHref(date), back: dayHref(date), name: list.length === 1 ? list[0].name : '', items: list.flatMap((e) => e.items ?? [mealItem(e)]) });

function dayParts(entries, date, wanted) {
  const count = Math.min(MOST_MEALS, Math.max(START_MEALS, wanted ?? 0, lastMeal(entries)));
  const part = (id) => {
    const list = entries.filter((e) => sectionOf(e) === id);
    if (!id && !list.length) return null;
    const name = id ? mealName(id) : 'Not sorted yet';
    const total = totalsOf(list);
    const known = MACROS.filter(([k]) => list.some((e) => e[k] != null));
    return h('div', { class: 'daypart', 'data-section': id },
      h('div', { class: 'parthead' }, h('h2', {}, name),
        id && list.length > 0 && h('button', { class: 'x', type: 'button', 'aria-label': `Save ${name} as a saved meal`, onclick: () => saveAsMeal(list, date) }, 'Save meal'),
        id === count && id > START_MEALS && !list.length && h('button', { class: 'x', type: 'button', 'aria-label': `Remove ${name}`, onclick: guard(() => setMeals(date, id - 1), 'Not removed. Try again.') }, 'Remove'),
        id && h('a', { class: 'plus', href: date === dayKey() ? '#add' : `#add/${date}`, 'aria-label': `Add food to ${name}`, onclick: () => { addTo = id; } }, icon('M12 5v14M5 12h14')),
        list.length > 0 && h('p', { class: 'tally' }, h('b', {}, `${whole(total.calories)} calories`), known.map(([k, label], i) => [i ? ', ' : ' ', h('span', {}, `${label} ${whole(total[k])}`)]).flat())),
      list.length > 0 && h('ul', { class: 'list' }, list.map((e) => foodRow(e, count))));
  };
  return h('div', { class: 'dayparts' }, part(null), Array.from({ length: count }, (_, i) => part(i + 1)),
    // Also a place to drop a food: that starts the new meal with it.
    count < MOST_MEALS && h('div', { class: 'daypart another', 'data-section': count + 1 }, h('button', { class: 'x', type: 'button', onclick: guard(() => setMeals(date, count + 1), 'Not added. Try again.') }, icon('M12 5v14M5 12h14'), 'Add a meal')));
}

/* ---------- Moving between days ---------- */

const DAYS_AHEAD = 14; // as far as meals can be planned
const lastDay = () => shiftDay(dayKey(), DAYS_AHEAD);
const dayHref = (date) => (date === dayKey() ? '#today' : `#day/${date}`);
const NEXT = 'M9 5.5l6.5 6.5L9 18.5';
const BEFORE = 'M15 5.5L8.5 12l6.5 6.5';

// The date at the top right. Tapping it opens a month to pick a day from; days with food have a dot.
function datePicker(date) {
  const near = ['Today', 'Yesterday', 'Tomorrow'].includes(dayLabel(date));
  const at = toDate(date);
  const text = at.toLocaleDateString(undefined, { ...(near && { weekday: 'short' }), month: 'long', day: 'numeric', ...(at.getFullYear() !== new Date().getFullYear() && { year: 'numeric' }) });
  const panel = h('div', { class: 'calendar', hidden: true });
  const close = () => { panel.hidden = true; button.setAttribute('aria-expanded', 'false'); };
  const button = h('button', { class: 'when', type: 'button', 'aria-expanded': 'false', 'aria-label': `${text}. Choose another day`, onclick: guard(async () => {
    if (!panel.hidden) return close();
    const logged = new Set((await db.allEntries()).map((e) => e.date));
    const show = (year, month) => {
      const first = new Date(year, month, 1);
      const step = (by) => () => { show(year, month + by); panel.querySelector(by < 0 ? '.before' : '.after').focus({ preventScroll: true }); };
      const move = (by) => h('button', { type: 'button', class: by < 0 ? 'before' : 'after', 'aria-label': by < 0 ? 'Month before' : 'Next month', disabled: by > 0 && dayKey(new Date(year, month + 1, 1)) > lastDay(), onclick: step(by) }, icon(by < 0 ? BEFORE : NEXT));
      const days = Array.from({ length: new Date(year, month + 1, 0).getDate() }, (_, i) => dayKey(new Date(year, month, i + 1)));
      panel.replaceChildren(
        h('div', { class: 'monthbar' }, move(-1), h('b', { 'aria-live': 'polite' }, first.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })), move(1)),
        h('div', { class: 'grid' }, WEEKDAYS.map((d) => h('small', { 'aria-hidden': 'true' }, d.slice(0, 3))),
          days.map((d, i) => h('a', {
            href: d > lastDay() ? null : dayHref(d), class: logged.has(d) ? 'logged' : null, style: i ? null : `grid-column:${first.getDay() + 1}`,
            'aria-label': `${longDay(d)}${logged.has(d) ? ', has food' : ''}`, 'aria-current': d === dayKey() ? 'date' : null, 'aria-disabled': d > lastDay() ? 'true' : null,
            'data-shown': d === date, onclick: d === date ? (e) => { e.preventDefault(); close(); } : null,
          }, String(i + 1)))),
        ...(date === dayKey() ? [] : [h('a', { class: 'totoday', href: '#today' }, 'Go to today')]));
    };
    show(at.getFullYear(), at.getMonth());
    panel.hidden = false;
    button.setAttribute('aria-expanded', 'true');
  }, 'The calendar could not be opened. Try again.') }, text);
  return [button, panel];
}

// Swiping left shows the next day and right the day before; on an open calendar, the next month or the one before.
// The edges of the screen are left alone, because an iPhone goes back and forward from there.
// The day being swiped to is drawn beside this one, so the two move together like pages. A touch either scrolls or swipes, never both.
let swipe = null; // the finger: { date, x, y, dx, at, calendar, on }
let pages = null; // the days beside this one while they move: { 1: the next day, -1: the day before }, each a promise
let turned = false; // true while the day that was swiped to takes this one's place

// Sliding a food left uncovers a bin. It only offers to delete: the food goes when the bin is tapped.
const BIN = 76; // how far a food slides, as wide as .bin
let slid = null; // the food slid open
let closing = false; // true for a tap that only closes it
const slideTo = (li, x) => { li.style.setProperty('--slid', `${x}px`); li.style.setProperty('--away', Math.min(1, -x / 40)); };
function shut(li) {
  if (slid === li) slid = null;
  li.classList.remove('held');
  slideTo(li, 0);
  setTimeout(() => { if (slid !== li && swipe?.row !== li) { li.classList.remove('slid'); li.querySelector('.bin')?.remove(); } }, 250);
}
function uncover(li) {
  if (slid && slid !== li) shut(slid);
  if (!li.querySelector('.bin')) {
    li.append(h('button', { class: 'bin', type: 'button', 'aria-label': `Delete ${li.querySelector('.name').textContent}`, onclick: guard(async () => {
      const entry = await db.getEntry(li.dataset.id);
      if (!entry) return;
      await db.deleteEntry(entry.id);
      slid = null;
      await refresh();
      toastDeleted(entry);
    }, 'Not deleted. Try again.') }, icon('M4 7h16M10 4h4M6.5 7l.8 12.5h9.4L17.5 7M10 10.5v6M14 10.5v6')));
  }
  li.classList.add('slid', 'held');
}
$screen.addEventListener('click', (e) => {
  if (!closing) return;
  closing = false;
  e.preventDefault();
  e.stopPropagation();
  if (slid) shut(slid);
}, true);

const pageWidth = () => document.documentElement.clientWidth;
const placePages = (dx) => {
  $screen.style.translate = `${dx}px`;
  for (const el of document.querySelectorAll('.beside')) el.style.translate = `${dx + el.dataset.side * pageWidth()}px`;
};
function clearPages() {
  pages = null;
  for (const el of document.querySelectorAll('.beside')) el.remove();
  $screen.getAnimations().forEach((a) => a.cancel());
  $screen.style.translate = '';
  $screen.classList.remove('turning');
}
async function drawBeside(date, side) {
  const set = pages;
  const page = await dayScreen(date);
  if (pages !== set) return;
  const el = h('main', { class: 'beside turning', inert: true, 'aria-hidden': 'true', 'data-side': side }, page.filter(Boolean));
  if (date !== dayKey()) addBack(el, '#today');
  el.style.translate = `${(swipe?.dx ?? 0) + side * pageWidth()}px`;
  $screen.after(el);
  el.style.top = `${Math.max(0, scrollY - Math.max(0, el.offsetHeight - innerHeight))}px`; // a shorter day shows the part it will be scrolled to
}
// Lets both pages run on to where they belong.
async function glide(to) {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  await Promise.all([$screen, ...document.querySelectorAll('.beside')].map((el) => el.animate({ translate: `${to + (el.dataset.side ?? 0) * pageWidth()}px` },
    { duration: still ? 1 : 240, easing: 'cubic-bezier(.2, .7, .3, 1)', fill: 'forwards' }).finished.catch(() => {})));
}
async function endSwipe() {
  const moved = swipe?.on && !swipe.calendar;
  const row = swipe?.on && swipe.row;
  swipe = null;
  if (row) return shut(row);
  const set = pages;
  if (!moved || !set) return;
  await glide(0);
  if (pages === set) clearPages();
}
document.addEventListener('touchstart', (e) => {
  if (e.touches.length > 1) return endSwipe();
  const { clientX: x, clientY: y } = e.touches[0];
  closing = false;
  if (slid && !slid.isConnected) slid = null;
  if (slid && !e.target.closest?.('.bin')) {
    closing = !e.target.closest?.('.grip');
    if (!slid.contains(e.target) || !closing) shut(slid);
  }
  const date = $screen.querySelector('.head[data-day]')?.dataset.day;
  if (!date || pages || x < 24 || x > innerWidth - 24 || e.target.closest?.('.grip, .tabs, #toast')) return;
  swipe = { date, x, y, dx: 0, at: e.timeStamp, calendar: e.target.closest('.calendar'), food: e.target.closest('.daypart li') };
}, { passive: true });
// Not passive: once a touch is a swipe, the phone must not scroll with it.
$screen.addEventListener('touchmove', (e) => {
  if (!swipe) return;
  const { clientX, clientY } = e.touches[0];
  if (!swipe.on) {
    const dx = clientX - swipe.x;
    const dy = Math.abs(clientY - swipe.y);
    if (Math.hypot(dx, dy) < 6) return; // an iPhone starts to scroll after about 10
    if (Math.abs(dx) < dy * 1.2) { swipe = null; return; } // scrolling, not swiping
    if (!e.cancelable) return; // the page is still rolling on from a scroll
    swipe.on = true;
    swipe.start = clientX; // begins without a jump
    if (swipe.food && (dx < 0 || slid === swipe.food)) { swipe.row = swipe.food; swipe.from = slid === swipe.food ? -BIN : 0; uncover(swipe.row); }
    else if (!swipe.calendar) { pages = {}; $screen.className = 'turning'; }
  }
  if (e.cancelable) e.preventDefault();
  swipe.dx = clientX - swipe.start;
  if (swipe.row) {
    const at = Math.min(0, swipe.from + swipe.dx);
    slideTo(swipe.row, at < -BIN ? -BIN + (at + BIN) / 5 : at);
    return;
  }
  if (swipe.calendar || !swipe.dx) return;
  const side = swipe.dx < 0 ? 1 : -1;
  const atEnd = side > 0 && swipe.date >= lastDay();
  if (!atEnd) pages[side] ??= drawBeside(shiftDay(swipe.date, side), side).catch((err) => console.error(err));
  if (atEnd) swipe.dx /= 5;
  placePages(swipe.dx);
}, { passive: false });
document.addEventListener('touchend', async (e) => {
  if (!swipe?.on) { swipe = null; return; }
  const { x, at, date, calendar, row, from } = swipe;
  const dx = e.changedTouches[0].clientX - x;
  if (row) {
    swipe = null;
    if (from ? dx > 24 : dx > -36) return shut(row);
    slid = row;
    row.classList.remove('held');
    return slideTo(row, -BIN);
  }
  const far = Math.abs(dx) > 80 || (Math.abs(dx) > 30 && Math.abs(dx) / (e.timeStamp - at) > 0.4);
  const side = dx < 0 ? 1 : -1;
  if (far && calendar) calendar.querySelector(dx < 0 ? '.after' : '.before').click();
  else if (far && side > 0 && date >= lastDay()) toast('You can look two weeks ahead');
  else if (far && pages) {
    const set = pages;
    swipe = null;
    await set[side];
    if (pages === set) await glide(-side * pageWidth());
    if (pages !== set) return; // something else was opened meanwhile
    turned = true;
    location.hash = dayHref(shiftDay(date, side));
    return;
  }
  endSwipe();
});
document.addEventListener('touchcancel', endSwipe);

async function dayScreen(date) {
  const isToday = date === dayKey();
  const ahead = date > dayKey();
  const ended = date < dayKey();
  const [entries, plan, planned, next, counts, week, cheats, supplements, taken, unfolded] = await Promise.all([db.entriesOn(date), planOn(date), (isToday || ahead) && db.getPlan(date), isToday && db.getPlan(tomorrow()), db.getSetting('mealCounts'), isToday && lastWeek(), db.getSetting('cheat'), db.getSetting('supplements'), db.getSetting('taken'), db.getSetting('supplementsOpen')]);
  const cheat = isCheat(cheats, date);
  const { targets, profile } = plan;
  const weight = isToday && profile && await weightTrend();
  const weighed = weight && weight.weights.find((w) => w.date === date);
  const waiting = profile?.asked > shiftDay(date, -7); // "Not now" is not asked again for a week
  const near = ['Today', 'Yesterday', 'Tomorrow'].includes(dayLabel(date));
  const total = totalsOf(entries);
  const hasTargets = targets && ['calories', 'protein', 'carbs', 'fat'].some((k) => targets[k]);
  const page = [
    h('div', { class: 'head', 'data-day': date }, h('h1', { tabindex: -1 }, near ? dayLabel(date) : WEEKDAYS[toDate(date).getDay()]), datePicker(date),
      summary(total, targets, week, cheat || ended, cheat, ended && verdictOn(entries, targets)),
      !ahead && h('button', { type: 'button', class: 'cheat', 'aria-pressed': String(cheat), onclick: guard(() => setCheat(date, targets?.calories > 0), 'Not saved. Try again.') }, cheat && icon('M5 12.5l4.5 4.5L19 7.5'), 'Cheat day')),
    installNote(),
    isToday && !cheat && profile && !profile.workouts && h('p', { class: 'note' }, 'Your target is now the same every day. A few questions make it fit you. ', h('a', { href: '#profile' }, 'Answer them')),
    !cheat && !ended && plan.short > 0 && h('p', { class: 'note' }, shortText(plan)),
    weight && !waiting && (weight.trend.state === 'suggest' || weight.farOff) && h('p', { class: 'note' }, 'Your weight trend suggests changing your targets. Nothing changes unless you say so. ', h('a', { href: '#weight' }, 'Have a look')),
    !ended && !cheat && !hasTargets && h('p', { class: 'note' }, 'Set your daily targets to see how much you have left. ', h('a', { href: '#settings' }, 'Set targets')),
    !ended && !cheat && hasTargets && !targets.calories && h('p', { class: 'note' }, 'Your calorie bar is missing because no calorie target is saved. Check your grams in Settings, then tap Save targets. ', h('a', { href: '#settings' }, 'Open Settings')),
    supplementTicks(supplements, taken, date, unfolded === true),
    cheat && h('p', { class: 'empty soft' }, entries.length ? 'The food you logged is hidden, not deleted. Tap Cheat day again to bring it back.' : 'No food or calories to log. Tap Cheat day again to start counting.'),
    !cheat && !entries.length && h('p', { class: 'empty soft' }, isToday ? 'Nothing logged yet today. Tap + to add a food.' : ahead ? 'Nothing logged for this day yet.' : 'Nothing logged on this day.'),
    !cheat && dayParts(entries, date, counts?.[date]),
    !cheat && entries.length > 0 && h('p', { class: 'empty soft' }, 'Tap a food to change it. Slide it left to delete it. Drag it by the dots to move it to another meal.'),
    ...(cheat ? [] : isToday ? plannedToday(planned, entries, targets, next) : ahead && targets?.calories ? plannedAhead(planned, entries, date) : []),
    weight && h('a', { class: 'open weigh', href: '#weight' }, weighed ? `Weight this morning: ${kilos(weighed.kg)}` : 'Log your morning weight'),
    !cheat && h('div', { class: 'dock' }, isToday && h('a', { class: 'btn', href: '#suggest' }, 'Suggest a meal'), h('a', { class: 'btn main', href: isToday ? '#add' : `#add/${date}` }, isToday ? 'Add food' : 'Add food to this day')),
  ];
  justAdded = null;
  return page;
}

/* ---------- Daily targets worked out from the profile ---------- */

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const shiftDay = (key, by) => { const d = toDate(key); d.setDate(d.getDate() + by); return dayKey(d); };
const between = (n, [least, most]) => Number.isFinite(n) && n >= least && n <= most;
const signed = (n) => `${n < 0 ? '−' : '+'}${whole(Math.abs(n))}`;
const listed = (list) => list.join(', ').replace(/, ([^,]*)$/, ' and $1');

// One day, worked out from the profile. A day keeps the numbers it was made with, so a new profile never changes the past.
function makeDay(who, date, { sessions, custom = false, own = {} }) {
  const calc = calculate(who, sessions);
  return { date, who, sessions, custom, own, calc, ...finish(calc, own) };
}
// The target is the same every day: the average of a week. Up to version 34 each day had its own, from that day's sessions.
// profile.flat is the first day with the average; days before it are still worked out the old way, so the past never changes.
function dayFrom(profile, date, kept) {
  const { male, cm, kg, bodyfat, steps, goal, proteinPerKg, fatPerKg, offset } = profile;
  const who = { male, age: ageOn(profile.born, date), cm, kg, bodyfat, steps, goal, proteinPerKg, fatPerKg, offset };
  if (!(profile.flat <= date)) return makeDay(who, date, { sessions: kept?.custom ? kept.sessions : profile.week?.[toDate(date).getDay()] ?? [], custom: kept?.custom, own: kept?.own });
  const week = profile.workouts ? weekOf(profile.workouts) : WEEKDAYS.map((_, i) => profile.week?.[i] ?? []); // until the questions are answered, the week set up before
  const [calc, own] = [calculateWeek(who, week, profile.marks <= date), profile.own ?? {}]; // profile.marks is the first day with protein and carbs to reach and fat to stay under
  return { date, who, sessions: [], custom: false, own, calc, ...finish(calc, own) };
}
// Days that have ended are saved as they were. This runs before anything about the profile can change.
async function settle() {
  const profile = await db.getSetting('profile');
  const today = dayKey();
  if (!await db.getSetting('marks')) await db.putSetting('marks', today); // the same for targets the owner typed
  if (!profile || (profile.flat && profile.marks && profile.settled >= today)) return profile;
  const kept = new Map((await db.allDays()).map((d) => [d.date, d]));
  const oldest = shiftDay(today, -400);
  const days = [];
  for (let date = profile.settled > oldest ? profile.settled : oldest; date < today; date = shiftDay(date, 1)) days.push({ ...dayFrom(profile, date, kept.get(date)), updatedAt: Date.now() });
  const settled = { ...profile, settled: today, flat: profile.flat ?? today, marks: profile.marks ?? today };
  await db.putDays(days, settled);
  return settled;
}
// Changes to the profile go one after the other, so quick typing can't lose one.
let saving = Promise.resolve();
const inTurn = (work) => { const next = saving.then(work); saving = next.catch(() => {}); return next; };
const saveProfile = (change) => inTurn(async () => {
  const now = await settle();
  const profile = { proteinPerKg: PER_KG.protein, fatPerKg: PER_KG.fat, offset: 0, goal: 'same', own: {}, since: dayKey(), settled: dayKey(), flat: dayKey(), marks: dayKey(), ...now, ...change, updatedAt: Date.now() };
  await db.putSetting('profile', profile);
  return profile;
});

const asMarks = (typed, from, date) => (from <= date && canMark(typed) ? { ...typed, marks: true } : typed);
// The targets for any day. Before the profile was filled in, and on days from before it, it is the one set of targets the owner typed.
async function planOn(date) {
  const profile = await inTurn(settle);
  const typed = asMarks(await db.getSetting('targets'), await db.getSetting('marks'), date);
  if (!profile) return { targets: typed };
  const kept = await db.getDay(date);
  return date < dayKey() ? { profile, ...(kept ?? { targets: typed }) } : { profile, ...dayFrom(profile, date, kept) };
}
const NAMES = { calories: 'calories', protein: 'protein', carbs: 'carbs', fat: 'fat' };
// Which numbers are the owner's own. Calories typed in don't count while carbs are set too.
const ownKeys = (own = {}) => NUMBERS.filter((k) => own[k] != null && !(k === 'calories' && own.carbs != null));
const ownText = (own) => { const keys = ownKeys(own); return keys.length ? `Set by you: ${listed(keys.map((k) => NAMES[k]))}` : ''; };
const shortText = (day) => (day.short ? `Protein and fat alone use ${whole(day.short)} calories more than your target, so carbs are 0. Raise the calories, or lower protein or fat.` : '');

// How the daily target was worked out, line by line.
function breakdown({ who, calc, own, targets }, workouts) {
  const line = (name, value, note) => h('li', {}, h('span', {}, name, note && h('small', {}, note)), h('b', {}, value));
  const mine = ownKeys(own);
  const mark = (k) => (mine.includes(k) ? 'set by you' : null);
  return h('div', {}, h('ul', { class: 'sums' },
    line('Resting burn', whole(calc.resting), `What your body uses lying still, from your age (${who.age}), height and weight (${grams(who.kg)} kg). ten Haaf 2014.`),
    calc.check != null && line('Cross-check', whole(calc.check), `Cunningham, from ${grams(who.bodyfat)}% body fat. Only to compare, not used.`),
    line('Your lifestyle', whole(calc.baseline), `Resting burn × ${calc.factor}: ${small(STEPS.find(([k]) => k === who.steps)[1])}`),
    workouts && Object.keys(workouts).length ? WORKOUTS.filter(({ id }) => workouts[id]).map(({ id, name, efforts }) => line(name, signed(averageBurn(id, workouts[id], who.kg)),
      `${workouts[id].times} a week, ${grams(workouts[id].minutes)} minutes${efforts.length > 1 ? `, ${small(efforts.find(([k]) => k === workouts[id].effort)[1])}` : ''}, spread over 7 days`))
      : line('Workouts', signed(calc.burn), workouts ? 'None' : 'The average of the week you had set up before'),
    line('To stay the same', whole(calc.maintenance), 'Eating this keeps your weight the same'),
    line(GOALS.find(([k]) => k === who.goal)[1], calc.change ? signed(calc.change) : '0', calc.change < 0 ? 'The average over rest days and workout days' : null),
    calc.offset !== 0 && line('Your adjustment', signed(calc.offset), 'From your weight trend'),
    calc.floored && line('Not below resting burn', whole(calc.calories), 'It came out lower, so it stops here'),
    line('Calories', whole(targets.calories), mark('calories') ?? (own.carbs != null ? 'Added up from the grams, because you set carbs' : 'Rounded to the nearest 10')),
    line('Protein', `${grams(targets.protein)} g`, mark('protein') ?? `At least: ${who.proteinPerKg} g for each kg`),
    line('Fat', `${grams(targets.fat)} g`, mark('fat') ?? `At most: ${FAT_PART * 100}% of the calories, to the nearest 5 g`),
    line('Carbs', `${grams(targets.carbs)} g`, mark('carbs') ?? 'At least: the calories that are left, to the nearest 5 g')),
  h('p', { class: 'soft' }, 'Your workouts are already in here, with effort figures from the 2024 Adult Compendium of Physical Activities where you didn’t give your own. Don’t add calories from a watch on top. Rounding can put the grams about 10 calories off the total. These are estimates, not medical advice.'));
}
// What a target does to the weight, roughly
const weekText = (perDay) => { const kg = Math.abs(perDay) * 7 / KCAL_PER_KG; return kg < 0.05 ? 'Stay about the same weight' : `${perDay < 0 ? 'Lose' : 'Gain'} about ${grams(kg)} kg a week`; };

// The goal: one target, the same every day.
async function goalScreen() {
  let profile = await inTurn(settle);
  if (!profile) return profileScreen();
  let day;
  const top = h('div', { class: 'left', 'aria-live': 'polite' });
  const notes = h('div', {});
  const how = h('div', {});
  const need = h('p', { class: 'soft' });
  const goals = h('div', { class: 'goals', role: 'group', 'aria-label': 'Goal' });
  const boxes = Object.fromEntries(NUMBERS.map((k) => [k, h('input', { name: k, type: 'text', inputmode: 'decimal', autocomplete: 'off', value: profile.own?.[k] ?? '', oninput: () => preview() })]));
  const result = h('p', { class: 'soft', 'aria-live': 'polite' });
  const keep = async (change) => { profile = await saveProfile(change); show(); };
  const readOwn = () => Object.fromEntries(NUMBERS.map((k) => [k, readNumber(boxes[k].value)]).filter(([, n]) => n != null));
  // Grams typed in can quietly add up to something else than the goal.
  const farText = (targets, own) => { const more = targets.calories - day.calc.calories; return own.carbs != null && Math.abs(more) >= 50 ? ` That is ${whole(Math.abs(more))} ${more > 0 ? 'more' : 'less'} than your goal’s ${whole(day.calc.calories)}.` : ''; };
  function preview() {
    const own = readOwn();
    if (Object.values(own).some(Number.isNaN)) return result.replaceChildren('');
    const { targets, short } = finish(day.calc, own);
    result.replaceChildren(short ? shortText({ short }) : `${whole(targets.calories)} calories: ${aimText(targets)}.${own.carbs != null ? ` Calories come from your grams because you set carbs.${own.calories != null ? ' The calories you typed aren’t used.' : ''}` : ''}${farText(targets, own)}${targets.calories < day.calc.resting ? ` That is below your resting burn of ${whole(day.calc.resting)}.` : ''}`);
  }
  const pickGoal = (goal) => guard(async () => {
    const cleared = ownKeys(profile.own).length > 0;
    await keep({ goal, own: {} });
    for (const k of NUMBERS) boxes[k].value = '';
    clearErrors(form); preview(); dirty = false;
    goals.querySelector('[aria-pressed=true]').focus({ preventScroll: true });
    toast(cleared ? 'Goal saved. Your own numbers were cleared.' : 'Goal saved for every day');
  }, 'Not saved. Try again.');
  function show() {
    day = dayFrom(profile, dayKey());
    const { targets, calc } = day;
    top.replaceChildren(h('p', { class: 'big' }, whole(targets.calories)), h('p', { class: 'bigword' }, 'calories every day'),
      h('div', { class: 'macros' }, MACROS.map(([k, label]) => h('div', {}, label, h('div', {}, h('b', {}, `${grams(targets[k])} g`)), h('small', {}, k === 'fat' ? 'at most' : 'at least')))),
      ...(ownText(day.own) ? [h('p', { class: 'soft mine' }, ownText(day.own))] : []));
    notes.replaceChildren(...[
      shortText(day),
      farText(targets, day.own) && `Your own grams add up to ${whole(targets.calories)} calories.${farText(targets, day.own)}`,
      calc.floored && ownKeys(day.own).length === 0 && 'This goal came out below your resting burn, so the target stops there.',
      targets.calories < calc.resting && `You set this below your resting burn of ${whole(calc.resting)}. That is very low, so go easy with it.`,
    ].filter(Boolean).map((text) => h('p', { class: 'note' }, text)));
    const stay = calc.maintenance + calc.offset;
    need.textContent = `You use about ${whole(Math.round(stay / 50) * 50)} calories a day, averaged over your week. Pick what you want to do.`;
    goals.replaceChildren(...GOALS.map(([key, name]) => {
      const { calories } = dayFrom({ ...profile, goal: key, own: {} }, dayKey()).targets;
      return h('button', { type: 'button', 'aria-pressed': String(key === profile.goal), onclick: pickGoal(key) }, h('span', {}, h('b', {}, name), h('small', {}, weekText(key === 'same' ? 0 : calories - stay))), h('span', {}, h('b', {}, whole(calories)), h('small', {}, 'calories')));
    }));
    how.replaceChildren(breakdown(day, profile.workouts));
    for (const k of NUMBERS) boxes[k].placeholder = grams(finish(calc).targets[k]);
    reset.hidden = !ownKeys(day.own).length;
    preview();
  }
  const reset = h('button', { class: 'btn', type: 'button', onclick: guard(async () => {
    await keep({ own: {} });
    for (const k of NUMBERS) boxes[k].value = '';
    clearErrors(form); preview(); dirty = false;
    toast('Reset to calculated');
  }, 'Not saved. Try again.') }, 'Reset to calculated');
  const form = h('form', { novalidate: true, onsubmit: guard(async (event) => {
    event.preventDefault();
    clearErrors(form);
    const typed = readNumbers(form, NUMBERS);
    if (!typed) return;
    const own = Object.fromEntries(Object.entries(typed).filter(([, n]) => n != null));
    if (own.carbs != null) delete own.calories; // the grams decide
    if (own.calories === 0) return showError(form, 'calories', 'Enter more than 0 calories, or leave it empty.');
    const { targets, short } = finish(day.calc, own);
    if (short) return showError(form, own.calories != null ? 'calories' : own.protein != null ? 'protein' : 'fat', `Not saved: carbs would go below zero. ${shortText({ short }).replace('your target, so carbs are 0', 'the target')}`);
    if (targets.calories > 20000) return showError(form, 'calories', 'That is more than 20,000 calories. Check the numbers.');
    await keep({ own });
    if (own.carbs != null) boxes.calories.value = '';
    preview(); dirty = false;
    toast(Object.keys(own).length ? 'Your numbers are saved' : 'Using the calculated numbers');
  }, 'Not saved. Try again.') },
  h('p', { class: 'soft' }, 'For every day. Leave a box empty to use the calculated number shown in it. Carbs fill what is left, unless you set them too.'),
  h('div', { class: 'two' }, h('label', {}, h('span', {}, 'Calories'), boxes.calories), ...[['protein', 'Protein (g)'], ['fat', 'Fat (g)'], ['carbs', 'Carbs (g)']].map(([k, label]) => h('label', {}, h('span', {}, label), boxes[k]))),
  result,
  h('button', { class: 'btn main', type: 'submit' }, 'Save my numbers'), reset);
  show();
  return [
    h('div', { class: 'head' }, h('h1', { tabindex: -1 }, 'Your Goal'), top),
    !profile.workouts && h('p', { class: 'note' }, 'This uses the average of the week you had set up before. ', h('a', { href: '#profile' }, 'Answer a few questions')),
    notes,
    h('section', {}, need, goals, h('p', { class: 'soft' }, `A good day reaches your protein and carbs, stays within your fat, and goes no more than ${SPARE} calories over.`)),
    h('section', {}, h('details', { class: 'fold' }, h('summary', { class: 'open' }, 'How this was calculated'), how),
      h('details', { class: 'fold', open: ownKeys(profile.own).length > 0 }, h('summary', { class: 'open' }, 'Set your own numbers'), form),
      h('a', { class: 'open', href: '#profile' }, 'Your profile')),
    h('div', { class: 'dock' }, h('a', { class: 'btn main', href: '#today' }, 'Go to Today')),
  ];
}

async function profileScreen() {
  const profile = await inTurn(settle);
  const p = profile ?? { proteinPerKg: PER_KG.protein, fatPerKg: PER_KG.fat };
  const chosen = { male: p.male, steps: p.steps === 'unknown' ? 'mid' : p.steps, 
    workouts: Object.fromEntries(WORKOUTS.map(({ id, minutes, efforts }) => [id, { times: 0, minutes, effort: efforts[efforts.length > 1 ? 1 : 0][0], ...p.workouts?.[id] }])) };
  const choice = (key, label, list, note) => {
    const box = h('div', { class: 'pick', role: 'group', 'aria-label': label }, list.map(([value, name]) => h('button', { type: 'button', 'aria-pressed': String(chosen[key] === value), onclick: () => {
      chosen[key] = value; dirty = true;
      [...box.children].forEach((b, i) => b.setAttribute('aria-pressed', String(list[i][0] === value)));
      box.parentElement.querySelector('.error')?.remove();
    } }, name)));
    return h('div', { class: 'field', 'data-field': key }, h('span', {}, label), box, note && h('small', {}, note));
  };
  const save = guard(async (event) => {
    event.preventDefault();
    clearErrors(form);
    const ask = (key, text) => {
      const box = form.querySelector(`[data-field=${key}]`);
      box.append(h('p', { class: 'error', role: 'alert' }, text));
      box.querySelector('button').focus();
    };
    if (chosen.male == null) return ask('male', 'Choose one. The formula needs it.');
    const born = form.elements.born.value;
    if (!isDay(born) || !between(ageOn(born, dayKey()), LIMITS.age)) return showError(form, 'born', isDay(born) && ageOn(born, dayKey()) < 18 ? 'These sums are only for adults, 18 and over.' : 'Enter your date of birth.');
    const wants = { cm: 'your height in cm, like 175', kg: 'your weight in kg, like 80.5', bodyfat: 'body fat as a percentage from 3 to 60, or leave it empty', proteinPerKg: 'protein from 0.5 to 4 g per kg' };
    const numbers = {};
    for (const [key, what] of Object.entries(wants)) {
      const n = readNumber(form.elements[key].value);
      if (key === 'bodyfat' && n === null) { numbers[key] = null; continue; }
      if (!between(n, LIMITS[key])) { form.querySelector('details').open ||= !['cm', 'kg'].includes(key); return showError(form, key, `Enter ${what}.`); }
      numbers[key] = n;
    }
    if (chosen.steps == null) return ask('steps', 'Choose the one that is closest.');
    const workouts = {};
    for (const { id } of WORKOUTS) {
      const { times, effort } = chosen.workouts[id];
      if (!times) continue;
      const minutes = readNumber(form.elements[`${id}-minutes`].value);
      if (!between(minutes, LIMITS.minutes)) return showError(form, `${id}-minutes`, 'Enter minutes from 1 to 600.');
      workouts[id] = { times, minutes, effort };
    }
    if (!count() && !sure) { sure = true; return ask('workouts', 'Add your workouts with +. If you don’t work out, tap the button below again.'); }
    await saveProfile({ male: chosen.male, steps: chosen.steps, born, ...numbers, workouts });
    dirty = false;
    toast(profile ? 'Profile saved. Past days stay as they were.' : 'Saved. Now pick your goal.');
    location.hash = '#goal';
  }, 'Profile not saved. Try again.');
  // One line for each kind of workout: how many a week. The rest only shows for the ones the owner does.
  const plenty = h('p', { class: 'soft', 'aria-live': 'polite' });
  const count = () => { const n = WORKOUTS.reduce((sum, { id }) => sum + chosen.workouts[id].times, 0); plenty.textContent = n ? `${n} workout${n > 1 ? 's' : ''} a week in total` : 'No workouts yet'; return n; };
  const kinds = h('div', { class: 'kinds', 'data-field': 'workouts' }, WORKOUTS.map(({ id, name, efforts, note }) => {
    const mine = chosen.workouts[id];
    const number = h('span', { 'aria-live': 'polite' });
    const step = (by, sign, label) => h('button', { type: 'button', 'aria-label': `${label} ${small(name)}`, onclick: () => { mine.times += by; dirty = true; kinds.querySelector('.error')?.remove(); show(); } }, sign);
    const [less, more] = [step(-1, '−', 'Less'), step(1, '+', 'More')];
    const effort = h('div', { class: 'pick', role: 'group', 'aria-label': `How hard, ${small(name)}` }, efforts.map(([key, title]) => h('button', { type: 'button', onclick: () => { mine.effort = key; dirty = true; show(); } }, title)));
    const rest = h('div', { class: 'picks' }, numberField('Minutes each time', `${id}-minutes`, mine.minutes),
      efforts.length > 1 && h('div', { class: 'field' }, h('span', {}, 'How hard, mostly'), effort), note && h('p', { class: 'soft' }, note));
    const show = () => {
      number.textContent = mine.times ? `${mine.times} a week` : 'None';
      less.disabled = mine.times === 0; more.disabled = mine.times === MOST_TIMES;
      rest.hidden = !mine.times;
      [...effort.children].forEach((b, i) => b.setAttribute('aria-pressed', String(efforts[i][0] === mine.effort)));
      count();
    };
    show();
    return h('div', { role: 'group', 'aria-label': name }, h('div', { class: 'kind' }, h('b', {}, name), h('div', { class: 'stepper' }, less, number, more)), rest);
  }));
  count();
  let sure = Boolean(profile?.workouts); // no workouts at all is asked about once, in case they were missed
  const form = h('form', { novalidate: true, onsubmit: save },
    h('h2', {}, 'About you'),
    choice('male', 'Sex (for the formula)', [[true, 'Male'], [false, 'Female']]),
    h('label', {}, h('span', {}, 'Date of birth'), h('input', { name: 'born', type: 'date', value: p.born, max: dayKey(), min: '1900-01-01' })),
    h('div', { class: 'two' }, numberField('Height', 'cm', p.cm, '(cm)'), numberField('Weight', 'kg', p.kg, '(kg)')),
    h('h2', {}, 'Your lifestyle'),
    choice('steps', 'Apart from workouts, what is a normal day like?', STEPS.filter(([k]) => k !== 'unknown'), 'Roughly under 5,000 steps, 5,000 to 10,000, or over 10,000.'),
    h('h2', {}, 'Your workouts'), h('p', { class: 'soft' }, 'How many of each do you do in a usual week?'), kinds, plenty,
    h('details', { class: 'fold' }, h('summary', { class: 'open' }, 'More options'),
      h('div', { class: 'picks' }, numberField('Body fat', 'bodyfat', p.bodyfat, '(%, only to compare)'),
        numberField('Protein', 'proteinPerKg', p.proteinPerKg, '(g per kg)'))),
    h('button', { class: 'btn main', type: 'submit' }, 'Work out my calories'));
  return [
    h('div', { class: 'head' }, h('h1', { tabindex: -1 }, 'Your Profile'), h('p', { class: 'soft' }, 'A few questions to work out your average calories. It stays on this phone and in the backups you export.')),
    profile?.offset ? h('p', { class: 'note' }, `Your targets include ${signed(profile.offset)} calories a day from your weight trend. `, h('button', { class: 'x', type: 'button', onclick: guard(async () => { await saveProfile({ offset: 0, since: dayKey() }); toast('Adjustment removed'); refresh(); }, 'Not saved. Try again.') }, 'Remove it')) : null,
    form,
  ];
}

/* ---------- Morning weight ---------- */

const kilos = (n) => `${n.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 })} kg`;
// Everything the weight trend needs, and what it says.
async function weightTrend() {
  const [profile, weights, days, entries, cheats] = await Promise.all([inTurn(settle), db.allWeights(), db.allDays(), db.allEntries(), db.getSetting('cheat')]);
  const today = dayKey();
  const average = weekAverage(weights, today);
  if (!profile) return { weights, average };
  const eaten = new Map();
  for (const e of entries) if (!isCheat(cheats, e.date)) eaten.set(e.date, (eaten.get(e.date) ?? 0) + e.calories);
  const trend = calibrate({ today, since: profile.since, weights, days: days.filter((d) => d.calc && d.date < today)
    .map((d) => ({ date: d.date, calories: d.targets.calories, maintenance: d.calc.maintenance + d.calc.offset, eaten: eaten.get(d.date) ?? null })) });
  return { profile, weights, average, trend, farOff: isFarOff(average, profile.kg) };
}
const aWeek = (n) => (Math.abs(n) < 0.05 ? 'no change' : `${n < 0 ? 'losing' : 'gaining'} ${grams(Math.abs(n))} kg a week`);
function trendText(t) {
  const compared = t.actual != null && `Your trend: ${aWeek(t.actual)}. Your targets aim for: ${aWeek(t.goal)}.`;
  return {
    none: 'Log your weight most mornings. After 3 weeks the app can check your targets against it.',
    early: `${t.left === 1 ? '1 more day' : `${t.left} more days`} until the app can check your targets. The first week is ignored, because it is mostly water.`,
    few: `There aren’t enough weigh-ins to check your targets yet: ${t.count} in the last few weeks. Aim for 4 or more a week.`,
    food: `Your targets can’t be checked yet, because food was logged on only ${t.logged} of the last ${t.of} days.`,
    drift: `${compared} You logged about ${whole(Math.abs(t.drift))} calories a day ${t.drift > 0 ? 'more' : 'less'} than your targets, so the targets themselves can’t be judged yet.`,
    fine: `${compared} That is close, so nothing needs to change.`,
    suggest: compared,
  }[t.state];
}

async function weightScreen() {
  const { profile, weights, average, trend, farOff } = await weightTrend();
  const today = dayKey();
  const now = weights.find((w) => w.date === today);
  const before = weekAverage(weights, shiftDay(today, -7));
  const form = h('form', { novalidate: true, onsubmit: guard(async (event) => {
    event.preventDefault();
    clearErrors(form);
    const kg = readNumber(form.elements.kg.value);
    if (!between(kg, LIMITS.kg)) return showError(form, 'kg', 'Enter your weight in kg, like 80.5.');
    const date = form.elements.date.value;
    if (!isDay(date) || date > dayKey()) return showError(form, 'date', 'Choose today or an earlier day.');
    await db.putWeight({ date, kg, updatedAt: Date.now() });
    dirty = false;
    toast(`${kilos(kg)} saved for ${small(dayName(date)).replace(/^([a-z])(?=\w\w, )/, (c) => c.toUpperCase())}`);
    if (!applyUpdate()) refresh();
  }, 'Weight not saved. Try again.') },
  h('div', { class: 'fit' }, numberField('Morning weight', 'kg', now?.kg, '(kg)'), h('label', {}, h('span', {}, 'Day'), h('input', { name: 'date', type: 'date', value: today, max: today }))),
  h('button', { class: 'btn main', type: 'submit' }, 'Save weight'));
  const act = (work, done) => guard(async () => { await work(); toast(done); await refresh(); }, 'Not saved. Try again.');
  return [
    h('div', { class: 'head' }, h('h1', { tabindex: -1 }, 'Weight'), h('div', { class: 'left' },
      average.kg ? [h('p', { class: 'big' }, kilos(average.kg)), h('p', { class: 'bigword' }, '7-day average'),
        h('p', { class: 'soft' }, [`From ${average.count} weigh-in${average.count === 1 ? '' : 's'}`, before.kg && (Math.abs(average.kg - before.kg) < 0.05 ? 'the same as the week before' : `${kilos(Math.abs(average.kg - before.kg))} ${average.kg < before.kg ? 'down' : 'up'} on the week before`)].filter(Boolean).join(', '))]
        : h('p', { class: 'soft' }, weights.length ? 'No weigh-ins in the last 7 days.' : 'Weigh yourself in the morning, before you eat. The average hides the daily ups and downs.'))),
    form,
    profile && h('section', {}, h('h2', {}, 'Are your targets right?'), h('p', {}, trendText(trend)),
      trend.state === 'suggest' && h('div', {}, h('p', {}, h('b', {}, `Suggestion: ${whole(Math.abs(trend.change))} calories a day ${trend.change < 0 ? 'less' : 'more'}.`), ' It changes today and the days after, and only if you accept.'),
        h('div', { class: 'btns' }, h('button', { class: 'btn main', type: 'button', onclick: act(() => saveProfile({ offset: profile.offset + trend.change, since: dayKey(), asked: dayKey() }), 'Targets changed') }, `${trend.change < 0 ? 'Take off' : 'Add'} ${whole(Math.abs(trend.change))} a day`),
          h('button', { class: 'btn', type: 'button', onclick: guard(async () => { await saveProfile({ asked: dayKey() }); toast('Nothing changed'); location.hash = '#today'; }, 'Not saved. Try again.') }, 'Not now'))),
      farOff && h('div', {}, h('p', {}, h('b', {}, `Your average is ${kilos(Math.abs(average.kg - profile.kg))} ${average.kg < profile.kg ? 'below' : 'above'} the weight in your profile.`), ' It’s worth working your targets out again.'),
        h('div', { class: 'btns' }, h('button', { class: 'btn main', type: 'button', onclick: act(() => saveProfile({ kg: Math.round(average.kg * 10) / 10 }), 'Targets worked out again') }, `Use ${kilos(average.kg)}`)))),
    weights.length > 0 && h('section', {}, h('h2', {}, 'Weigh-ins'), h('ul', { class: 'words' }, [...weights].reverse().slice(0, 60).map((w) => h('li', {}, h('span', {}, h('span', { class: 'name' }, kilos(w.kg)), h('div', { class: 'detail' }, dayName(w.date))),
      h('button', { class: 'x', type: 'button', 'aria-label': `Delete the weigh-in for ${longDay(w.date)}`, onclick: guard(async () => {
        await db.deleteWeight(w.date); await refresh();
        toast('Weigh-in deleted', { label: 'Undo', run: guard(async () => { await db.putWeight(w); refresh(); }, 'Not saved. Try again.') });
      }, 'Not deleted. Try again.') }, 'Delete'))))),
  ];
}

/* ---------- Add Food and Edit Food ---------- */

const field = (label, name, value, hint, extra = {}) => h('label', {}, h('span', {}, label, hint && h('small', {}, ` ${hint}`)),
  h('input', { name, value: value ?? '', autocomplete: 'off', type: 'text', ...extra }));
const numberField = (label, name, value, hint) => field(label, name, value, hint, { inputmode: 'decimal' });

function clearErrors(form) {
  // The search box belongs to the form but sits above it, in the coloured top.
  for (const part of [form, ...document.querySelectorAll('.search')]) {
    part.querySelectorAll('.error').forEach((el) => el.remove());
    part.querySelectorAll('[aria-invalid]').forEach((el) => el.removeAttribute('aria-invalid'));
  }
}
function showError(form, name, message) {
  const input = form.elements[name];
  input.setAttribute('aria-invalid', 'true');
  // Goes under the whole row, so narrow side-by-side boxes stay lined up.
  (input.closest('.three, .two') ?? input.closest('label, .field')).after(h('p', { class: 'error', role: 'alert' }, message));
  input.focus();
}
// Returns the typed numbers, or null after pointing out the first one that is wrong.
function readNumbers(form, names) {
  const out = {};
  for (const name of names) {
    out[name] = readNumber(form.elements[name].value);
    if (Number.isNaN(out[name])) {
      showError(form, name, `Enter ${name} as a number, like 25 or 12.5.`);
      return null;
    }
  }
  return out;
}

// Shows a food's name with its details on a line of their own. The brackets stay in the text but are not drawn.
function foodName(name) {
  const at = name.indexOf(' (');
  return at < 0 || !name.endsWith(')') ? h('span', { class: 'name' }, name) : h('span', { class: 'name' }, `${name.slice(0, at)} `, h('span', { class: 'more' }, h('i', {}, '('), name.slice(at + 2, -1), h('i', {}, ')')));
}

const PAGE = 6;
const look = { text: '', shown: PAGE, scroll: 0, keep: false }; // so going back returns to the same search

// The controls for an amount: what it is measured in, if there is a choice, and how many of that. m comes from measuresOf().
function amountPicker(m, changed, { quiet } = {}) {
  const count = h('input', { id: 'count', name: 'count', type: 'text', inputmode: 'decimal', autocomplete: 'off', value: m.count });
  const label = h('label', { for: 'count' });
  const full = h('small', { 'aria-live': 'polite' });
  let unit = m.units[m.at];
  const select = m.units.length > 1 && h('select', { name: 'portion' }, m.units.map((u, i) => h('option', { value: i, selected: i === m.at }, u.label)));
  const read = () => { const n = readNumber(count.value); return n > 0 && n <= 10000 ? n : null; };
  const relabel = () => {
    label.textContent = unit.small === 'g' ? 'How many grams' : unit.small === 'ml' ? 'How many ml' : `How many ${unit.word ?? 'portions'}`;
    const n = read();
    full.textContent = !n || unit.small || quiet ? '' : [(!select || unit.label.length >= 30) && (unit.unknown && n === 1 ? '1 serving' : unit.say(n)), unit.weight && n !== 1 && `${tidyCount(unit.weight.size * n)} ${unit.weight.of} in total`].filter(Boolean).join(', ');
    full.hidden = !full.textContent;
  };
  const show = () => { clearErrors(count.closest('form')); relabel(); const n = read(); if (n) changed(n, unit); };
  const step = (up) => {
    const n = read() ?? 0;
    count.value = unit.small ? Math.max(Math.min(10, n || 10), tidyCount(n + (up ? 10 : -10))) : up ? (n < 1 ? 1 : tidyCount(n + 1)) : n > 1 ? Math.max(0.5, tidyCount(n - 1)) : Math.min(n || 0.5, 0.5);
    dirty = true;
    show();
  };
  count.addEventListener('input', show);
  // To grams or ml it stays the same amount, said another way. To a piece it starts on one.
  if (select) select.addEventListener('change', () => {
    const [old, n] = [unit, read()];
    unit = m.units[select.value];
    count.value = !unit.small ? 1 : n && old.of === unit.of ? Math.round(n * old.size / unit.size * 10) / 10 || 1 : unit.first ?? 100;
    dirty = true;
    show();
  });
  relabel();
  return {
    parts: [select && h('label', {}, h('span', {}, 'Measured in'), select),
      h('div', { class: 'field' }, label, h('div', { class: 'howmany' },
        h('button', { type: 'button', 'aria-label': 'Less', onclick: () => step(false) }, '−'), count, h('button', { type: 'button', 'aria-label': 'More', onclick: () => step(true) }, '+')), full)],
    read, unit: () => unit,
    use: (now) => { m = now; unit = m.units[m.at]; count.value = m.count; relabel(); }, // only without a choice of measures
  };
}

// How much of a food was eaten, for a food that was logged before. Changing it changes the numbers in the form with it.
// all is the food list, so a food from it uses its published numbers. The rest is worked out from the numbers it was logged with.
function amountBox(from, all) {
  const typedIn = !from.source && !from.items; // the owner's own food: what the amount is called can be typed too
  const measured = () => { const m = measuresOf(from, all); return typedIn ? { ...m, units: m.units.slice(0, 1) } : m; };
  let text = from.portion ?? '';
  let over = null; // numbers typed over the worked out ones, and the amount they are for
  const called = typedIn && h('input', { name: 'called', type: 'text', autocomplete: 'off', maxlength: 60, placeholder: 'Like 1 cup or 150 g', value: text });
  const boxes = () => NUMBERS.map((k) => el.closest('form')?.elements[k]);
  const typed = () => Object.fromEntries(boxes().map((input, i) => { const n = readNumber(input.value); return [NUMBERS[i], Number.isNaN(n) ? null : n]; }));
  const picker = amountPicker(measured(), (n, unit) => {
    if (over && over.of !== unit.of) over = null;
    const item = over ? scaled(over.numbers, unit.size * n / over.size) : unit.make(n);
    boxes().forEach((input, i) => { input.value = item[NUMBERS[i]] ?? ''; });
    if (called && !(unit.unknown && n === 1)) { text = unit.say(n); called.value = text; }
  }, { quiet: typedIn });
  // Naming the amount says what the numbers in the boxes are for; it doesn't change them.
  const rename = () => {
    if (!called || called.value.trim() === text.trim()) return;
    text = called.value.trim();
    from = { ...from, ...typed(), portion: text || undefined };
    over = null;
    picker.use(measured());
  };
  const el = h('div', { class: 'amount' }, picker.parts,
    called && h('label', {}, h('span', {}, 'What that is'), called, h('small', {}, 'Naming the amount doesn’t change the numbers below.')));
  if (called) called.addEventListener('change', rename);
  return {
    el,
    // A number was typed over: from now on the amount works from what is in the boxes.
    typedOver: () => {
      const n = picker.read();
      if (!n) return;
      const [now, item, unit] = [typed(), picker.unit().make(n), picker.unit()];
      over = NUMBERS.some((k) => (now[k] ?? null) !== (item[k] ?? null)) ? { numbers: now, size: unit.size * n, of: unit.of } : null;
    },
    // The food as it would be with the amount chosen now. Null if that isn't a sensible number.
    item: () => { rename(); const [n, unit] = [picker.read(), picker.unit()]; return n && (typedIn ? { ...unit.make(n), portion: unit.unknown && n === 1 ? undefined : unit.say(n) } : unit.make(n)); },
  };
}

// Add Food and Edit Food. "where" is a date when logging, or the word meal when choosing foods for a saved meal.
async function foodScreen(entry, where) {
  const forMeal = where === 'meal';
  let from = entry; // where the numbers came from: this entry, or an earlier one tapped under "Eaten before"
  const past = entry ? [] : recentFoods(await db.allEntries());
  const scannedAll = (await db.allScanned()).map(scannedFood);
  const scanned = entry ? [] : scannedAll;
  const back = (day) => { location.hash = day === dayKey() ? '#today' : `#day/${day}`; };
  if (!entry && !look.keep) Object.assign(look, { text: '', shown: PAGE, scroll: 0 });
  look.keep = false;

  const save = guard(async (event) => {
    event.preventDefault();
    clearErrors(form);
    const name = form.elements.name.value.trim();
    if (!name) return showError(form, 'name', 'Enter a name for this food.');
    const numbers = readNumbers(form, NUMBERS);
    if (!numbers) return;
    if (numbers.calories == null) {
      return showError(form, 'calories', entry || !results.querySelector('a') ? 'Enter the calories. Use 0 if there are none.' : 'Tap a food in the list above, or enter its calories here.');
    }
    const eaten = box?.item();
    if (box && !eaten) return showError(form, 'count', 'Enter an amount above 0, like 1 or 1.5.');
    const said = form.elements.portion?.type === 'text' ? form.elements.portion.value.trim() : '';
    const details = eaten ? origin(eaten, numbers, entry ? null : name) : said ? { portion: said } : {};
    if (forMeal) {
      draft ??= newDraft();
      draft.items.push(mealItem({ name, ...numbers, ...details }));
      dirty = false;
      location.hash = '#meal';
      return;
    }
    const day = form.elements.date.value;
    if (!isDay(day)) return showError(form, 'date', 'Choose a date.');

    const button = form.querySelector('[type=submit]');
    if (button.disabled) return;
    button.disabled = true;
    try {
      const now = Date.now();
      const saved = { id: entry?.id ?? crypto.randomUUID(), date: day, name, ...numbers, price: entry?.price ?? null, ...details, ...(entry ? entry.section && { section: entry.section } : await sectionFor(day)), createdAt: entry?.createdAt ?? now, updatedAt: now }; // price: no longer shown, but never thrown away
      await db.putEntry(saved);
      dirty = false;
      if (!entry) justAdded = saved.id;
      toast(entry ? 'Changes saved' : addedText(name, saved));
      navigator.storage?.persist?.().catch(() => {}); // ask the phone not to clear this app's storage
      back(day);
    } finally { button.disabled = false; }
  }, 'Not saved. Your phone may be out of storage. Free some space and try again.');

  const remove = guard(async () => {
    await db.deleteEntry(entry.id);
    dirty = false;
    back(entry.date);
    toastDeleted(entry);
  }, 'Not deleted. Try again.');

  // Everything under the Food box: foods eaten before, matches from the food list, and Create a meal.
  const results = h('div', { class: 'results' });
  let foods = null; // the built-in list, once loaded
  let shops = [];
  let failed = false;
  // Foods logged before have their amount above the numbers. A new one can say what its amount is.
  let box = null;
  const amountSlot = h('div', {});
  const showAmount = (p) => {
    box = p ? amountBox(p, foods && [...scannedAll, ...foods.all]) : null;
    amountSlot.replaceChildren(box ? box.el : field('Amount', 'portion', '', '(optional)', { maxlength: 60, placeholder: 'Like 1 cup or 150 g' }));
  };
  let picked = false; // true after tapping a food eaten before, until something else is typed
  const pick = (p) => {
    form.elements.name.value = p.name;
    for (const key of NUMBERS) if (form.elements[key]) form.elements[key].value = p[key] ?? '';
    from = p;
    showAmount(p);
    picked = true;
    manual.open = true;
    clearErrors(form);
    dirty = true;
    showResults();
  };
  // The X in the search box. Numbers that came from a food eaten before go with its name; numbers typed by hand stay.
  const clear = () => {
    if (from) {
      for (const key of NUMBERS) if (form.elements[key]) form.elements[key].value = '';
      from = undefined;
      showAmount(null);
      manual.open = false;
    }
    Object.assign(look, { text: '', shown: PAGE });
    picked = false;
    clearErrors(form);
    form.elements.name.value = '';
    dirty = NUMBERS.some((key) => form.elements[key]?.value);
    showResults();
    form.elements.name.focus();
  };
  function showResults() {
    if (picked) return results.replaceChildren();
    const typed = look.text.trim();
    const small = typed.toLowerCase();
    const eaten = past.filter((p) => p.name.toLowerCase().includes(small) && p.name.toLowerCase() !== small).slice(0, typed ? 3 : 5);
    const found = typed.length > 1 ? searchFoods([...scanned, ...(foods?.all ?? [])], typed) : [];
    const places = typed.length > 1 ? [...shops, ...MENU_ONLY].filter((s) => plain(typed) && [plain(s.name), plain(s.name).replace(/^the /, '')].some((name) => name.startsWith(plain(typed)) || plain(typed).startsWith(name))) : [];
    const none = typed.length > 1 && foods && !found.length && !places.length;
    const left = found.length - look.shown;
    results.replaceChildren(...[
      typed.length < 2 && scanButton(where),
      eaten.length > 0 && h('div', { class: 'past' }, h('small', { class: 'soft' }, 'Eaten before'),
        eaten.map((p) => h('button', { type: 'button', onclick: () => pick(p) }, h('span', { class: 'name' }, p.name), h('span', { class: 'cal' }, whole(p.calories))))),
      ...places.map((s) => h('a', { class: 'btn', href: orderFrom(s, where) }, s.menuOnly ? `See the ${s.name} menu` : `Build a ${s.name.replace(/^The /, '')} order`)),
      found.length > 0 && h('ul', { class: 'list days', 'aria-label': 'Foods found' }, found.slice(0, look.shown).map((f) => h('li', {}, h('a', { href: `#food/${f.id}/${where}` },
        h('span', {}, foodName(f.name), h('div', { class: 'detail' }, f.from === 'scanned' ? 'Scanned by you' : f.from === 'subway' ? `Subway Canada: ${f.group}` : f.place ? `${f.place} Canada: ${f.group}` : 'Health Canada')),
        h('span', { class: 'cal' }, whole(f.calories), h('small', {}, `per ${f.kind === 2 ? '6 inch' : f.per.split(' (')[0]}`)))))),
      left > 0 && h('button', { class: 'btn', type: 'button', onclick: () => { look.shown += PAGE * 4; showResults(); } }, `Show more (${whole(left)} left)`),
      none && h('p', { class: 'soft plainweight' }, 'No match in the food list. Try fewer or simpler words, scan the barcode, or enter the numbers yourself.'),
      none && scanButton(where),
      failed && h('p', { class: 'soft plainweight' }, 'The food list couldn’t be opened. Go online and reopen the app to search it. You can still enter the numbers yourself.'),
      typed.length < 2 && !forMeal && mealButton(where),
    ].filter(Boolean));
  }

  // The search box sits in the coloured top, but belongs to the form below it (form: 'food').
  const search = !entry && h('div', { class: 'search' }, h('label', {}, h('span', { class: 'sr' }, 'Food'), icon('M16 16l4.5 4.5M17.5 11a6.5 6.5 0 1 1-13 0a6.5 6.5 0 0 1 13 0'), h('input', {
    name: 'name', form: 'food', value: look.text, type: 'text', autocomplete: 'off', maxlength: 120, autocapitalize: 'sentences', enterkeyhint: 'search', placeholder: 'Search, like banana',
    oninput: (e) => { look.text = e.target.value; look.shown = PAGE; picked = false; showResults(); },
    onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } }, // puts the keyboard away to show the foods
  })), h('button', { class: 'clear', type: 'button', 'aria-label': 'Clear search', onclick: clear }, icon('M7 7l10 10M17 7L7 17'))); // only shown when there is something to clear
  const boxes = [
    !entry && h('p', { class: 'soft' }, 'The name is what you type in the box at the top.'),
    amountSlot,
    numberField('Calories', 'calories', entry?.calories),
    h('div', { class: 'three' }, MACROS.map(([key, label]) => numberField(label, key, entry?.[key], '(g)'))),
    !forMeal && field('Date', 'date', entry?.date ?? where, null, { type: 'date', required: true }),
    h('div', { class: 'btns', style: 'margin-top:0' },
      h('button', { class: 'btn main', type: 'submit' }, entry ? 'Save changes' : forMeal ? 'Add to meal' : 'Add food'),
      entry?.build && h('a', { class: 'btn', href: `#build/edit/${entry.id}` }, 'Change ingredients'),
      entry && h('button', { class: 'btn', type: 'button', onclick: () => startMeal({ back: `#edit/${entry.id}`, name: entry.name, items: entry.items ?? [mealItem(entry)] }) }, 'Save as a meal'),
      entry && h('button', { class: 'btn', type: 'button', onclick: remove }, 'Delete food'))];
  const manual = h('details', { class: 'manual' }, h('summary', { class: 'open' }, 'Enter the numbers yourself'), h('div', {}, !entry && boxes));
  const form = h('form', { id: 'food', novalidate: true, onsubmit: save },
    entry ? [field('Food', 'name', entry.name, null, { maxlength: 120, autocapitalize: 'sentences' }), ...boxes.filter(Boolean)] : [results, manual]);

  form.addEventListener('input', (e) => { if (NUMBERS.includes(e.target.name)) box?.typedOver(); });
  if (entry) foods = await loadFoods().catch((err) => { console.error(err); return null; }); // without the list the amount still works, from the logged numbers
  showAmount(entry);
  if (!entry) {
    // The boxes are ready at once; the food list joins in a moment later the first time.
    const loaded = Promise.all([loadFoods(), loadShops()]).then(([list, others]) => { foods = list; shops = [SUBWAY, ...others]; }, (err) => { console.error(err); failed = true; });
    if (look.text) await loaded; // coming back to a search: draw it whole, so the page can return to the same place
    else loaded.then(showResults);
    showResults();
  }

  return [h('div', { class: 'head' }, h('h1', { tabindex: -1 }, entry ? 'Edit Food' : forMeal ? 'Add to Meal' : 'Add Food'), !entry && !forMeal && addTo && h('p', { class: 'soft' }, `Adding to ${mealName(addTo)}`), search), !entry && installNote(),
    form, entry && h('p', { class: 'note source' }, sourceText(entry))];
}

// The latest version of each food, newest first.
function recentFoods(entries) {
  const seen = new Map();
  for (const e of entries.toReversed?.() ?? [...entries].reverse()) {
    const key = e.name.toLowerCase();
    if (!seen.has(key)) seen.set(key, e);
  }
  return [...seen.values()];
}

// Keeps the source with the numbers. If they were changed by hand, says so.
const sourceText = (e) => `Source: ${e.source ?? 'typed in by you'}`;
const CHANGED = ' (numbers changed by you)';
function origin(from, numbers, newName) {
  const amount = from.portion && { portion: from.portion };
  if (!from.source || (newName && newName !== from.name)) return { ...amount };
  const same = ['calories', 'protein', 'carbs', 'fat'].every((k) => (numbers[k] ?? null) === (from[k] ?? null));
  return {
    source: same || from.source.endsWith(CHANGED) ? from.source : from.source + CHANGED,
    ...amount, ...(from.items && same && { items: from.items }), ...(from.build && same && { build: from.build, ...(from.times && { times: from.times }) }),
  };
}

/* ---------- Built-in food list ---------- */

async function foodDetailScreen(id, where) {
  const code = id?.match(/^barcode-(\d+)$/)?.[1];
  const kept = code && await db.getScanned(code);
  const food = kept ? scannedFood(kept) : code ? null : (await loadFoods()).byId.get(id);
  if (!food) return foodScreen(null, where);
  const portions = portionsOf(food);
  const wantsFootlong = /foot/i.test(look.text) && portions.findIndex((p) => p.label.startsWith('Footlong'));
  const start = wantsFootlong > 0 ? wantsFootlong : Math.max(0, portions.findIndex((p) => p.first)); // the usual amount: see tools/food_portions.py
  const usualCount = (p) => p.first ?? (p.grams ? 100 : 1);
  const select = h('select', { name: 'portion' }, portions.map((p, i) => h('option', { value: i, selected: i === start }, p.label)));
  const countLabel = h('span', {});
  const full = h('small', {}); // a long portion doesn't fit in the box, so it is also written out below it
  const chosen = () => portions[select.value];
  const calories = h('p', { class: 'big' });
  const trio = h('div', { class: 'trio' });
  const readCount = () => {
    const n = readNumber(form.elements.count.value);
    return n > 0 && n <= 10000 ? n : null; // false for null and NaN too
  };
  const show = () => {
    const n = readCount();
    const a = n && amountOf(food, chosen(), n);
    calories.textContent = a ? whole(a.calories) : '–';
    trio.replaceChildren(...MACROS.map(([k, label]) => h('div', {}, h('b', {}, label), h('span', {}, a && a[k] != null ? `${grams(a[k])} g` : '–'))));
  };
  const relabel = () => { countLabel.textContent = !chosen().grams ? 'How many' : chosen().unit === 'ml' ? 'How many ml' : 'How many grams'; full.hidden = chosen().label.length < 30; full.textContent = chosen().label; };
  const save = guard(async (event) => {
    event.preventDefault();
    clearErrors(form);
    const count = readCount();
    if (!count) return showError(form, 'count', 'Enter an amount above 0, like 1 or 1.5.');
    const item = { name: loggedName(food), portion: portionText(chosen(), count), source: food.source, ...amountOf(food, chosen(), count) };
    if (where === 'meal') {
      draft ??= newDraft();
      draft.items.push(item);
      dirty = false;
      location.hash = '#meal';
      return;
    }
    const now = Date.now();
    const entry = { id: crypto.randomUUID(), date: where, ...item, ...await sectionFor(where), price: null, createdAt: now, updatedAt: now };
    await db.putEntry(entry);
    dirty = false;
    justAdded = entry.id;
    toast(addedText(food.name, entry));
    location.hash = where === dayKey() ? '#today' : `#day/${where}`;
  }, 'Not saved. Your phone may be out of storage. Free some space and try again.');
  const form = h('form', { novalidate: true, onsubmit: save },
    h('label', {}, h('span', {}, 'Portion'), select, full),
    h('div', { class: 'result', 'aria-live': 'polite' }, h('div', { class: 'two' },
      h('label', {}, countLabel, h('input', { name: 'count', type: 'text', inputmode: 'decimal', autocomplete: 'off', value: usualCount(portions[start]), oninput: () => { clearErrors(form); show(); } })),
      h('div', {}, calories, h('p', { class: 'bigword' }, 'calories'))), trio),
    h('button', { class: 'btn main', type: 'submit' }, where === 'meal' ? 'Add to meal' : where === dayKey() ? 'Add food' : `Add to ${dayName(where)}`));
  select.addEventListener('change', () => { form.elements.count.value = usualCount(chosen()); relabel(); show(); });
  relabel();
  show();
  const canBuild = sizeOfMenu(food);
  const template = food.place && (await loadShops()).flatMap((s) => (s.name === food.place ? s.menu.map((m, i) => [s.id, i, Object.keys(m.foods).find((k) => m.foods[k] === food.name)]) : [])).find(([, , size]) => size);
  return [
    h('div', { class: 'head' }, h('h1', { tabindex: -1 }, food.name), h('p', { class: 'soft' }, food.from === 'subway' ? `Subway ${food.group.toLowerCase()}` : food.place ? `${food.place} ${food.group.toLowerCase()}` : food.group)),
    canBuild && h('a', { class: 'btn', style: 'margin-bottom:1rem', href: `#build/${food.id}/${where}` }, food.recipe.length ? 'Customize ingredients' : 'Add extras'),
    template && h('a', { class: 'btn', style: 'margin-bottom:1rem', href: `#build/${template.join('~')}/${where}` }, 'Customize ingredients'),
    form,
    food.from === 'scanned' ? scannedNote(food, where) : h('div', { class: 'note published' }, h('b', {}, `Published numbers per ${food.per}`),
      h('p', {}, `${food.calories} calories, protein ${food.protein} g, carbs ${food.carbs} g, fat ${food.fat} g`),
      food.official && food.official !== food.name && h('p', {}, `Health Canada’s name: ${food.official}`),
      food.kind === 1 && h('p', {}, 'Subway says to double these for a footlong.'),
      food.note && h('p', {}, `${food.note.replace(/\.$/, '')}.`),
      food.odd && h('p', {}, `This number looks wrong: it doesn’t fit with ${owner(food.place)} other numbers. It is shown exactly as published, so treat it with care.`),
      food.limited && h('p', {}, 'Regional or limited time: not at every restaurant.'),
      h('p', {}, `Source: ${food.source}`)),
  ];
}

/* ---------- Scan a barcode ---------- */

const scanButton = (where) => h('a', { class: 'open', href: `#scan/${where}` }, 'Scan a barcode');
const labelLink = (code, where, text) => h('a', { class: 'btn', href: `#label/${code}/${where}` }, text);

// What a scanned food's numbers are and where they came from.
function scannedNote(food, where) {
  const line = (n) => `${whole(n.calories)} calories, ${MACROS.map(([k, label]) => `${label.toLowerCase()} ${n[k] == null ? 'not given' : `${grams(n[k])} g`}`).join(', ')}`;
  return h('div', {}, h('div', { class: 'note published' },
    food.serving && [h('b', {}, food.size?.label ?? '1 serving'), h('p', {}, line(food.serving))],
    food.per100 && [h('b', { class: 'block' }, `Per 100 ${food.unit}`), h('p', {}, line(food.per100))],
    food.notes.map((n) => h('p', {}, h('b', {}, n))),
    food.source.startsWith('Open Food Facts') && h('p', {}, 'Open Food Facts is filled in by volunteers, so compare it with the label now and then.'),
    h('p', {}, `Source: ${food.source}`)),
  h('div', { class: 'btns' }, labelLink(food.code, where, 'Change the label numbers')));
}

let unsure = null; // { code, food, problem }: the last barcode that couldn't be looked up in full, for the label screen

// Finds a barcode on this phone first, then at Open Food Facts, and opens the right screen for it.
// The scanning screen is replaced, so the phone's own back swipe doesn't turn the camera on again.
async function findBarcode(code, where) {
  const from = location.hash;
  const go = (hash) => { if (location.hash === from) { dirty = false; location.replace(hash); } }; // unless the owner went elsewhere meanwhile
  const kept = await db.getScanned(code);
  if (kept) return go(`#food/barcode-${code}/${where}`);
  const { food, problem } = await askOpenFoodFacts(code);
  if (food && isComplete(food)) {
    const now = Date.now();
    await db.putScanned({ ...food, createdAt: now, updatedAt: now });
    return go(`#food/barcode-${code}/${where}`);
  }
  if (from.startsWith('#label') && problem && problem !== 'missing') return toast('Still can’t reach Open Food Facts.'); // and keep what was typed
  unsure = { code, food: food ?? null, problem: problem ?? 'gaps' };
  if (from === `#label/${code}/${where}`) return refresh();
  go(`#label/${code}/${where}`);
}

function scanScreen(where) {
  const video = h('video', { playsinline: true, autoplay: true, muted: true, 'aria-label': 'Camera' });
  const box = h('div', { class: 'camera' }, video, h('i', {}));
  const status = h('p', { class: 'soft', role: 'status' }, 'Starting the camera…');
  const light = h('button', { class: 'btn', type: 'button', hidden: true, 'aria-pressed': 'false' }, 'Turn the light on');
  const search = guard(async (code) => {
    stopCamera();
    box.hidden = light.hidden = true;
    status.textContent = `Looking up ${code}…`;
    submit.disabled = true;
    try { await findBarcode(code, where); } finally { submit.disabled = false; }
  }, 'That didn’t work. Try again.');
  const submit = h('button', { class: 'btn', type: 'submit' }, 'Look up this number');
  const form = h('form', { novalidate: true, onsubmit: (event) => {
    event.preventDefault();
    clearErrors(form);
    const code = typedCode(form.elements.code.value);
    if (!code) return showError(form, 'code', 'That isn’t a full barcode number. Type every digit, including the small ones at each end.');
    search(code);
  } }, field('Or type the number under the barcode', 'code', '', null, { inputmode: 'numeric', maxlength: 20 }), submit);

  const start = async () => {
    if (!video.isConnected) return;
    try {
      const track = await startCamera(video, (code) => { navigator.vibrate?.(60); search(code); });
      if (!track) return;
      status.textContent = 'Hold the barcode inside the frame, about a hand’s length away.';
      if (!track.getCapabilities?.().torch) return;
      let on = false;
      light.hidden = false;
      light.onclick = guard(async () => {
        await track.applyConstraints({ advanced: [{ torch: !on }] });
        on = !on;
        light.textContent = on ? 'Turn the light off' : 'Turn the light on';
        light.setAttribute('aria-pressed', String(on));
      }, 'The light didn’t turn on.');
    } catch (err) {
      console.warn('Camera', err);
      box.hidden = true;
      status.textContent = err.name === 'NotAllowedError'
        ? `The camera is turned off for this app. ${isIOS ? 'Go back and tap Scan a barcode again, then tap Allow. If you’re not asked, open your iPhone’s Settings, then Apps, Safari, Camera, and choose Ask or Allow.' : 'Touch and hold the app’s icon, tap App info, then Permissions, and allow the camera. In Chrome, tap the icon beside the address, then Permissions.'} You can also type the number below.`
        : err.name === 'NotFoundError' ? 'No camera was found. Type the number below instead.' : 'The camera didn’t start. Close other apps that use it and try again, or type the number below.';
    }
  };
  setTimeout(start); // once this screen is on the page
  return [h('div', { class: 'head' }, h('h1', { tabindex: -1 }, 'Scan a Barcode')), h('div', { class: 'scan' }, box, status, light), form];
}

const PROBLEMS = {
  missing: 'Open Food Facts doesn’t have this barcode yet. Type in the numbers from the label and the app will remember them.',
  offline: 'This barcode couldn’t be looked up, because the app can’t reach Open Food Facts right now. Try again when you’re online, or type in the numbers from the label.',
  busy: 'Open Food Facts isn’t answering right now. Try again in a minute, or type in the numbers from the label.',
};
// Typing in what the label says, when a barcode isn't known or some of its numbers are missing.
async function labelScreen(code, where) {
  const kept = await db.getScanned(code);
  const about = unsure?.code === code && !kept ? unsure : null;
  const food = kept ?? about?.food ?? null;
  const { amount, unit, numbers } = labelStart(food);
  const missing = [!food?.name && 'name', ...NUMBERS.map((k) => numbers[k] == null && k)].filter(Boolean);
  const list = missing.length > 1 ? `${missing.slice(0, -1).join(', ')} and ${missing.at(-1)}` : missing[0];
  const message = kept ? 'Change anything that doesn’t match the label. Foods you already logged stay as they are.'
    : about?.problem === 'gaps' ? `Open Food Facts has this food, but not its ${list}. Fill ${missing.length > 1 ? 'those' : 'that'} in from the label.` : PROBLEMS[about?.problem] ?? 'Type in the numbers from the label and the app will remember them.';
  const save = guard(async (event) => {
    event.preventDefault();
    clearErrors(form);
    const name = form.elements.name.value.trim();
    if (!name) return showError(form, 'name', 'Enter a name for this food.');
    const size = readNumber(form.elements.amount.value);
    const kind = form.elements.unit.value;
    if (Number.isNaN(size) || size === 0 || size > 10000) return showError(form, 'amount', 'Enter the serving size as a number, like 30. Leave it empty if the label gives none.');
    const typed = readNumbers(form, NUMBERS);
    if (!typed) return;
    if (typed.calories == null) return showError(form, 'calories', 'Enter the calories. Use 0 if there are none.');
    // Boxes that were not touched keep the exact number behind them, which can have more decimals than the box shows.
    for (const k of NUMBERS) if (form.elements[k].value === shown(numbers[k])) typed[k] = numbers[k] ?? null;
    const now = Date.now();
    const same = kept && NUMBERS.every((k) => typed[k] === (numbers[k] ?? null)) && size === (amount || null) && kind === unit;
    const made = same ? { ...kept, name } : fromLabel(food, { id: code, name, amount: size, unit: kind, numbers: typed });
    await db.putScanned({ ...made, createdAt: kept?.createdAt ?? now, updatedAt: now });
    unsure = null;
    dirty = false;
    location.replace(`#food/barcode-${code}/${where}`);
  }, 'Not saved. Your phone may be out of storage. Free some space and try again.');
  const retry = h('button', { class: 'btn', type: 'button', onclick: guard(async () => {
    retry.disabled = true;
    try { await findBarcode(code, where); } finally { retry.disabled = false; }
  }, 'That didn’t work. Try again.') }, 'Look it up again');
  const form = h('form', { novalidate: true, onsubmit: save },
    field('Food', 'name', food?.name, null, { maxlength: 120, autocapitalize: 'sentences' }),
    h('div', { class: 'two' }, numberField('Serving size', 'amount', shown(amount)),
      h('label', {}, h('span', {}, 'Measured in'), h('select', { name: 'unit' }, [['g', 'grams (g)'], ['ml', 'millilitres (ml)']].map(([v, label]) => h('option', { value: v, selected: v === unit }, label))))),
    h('p', { class: 'soft' }, 'The numbers below are for this amount. Use the Calories line on the label, not kJ.'),
    numberField('Calories', 'calories', shown(numbers.calories)),
    h('div', { class: 'three' }, MACROS.map(([key, label]) => numberField(label, key, shown(numbers[key]), '(g)'))),
    h('button', { class: 'btn main', type: 'submit' }, 'Save and choose amount'));
  return [
    h('div', { class: 'head' }, h('h1', { tabindex: -1 }, 'Label Numbers'), h('p', { class: 'soft' }, `Barcode ${code}`)),
    h('p', { class: 'note' }, message), food?.notes?.map((n) => h('p', { class: 'note' }, n)),
    ['offline', 'busy'].includes(about?.problem) && h('div', { style: 'margin-bottom:1rem' }, retry), form].flat();
}
const shown = (n) => (n == null || n === '' ? '' : String(Math.round(n * 10) / 10));

/* ---------- Build an order: pieces shared by Subway and the other restaurants ---------- */

// One ingredient: tap to add it, then choose how much.
function partRow({ key, name }, n, detail, set, counts) {
  const levels = counts ? PIECES : LEVELS;
  const step = (by) => set(levels[Math.min(levels.length - 1, Math.max(0, levels.indexOf(n) + by))]);
  return h('li', { class: n ? 'on' : null },
    h('button', { type: 'button', class: 'part', 'data-key': key, 'aria-pressed': String(n > 0), onclick: () => set(n ? 0 : 1) },
      h('span', { class: 'name' }, name), h('span', { class: 'detail' }, detail)),
    n > 0 && h('div', { class: 'stepper' },
      h('button', { type: 'button', 'aria-label': `Less ${name}`, onclick: () => step(-1) }, '−'),
      h('span', {}, counts ? countOf(n) : howMuch(n)),
      h('button', { type: 'button', 'aria-label': `More ${name}`, disabled: n === levels.at(-1), onclick: () => step(1) }, '+')));
}
// One of a kind, like the bread: tapping it replaces the one before.
const pickRow = ({ key, name }, on, detail, choose) => h('li', { class: on ? 'on' : null },
  h('button', { type: 'button', class: 'part one', 'data-key': key, 'aria-pressed': String(on), onclick: choose },
    h('span', { class: 'name' }, name), h('span', { class: 'detail' }, detail)));

function groupBox(opened, group, label, chosen, rows) {
  const box = h('details', { open: opened.has(group) },
    h('summary', { onclick: (event) => {
      event.preventDefault();
      const at = box.getBoundingClientRect().top;
      for (const other of box.parentElement.children) other.open = other === box && !box.open; // one section open at a time
      opened.clear();
      if (box.open) opened.add(group);
      window.scrollBy(0, box.getBoundingClientRect().top - at); // the heading stays under the finger when a section above it closes
    } }, h('span', {}, h('b', {}, label), h('span', { class: 'detail' }, chosen))), h('ul', {}, rows));
  return box;
}

// The buttons and the running total, and saving to a day, to a meal, or over the old order.
function orderForm({ start, where, itemAt, editing, old, made: one, anything, nothing = 'Choose at least one thing to put on it.', idea: suggested }, choices, groups, sum) {
  const times = suggested ? 1 : old?.times ?? 1; // two of the same order: the ingredients are for one
  const made = () => withAmount(one(), times);
  const save = guard(async (event) => {
    event.preventDefault();
    clearErrors(form);
    if (!anything()) return toast(nothing);
    if (start === 'item' || where === 'meal') {
      draft ??= newDraft();
      if (start === 'item') draft.items[itemAt] = mealItem(made());
      else draft.items.push(mealItem(made()));
      dirty = false;
      location.hash = '#meal';
      return;
    }
    const now = Date.now();
    const entry = { id: editing?.id ?? crypto.randomUUID(), date: editing?.date ?? where, ...made(), ...(editing ? editing.section && { section: editing.section } : await sectionFor(where)), price: editing?.price ?? null, createdAt: editing?.createdAt ?? now, updatedAt: now };
    await db.putEntry(entry);
    dirty = false;
    if (!editing) justAdded = entry.id;
    navigator.storage?.persist?.().catch(() => {});
    toast(editing ? 'Changes saved' : addedText(entry.name, entry));
    location.hash = entry.date === dayKey() ? '#today' : `#day/${entry.date}`;
  }, 'Not saved. Your phone may be out of storage. Free some space and try again.');

  const forMeal = start === 'item' || where === 'meal';
  const form = h('form', { novalidate: true, onsubmit: save },
    times !== 1 && h('p', { class: 'note', style: 'margin:0' }, `The ingredients and the total here are for one. You had ${times}, so it is counted ${times} times.`),
    choices, groups,
    suggested && keepIdea(() => { const item = made(); return { name: item.name, kind: 'takeaway', items: anything() ? [mealItem(item)] : [] }; }),
    !forMeal && !old && !suggested && h('button', { class: 'btn', type: 'button', onclick: () => {
      if (!anything()) return toast(nothing);
      const item = made();
      startMeal({ name: item.name, items: [mealItem(item)] });
    } }, 'Save as a meal'),
    h('div', { class: 'dock' }, sum,
      h('button', { class: 'btn main', type: 'submit' }, suggested ? 'Add to today' : old ? 'Save changes' : forMeal ? 'Add to meal' : where === dayKey() ? 'Add food' : `Add to ${dayName(where)}`)));
  return form;
}

/* ---------- Build a Subway order ---------- */

// Four ways in: new/<where>, <menu food id>/<where>, edit/<logged food id>, item/<place in the meal being made>.
async function buildScreen(start, target) {
  const list = await loadFoods();
  const { all, byId, byKey } = list;
  const editing = start === 'edit' ? await db.getEntry(target) : null;
  const itemAt = start === 'item' ? Number(target) : -1;
  const suggested = start === 'idea' ? idea : null; // opened from Suggest a meal, with its changes already made
  const old = editing ?? suggested ?? draft?.items[itemAt];
  const where = start === 'edit' || start === 'item' ? null : whereTo(target);
  const [shopId, item, itemSize] = start.split('~'); // chipotle, or chipotle~2 for the third item on its menu, or dominos~2~mediumstuffed
  if (isShop(old?.build?.shop ?? shopId)) return shopScreen(old?.build?.shop ?? shopId, { start, where, itemAt, editing, old, item, itemSize, idea: suggested });

  let build;
  if (old?.build) {
    build = structuredClone(old.build);
    if ([build.menu, ...Object.keys(build.parts)].some((k) => k && !byKey.has(k))) {
      return goneScreen('Subway');
    }
  } else {
    const menu = sizeOfMenu(byId.get(start)) ? byId.get(start) : null;
    if (menu) build = { size: sizeOfMenu(menu) === 'six' && /foot/i.test(look.text) ? 'foot' : sizeOfMenu(menu), menu: menu.key, parts: recipeParts(menu, byId) };
    else build = { size: 'six', menu: null, parts: { [ITALIAN]: 1 } };
  }
  const menu = build.menu && byKey.get(build.menu);
  const fixed = menu && !menu.recipe.length; // recipe not published: extras only
  const usual = menu ? recipeParts(menu, byId) : {};
  const baseSize = menu && sizeOfMenu(menu);

  let setAside = {}; // bread and veggies to bring back if they return from a wrap or salad
  const breadOf = () => Object.keys(build.parts).find((k) => byKey.get(k).group === 'Bread');
  function setSize(size) {
    if (size === 'foot' && byKey.get(breadOf())?.kind === 0 && breadOf() !== WRAP_BREAD) return toast('Subway gives no footlong numbers for that bread. Choose another bread first.');
    if (!menu) {
      const next = { ...setAside, ...build.parts };
      const keep = setAside;
      setAside = {};
      const drop = (group) => { for (const k of Object.keys(next)) if (byKey.get(k).group === group && k !== WRAP_BREAD) { setAside[k] = next[k]; delete next[k]; } };
      const isSub = size === 'six' || size === 'foot';
      if (!isSub) drop('Bread');
      if (size === 'salad') drop('Vegetable topping');
      delete next[SALAD_BASE];
      delete next[WRAP_BREAD];
      if (size === 'wrap') next[WRAP_BREAD] = 1;
      if (size === 'salad') next[SALAD_BASE] = 1;
      if (isSub && !Object.keys(next).some((k) => byKey.get(k).group === 'Bread')) next[ITALIAN] = 1;
      if (size === 'foot') for (const k of Object.keys(next)) if (byKey.get(k).group === 'Bread' && byKey.get(k).kind === 0) { setAside = keep; return toast('Subway gives no footlong numbers for that bread. Tap 6 inch, then choose another bread.'); }
      build.parts = next;
    }
    build.size = size;
    change();
  }

  const openGroups = new Set();
  const sizes = h('div', { class: 'pick', role: 'group', 'aria-label': 'Size' });
  const groups = h('div', { class: 'groups' });
  const sum = h('div', { class: 'sum', 'aria-live': 'polite' });

  function row(food) {
    const n = build.parts[food.key] ?? 0;
    const set = (value) => { if (value) build.parts[food.key] = value; else delete build.parts[food.key]; change(food.key); };
    const { calories } = totalOfBuild({ size: build.size, menu: null, parts: { [food.key]: n || 1 } }, list);
    return partRow(food, n, `${whole(calories)} calories${food.limited ? ', not at every restaurant' : ''}`, set);
  }
  const breadRow = (food) => pickRow(food, breadOf() === food.key, `${whole(food.calories * (build.size === 'foot' ? 2 : 1))} calories${food.limited ? ', not at every restaurant' : ''}`,
    () => { delete build.parts[breadOf()]; build.parts = { [food.key]: 1, ...build.parts }; change(food.key); });

  function show(focusKey) {
    const choices = menu ? (baseSize === 'six' ? SIZES.slice(0, 2) : SIZES.filter(([k]) => k === baseSize)) : SIZES;
    sizes.hidden = choices.length < 2;
    sizes.replaceChildren(...choices.map(([k, label]) => h('button', { type: 'button', 'aria-pressed': String(build.size === k), onclick: () => setSize(k) }, label)));

    const withBread = !fixed && (build.size === 'six' || build.size === 'foot');
    groups.replaceChildren(...PART_GROUPS
      .filter(([g]) => (g !== 'Bread' || withBread) && (g !== 'Vegetable topping' || build.size !== 'salad'))
      .map(([group, label]) => {
        const chosen = Object.entries(build.parts).filter(([k, n]) => n && byKey.get(k).group === group)
          .map(([k, n]) => (n === 1 ? byKey.get(k).name : `${howMuch(n).toLowerCase()} ${byKey.get(k).name}`));
        return groupBox(openGroups, group, label, chosen.join('; ') || (fixed ? 'No extras' : 'None'), partsIn(all, group, build.size).map(group === 'Bread' ? breadRow : row));
      }));
    const t = totalOfBuild(build, list);
    sum.replaceChildren(h('b', {}, `${whole(t.calories)} calories`), h('span', {}, macroLine(t)));
    if (focusKey) groups.querySelector(`[data-key="${CSS.escape(focusKey)}"]`)?.focus({ preventScroll: true });
  }
  function change(focusKey) { dirty = true; show(focusKey); }

  const made = () => ({ ...describeBuild(build, list), build: structuredClone(build) });
  const anything = () => menu || Object.keys(build.parts).some((k) => byKey.get(k).group !== 'Bread' && k !== SALAD_BASE) || build.size === 'salad';
  const form = orderForm({ start, where, itemAt, editing, old, made, anything, idea: suggested }, sizes, groups, sum);
  show();

  const standard = Object.keys(usual).filter((k) => k !== SALAD_BASE && k !== WRAP_BREAD).map((k) => byKey.get(k).name).join(', ');
  return [
    h('div', { class: 'head' }, h('h1', { tabindex: -1 }, menu ? menu.name : 'Build Your Subway'), menu && h('p', { class: 'soft' }, `Subway ${menu.group.toLowerCase()}`)),
    suggestedNote(suggested),
    fixed && h('p', { class: 'note' }, 'Subway doesn’t publish what goes into this one, so you can add extras but not take things off. ', !old && h('a', { href: `#build/new/${where}` }, 'Build your own instead')),
    form,
    h('div', { class: 'note published' },
      menu && !fixed && h('p', {}, `Subway’s number for this is ${whole(menu.calories)} calories${baseSize === 'six' ? ' for a 6 inch' : ''}. Your changes are added to it or taken off. It starts with: ${standard}. Subway doesn’t publish its recipes, but these ingredients add up to its number, give or take a few calories.`),
      !menu && h('p', {}, 'This adds up Subway’s published number for each ingredient. It can be a few calories off a menu sub, because Subway rounds its numbers.'),
      build.size === 'salad' && h('p', {}, 'The salad already includes Subway’s vegetables.'),
      h('p', {}, `Source: ${byKey.get(ITALIAN).source}`)),
  ];
}

const suggestedNote = (i) => i?.says.length > 0 && h('p', { class: 'note' }, `Suggested with ${i.says.join(' and ')}. Change what you like.`);
const goneScreen = (name) => [h('div', { class: 'head' }, h('h1', { tabindex: -1 }, 'Can’t change this one')), h('p', { class: 'empty' }, `${name} has since changed its list, so an ingredient in this order is gone. What you logged is still saved as it was.`)];

const removedScreen = () => [h('div', { class: 'head' }, h('h1', { tabindex: -1 }, 'Can’t change this one')), h('p', { class: 'empty' }, 'This restaurant isn’t in the app any more, so its ingredients can’t be changed. What you logged is still saved as it was, and you can still change the amount.')];

/* ---------- Build an order from another restaurant ---------- */

async function shopScreen(id, from) {
  const shop = (await loadShops()).find((s) => s.id === id);
  const { old } = from;
  if (!shop) return old ? removedScreen() : restaurantsScreen(from.where); // Pita Pit and barBURRITO, which the owner had taken out
  const picked = shop.menu[from.item];
  const pickedSize = picked && (shop.sizes.some(([k]) => k === from.itemSize) ? from.itemSize : picked.size);
  const order = old?.build ? structuredClone(old.build)
    : picked ? { shop: id, size: pickedSize, parts: usualParts(picked, pickedSize, shop), menu: picked.name }
      : { shop: id, size: shop.first ?? shop.sizes[0][0], parts: Object.fromEntries((shop.usual ?? []).map((k) => [k, 1])) };
  if (!shop.sizes.some(([k]) => k === order.size) || Object.keys(order.parts).some((k) => !shop.byKey.get(k)?.sizes[order.size]) || (order.menu && !startOf(order, shop))) return goneScreen(shop.name);
  const start = order.menu && startOf(order, shop);

  const partsOf = (group) => shop.parts.filter((p) => p.group === group && p.sizes[order.size]);
  const pickOne = new Map(shop.groups); // group: true if exactly one is chosen, like the tortilla; 'most' for one or none, like the sauce; 'fixed' if it comes with the size, like the crust
  const must = (group) => pickOne.get(group) && pickOne.get(group) !== 'most';
  const sizeNow = () => shop.sizes.find(([k]) => k === order.size);
  // Pizzas: the number of slices eaten. Kept when the size changes, as far as it can be.
  function setEaten(before) {
    const [, , , , , all = 1, , usual] = sizeNow();
    if (all === 1) delete order.eaten;
    else order.eaten = !order.eaten || (before && order.eaten === before[7]) ? usual : before && order.eaten === before[5] ? all : Math.min(order.eaten, all);
  }
  const chosenIn = (group) => partsOf(group).filter((p) => order.parts[p.key]);
  const fillIn = () => { for (const [group] of shop.groups) if (must(group) && partsOf(group).length && !chosenIn(group).length) order.parts[partsOf(group)[0].key] = 1; };
  // What this size gives no number for, brought back in a size that does. An order from a menu item starts with that item's own, and keeps the list
  // when saved, so an ingredient taken off on purpose stays off. One saved before the list was kept is taken to have them all.
  let setAside = !start ? {} : old?.build?.aside ? Object.fromEntries(Object.entries(old.build.aside).filter(([k]) => shop.byKey.has(k)))
    : Object.fromEntries(Object.entries(start.parts).filter(([k]) => !shop.byKey.get(k).sizes[order.size]));
  function setSize(size) {
    const before = sizeNow();
    order.size = size;
    setEaten(before);
    // A sauce or cheese picked since wins over the one set aside. A tortilla may only have been filled in, so there the one set aside comes back.
    const optional = (key) => pickOne.get(shop.byKey.get(key).group) === 'most';
    const now = Object.entries(order.parts);
    const all = [...now.filter(([k]) => optional(k)), ...Object.entries(setAside), ...now.filter(([k]) => !optional(k))];
    setAside = {};
    order.parts = {};
    for (const [key, n] of all) {
      const part = shop.byKey.get(key);
      const taken = pickOne.get(part.group) && chosenIn(part.group).length > 0;
      if (part.sizes[size] && !taken) order.parts[key] = n;
      else if (!part.sizes[size] || !optional(key)) setAside[key] = n;
    }
    fillIn();
    if (shop.dishes) openDish();
    const lost = Object.keys(setAside).map((k) => shop.byKey.get(k)).filter((p) => !(shop.dishes && p.group === shop.main) && !must(p.group) && (shop.dishes || partsOf(p.group).length) && !(pickOne.get(p.group) && sizeNow()[5] === 1) && !(pickOne.get(p.group) && chosenIn(p.group).length)
      && !(start?.numbers[size] && start.parts[p.key])).map((p) => p.name); // still counted in the restaurant's own number
    if (lost.length) toast(shop.dishes ? `Not offered with this, so taken off: ${lost.join(', ')}.` : `${shop.name} gives no numbers for this size of: ${lost.join(', ')}. Taken off.`);
    change();
  }

  const opened = new Set();
  const openDish = () => { opened.clear(); if (!chosenIn(shop.main).length) opened.add(partsOf(shop.main).length ? shop.main : partsOf(shop.groups[1][0])[0].group); }; // straight to the dishes
  if (shop.main && shop.dishes) openDish();
  const sizes = h('div', { class: 'pick', role: 'group', 'aria-label': 'What you’re having' });
  const groups = h('div', { class: 'groups' });
  const amount = h('div', { class: 'slices' });
  const sum = h('div', { class: 'sum', 'aria-live': 'polite' });
  const choice = (label, on, choose) => h('button', { type: 'button', 'aria-pressed': String(on), onclick: choose }, label);
  function row(part) {
    const n = order.parts[part.key] ?? 0;
    const detail = `${whole(helping(part, order.size, !start?.numbers[order.size] && !Object.keys(order.parts).some((k) => shop.byKey.get(k).group === shop.main)).calories * (n || 1))} calories${order.eaten ? (sizeNow()[6] ? ' a slice' : ` for 1/${sizeNow()[5]} of the pizza`) : ''}${looksWrong(part, order.size) ? '. This number looks wrong' : ''}`;
    if (pickOne.get(part.group)) return pickRow(part, n > 0, detail, () => { for (const p of chosenIn(part.group)) delete order.parts[p.key]; if (!n || must(part.group)) order.parts[part.key] = 1; change(part.key); });
    return partRow(part, n, detail, (value) => { if (value) order.parts[part.key] = value; else delete order.parts[part.key]; change(part.key); }, shop.counts);
  }
  function show(focusKey) {
    const [, , , big, crust, all, sliced] = sizeNow();
    if (big) { // pizzas: the size first, then the crusts it comes in
      const crusts = shop.sizes.filter((s) => s[3] === big);
      sizes.replaceChildren(
        h('div', { class: 'pick', role: 'group', 'aria-label': 'Size' }, [...new Set(shop.sizes.map((s) => s[3]))].map((name) => choice(name, name === big, () => {
          const same = shop.sizes.filter((s) => s[3] === name);
          if (name !== big) setSize((same.find((s) => s[4] === crust) ?? same[0])[0]);
        }))),
        ...(crusts.length > 1 ? [h('div', { class: 'pick', role: 'group', 'aria-label': 'Crust' }, crusts.map((s) => choice(s[4], s[0] === order.size, () => setSize(s[0]))))] : []));
    } else if (shop.sizes.length > 1) sizes.replaceChildren(...shop.sizes.map(([k, label]) => choice(label, order.size === k, () => setSize(k))));
    amount.hidden = !order.eaten;
    const eat = (by) => { order.eaten += by; change(); amount.querySelector(`[data-by="${by}"]`).focus({ preventScroll: true }); };
    if (order.eaten) {
      amount.replaceChildren(h('span', {}, h('b', {}, 'How much you ate'), h('span', { class: 'detail', 'aria-live': 'polite' }, eatenText(sizeNow(), order.eaten))),
        h('div', { class: 'stepper' },
          h('button', { type: 'button', 'data-by': -1, 'aria-label': sliced ? 'One slice less' : 'Less', disabled: order.eaten === 1, onclick: () => eat(-1) }, '−'),
          h('button', { type: 'button', 'data-by': 1, 'aria-label': sliced ? 'One slice more' : 'More', disabled: order.eaten === all, onclick: () => eat(1) }, '+')));
    }
    const own = start?.numbers[order.size];
    const noNumber = start ? [...start.also, ...Object.keys(start.parts).map((k) => shop.byKey.get(k)).filter((p) => !p.sizes[order.size] && shop.parts.some((q) => q.group === p.group && q.sizes[order.size])).map((p) => p.name)] : [];
    const lines = [
      own && `This is ${owner(shop.name)} own number for the finished item. Your changes are added to it or taken off.`,
      start && !own && `${shop.name} gives no number for the finished item in this size, so its ingredients are added up.`,
      noNumber.length > 0 && `Also in it: ${noNumber.map(small).join(', ')}. ${own ? 'Already counted, but it can’t be changed here' : 'Not counted'}, because ${shop.name} gives no number for it.`,
      !own && shop.many && order.eaten && shop.parts.filter((p) => p.group === shop.main && order.parts[p.key]).length > 1 && shop.many,
    ].filter(Boolean);
    rough.hidden = !lines.length;
    rough.replaceChildren(...lines.map((line) => h('p', {}, line)));
    groups.replaceChildren(...shop.groups.filter(([group, one]) => one !== 'fixed' && partsOf(group).length).map(([group]) => groupBox(opened, group, group,
      chosenIn(group).map((p) => howManyOf(p.name, order.parts[p.key], shop)).join('; ') || 'None', partsOf(group).map(row))));
    const t = totalOfOrder(order, shop);
    sum.replaceChildren(h('b', {}, `${whole(t.calories)} calories`), h('span', {}, macroLine(t)));
    if (focusKey) groups.querySelector(`[data-key="${CSS.escape(focusKey)}"]`)?.focus({ preventScroll: true });
  }
  function change(focusKey) { dirty = true; show(focusKey); }

  const rough = h('div', { class: 'soft rough' });
  sizes.hidden = shop.sizes.length === 1;
  if (sizeNow()[3]) sizes.className = 'picks';
  setEaten();
  fillIn();
  const form = orderForm({
    ...from,
    made: () => ({ ...describeOrder(order, shop), build: structuredClone({ ...order, ...(start && { aside: setAside }) }) }),
    ...(shop.dishes && { nothing: 'Choose at least one thing first.' }),
    anything: () => Object.keys(order.parts).some((k) => !must(shop.byKey.get(k).group)),
  }, shop.sizes[0][3] ? h('div', {}, sizes, amount) : sizes, h('div', {}, groups, rough), sum);
  show();
  return [
    h('div', { class: 'head' }, h('h1', { tabindex: -1 }, start ? start.name : shop.title ?? `Build Your ${shop.name}`), start && h('p', { class: 'soft' }, shop.name)),
    suggestedNote(from.idea),
    form,
    h('div', { class: 'note published' },
      !start && h('p', {}, `This adds up ${owner(shop.name)} published number for each ${shop.dishes ? 'thing you choose' : 'ingredient'}.`),
      shop.parts.some((p) => Object.keys(p.sizes).some((k) => looksWrong(p, k))) && h('p', {}, `“This number looks wrong” means ${owner(shop.name)} own numbers for that ${shop.dishes ? 'item' : 'ingredient'} don’t add up. They are shown exactly as published, so treat them with care.`),
      ...shop.notes.map((note) => h('p', {}, note)),
      h('p', {}, `Source: ${shop.source}`)),
  ];
}

/* ---------- Suggest a meal ---------- */

const KINDS = [['takeaway', 'Takeaway'], ['home', 'Home-made'], ['either', 'Either']];
const WISHES = [['quick', 'Quick', 'Under 15 minutes. Times are rough.'], ['easy', 'Easy', 'Five ingredients or fewer, not counting oil and seasoning'],
  ['whole', 'Whole foods', 'Home-made from mostly unprocessed foods']];
const FOCUSES = [['day', 'Fits my day', 'Protein, carbs and fat follow what you have left today.'],
  ['protein', 'High protein', 'At least 30% of the calories come from protein.'], ['carbs', 'High carb', 'At least 55% of the calories come from carbs.'],
  ['lowcarb', 'Low carb', 'At most 25% of the calories come from carbs.'], ['lowfat', 'Low fat', 'At most 20% of the calories come from fat.']];
const [LEAST_CALORIES, MOST_CALORIES] = CALORIE_RANGE;
let wanted = null; // { calories, at }: calories chosen by hand, until something is logged or the time of day moves on
let page3 = 0; // which three ideas are on the screen
let idea = null; // the one that was opened
let amounts = []; // how much of each food in it

const gramsLeft = (n) => `${whole(Math.abs(n))}\u00a0g${n < 0 ? ' over' : ''}`;
// What the meal should be: only what was asked for, or protein, carbs and fat to fit the day.
const aimText = (n) => (n.marks && !n.want ? `At least ${whole(n.protein)} g protein and ${whole(n.carbs)} g carbs, at most ${whole(n.fat)} g fat` : n.want ? `${n.want.least ? 'At least' : 'At most'} ${whole(n.want.grams)} g ${n.want.k}` : MACROS.filter(([k]) => n[k] != null).map(([k, label]) => `${label} ${whole(n[k])}`).join(', '));
// What the day looks like after eating it.
const leftText = (n, marks) => {
  if (marks) {
    const more = ['protein', 'carbs'].filter((k) => Math.round(n[k]) > 0).map((k) => `${whole(n[k])} g ${k}`);
    return `${n.calories < 0 ? `Takes you ${whole(-n.calories)} calories over your goal` : `Leaves ${whole(n.calories)} calories`}, with ${more.length ? `${listed(more)} to go` : 'protein and carbs reached'} and ${n.fat < 0 ? `fat ${whole(-n.fat)} g over` : `room for ${whole(n.fat)} g fat`}`;
  }
  const rest = MACROS.filter(([k]) => n[k] != null).map(([k, label]) => `${n.calories < 0 ? label : label.toLowerCase()} ${gramsLeft(n[k])}${n.calories < 0 && n[k] >= 0 ? ' left' : ''}`).join(', ');
  return n.calories < 0 ? `Takes you ${whole(-n.calories)} calories over today. ${rest}` : [`Leaves ${whole(n.calories)} calories`, rest].filter(Boolean).join(', ');
};

async function suggestData() {
  const [{ targets }, entries, last] = await Promise.all([planOn(dayKey()), db.entriesOn(dayKey()), db.getSetting('suggest')]);
  const eaten = totalsOf(entries);
  const now = mealAt(new Date().getHours());
  const at = `${dayKey()} ${now} ${eaten.calories}`;
  const calories = wanted?.at === at ? wanted.calories : targets?.calories ? startCalories(targets, eaten, now) : null;
  const wish = { kind: 'either', focus: 'day', quick: false, easy: false, whole: false, ...last, now, at, calories };
  return { targets, entries, eaten, wish };
}
const noTargets = (title = 'Suggest a Meal', why = 'Ideas are picked to fit what you have left today') => [
  h('div', { class: 'head' }, h('h1', { tabindex: -1 }, title)),
  h('p', { class: 'note' }, `${why}, so this needs your daily targets first.`),
  h('a', { class: 'btn main', href: '#settings' }, 'Set your targets')];

async function suggestScreen() {
  const { targets, eaten, wish } = await suggestData();
  if (!targets?.calories) return noTargets();
  const body = h('div', { class: 'wishes' });
  const sum = h('div', { class: 'sum', 'aria-live': 'polite' });
  const choices = (label, list, now, choose) => h('section', {}, h('h2', {}, label), h('div', { class: 'pick', role: 'group', 'aria-label': label },
    list.map(([k, name]) => h('button', { type: 'button', 'data-key': k, 'aria-pressed': String(k === now), onclick: () => choose(k) }, name))));
  const set = guard(async (change, key) => {
    Object.assign(wish, change);
    show(key);
    const { kind, focus, quick, easy, whole: natural } = wish;
    await db.putSetting('suggest', { kind, focus, quick, easy, whole: natural });
  }, 'Your choice was not remembered. Try again.');
  const { left } = aimFor(wish.calories, 'day', targets, eaten);
  const room = Math.floor(left.calories);
  // The slider moves in fifties. "Use all" can set a number in between.
  const slider = h('input', { id: 'calories', class: 'slider', type: 'range', min: LEAST_CALORIES, max: MOST_CALORIES, step: 50, value: wish.calories, oninput: () => choose(Number(slider.value)) });
  const chosen = h('b', {});
  const all = room >= LEAST_CALORIES && room <= MOST_CALORIES && h('button', { type: 'button', class: 'x', onclick: () => choose(room) }, `Use all ${whole(room)}`);
  const note = h('p', { class: 'soft', 'aria-live': 'polite' });
  function choose(n) {
    wish.calories = n;
    wanted = { calories: n, at: wish.at };
    count();
  }
  const calories = h('section', {}, h('h2', { class: 'slidehead' }, h('label', { for: 'calories' }, 'How many calories'), chosen), slider, h('div', { class: 'leftnow' }, note, all));
  function count() {
    chosen.textContent = whole(wish.calories);
    slider.value = wish.calories;
    slider.setAttribute('aria-valuetext', `${whole(wish.calories)} calories`);
    slider.style.setProperty('--at', (wish.calories - LEAST_CALORIES) / (MOST_CALORIES - LEAST_CALORIES));
    if (all) all.hidden = wish.calories === room;
    const past = wish.calories - room;
    note.textContent = room <= 0 ? `You’ve reached your calories for today${room < 0 ? `, ${whole(-room)} over` : ''}.`
      : past > 0 ? `That’s ${whole(past)} more than the ${whole(room)} you have left today.` : `You have ${whole(room)} left today.`;
    const { share } = aimFor(wish.calories, wish.focus, targets, eaten);
    sum.replaceChildren(h('b', {}, `About ${whole(share.calories)} calories`), h('span', {}, aimText(share)));
  }
  function show(key) {
    const out = wish.kind === 'takeaway';
    const focus = choices('What matters most', FOCUSES, wish.focus, (k) => set({ focus: k }, k));
    focus.append(h('p', { class: 'soft' }, FOCUSES.find(([k]) => k === wish.focus)[2]));
    body.replaceChildren(calories, focus,
      choices('What kind', KINDS, wish.kind, (kind) => set({ kind }, kind)),
      h('section', {}, h('h2', {}, 'Home-made meals'),
        out ? h('p', { class: 'soft' }, 'Quick, Easy and Whole foods are off for takeaway.')
          : h('div', {}, WISHES.map(([k, name, what]) => h('button', { class: 'filter', type: 'button', 'data-key': k, 'aria-pressed': String(wish[k]), onclick: () => set({ [k]: !wish[k] }, k) },
            h('i', {}), h('span', {}, h('b', {}, name), h('small', {}, what))))),
        !out && wish.whole && wish.kind === 'either' && h('p', { class: 'soft' }, 'Restaurant meals never count as whole foods, so all ideas will be home-made.'),
        !out && (wish.quick || wish.easy || wish.whole) && h('p', { class: 'soft' }, 'The app can’t tell this about your Saved Meals, so they are left out unless marked as takeaway.')));
    count();
    if (key) body.querySelector(`[data-key=${key}]`)?.focus({ preventScroll: true });
  }
  show();
  return [
    h('div', { class: 'head' }, h('h1', { tabindex: -1 }, 'Suggest a Meal'), h('p', { class: 'soft' }, 'Choose the calories and what matters most. It starts on a fair share of what you have left today.')),
    body,
    h('a', { class: 'open', href: '#settings/suggest' }, 'Restaurants and foods to leave out'),
    h('div', { class: 'dock' }, sum, h('a', { class: 'btn main', href: '#ideas', onclick: () => { page3 = 0; } }, 'Show ideas')),
  ];
}

const minutesText = (i) => `About ${i.minutes} minutes`;
// What an idea is, in a line or two under its name.
const about = (i) => (i.type === 'home' ? `${minutesText(i)}: ${homeItems(i.meal, i.amounts).map((f) => `${inBrackets(f.name)} ${f.portion}`).join(', ')}`
  : i.type === 'saved' ? `Your saved meal: ${i.saved.items.map((x) => x.name).join(', ')}` : i.kind);

async function ideasScreen() {
  const { targets, entries, eaten, wish } = await suggestData();
  if (!targets?.calories) return noTargets();
  const [saved, out] = await Promise.all([db.allMeals(), db.getSetting('leaveOut')]);
  const found = await findIdeas({ wish, now: wish.now, targets, eaten, names: entries.map((e) => e.name), saved, never: out?.never, closed: out?.closed });
  if (page3 * 3 >= found.ideas.length) page3 = 0;
  const three = found.ideas.slice(page3 * 3, page3 * 3 + 3);
  const close = found.ideas.some((i) => !i.off.length);
  const over = Math.round(-found.left.calories);
  return [
    h('div', { class: 'head' }, h('h1', { tabindex: -1 }, 'Meal Ideas'),
      h('p', { class: 'soft' }, `Aiming for about ${whole(found.share.calories)} calories. ${aimText(found.share)}.`)),
    over >= 0 && h('p', { class: 'note' }, `You’ve reached your calories for today${over > 0 ? `, ${whole(over)} over` : ''}.`),
    !close && three.length > 0 && h('p', { class: 'note' }, 'Nothing fits this well. These come closest, with what is off.'),
    three.length > 0 ? h('ul', { class: 'list ideas' }, three.map((i) => h('li', {}, h('a', { href: i.build ? '#build/idea' : '#idea', onclick: () => { idea = i; amounts = i.type === 'home' ? [...i.amounts] : i.type === 'saved' ? i.saved.items.map(() => 1) : [1]; } },
      h('span', {}, h('span', { class: 'name' }, i.name),
        h('span', { class: 'detail' }, about(i)),
        i.says.length > 0 && h('span', { class: 'swap' }, `With ${i.says.join(' and ')}`),
        h('span', { class: 'macro' }, macroLine(i.numbers)),
        i.off.length > 0 && h('span', { class: 'off' }, i.off.join(', ')),
        h('span', { class: 'detail' }, leftText(i.after, targets.marks)),
        h('span', { class: 'detail' }, `Source: ${i.source.replace('the ingredients you chose', 'its ingredients').replace('your changes', 'the changes')}`)),
      h('span', { class: 'cal' }, whole(i.numbers.calories), h('small', {}, 'calories'))))))
      : h('p', { class: 'empty' }, 'No ideas match what you chose. Go back and try Either or turn something off, or check what you leave out in Settings.'),
    found.unread.length > 0 && h('p', { class: 'empty soft' }, `Left out because a number is missing: ${found.unread.join(', ')}.`),
    three.length > 0 && h('p', { class: 'empty soft' }, 'Tap one to see what’s in it and change amounts. Nothing is logged until you add it.'),
    found.ideas.length > 3 && h('div', { class: 'dock' }, h('button', { class: 'btn main', type: 'button', onclick: guard(async () => {
      const last = (page3 + 1) * 3 >= found.ideas.length;
      page3 = last ? 0 : page3 + 1;
      await refresh();
      window.scrollTo(0, 0);
      $screen.querySelector('h1').focus({ preventScroll: true });
      if (last) toast('That was all of them. Back to the first three.');
    }, 'That didn’t work. Try again.') }, 'Show me others')),
  ];
}

const onePart = (i) => Object.fromEntries(NUMBERS.map((k) => [k, i.scoop[k] / i.scoops])); // one scoop, as it was when the plan was made
// Saves a suggested meal straight to Saved Meals.
const keepIdea = (made) => {
  const button = h('button', { class: 'btn', type: 'button', onclick: guard(async () => {
    const meal = made();
    if (!meal.items.length) return toast('Choose at least one thing first.');
    if (button.disabled) return;
    button.disabled = true;
    const now = Date.now();
    try { await db.putMeal({ id: crypto.randomUUID(), price: null, ...meal, createdAt: now, updatedAt: now }); } catch (err) { button.disabled = false; throw err; }
    navigator.storage?.persist?.().catch(() => {});
    toast(`Saved ${meal.name}. It’s in Saved Meals.`);
  }, 'Not saved. Your phone may be out of storage. Free some space and try again.') }, 'Save for next time');
  return button;
};

// A home-made meal, a finished menu item or a saved meal. Restaurant orders open in their builder instead.
// when: the day of a planned meal, which opens here too.
async function ideaScreen(when) {
  const { targets, eaten } = await suggestData();
  const i = idea;
  const list = await loadFoods();
  const food = i.type === 'food' && list.byId.get(i.food);
  const rows = i.type === 'home' ? i.meal.foods.map((p, at) => ({ name: homeItems(i.meal, i.meal.foods.map((_, k) => (k === at ? p.normal : 0)))[0].name, step: p.step, text: (n) => amountText(p, n), item: (n) => homeItems(i.meal, i.meal.foods.map((_, k) => (k === at ? n : 0)))[0] })).concat(i.scoops ? [{ name: i.scoop.name, step: 0.5, text: (n) => powderItem(onePart(i), n).portion, item: (n) => powderItem(onePart(i), n) }] : [])
    : food ? [{ name: 'How many', step: 0.5, min: 0.5, text: (n) => portionText(portionsOf(food)[i.portion], n), item: (n) => ({ name: food.from === 'subway' ? `Subway ${food.name} (${food.group.toLowerCase()})` : i.name, portion: portionText(portionsOf(food)[i.portion], n), source: food.source, ...amountOf(food, portionsOf(food)[i.portion], n) }) }]
      : i.saved.items.map((item) => ({ name: item.name, step: item.build ? 1 : 0.5, max: item.build ? 1 : 10, // an order keeps its ingredients, so it can be changed later
        text: (n) => (n === 1 ? item.portion ?? '1 helping' : n ? `${grams(n)} × ${item.portion ?? '1 helping'}` : 'Left out'),
        item: (n) => (n === 1 ? item : mealItem({ ...item, portion: `${grams(n)} × ${item.portion ?? '1 helping'}`, ...Object.fromEntries(NUMBERS.map((k) => [k, Math.round(item[k] * n * 10) / 10])) })) }));
  const items = () => rows.flatMap((r, at) => (amounts[at] > 0 ? [mealItem(r.item(amounts[at]))] : []));
  const changed = () => i.type === 'saved' && amounts.some((n) => n !== 1);
  const made = () => ({ name: changed() ? `${i.name}, your way` : i.name, items: items(), ...(i.type === 'home' ? { kind: 'home' } : food ? { kind: 'takeaway' } : i.saved.kind && { kind: i.saved.kind }) });

  const ul = h('ul', { class: 'foods' });
  const sum = h('div', { class: 'sum', 'aria-live': 'polite' });
  const after = h('p', { class: 'note' });
  const keep = h('div', {});
  const plan = i.planned;
  const ahead = plan && plan.plan.date > dayKey();
  // A planned meal can only be eaten on its day. Before that, its amounts can be changed.
  const savePlanned = async () => {
    const n = i.type === 'home' && i.meal.foods.length;
    const meals = plan.plan.meals.map((m, at) => (at === plan.at ? { ...m, items: items(), ...(n && { amounts: amounts.slice(0, n), scoops: amounts[n] ?? 0 }) } : m));
    await putPlan({ ...plan.plan, meals });
    location.hash = `#dayplan/${plan.plan.date}`;
    toast('Amounts saved');
  };
  const add = h('button', { class: 'btn main', type: 'button', onclick: guard(async () => {
    if (add.disabled) return;
    add.disabled = true;
    try { if (plan) await (ahead ? savePlanned() : eatPlanned(plan.plan, plan.at, made())); else await logMeal(food ? { name: '', items: items() } : made(), dayKey()); } finally { add.disabled = false; }
  }, 'Not saved. Your phone may be out of storage. Free some space and try again.') }, !plan ? 'Add to today' : ahead ? 'Save these amounts' : 'I ate this');
  function show(focus) {
    ul.replaceChildren(...rows.map((r, at) => {
      const n = amounts[at];
      const button = (by, sign, label, stop) => h('button', { type: 'button', 'data-at': `${at}${sign}`, 'aria-label': `${label} ${r.name}`, disabled: stop, onclick: () => { amounts[at] = Math.max(r.min ?? 0, Math.round((n + by) * 10) / 10); show(`${at}${sign}`); } }, sign);
      return h('li', { class: n ? null : 'none' }, h('span', {}, h('span', { class: 'name' }, r.name), h('span', { class: 'detail' }, n ? r.text(n) : 'Left out'),
        n > 0 && h('span', { class: 'detail' }, `${whole(r.item(n).calories)} calories`)),
      h('div', { class: 'stepper' }, button(-r.step, '−', 'Less', n <= (r.min ?? 0)), button(r.step, '+', 'More', n >= (r.max ?? Infinity))));
    }));
    const { total } = mealTotals(items());
    const n = Object.fromEntries(NUMBERS.map((k) => [k, total[k] ?? 0]));
    sum.replaceChildren(h('b', {}, `${whole(n.calories)} calories`), h('span', {}, macroLine(n)));
    const left = Object.fromEntries(NUMBERS.map((k) => [k, targets?.[k] == null ? null : Math.round((targets[k] - eaten[k] - n[k]) * 10) / 10]));
    after.hidden = left.calories == null || Boolean(ahead || plan?.done);
    after.textContent = left.calories == null ? '' : `${leftText(left, targets.marks)}.`;
    add.disabled = !items().length || Boolean(plan?.done);
    keep.replaceChildren(...(i.type === 'saved' && !changed() && !plan ? [] : [keepIdea(made)]));
    if (focus) (ul.querySelector(`[data-at="${focus}"]:not(:disabled)`) ?? ul.querySelector(`[data-at^="${parseInt(focus, 10)}"]:not(:disabled)`))?.focus({ preventScroll: true });
  }
  show();
  return [
    h('div', { class: 'head' }, h('h1', { tabindex: -1 }, i.name), h('p', { class: 'soft' }, i.type === 'home' ? `Home-made. ${minutesText(i)}, a rough time.` : i.type === 'saved' && !plan ? 'Your saved meal' : i.place || i.saved?.kind === 'takeaway' ? 'Takeaway' : '')),
    plan && h('p', { class: 'soft plainweight' }, plan.done ? 'You logged this one. To change it, tap it on that day.' : `Planned for ${small(when)}.`),
    i.resized && h('p', { class: 'soft plainweight' }, 'The amounts are set to fit your day.'),
    i.type === 'home' && i.meal.tip && h('p', { class: 'plainweight' }, i.meal.tip),
    ul,
    after,
    keep,
    i.type === 'saved' && !plan && i.saved.items.some((x) => x.build) && h('button', { class: 'btn', type: 'button', style: 'margin-top:.625rem', onclick: () => { startMeal({ ...made(), day: dayKey(), back: '#idea' }); draft.start = contents(draft); } }, 'Change ingredients'),
    h('p', { class: 'empty soft' }, `Source: ${i.source}`),
    h('div', { class: 'dock' }, sum, add),
  ];
}

/* ---------- Plan my meals ---------- */

const tomorrow = () => shiftDay(dayKey(), 1);
const dayLabel = (date) => (date === tomorrow() ? 'Tomorrow' : dayName(date));
const mealsTitle = (date) => (date === dayKey() || date === tomorrow() ? `${dayLabel(date)}’s Meals` : `Meals for ${dayName(date)}`);
const sameNumbers = (a, b) => NUMBERS.every((k) => (a?.[k] ?? null) === (b?.[k] ?? null));
const onlyNumbers = (t) => Object.fromEntries(NUMBERS.map((k) => [k, t[k] ?? null]));

// A day's plan and what has been eaten from it. A planned meal counts as eaten while the food logged from it is still there.
async function mealPlan(date) {
  const [day, plan, entries, last, powder, out, saved] = await Promise.all([planOn(date), db.getPlan(date), db.entriesOn(date), db.getSetting('mealPlan'), db.getSetting('powder'), db.getSetting('leaveOut'), db.allMeals()]);
  const logged = new Set(entries.map((e) => e.id));
  return { day, targets: day.targets, plan, entries, wish: { count: 4, quick: false, ...last }, eaten: (m) => logged.has(m.eaten), with: { powder, saved, never: out?.never ?? [] }, closed: out?.closed ?? [] };
}
const putPlan = (plan) => db.putPlan({ ...plan, updatedAt: Date.now() });

// Logs one planned meal on its day, then says so in the plan.
async function eatPlanned(plan, at, meal = null) {
  const m = plan.meals[at];
  const id = crypto.randomUUID();
  await putPlan({ ...plan, meals: plan.meals.map((x, i) => (i === at ? { ...x, eaten: id } : x)) });
  const items = meal?.items ?? m.items;
  await logMeal(m.type !== 'home' && items.length === 1 ? { name: '', items } : { name: meal?.name ?? m.name, items }, plan.date, { id, fresh: true, to: location.hash.startsWith('#planned/') ? `#dayplan/${plan.date}` : location.hash || '#today' });
}
const ateButton = (plan, at, main) => {
  const button = h('button', { class: main ? 'btn main' : 'x', type: 'button', 'aria-label': `I ate this: ${plan.meals[at].name}`, onclick: guard(async () => {
    if (button.disabled) return;
    button.disabled = true;
    try { await eatPlanned(plan, at); } finally { button.disabled = false; }
  }, 'Not saved. Your phone may be out of storage. Free some space and try again.') }, 'I ate this');
  return button;
};
// White rice, dry becomes white rice (dry), so the commas between foods stay clear.
const inBrackets = (name) => small(name).replace(/, (.*)$/, ' ($1)');
const wholeLine = (n) => macroLine(Object.fromEntries(NUMBERS.map((k) => [k, n[k] == null ? null : Math.round(n[k])])));
const plannedText = (m) => `${m.minutes ? `About ${m.minutes} minutes: ` : ''}${m.items.map((i) => (m.type === 'home' ? `${inBrackets(i.name)} ${i.portion.replace(', in water or stirred in', '')}` : i.name)).join(', ')}`;

// On Today: the way in before anything is eaten, then what is still planned.
// A day still to come: its meals can be looked at, but not eaten yet.
function plannedAhead(plan, entries, date) {
  if (!plan) return entries.length ? [] : [h('a', { class: 'open', href: `#dayplan/${date}` }, 'Plan my meals')];
  return [h('h2', { class: 'month' }, 'Planned'),
    h('ul', { class: 'list meals' }, plan.meals.map((m, at) => h('li', {}, h('a', { href: `#planned/${date}/${at}` }, h('span', { class: 'name' }, m.name))))),
    h('a', { class: 'open', href: `#dayplan/${date}` }, 'Meal plan for this day')];
}

function plannedToday(plan, entries, targets, next) {
  const ahead = targets?.calories > 0 && h('a', { class: 'open', href: `#dayplan/${tomorrow()}` }, next ? 'Tomorrow’s meal plan' : 'Plan tomorrow’s meals');
  if (!plan) return !targets?.calories ? [] : entries.length ? [ahead] : [h('a', { class: 'open', href: `#dayplan/${dayKey()}` }, 'Plan my meals'), next && ahead];
  const logged = new Set(entries.map((e) => e.id));
  const rest = plan.meals.map((m, at) => [m, at]).filter(([m]) => !logged.has(m.eaten));
  return [
    rest.length > 0 && h('h2', { class: 'month' }, 'Planned'),
    rest.length > 0 && h('ul', { class: 'list meals' }, rest.map(([m, at]) => h('li', {}, h('a', { href: `#planned/${plan.date}/${at}` }, h('span', { class: 'name' }, m.name)), ateButton(plan, at, true)))),
    h('a', { class: 'open', href: `#dayplan/${plan.date}` }, 'Today’s meal plan'), ahead];
}

async function dayPlanScreen(date) {
  const found = await mealPlan(date);
  const { plan, entries, wish, eaten, with: what } = found;
  const { targets } = found;
  if (!targets?.calories) return noTargets('Plan My Meals', 'A plan is made to fit your day');
  const started = entries.length > 0; // a plan is made before the day starts, not halfway through
  const make = guard(async (event) => {
    const button = event.currentTarget;
    if (button.disabled) return;
    button.disabled = true;
    try {
      const recent = (await db.allPlans()).filter((p) => p.date !== date).sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 2);
      const meals = await planDay({ ...what, ...wish, targets, before: plan?.meals, avoid: [...recent, ...(plan ? [plan] : [])].flatMap((p) => p.meals.map((m) => m.key)) });
      if (!meals) return toast('Too many meals are left out to fill this day. Try fewer meals, turn off Keep it quick, or check your Never suggest list.');
      await putPlan({ date, ...wish, targets: onlyNumbers(targets), meals });
      navigator.storage?.persist?.().catch(() => {});
      await refresh();
      window.scrollTo(0, 0);
      if (plan) toast('Here’s a new plan', { label: 'Undo', run: guard(async () => { await putPlan(plan); refresh(); }, 'Could not bring it back.') });
    } finally { button.disabled = false; }
  }, 'No plan was made. Try again.');
  const pick = h('div', { class: 'pick', role: 'group', 'aria-label': 'How many meals' }, COUNTS.map((n) => h('button', { type: 'button', 'aria-pressed': String(n === wish.count), onclick: (e) => {
    [...pick.children].forEach((b) => b.setAttribute('aria-pressed', String(b === e.currentTarget)));
    remember({ count: n });
  } }, String(n))));
  const remember = guard(async (change) => { Object.assign(wish, change); await db.putSetting('mealPlan', { count: wish.count, quick: wish.quick }); }, 'Your choice was not remembered. Try again.');
  const quick = h('button', { class: 'filter', type: 'button', 'aria-pressed': String(wish.quick), onclick: () => { quick.setAttribute('aria-pressed', String(!wish.quick)); remember({ quick: !wish.quick }); } },
    h('i', {}), h('span', {}, h('b', {}, 'Keep it quick'), h('small', {}, 'Only meals under 15 minutes. Times are rough.')));
  const near = (by) => shiftDay(date, by);
  const days = h('div', { class: 'btns pair' }, near(-1) >= dayKey() && h('a', { class: 'btn', href: `#dayplan/${near(-1)}` }, dayLabel(near(-1))), near(1) <= lastDay() && h('a', { class: 'btn', href: `#dayplan/${near(1)}` }, dayLabel(near(1))));

  const aim = h('p', { class: 'soft' }, `A full day to fit ${whole(targets.calories)} calories. ${aimText(targets)}.`);
  if (!plan) {
    return [
      h('div', { class: 'head' }, h('h1', { tabindex: -1 }, mealsTitle(date)), aim),
      started ? h('p', { class: 'note' }, 'You’ve already logged food for this day. A plan covers a whole day, so make one before you start eating. You can plan tomorrow now.')
        : h('div', { class: 'wishes' }, h('section', {}, h('h2', {}, 'How many meals'), pick, h('p', { class: 'soft' }, 'With 5 or 6, one or two are smaller.')), h('section', {}, quick)),
      !started && h('div', { style: 'margin-top:1.25rem;border-top:1px solid var(--line)' }, h('a', { class: 'open', href: '#powder' }, 'Your protein powder'), h('a', { class: 'open', href: '#settings/suggest' }, 'Foods to leave out')),
      days,
      started ? date === dayKey() && h('div', { class: 'dock' }, h('a', { class: 'btn main', href: '#suggest' }, 'Suggest one meal')) : h('div', { class: 'dock' }, h('button', { class: 'btn main', type: 'button', onclick: make }, 'Make my plan')),
    ];
  }

  const total = totalOf(plan.meals);
  const avoided = await Promise.all(plan.meals.map((m) => isAvoided(m, what.never)));
  const change = guard(async (meals, said) => { await putPlan({ ...plan, meals }); await refresh(); if (said) toast(said); }, 'Not saved. Try again.');
  const top = h('div', { class: 'left', 'aria-live': 'polite' });
  const notes = h('div', { style: 'margin-top:.75rem' });
  const again = h('button', { class: 'btn', type: 'button', onclick: make }, 'New plan');
  const fit = h('button', { class: 'btn main', type: 'button', onclick: guard(async () => {
    await putPlan({ ...plan, targets: onlyNumbers(targets), meals: await refit({ ...what, targets, meals: plan.meals }) });
    await refresh(); window.scrollTo(0, 0); toast('Portions changed to fit');
  }, 'Not changed. Try again.') }, 'Refit portions');
  const dock = h('div', { class: 'dock' });
  const gap = Math.round(total.calories - targets.calories);
  const short = targets.protein == null ? 0 : Math.round(targets.protein - total.protein);
  const old = !sameNumbers(plan.targets, targets);
  again.classList.toggle('main', !old);
  dock.replaceChildren(again, ...(old ? [fit] : []));
  const off = [Math.abs(gap) > targets.calories * 0.05 && `${whole(Math.abs(gap))} calories ${gap < 0 ? 'under' : 'over'}`, ...(targets.marks ? judge(total, targets).misses.filter((m) => m.k !== 'calories').map(missText) : [short > targets.protein * 0.05 && `${short} g short on protein`])].filter(Boolean);
  top.replaceChildren(
      h('div', { class: 'leftrow' }, h('div', {}, h('p', { class: 'big' }, whole(total.calories)), h('p', { class: 'bigword' }, 'calories planned')), h('p', { class: 'soft' }, `Target ${whole(targets.calories)}`)),
      h('div', { class: 'macros' }, MACROS.map(([k, label]) => h('div', {}, label, h('div', {}, h('b', {}, whole(total[k])), h('span', {}, targets[k] ? ` / ${whole(targets[k])} g` : ' g'))))));
  notes.replaceChildren(...[
    old && h('div', { class: 'note' }, h('p', {}, `Your targets for this day have changed since you made this plan. It is now ${whole(Math.abs(gap))} calories ${gap < 0 ? 'under' : 'over'}.`)),
    !old && off.length > 0 && h('p', { class: 'note' }, `This is the closest these meals get: ${off.join(' and ')}.${gap < 0 && plan.meals.length < 6 && !started ? ' More meals in the day would fit better.' : ''}`),
  ].filter(Boolean));
  return [
    h('div', { class: 'head' }, h('h1', { tabindex: -1 }, mealsTitle(date)), top),
    notes,
    h('ul', { class: 'list items planned' }, plan.meals.map((m, at) => { const n = totalOf([m]); const done = eaten(m); return h('li', { class: done ? 'done' : null },
      h('a', { href: `#planned/${date}/${at}` }, h('span', {}, h('span', { class: 'name' }, m.name), h('div', { class: 'detail' }, plannedText(m)), h('div', { class: 'macro' }, wholeLine(n))), h('span', { class: 'cal' }, whole(n.calories), h('small', {}, 'calories'))),
      avoided[at] && !done && h('p', { class: 'off' }, 'This has something from your Never suggest list.'),
      h('div', { class: 'links' }, done ? h('span', { class: 'eatenmark' }, 'Eaten') : [
        date === dayKey() && ateButton(plan, at),
        h('a', { class: 'x', href: `#swap/${date}/${at}`, 'aria-label': `Swap ${m.name}` }, 'Swap'),
        !started && h('button', { class: 'x', type: 'button', 'aria-pressed': String(Boolean(m.keep)), 'aria-label': `Keep ${m.name}`, onclick: () => change(plan.meals.map((x, i) => (i === at ? { ...x, keep: !m.keep } : x))) }, m.keep ? 'Kept' : 'Keep')])); })),
    h('p', { class: 'empty soft' }, `Tap a meal for its amounts. Nothing counts as eaten until you tap “I ate this”.${started ? '' : ' “Keep” holds a meal when you ask for a new plan.'}`),
    !started && h('details', { class: 'fold' }, h('summary', { class: 'open' }, 'Change how many meals'), h('div', { class: 'wishes' }, h('section', {}, pick, h('p', { class: 'soft' }, 'Then tap New plan.')), h('section', {}, quick))),
    h('button', { class: 'x', type: 'button', style: 'margin:.75rem 0', onclick: guard(async () => {
      await db.deletePlan(date); await refresh();
      toast('Plan removed. Your food log is the same.', { label: 'Undo', run: guard(async () => { await putPlan(plan); refresh(); }, 'Could not bring it back.') });
    }, 'Not removed. Try again.') }, 'Remove this plan'),
    days,
    !started && dock,
  ];
}

// Other meals for one place in the plan: home-made ones at a size that fits, or something from a restaurant.
let swapping = { at: '', kind: 'home', from: 0 };
async function swapScreen(date, at) {
  const { targets, plan, entries, eaten, with: what, closed } = await mealPlan(date);
  const now = plan?.meals[at];
  if (!now || eaten(now) || !targets?.calories) return dayPlanScreen(date);
  const here = `${date}/${at}`;
  if (swapping.at !== here) swapping = { at: here, kind: 'home', from: 0 };
  const share = shareOf(targets, plan.meals.length, at);
  const place = shapeOf(plan.meals.length)[at];
  const taken = new Set(plan.meals.map((m) => m.key));
  const others = swapping.kind === 'home' ? await othersFor({ ...what, targets, meals: plan.meals, at, quick: plan.quick })
    : (await findIdeas({ wish: { meal: place === 'small' ? 'snack' : place === 'first' ? 'breakfast' : 'dinner', kind: 'takeaway' }, targets, eaten: totalsOf([]), saved: what.saved, never: what.never, closed, aim: share })).ideas.filter((i) => !taken.has(i.key));
  const choose = guard(async (o) => {
    const meal = o.items ? (({ numbers, cost, ...m }) => m)(o) : await plannedFrom(o);
    let meals = plan.meals.map((m, i) => (i === at ? meal : m));
    if (!entries.length) meals = await refit({ ...what, targets, meals });
    await putPlan({ ...plan, meals });
    location.hash = `#dayplan/${date}`;
    toast(entries.length ? `Swapped in ${meal.name}` : `Swapped in ${meal.name}. The other portions were changed to fit.`, { label: 'Undo', run: guard(async () => { await putPlan(plan); refresh(); }, 'Could not bring it back.') });
  }, 'Not swapped. Try again.');
  const list = others.slice(swapping.from, swapping.from + 5);
  return [
    h('div', { class: 'head' }, h('h1', { tabindex: -1 }, 'Swap a Meal'), h('p', { class: 'soft' }, `In place of ${now.name}. Aiming for about ${whole(share.calories)} calories.`)),
    h('div', { class: 'pick', role: 'group', 'aria-label': 'What kind' }, [['home', 'Home-made'], ['takeaway', 'From a restaurant']].map(([k, name]) => h('button', { type: 'button', 'aria-pressed': String(k === swapping.kind), onclick: () => { swapping = { at: here, kind: k, from: 0 }; refresh(); } }, name))),
    list.length ? h('ul', { class: 'list ideas swaps' }, list.map((o) => h('li', {}, h('a', { href: `#dayplan/${date}`, onclick: (e) => { e.preventDefault(); choose(o); } },
      h('span', {}, h('span', { class: 'name' }, o.name), h('span', { class: 'detail' }, o.items ? plannedText(o) : about(o)), o.says?.length > 0 && h('span', { class: 'swap' }, `With ${o.says.join(' and ')}`), h('span', { class: 'macro' }, wholeLine(o.numbers))),
      h('span', { class: 'cal' }, whole(o.numbers.calories), h('small', {}, 'calories'))))))
      : h('p', { class: 'empty' }, 'Nothing else matches. Check your Never suggest list and restaurants in Settings.'),
    others.length > 5 && h('div', { class: 'dock' }, h('button', { class: 'btn main', type: 'button', onclick: guard(async () => { swapping.from = swapping.from + 5 >= others.length ? 0 : swapping.from + 5; await refresh(); window.scrollTo(0, 0); }, 'That didn’t work. Try again.') }, 'Show me others')),
  ];
}
// A restaurant idea or a saved takeaway, as the plan keeps it.
async function plannedFrom(i) {
  const list = await loadFoods();
  let items;
  if (i.type === 'saved') items = i.saved.items.map(mealItem);
  else if (i.type === 'food') { const f = list.byId.get(i.food); const p = portionsOf(f)[i.portion]; items = [mealItem({ name: i.name, portion: portionText(p, 1), source: f.source, ...amountOf(f, p, 1) })]; }
  else items = [mealItem({ ...(i.build.shop ? describeOrder(i.build, (await loadShops()).find((s) => s.id === i.build.shop)) : describeBuild(i.build, list)), build: i.build })];
  return { key: i.key, type: 'takeaway', name: i.name, items };
}

// Opens a planned meal on the same screen as a suggested one, where its amounts can be changed.
async function plannedScreen(date, at) {
  const { plan, eaten } = await mealPlan(date);
  const m = plan?.meals[at];
  if (!m) return dayPlanScreen(date);
  const id = `${date}/${at}/${plan.updatedAt}`;
  const meal = m.type === 'home' && (await loadHomeMeals()).find((x) => x.id === m.key && x.foods.length === m.amounts.length);
  if (idea?.planned?.id !== id) amounts = meal ? [...m.amounts, ...(m.scoops ? [m.scoops] : [])] : m.items.map(() => 1);
  const source = [...new Set(m.items.map((i) => (i.source ?? 'typed in by you').replace(/ \(food \d+\)$/, '')))].join('; ');
  idea = { name: m.name, source, planned: { id, plan, at, done: eaten(m) }, ...(meal ? { type: 'home', meal, minutes: m.minutes, ...(m.scoops && { scoop: m.items.at(-1), scoops: m.scoops }) } : { type: 'saved', saved: { items: m.items, ...(m.type === 'takeaway' && { kind: 'takeaway' }) } }) };
  return ideaScreen(dayLabel(date));
}

// The owner's own protein powder, as its label gives it for one scoop.
async function powderScreen() {
  const now = { ...POWDER, use: true, ...await db.getSetting('powder') };
  const use = h('button', { class: 'filter', type: 'button', 'aria-pressed': String(now.use), onclick: guard(async () => {
    now.use = !now.use;
    use.setAttribute('aria-pressed', String(now.use));
    await db.putSetting('powder', { ...now, updatedAt: Date.now() });
  }, 'Not saved. Try again.') }, h('i', {}), h('span', {}, h('b', {}, 'Use it in meal plans'), h('small', {}, 'At most 2 scoops a day, only for meals that are light on protein')));
  const form = h('form', { novalidate: true, onsubmit: guard(async (event) => {
    event.preventDefault();
    clearErrors(form);
    const numbers = readNumbers(form, NUMBERS);
    if (!numbers) return;
    const wrong = NUMBERS.find((k) => numbers[k] == null || numbers[k] > (k === 'calories' ? 1000 : 200));
    if (wrong) return showError(form, wrong, 'Enter the number on the label for one scoop. Use 0 for none.');
    Object.assign(now, numbers);
    await db.putSetting('powder', { ...now, updatedAt: Date.now() });
    dirty = false;
    toast('Protein powder saved. New plans use it.');
    applyUpdate();
  }, 'Not saved. Try again.') },
  h('div', { class: 'two' }, numberField('Calories', 'calories', now.calories), MACROS.map(([k, label]) => numberField(label, k, now[k], '(g)'))),
  h('button', { class: 'btn main', type: 'submit' }, 'Save'));
  return [h('div', { class: 'head' }, h('h1', { tabindex: -1 }, 'Your Protein Powder'), h('p', { class: 'soft' }, 'The numbers for one scoop, from the label on your tub.')), form, h('div', { style: 'margin-top:1.5rem' }, use),
    h('p', { class: 'empty soft' }, 'If you hide Dairy under Never suggest, it is left out, because most powders are made from milk.')];
}

/* ---------- Saved Meals ---------- */

const FIT = 'Over 50 g carbs, over 30 g protein and under 20 g fat';
let fitOnly = false;
let draft = null; // the meal being made or changed, kept while foods are picked for it
const newDraft = () => ({ kind: null, id: null, name: '', price: null, items: [], day: null, back: '#meals', start: '' });
const contents = (d) => JSON.stringify([d.name, d.items, d.kind, d.date]);
// The meal being made, unless nothing in it was changed. An untouched one is dropped, so it never nags or holds up an update.
function unfinished() {
  if (draft && !draft.id && !draft.name.trim() && !draft.items.length) draft = null;
  if (draft && contents(draft) === draft.start) draft = draft.kept ?? null; // kept: see openLogged
  return draft;
}
const mealItem = ({ name, portion, source, build, times, calories, protein, carbs, fat }) =>
  ({ name, ...(portion && { portion }), ...(source && { source }), ...(build && { build, ...(times && { times }) }), calories, protein: protein ?? null, carbs: carbs ?? null, fat: fat ?? null });
function startMeal(from) {
  const old = unfinished();
  draft = { ...newDraft(), ...from, items: [...(from.items ?? [])] };
  draft.start = from.id || from.logged ? contents(draft) : ''; // a saved meal has nothing to save until something changes
  dirty = false;
  location.hash = '#meal';
  if (old) toast('Your unfinished meal was replaced.', { label: 'Get it back', run: () => { draft = old; if (location.hash === '#meal') refresh(); else location.hash = '#meal'; } });
}
// A meal that was logged is changed in the same screen, but only for its own day: the saved meal it came from stays as it is.
// "logged" is the id of the entry. Changes that aren't saved go when the owner leaves, and a new meal being made waits in "kept".
function openLogged(entry) {
  const kept = unfinished();
  const day = dayHref(entry.date);
  draft = { ...newDraft(), logged: entry.id, was: entry.date, date: entry.date, name: entry.name, items: [...entry.items], back: day, to: day, kept };
  draft.start = contents(draft);
}
const leaveLogged = () => { if (draft?.logged) { draft = draft.kept; dirty = false; } };
// "day" is the date to log the new meal on, when it is started from Add Food.
const mealButton = (day, main) => h('button', { class: day ? 'open' : `btn${main ? ' main' : ''}`, type: 'button', onclick: () => {
  if (unfinished()) { dirty = false; location.hash = '#meal'; } else startMeal(day ? { day, back: `#add/${day}` } : {});
} }, unfinished() ? 'Finish your meal' : 'Create a meal');

// A logged meal: its foods added up, with the foods kept inside.
const asMeal = ({ name, items }) => ({
  ...mealTotals(items).total, name: name || (items.length > 1 ? `${items[0].name} + ${items.length - 1} more` : items[0].name),
  portion: items.map((i) => (i.portion ? `${i.name}, ${i.portion}` : i.name)).join(' + '),
  source: [...new Set(items.map((i) => i.source ?? 'typed in by you'))].join('; '), items,
});
async function logMeal(meal, date, { id = crypto.randomUUID(), fresh, to = date === dayKey() ? '#today' : `#day/${date}` } = {}) {
  const now = Date.now();
  const [only] = meal.items;
  const entry = { id, date, ...await sectionFor(date, fresh), price: null, createdAt: now, updatedAt: now };
  // One food and no name of its own: log it as that food, so its ingredients can still be changed later.
  if (!meal.name && meal.items.length === 1) Object.assign(entry, only);
  else Object.assign(entry, asMeal(meal));
  await db.putEntry(entry);
  navigator.storage?.persist?.().catch(() => {});
  justAdded = entry.id;
  if (location.hash === to || (to === '#today' && !location.hash)) await refresh(); else location.hash = to;
  toast(addedText(entry.name, entry), { label: 'Undo', run: guard(async () => { await db.deleteEntry(entry.id); if (!dirty) refresh(); }, 'Could not undo. Delete it from that day.') });
}

// Adds up a meal. unknown lists the numbers that at least one food in it does not have.
function mealTotals(items) {
  const keys = ['calories', 'protein', 'carbs', 'fat'];
  return {
    total: Object.fromEntries(keys.map((k) => [k, items.some((i) => i[k] != null) ? Math.round(add(items, k) * 10) / 10 : null])),
    unknown: keys.filter((k) => items.some((i) => i[k] == null)),
  };
}
const unknownText = (unknown) => `Not counted in full: some foods here have no ${unknown.join(' or ')} number.`;

// true or false, or null when a missing number means it can't be judged.
function fits(meal) {
  const { total, unknown } = mealTotals(meal.items);
  const tests = [['carbs', total.carbs > 50], ['protein', total.protein > 30], ['fat', total.fat < 20]];
  const missing = (k) => unknown.includes(k);
  if (tests.some(([k, ok]) => !missing(k) && !ok)) return false;
  return tests.some(([k]) => missing(k)) ? null : true;
}

async function mealsScreen() {
  const meals = await db.allMeals();
  const log = (meal) => guard(() => logMeal(meal, dayKey()), 'Not saved. Your phone may be out of storage. Free some space and try again.');

  const shown = fitOnly ? meals.filter((m) => fits(m) === true) : meals;
  const unsure = fitOnly ? meals.filter((m) => fits(m) === null) : [];
  return [
    h('div', { class: 'head' }, h('h1', { tabindex: -1 }, 'Saved Meals')),
    installNote(),
    meals.length > 0 && h('button', { class: 'filter', type: 'button', 'aria-pressed': String(fitOnly), onclick: () => { fitOnly = !fitOnly; refresh(); } },
      h('i', {}), h('span', {}, h('b', {}, 'Only meals that fit'), h('small', {}, FIT))),
    !meals.length && h('p', { class: 'empty soft' }, 'Save an order you have often, then log it here in one tap.'),
    fitOnly && meals.length > 0 && !shown.length && h('p', { class: 'empty soft' }, 'None of your saved meals fit all three.'),
    shown.length > 0 && h('ul', { class: 'list meals' }, shown.map((m) => {
      const { total, unknown } = mealTotals(m.items);
      return h('li', {},
        h('a', { href: '#meal', 'aria-label': `Change ${m.name}`, onclick: (e) => { e.preventDefault(); startMeal(m); } },
          h('span', { class: 'name' }, m.name),
          h('div', {}, `${whole(total.calories ?? 0)} calories`),
          h('div', { class: 'detail' }, macroLine(total)),
          unknown.length > 0 && h('div', { class: 'detail' }, unknownText(unknown))),
        h('button', { class: 'btn main', type: 'button', 'aria-label': `Log ${m.name} now`, onclick: log(m) }, 'Log'));
    })),
    unsure.length > 0 && h('p', { class: 'empty soft' }, `Can’t check ${unsure.map((m) => m.name).join(', ')}: a number is missing.`),
    h('div', { class: 'btns' }, mealButton(null, !meals.length)),
    meals.length > 0 && h('p', { class: 'empty soft' }, 'Tap a meal’s name to change or delete it.'),
  ];
}

async function mealScreen() {
  const logged = draft.logged;
  const foods = draft.open != null && await loadFoods().then((list) => [...list.all], (err) => { console.error(err); return null; });
  const scanned = draft.open != null ? (await db.allScanned()).map(scannedFood) : [];
  const saved = draft.id && await db.getMeal(draft.id);
  const done = () => { const to = draft.to ?? '#meals'; draft = draft.kept ?? null; dirty = false; location.hash = to; };
  const save = guard(async (event) => {
    event.preventDefault();
    clearErrors(form);
    if (!amountsFine()) return;
    const name = draft.name.trim();
    if (logged) {
      if (!draft.items.length) return toast('Nothing is left in this meal. Add a food, or delete the meal.');
      const day = form.elements.date.value;
      if (!isDay(day)) return showError(form, 'date', 'Choose a date.');
      const entry = await db.getEntry(logged);
      if (entry) await db.putEntry({ ...entry, date: day, ...asMeal({ name, items: draft.items }), updatedAt: Date.now() });
      draft.to = dayHref(day);
      toast(entry ? 'Changes saved' : 'This meal was deleted, so nothing was changed.');
      return done();
    }
    if (!name) return showError(form, 'name', 'Enter a name to save this meal.');
    if (!draft.items.length) return toast('Add at least one food to this meal first.');
    const now = Date.now();
    await db.putMeal({ id: draft.id ?? crypto.randomUUID(), name, price: draft.price ?? null, ...(draft.kind && { kind: draft.kind }), items: draft.items, createdAt: draft.createdAt ?? now, updatedAt: now });
    navigator.storage?.persist?.().catch(() => {});
    toast(`Saved ${name}`);
    done();
  }, 'Not saved. Your phone may be out of storage. Free some space and try again.');
  const day = draft.day ?? dayKey();
  const log = guard(async () => {
    clearErrors(form);
    if (!amountsFine()) return;
    if (!draft.items.length) return toast('Add at least one food to this meal first.');
    await logMeal({ name: draft.name.trim(), items: draft.items }, day);
    draft = null;
    dirty = false;
  }, 'Not saved. Your phone may be out of storage. Free some space and try again.');
  const saveButton = h('button', { class: `btn${draft.day ? '' : ' main'}`, type: 'submit' }, logged ? 'Save changes' : draft.day ? 'Save for next time' : 'Save meal');
  const logButton = !draft.id && !draft.to && h('button', { class: `btn${draft.day ? ' main' : ''}`, type: 'button', onclick: log }, `Add to ${day === dayKey() ? 'today' : dayName(day)}`);
  const remove = guard(async () => {
    await db.deleteMeal(saved.id);
    done();
    toast(`Deleted ${saved.name}`, { label: 'Undo', run: guard(async () => { await db.putMeal(saved); if (!dirty) refresh(); }, 'Could not bring it back.') });
  }, 'Not deleted. Try again.');
  const removeLogged = guard(async () => {
    const entry = await db.getEntry(logged);
    await db.deleteEntry(logged);
    done();
    if (entry) toastDeleted(entry);
  }, 'Not deleted. Try again.');
  // Each food with its amount. Changing one is shown right here, without drawing the screen again under the owner's finger.
  let picker = null;
  let whole1 = null; // the box for the whole meal at once
  const amountsFine = () => {
    if (picker && !picker.read()) return showError(form, 'count', 'Enter an amount above 0, like 1 or 1.5.');
    if (whole1 && !(readNumber(whole1.value) > 0)) return showError(form, 'whole', 'Enter an amount above 0, like 1 or 0.5.');
    return true;
  };
  const totals = h('div', { class: 'note', style: 'margin:0', 'aria-live': 'polite' });
  const addUp = () => { const { total, unknown } = mealTotals(draft.items); totals.replaceChildren(...[h('b', {}, `Total: ${whole(total.calories ?? 0)} calories`), h('p', {}, macroLine(total)), unknown.length > 0 && h('p', {}, unknownText(unknown))].filter(Boolean)); };
  addUp();
  const rows = draft.items.map((item, i) => {
    const lines = h('div', {});
    const cal = h('span', { class: 'cal' });
    const show = () => { const now = draft.items[i]; lines.replaceChildren(...detailLines(now).filter(Boolean), h('div', { class: 'detail' }, sourceText(now))); cal.textContent = whole(now.calories ?? 0); };
    show();
    const open = draft.open === i;
    if (open) picker = amountPicker(measuresOf(item, foods && [...scanned, ...foods]), (n, unit) => { draft.items[i] = unit.make(n); draft.whole = null; if (whole1) whole1.value = 1; show(); addUp(); });
    const box = open && h('div', { class: 'amount' }, picker.parts);
    const change = h('button', { type: 'button', class: 'x', 'aria-expanded': String(open), 'aria-label': `${open ? 'Close the' : 'Change the'} amount of ${item.name}`, onclick: () => {
      clearErrors(form);
      if (open && box.isConnected && !amountsFine()) return;
      draft.open = open && box.isConnected ? null : i;
      refresh();
    } }, open ? 'Done' : 'Change amount');
    return { show, close: () => { if (open) { box.remove(); change.textContent = 'Change amount'; change.setAttribute('aria-expanded', 'false'); } }, li: h('li', {},
      h('span', {}, h('span', { class: 'name' }, item.name), lines), cal,
      box, h('div', { class: 'links' }, change, item.build && h('a', { class: 'x', href: `#build/item/${i}` }, 'Change ingredients'),
        h('button', { type: 'button', class: 'x', 'aria-label': `Remove ${item.name}`, onclick: () => { draft.items.splice(i, 1); draft.open = null; draft.whole = null; refresh(); } }, 'Remove'))) };
  });
  const wholeMeal = () => {
    draft.whole = { items: [...draft.items] }; // 1 is always what is listed when the screen is drawn
    const change = (n) => {
      if (!(n > 0 && n <= 100)) return;
      draft.whole ??= { items: [...draft.items] };
      draft.items = draft.whole.items.map((item) => withAmount(item, Math.max(0.01, tidyCount(amountOn(item).count * n))));
      draft.open = null;
      picker = null;
      rows.forEach((r) => { r.close(); r.show(); });
      addUp();
    };
    whole1 = h('input', { id: 'whole', name: 'whole', type: 'text', inputmode: 'decimal', autocomplete: 'off', value: 1, oninput: () => { clearErrors(form); change(readNumber(whole1.value)); } });
    const step = (up) => { const n = readNumber(whole1.value) || 0; whole1.value = Math.max(0.5, tidyCount(n + (up ? 0.5 : -0.5))); dirty = true; clearErrors(form); change(Number(whole1.value)); };
    return h('div', { class: 'field' }, h('label', { for: 'whole' }, 'How much of the whole meal'), h('div', { class: 'howmany' },
      h('button', { type: 'button', 'aria-label': 'Less of the meal', onclick: () => step(false) }, '−'), whole1, h('button', { type: 'button', 'aria-label': 'More of the meal', onclick: () => step(true) }, '+')),
    h('small', {}, '0.5 is half of every food in it, 2 is double.'));
  };
  const kinds = h('div', { class: 'pick', role: 'group', 'aria-label': 'Kind of meal' });
  const showKinds = () => kinds.replaceChildren(...KINDS.slice(0, 2).map(([k, label]) => h('button', { type: 'button', 'aria-pressed': String(draft.kind === k), onclick: () => {
    draft.kind = draft.kind === k ? null : k;
    dirty = true;
    showKinds();
    kinds.querySelectorAll('button')[KINDS.findIndex(([x]) => x === k)].focus({ preventScroll: true });
  } }, label)));
  showKinds();
  const form = h('form', { novalidate: true, onsubmit: save },
    field('Meal name', 'name', draft.name, draft.day ? '(optional)' : null, { maxlength: 120, autocapitalize: 'sentences', oninput: (e) => { draft.name = e.target.value; } }),
    h('div', { class: 'field' }, h('span', {}, 'Foods in this meal'),
      rows.length ? h('ul', { class: 'list items' }, rows.map((r) => r.li))
        : h('p', { class: 'soft plainweight' }, 'None yet.')),
    h('div', { class: 'pair' },
      h('a', { class: 'btn', href: '#restaurants' }, 'Build from a restaurant'),
      h('a', { class: 'btn', href: '#add/meal' }, 'Add a food')),
    logged && rows.length > 0 && wholeMeal(),
    rows.length > 0 && totals,
    logged && field('Date', 'date', draft.date, null, { type: 'date', required: true, oninput: (e) => { draft.date = e.target.value; } }),
    !logged && h('div', { class: 'field' }, h('span', {}, 'Takeaway or home-made?', h('small', {}, ' (optional, for Suggest a meal)')), kinds),
    h('div', { class: 'btns', style: 'margin-top:0' },
      ...(draft.day ? [logButton, saveButton] : [saveButton, logButton]).filter(Boolean),
      saved && h('button', { class: 'btn', type: 'button', onclick: remove }, 'Delete meal'),
      logged && h('button', { class: 'btn', type: 'button', onclick: () => { const { name, items, kept } = draft; draft = kept; startMeal({ back: `#edit/${logged}`, name, items }); } }, 'Save as a new meal'),
      logged && h('button', { class: 'btn', type: 'button', onclick: removeLogged }, 'Delete from this day'),
      !logged && h('button', { class: 'btn quiet', type: 'button', onclick: done }, draft.id ? 'Cancel changes' : 'Discard meal')));
  return [h('div', { class: 'head' }, h('h1', { tabindex: -1 }, logged ? 'Edit This Meal' : draft.id ? 'Change Meal' : draft.to ? 'Save Meal' : 'Create a Meal'), logged && h('p', { class: 'soft' }, `Only for ${draft.was === dayKey() ? 'today' : dayName(draft.was)}. The saved meal won’t change.`)), form];
}

const SUBWAY = { id: 'new', name: 'Subway', what: 'Subs, wraps and salads' }; // it has its own builder
// Restaurants that only publish finished items, so there is nothing to build.
const MENU_ONLY = [['jjbean', 'Baking, donuts, sandwiches and wraps'], ['tims', 'Breakfast, sandwiches, wraps, soups, donuts and drinks']]
  .map(([id, what]) => ({ id, what, name: PLACES.find(([k]) => k === id)[1], menuOnly: true }));
// Where an order starts: the restaurant's menu, or straight in the builder if it doesn't say what goes in its menu items.
const orderFrom = (r, where) => (r === SUBWAY || r.menuOnly || r.menu.length ? `#start/${r === SUBWAY ? 'subway' : r.id}/${where}` : `#build/${r.id}/${where}`);

// From scratch, or from a menu item that comes with its ingredients filled in. Things that can't be changed, like fries, are here too.
async function startScreen(id, where) {
  const [shops, { all }] = await Promise.all([loadShops(), loadFoods()]);
  const shop = id === 'subway' ? SUBWAY : [...shops, ...MENU_ONLY].find((s) => s.id === id);
  if (!shop) return restaurantsScreen(where);
  const groups = new Map();
  const put = (group, name, detail, href) => groups.set(group, [...(groups.get(group) ?? []), h('li', {}, h('a', { href },
    h('span', {}, h('span', { class: 'name' }, name), h('div', { class: 'detail' }, detail)), h('span', { class: 'go', 'aria-hidden': 'true' })))]);
  if (shop === SUBWAY) {
    for (const f of all.filter(sizeOfMenu)) put(f.group.replace(/^Limited time or regional salad$/, 'Salad'), f.name, `${whole(f.calories)} calories${f.kind === 1 ? ' for a 6 inch' : ''}${f.recipe.length ? '' : '. You can only add extras'}`, `#build/${f.id}/${where}`);
  } else if (shop.menuOnly) {
    for (const f of all) if (f.place === shop.name) put(f.group, f.name, `${whole(f.calories)} calories for ${f.per}`, `#food/${f.id}/${where}`);
  } else {
    const fixed = new Set(shop.groups.filter(([g, one]) => one && g !== 'Sauce').map(([g]) => g)); // crust, cheese and tortilla go without saying
    shop.menu.forEach((m, i) => {
      const inside = Object.keys(m.parts).map((k) => shop.byKey.get(k)).filter((p) => !fixed.has(p.group)).map((p, i) => (i ? small(p.name) : p.name));
      put(m.group, m.name, inside.join(', '), `#build/${shop.id}~${i}/${where}`);
    });
    const covered = new Set(shop.menu.flatMap((m) => Object.values(m.foods)));
    for (const f of all) if (f.place === shop.name && !covered.has(f.name)) put(f.group, f.name, `${whole(f.calories)} calories for ${f.per}`, `#food/${f.id}/${where}`);
  }
  const opened = new Set();
  return [
    h('div', { class: 'head' }, h('h1', { tabindex: -1 }, shop.name), h('p', { class: 'soft' }, shop.what)),
    ...(shop.menuOnly ? [h('p', { class: 'soft plainweight' }, 'Tap a section to see what’s in it. These come as they are, so there are no ingredients to change.')] : [
      h('a', { class: 'btn main', href: `#build/${shop.id}/${where}` }, 'Start from scratch'),
      h('h2', { class: 'month' }, 'Or start from a menu item'),
      h('p', { class: 'soft plainweight' }, 'It comes with its ingredients filled in. Change what you like before you save it.')]),
    groups.size === 1 ? h('ul', { class: 'list days' }, [...groups.values()][0])
      : h('div', { class: 'groups menu' }, [...groups].map(([group, rows]) => groupBox(opened, group, group, `${rows.length} to choose from`, rows))),
  ];
}

async function restaurantsScreen(where = 'meal') {
  const shops = await loadShops();
  const line = (name, what, href) => h('li', {}, h('a', { href },
    h('span', {}, h('span', { class: 'name' }, name), h('div', { class: 'detail' }, what)), h('span', { class: 'go', 'aria-hidden': 'true' })));
  return [
    h('div', { class: 'head' }, h('h1', { tabindex: -1 }, 'Pick a Restaurant'), h('p', { class: 'soft' }, 'Then choose what goes in your order.')),
    h('ul', { class: 'list days' }, [SUBWAY, ...shops, ...MENU_ONLY].map((r) => line(r.name, r.what, orderFrom(r, where)))),
  ];
}

/* ---------- History ---------- */

// The week at the top of History: a bar for each day, with a line at that day's own target.
function weekChart(week) {
  const { days, count, eaten, target } = week;
  if (!eaten) {
    return days.some((d) => d.targets?.calories > 0) && h('p', { class: 'soft' }, `Your 7-day average shows here once ${WEEK_NEEDS} of the last 7 days have food. ${count ? `${count} so far` : 'None so far'}, not counting today.`);
  }
  const most = Math.max(...days.flatMap((d) => [d.eaten?.calories ?? 0, d.targets?.calories ?? 0]));
  const share = (n) => `${n / most * 100}%`;
  const namesOf = (list) => list.map((d) => WEEKDAYS[toDate(d.date).getDay()]);
  const missing = namesOf(days.filter((d) => !d.eaten && !d.cheat));
  const cheated = namesOf(days.filter((d) => d.cheat));
  return h('div', { class: 'left' },
    h('div', { class: 'leftrow' },
      h('div', {}, h('p', { class: 'big' }, whole(eaten.calories)), h('p', { class: 'bigword' }, 'calories a day')),
      h('div', { class: 'leftside' }, h('p', {}, offTag(week)), h('p', { class: 'soft' }, `Target ${whole(target.calories)}`))),
    h('div', { class: 'weekbars' }, days.map((d) => {
      const goal = d.targets?.calories ?? 0;
      const n = d.eaten?.calories ?? 0;
      const name = WEEKDAYS[toDate(d.date).getDay()];
      return h('a', { href: `#day/${d.date}`, 'aria-label': `${name}: ${d.eaten ? `${whole(n)}${goal ? ` of ${whole(goal)}` : ''} calories` : d.cheat ? 'cheat day' : 'nothing logged'}` },
        h('span', { class: d.eaten ? 'col' : 'col none' },
          n > 0 && h('i', { style: `height:${share(goal ? Math.min(n, goal) : n)}` }),
          goal > 0 && n > goal && h('i', { class: 'past', style: `bottom:${share(goal)};height:${share(n - goal)}` }),
          goal > 0 && h('u', { style: `bottom:${share(goal)}` })),
        name.slice(0, 2));
    })),
    h('div', { class: 'macros' }, MACROS.map(([k, label]) => h('div', {}, label, h('div', {}, h('b', {}, whole(eaten[k])), h('span', {}, target[k] ? ` / ${whole(target[k])} g` : ' g'))))),
    h('p', { class: 'soft weeknote' }, `Averages of the last 7 days, without today. Each line is that day’s target.${missing.length ? ` Nothing logged on ${listed(missing)}, so ${missing.length > 1 ? 'they don’t' : 'it doesn’t'} count.` : ''}${cheated.length ? ` ${listed(cheated)} ${cheated.length > 1 ? 'were cheat days, so they don’t' : 'was a cheat day, so it doesn’t'} count.` : ''}`));
}

// Good days can go a little over, so a week of them can still slow things down. Said only when the average really is over.
function weekNotes(week, goal) {
  const over = week.judged > 0 && week.high && week.diff;
  return [
    week.judged > 0 && h('p', { class: 'weeknote' }, h('b', {}, `Good days: ${week.good} of ${week.judged}`)),
    over && h('p', { class: 'soft weeknote' }, `Your average is ${whole(over)} calories over your goal. A good day can go up to ${SPARE} over, but doing that most days ${{ slow: 'slows down your weight loss', fast: 'slows down your weight loss', same: 'slowly adds weight', gain: 'adds weight faster than planned' }[goal] ?? 'adds up'}.`)];
}

async function historyScreen() {
  const [entries, targets, profile, kept, week, cheats, marks] = await Promise.all([db.allEntries(), db.getSetting('targets'), inTurn(settle), db.allDays(), lastWeek(), db.getSetting('cheat'), db.getSetting('marks')]);
  const plans = new Map(kept.map((d) => [d.date, d]));
  const days = new Map();
  for (const e of entries) days.set(e.date, [...(days.get(e.date) ?? []), e]);
  for (const date of Object.keys(cheats ?? {})) if (isCheat(cheats, date)) days.set(date, []); // a cheat day shows without its food
  const sorted = [...days].sort(([a], [b]) => (a < b ? 1 : -1)).map(([date, list]) => ({ date, list, total: totalsOf(list) }));
  const biggest = Math.max(0, ...sorted.map((d) => d.total.calories));
  // Each day against its own target. With no target, bars compare with the biggest day.
  // A day with marks has a verdict in place of the bar.
  const targetsOn = (date) => (profile && date >= dayKey() ? dayFrom(profile, date, plans.get(date)) : plans.get(date))?.targets ?? asMarks(targets, marks, date);
  const goalOn = (date) => targetsOn(date)?.calories || targets?.calories || biggest;
  const bars = sorted.some((d) => d.list.length && !targetsOn(d.date)?.marks);
  const page = [h('div', { class: 'head' }, h('h1', { tabindex: -1 }, 'History'), sorted.length > 0 && weekChart(week), sorted.length > 0 && weekNotes(week, profile?.goal)),
    sorted.length > 0 && h('p', { class: 'soft plainweight' }, `${!bars ? '' : profile ? 'Each bar fills up at that day’s target. ' : targets?.calories ? `Each bar fills up at ${whole(targets.calories)} calories. ` : ''}Tap a day to see its foods.`)];
  if (!sorted.length) {
    page.push(h('p', { class: 'empty soft' }, 'No days yet. Each day you log food will show up here.'), h('a', { class: 'btn main', href: '#add' }, 'Add food'));
  }
  let month = '';
  let list;
  for (const { date, list: foods, total } of sorted) {
    const name = toDate(date).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
    if (name !== month) {
      month = name;
      list = h('ul', { class: 'list days' });
      page.push(h('h2', { class: 'month' }, name), list);
    }
    const marked = targetsOn(date)?.marks;
    const verdict = marked && date < dayKey() && verdictOn(foods, targetsOn(date));
    list.append(h('li', {}, h('a', { href: `#day/${date}` },
      h('span', {}, h('span', { class: 'name' }, dayName(date)), isCheat(cheats, date) && h('span', { class: 'cheated' }, 'Cheat day'), verdict && h('div', {}, verdictLine(verdict)),
        h('div', { class: 'detail' }, isCheat(cheats, date) ? 'Not counted' : !foods.length ? 'Nothing logged' : MACROS.map(([k, label]) => `${label} ${whole(total[k])}`).join(', '))),
      foods.length > 0 && h('span', { class: marked ? 'cal quiet' : 'cal' }, whole(total.calories), h('small', {}, 'calories')),
      foods.length > 0 && !marked && dayBar(total.calories, goalOn(date)))));
  }
  return page;
}

/* ---------- Settings ---------- */

async function settingsScreen() {
  const [targets, lastBackup, version, profile, weights] = await Promise.all([db.getSetting('targets'), db.getSetting('lastBackup'), appVersion(), db.getSetting('profile'), db.allWeights()]);
  const lately = weekAverage(weights, dayKey());

  const saveTargets = guard(async (event) => {
    event.preventDefault();
    clearErrors(form);
    const numbers = readNumbers(form, GRAMS);
    if (!numbers) return;
    const blank = GRAMS.filter((k) => numbers[k] == null);
    if (blank.length && blank.length < 3) return showError(form, blank[0], `Enter ${blank[0]} too, so your calories can be worked out. Use 0 for none.`);
    // A calorie target from before the grams were asked for stays until a new one is saved.
    if (blank.length === 3 && targets?.calories && GRAMS.every((k) => targets[k] == null)) {
      dirty = false;
      toast(`Nothing to save yet. Your target stays at ${whole(targets.calories)}.`);
      return applyUpdate();
    }
    await db.putSetting('targets', { calories: caloriesFrom(numbers), ...numbers, updatedAt: Date.now() });
    dirty = false;
    toast(blank.length ? 'Targets cleared' : 'Targets saved');
    if (!applyUpdate()) refresh();
  }, 'Targets not saved. Try again.');

  const worked = h('div', { class: 'worked', 'aria-live': 'polite' });
  const form = h('form', { novalidate: true, onsubmit: saveTargets, oninput: () => showWorked() },
    h('div', { class: 'three' }, MACROS.map(([key, label]) => numberField(label, key, targets?.[key], '(g)'))),
    worked,
    h('button', { class: 'btn main', type: 'submit' }, 'Save targets'));
  function showWorked() {
    const calories = caloriesFrom(Object.fromEntries(GRAMS.map((k) => [k, readNumber(form.elements[k].value)])));
    const old = targets?.calories;
    worked.replaceChildren(...[
      h('b', {}, calories == null ? '– calories a day' : `${whole(calories)} calories a day`),
      h('p', { class: 'soft' }, calories == null ? 'Fill in all three and your calories are worked out for you.' : 'Worked out for you: 4 for each gram of protein or carbs, 9 for each gram of fat.'),
      old == null && calories > 0 && h('p', {}, 'Not saved yet. Tap Save targets to use it.'),
      old != null && old !== calories && h('p', {}, `Your target stays at ${whole(old)} until you save.`),
    ].filter(Boolean));
  }
  showWorked();

  const colours = h('div', { class: 'themes', role: 'group', 'aria-label': 'Colours' }, THEMES.map(([id, label]) => h('button', {
    type: 'button', 'data-id': id, 'aria-pressed': String(id === theme()), onclick: guard(async () => {
      showTheme(id);
      for (const b of colours.children) b.setAttribute('aria-pressed', String(b.dataset.id === id));
      await db.putSetting('theme', id);
    }, 'Colour not saved. Try again.'),
  }, h('i', { style: `--top:var(--${id}-top);--pop:var(--${id}-pop)` }), h('span', {}, label))));


  // What Suggest a meal leaves out. Changed in place, so targets being typed above are not lost.
  const out = { closed: [], never: [], ...await db.getSetting('leaveOut') };
  const keepOut = guard(() => db.putSetting('leaveOut', { ...out, updatedAt: Date.now() }), 'Not saved. Try again.');
  const swap = (list, x) => (list.includes(x) ? list.filter((y) => y !== x) : [...list, x]);
  const places = h('div', {}, PLACES.map(([id, name]) => {
    const button = h('button', { class: 'filter', type: 'button', 'aria-pressed': String(!out.closed.includes(id)), onclick: async () => {
      out.closed = swap(out.closed, id);
      button.setAttribute('aria-pressed', String(!out.closed.includes(id)));
      await keepOut();
    } }, h('i', {}), h('span', {}, h('b', {}, name)));
    return button;
  }));
  const groupButtons = h('div', { class: 'pick', role: 'group', 'aria-label': 'Never suggest' });
  const words = h('ul', { class: 'words' });
  const showNever = () => {
    groupButtons.replaceChildren(...GROUPS.map(([id, label]) => h('button', { type: 'button', 'data-key': id, 'aria-pressed': String(out.never.includes(id)), onclick: async () => {
      out.never = swap(out.never, id);
      showNever();
      groupButtons.querySelector(`[data-key=${id}]`).focus({ preventScroll: true });
      await keepOut();
    } }, label)));
    words.replaceChildren(...out.never.filter((w) => !GROUPS.some(([id]) => id === w)).map((w) => h('li', {}, h('span', { class: 'name' }, w),
      h('button', { class: 'x', type: 'button', 'aria-label': `Remove ${w}`, onclick: async () => { out.never = out.never.filter((x) => x !== w); showNever(); await keepOut(); } }, 'Remove'))));
  };
  showNever();
  const never = h('form', { novalidate: true, onsubmit: guard(async (event) => {
    event.preventDefault();
    clearErrors(never);
    const box = never.elements.never;
    const typed = [...new Set(box.value.split(',').map(cleanWord).filter(Boolean))];
    if (!typed.length) return showError(never, 'never', 'Type a food, like mushroom.');
    const fresh = typed.filter((w) => !out.never.includes(w));
    out.never = [...out.never, ...fresh];
    showNever();
    await keepOut();
    box.value = '';
    dirty = GRAMS.some((k) => form.elements[k].value !== form.elements[k].defaultValue);
    if (!fresh.length) return toast('That is already on your list.');
    const saved = await db.allMeals();
    const counts = await Promise.all(fresh.map((w) => countHidden(w, saved)));
    const none = fresh.filter((_, i) => !counts[i]);
    toast(none.length ? `Added, but no meal in the app mentions ${none.join(' or ')}. Check the spelling.` : `Meals with ${fresh.join(' or ')} won’t be suggested.`);
  }, 'Not saved. Try again.') },
  h('div', { class: 'addword' }, field('Never suggest', 'never', '', null, { maxlength: 40, autocapitalize: 'none', enterkeyhint: 'done', placeholder: 'Like mushroom' }), h('button', { class: 'btn', type: 'submit' }, 'Add')));

  const shops = await loadShops().catch(() => []);
  const menus = await loadFoods().then((list) => [...new Set(list.all.filter((f) => f.place).map((f) => f.source))], () => []);
  const picker = h('input', { type: 'file', accept: '.json,application/json', hidden: true, 'aria-label': 'Backup file' });
  picker.addEventListener('change', guard(async () => {
    const file = picker.files[0];
    picker.value = '';
    if (file) await importBackup(file);
  }, 'Import failed. Nothing was changed. Try again.'));

  return [
    h('div', { class: 'head' }, h('h1', { tabindex: -1 }, 'Settings')),
    installNote(),
    profile ? h('section', {}, h('h2', {}, 'Daily target'), h('p', { class: 'soft' }, 'The same every day, from your profile and your goal.'),
      h('a', { class: 'open', href: '#goal' }, `Your goal: ${small(GOALS.find(([k]) => k === profile.goal)[1])}`),
      h('a', { class: 'open', href: '#profile' }, 'Your profile'), h('a', { class: 'open', href: '#weight' }, `Weight${lately.kg ? `: ${kilos(lately.kg)} on average` : ''}`))
      : h('section', {}, h('h2', {}, 'Daily targets'), h('p', { class: 'soft' }, 'Have them worked out from a few questions, or enter the grams yourself: the least protein and carbs, and the most fat.'),
        h('a', { class: 'btn', style: 'margin-top:.875rem', href: '#profile' }, 'Work out my calories for me'), form),
    h('section', {}, h('h2', {}, 'Colours'), h('p', { class: 'soft' }, 'Tap one to change the whole app. Light or dark follows your phone.'), colours),
    h('section', { id: 'leaveout' }, h('h2', {}, 'Meal ideas and plans'),
      h('p', { class: 'soft' }, 'Turn off restaurants you never go to.'), places,
      h('div', { class: 'never' }, never, groupButtons, words,
        h('p', { class: 'soft' }, 'Hides any meal with that word in its name or ingredients.'),
        h('p', { class: 'note' }, 'This is for foods you don’t like. Don’t rely on it for allergies: restaurants don’t list everything that is in an item.'))),
    h('section', {}, h('h2', {}, 'Supplements'), h('a', { class: 'open', href: '#supplements' }, 'Your supplements')),
    h('section', {}, h('h2', {}, 'Meal plans'), h('a', { class: 'open', href: `#dayplan/${dayKey()}` }, 'Plan my meals'), h('a', { class: 'open', href: '#powder' }, 'Your protein powder')),
    h('section', {}, h('h2', {}, 'Backup'),
      h('p', {}, 'Your food, saved meals, scanned foods, targets, weight, meal plans and choices for meal ideas are only on this phone. Export a backup now and then, and keep the file somewhere safe.'),
      h('p', { class: 'soft' }, lastBackup ? `Last export: ${longDay(dayKey(new Date(lastBackup)))}` : 'You have not exported a backup yet.'),
      h('div', { class: 'btns' },
        h('button', { class: 'btn', type: 'button', onclick: guard(exportBackup, 'Export failed. Try again.') }, 'Export Backup'),
        h('button', { class: 'btn', type: 'button', onclick: () => picker.click() }, 'Import Backup')),
      picker,
      h('p', { class: 'soft', style: 'margin-top:1rem' }, 'Importing adds to what is here and never removes food. If both have the same item, the newest one is kept. Foods you deleted after making the backup will come back.')),
    h('section', {}, h('h2', {}, 'About'),
      h('p', { class: 'soft' }, version ? `Version ${version}. Works offline and updates itself when you’re online.` : 'Open the app once while online so it can work offline.'),
      h('p', { class: 'soft' }, 'Scanned foods: ', h('a', { href: 'https://world.openfoodfacts.org', rel: 'noreferrer' }, 'Open Food Facts'), ', a free food database made by volunteers, used under the ', h('a', { href: 'https://opendatacommons.org/licenses/odbl/1-0/', rel: 'noreferrer' }, 'Open Database License'), '. Its numbers can have mistakes, so check the label. When you scan, only the barcode number is sent to them, never your food log or the camera picture.'),
      h('p', { class: 'soft' }, 'Everyday foods: Canadian Nutrient File, Health Canada, 2026, with the names reworded to be easier to read. This is not an official version and Health Canada does not endorse this app. The numbers are for reference, not medical advice.'),
      h('p', { class: 'soft' }, 'Subway items: Subway Canada nutrition PDF, October 2026. This app is not connected to Subway. Recipes can vary by restaurant.'),
      h('p', { class: 'soft' }, `${[...shops.map((s) => s.source), ...menus].join('. ')}. This app is not connected to them either.`)),
  ];
}

const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

async function exportBackup() {
  const profile = await inTurn(settle);
  const [entries, meals, scanned, targets, leaveOut, days, weights, plans, powder, cheat, supplements, taken, marks] = await Promise.all([db.allEntries(), db.allMeals(), db.allScanned(), db.getSetting('targets'), db.getSetting('leaveOut'), db.allDays(), db.allWeights(), db.allPlans(), db.getSetting('powder'), db.getSetting('cheat'), db.getSetting('supplements'), db.getSetting('taken'), db.getSetting('marks')]);
  const data = { app: APP, format: 14, exportedAt: new Date().toISOString(), targets: targets ?? null, leaveOut: leaveOut ?? null, profile: profile ?? null, entries, meals, scanned, days, weights, plans, powder: powder ?? null, cheat: cheat ?? null, supplements: supplements ?? null, taken: taken ?? null, marks: marks ?? null };
  const file = new File([JSON.stringify(data, null, 2)], `calorie-backup-${dayKey()}.json`, { type: 'application/json' });
  let shared = false;
  // iPhone Home Screen apps save files most reliably from the share sheet ("Save to Files").
  if (isIOS && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      shared = true;
    } catch (err) {
      if (err.name === 'AbortError') return toast('Export cancelled');
    }
  }
  if (!shared) {
    const url = URL.createObjectURL(file);
    const link = h('a', { href: url, download: file.name });
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  await db.putSetting('lastBackup', Date.now());
  if (!dirty) await refresh();
  toast('Backup exported');
}

const cleanNumber = (n) => (typeof n === 'number' && n >= 0 && n <= MAX ? n : null);
const cleanText = (t, max) => (typeof t === 'string' && t.trim() ? t.trim().slice(0, max) : undefined);
const cleanTimes = (n) => (Number.isFinite(n) && n > 0 && n <= 10000 && n !== 1 ? { times: n } : {});
function cleanDetails(e) {
  const portion = cleanText(e.portion, 2000);
  const source = cleanText(e.source, 1000);
  const items = Array.isArray(e.items) ? e.items.map(cleanItem) : [];
  const build = cleanBuild(e.build);
  return { ...(portion && { portion }), ...(source && { source }), ...(build && { build, ...cleanTimes(e.times) }), ...(items.length && items.every(Boolean) && { items }) };
}
function cleanItem(i) {
  const name = cleanText(i?.name, 200);
  if (!name || cleanNumber(i.calories) == null) return null;
  return mealItem({ name, portion: cleanText(i.portion, 2000), source: cleanText(i.source, 300), build: cleanBuild(i.build), ...cleanTimes(i.times), calories: i.calories, protein: cleanNumber(i.protein), carbs: cleanNumber(i.carbs), fat: cleanNumber(i.fat) });
}
function cleanMeal(m) {
  const name = cleanText(m?.name, 120);
  const { items } = m && typeof m === 'object' ? cleanDetails(m) : {};
  if (!name || !items || typeof m.id !== 'string' || !/^[\w-]{1,64}$/.test(m.id)) return null;
  return { id: m.id, name, price: cleanNumber(m.price), ...(['takeaway', 'home'].includes(m.kind) && { kind: m.kind }), items, createdAt: cleanTime(m.createdAt), updatedAt: cleanTime(m.updatedAt) };
}
// One word or phrase for Never suggest. "Egg" and "eggs" both mean the Eggs button.
const cleanWord = (w) => { const t = cleanText(w, 40)?.toLowerCase(); return t && plain(t).trim() ? groupOf(t) ?? t : null; };
const cleanSupplements = (list) => (Array.isArray(list) ? list : []).filter((s) => cleanText(s?.id, 60) && cleanText(s.name, 60))
  .map((s) => ({ id: cleanText(s.id, 60), name: cleanText(s.name, 60), ...(s.removed === true && { removed: true }), updatedAt: cleanTime(s.updatedAt) }));
const cleanTaken = (t) => Object.fromEntries(Object.entries(t && typeof t === 'object' ? t : {}).filter(([date, d]) => isDay(date) && d && typeof d === 'object')
  .map(([date, d]) => [date, Object.fromEntries(Object.entries(d).filter(([id, x]) => id.length <= 60 && typeof x?.on === 'boolean').map(([id, x]) => [id, { on: x.on, updatedAt: cleanTime(x.updatedAt) }]))]));
const cleanCheat = (c) => Object.fromEntries(Object.entries(c && typeof c === 'object' ? c : {}).filter(([date, d]) => isDay(date) && typeof d?.on === 'boolean').map(([date, d]) => [date, { on: d.on, updatedAt: cleanTime(d.updatedAt) }]));
function cleanLeaveOut(l) {
  if (!l || typeof l !== 'object') return null;
  const list = (x) => (Array.isArray(x) ? x : []);
  return { closed: PLACES.map(([id]) => id).filter((id) => list(l.closed).includes(id)), never: [...new Set(list(l.never).map(cleanWord).filter(Boolean))], updatedAt: cleanTime(l.updatedAt) };
}
function cleanScanned(f) {
  const name = cleanText(f?.name, 120);
  if (!name || typeof f.id !== 'string' || !/^\d{8,14}$/.test(f.id)) return null;
  const numbers = (n) => (n && typeof n === 'object' && cleanNumber(n.calories) != null ? Object.fromEntries(NUMBERS.map((k) => [k, cleanNumber(n[k])])) : null);
  const label = cleanText(f.size?.label, 100);
  const food = {
    id: f.id, name, unit: f.unit === 'ml' ? 'ml' : 'g', per100: numbers(f.per100), serving: numbers(f.serving),
    size: label ? { label, amount: cleanNumber(f.size.amount) || null } : null, pack: cleanNumber(f.pack) || null,
    source: cleanText(f.source, 300) ?? `Typed in by you from the label (barcode ${f.id})`,
    notes: (Array.isArray(f.notes) ? f.notes : []).map((n) => cleanText(n, 300)).filter(Boolean).slice(0, 5), createdAt: cleanTime(f.createdAt), updatedAt: cleanTime(f.updatedAt),
  };
  return scannedPortions(food).length ? food : null;
}
const BUILD_KEY = /^[^|]{1,60}\|[^|]{1,80}$/;
function cleanBuild(b) {
  if (!b || !b.parts || typeof b.parts !== 'object') return undefined;
  const shop = b.shop !== undefined; // orders from Subway have no shop
  if (shop ? !isShop(b.shop) || !/^[a-z]{1,20}$/.test(b.size) : !SIZES.some(([k]) => k === b.size)) return undefined;
  if (!shop && b.menu !== null && !(typeof b.menu === 'string' && BUILD_KEY.test(b.menu))) return undefined;
  const start = shop && cleanText(b.menu, 80); // the menu item it started from
  const parts = Object.entries(b.parts);
  const good = (list) => list.length <= 60 && list.every(([k, n]) => BUILD_KEY.test(k) && PIECES.includes(n));
  if (!good(parts)) return undefined;
  const aside = start && b.aside && typeof b.aside === 'object' && Object.entries(b.aside); // ingredients the chosen size has no number for
  const eaten = shop && Number.isInteger(b.eaten) && b.eaten > 0 && b.eaten <= 20 && { eaten: b.eaten }; // slices of a pizza
  return { ...(shop ? { shop: b.shop, size: b.size, ...eaten, ...(start && { menu: start }), ...(aside && good(aside) && { aside: Object.fromEntries(aside) }) } : { size: b.size, menu: b.menu }), parts: Object.fromEntries(parts) };
}
const cleanSessions = (list) => (Array.isArray(list) ? list : []).slice(0, 6).map((s) => {
  const name = cleanText(s?.name, 40);
  return name && between(s.met, LIMITS.met) && between(s.minutes, LIMITS.minutes) ? { name, met: s.met, minutes: s.minutes, ...(s.custom === true && { custom: true }) } : null;
}).filter(Boolean);
const cleanOwn = (own) => Object.fromEntries(NUMBERS.filter((k) => cleanNumber(own?.[k]) != null).map((k) => [k, own[k]]));
// The parts of a profile the sums use; null if one of them can't be right.
function cleanWho(w) {
  if (!w || typeof w.male !== 'boolean' || !['cm', 'kg', 'proteinPerKg', 'fatPerKg'].every((k) => between(w[k], LIMITS[k]))) return null;
  if (!GOALS.some(([k]) => k === w.goal) || !STEPS.some(([k]) => k === w.steps)) return null;
  return { male: w.male, cm: w.cm, kg: w.kg, bodyfat: between(w.bodyfat, LIMITS.bodyfat) ? w.bodyfat : null, steps: w.steps, goal: w.goal, proteinPerKg: w.proteinPerKg, fatPerKg: w.fatPerKg, offset: between(w.offset, [-2000, 2000]) ? w.offset : 0 };
}
function cleanProfile(p) {
  const who = cleanWho(p);
  if (!who || !isDay(p.born) || !between(ageOn(p.born, dayKey()), LIMITS.age)) return null;
  const day = (d) => (isDay(d) && d <= dayKey() ? d : dayKey());
  const w = p.workouts; // these three are new in format 13; without them the week from before is used
  const workouts = w && typeof w === 'object' && Object.fromEntries(WORKOUTS.filter(({ id, efforts }) => Number.isInteger(w[id]?.times) && between(w[id].times, [1, MOST_TIMES]) && between(w[id].minutes, LIMITS.minutes) && efforts.some(([k]) => k === w[id].effort))
    .map(({ id }) => [id, { times: w[id].times, minutes: w[id].minutes, effort: w[id].effort }]));
  return { ...who, born: p.born, week: Object.fromEntries(WEEKDAYS.map((_, i) => [i, cleanSessions(p.week?.[i])])), own: cleanOwn(p.own), ...(workouts && { workouts }), since: day(p.since), settled: day(p.settled), ...(isDay(p.flat) && { flat: day(p.flat) }), ...(isDay(p.marks) && { marks: day(p.marks) }), ...(isDay(p.asked) && { asked: p.asked }), updatedAt: cleanTime(p.updatedAt) };
}
// A day keeps its own results, so they are read back as they were and not worked out again.
function cleanDay(d) {
  const who = cleanWho(d?.who);
  const numbers = (from, keys) => { const out = Object.fromEntries(keys.map((k) => [k, from?.[k]])); return Object.values(out).every((n) => Number.isFinite(n) && Math.abs(n) <= MAX) ? out : null; };
  const calc = numbers(d?.calc, ['resting', 'factor', 'baseline', 'burn', 'maintenance', 'change', 'offset', 'calories', 'protein', 'fat']);
  const targets = numbers(d?.targets, NUMBERS);
  if (!who || !isDay(d.date) || !between(d.who.age, LIMITS.age) || !calc || !targets || NUMBERS.some((k) => targets[k] < 0)) return null;
  const own = cleanOwn(d.own);
  return { date: d.date, who: { ...who, age: d.who.age }, sessions: cleanSessions(d.sessions), custom: d.custom === true, own, calc: { ...calc, check: cleanNumber(d.calc.check), floored: d.calc.floored === true }, targets: { ...targets, ...(d.targets.marks === true && { marks: true }) }, short: cleanNumber(d.short) ?? 0, updatedAt: cleanTime(d.updatedAt) };
}
const cleanWeight = (w) => (isDay(w?.date) && w.date <= dayKey() && between(w.kg, LIMITS.kg) ? { date: w.date, kg: w.kg, updatedAt: cleanTime(w.updatedAt) } : null);
function cleanPlan(p) {
  const meals = (Array.isArray(p?.meals) ? p.meals : []).map((m) => {
    const [key, name] = [cleanText(m?.key, 200), cleanText(m?.name, 200)];
    const items = (Array.isArray(m?.items) ? m.items : []).map(cleanItem);
    if (!key || !name || !items.length || !items.every((i) => i && NUMBERS.every((k) => i[k] != null))) return null;
    const home = m.type === 'home' && Array.isArray(m.amounts) && m.amounts.length <= 40 && m.amounts.every((n) => cleanNumber(n) != null);
    return { key, name, items, ...(home ? { type: 'home', amounts: m.amounts, scoops: between(m.scoops, [0, 10]) && items.at(-1).name === 'Protein powder' ? m.scoops : 0, minutes: cleanNumber(m.minutes) } : { type: m.type === 'takeaway' ? 'takeaway' : 'saved' }),
      ...(m.keep === true && { keep: true }), ...(typeof m.eaten === 'string' && /^[\w-]{1,64}$/.test(m.eaten) && { eaten: m.eaten }) };
  });
  if (!isDay(p?.date) || !COUNTS.includes(meals.length) || !meals.every(Boolean)) return null;
  return { date: p.date, count: meals.length, quick: p.quick === true, targets: Object.fromEntries(NUMBERS.map((k) => [k, cleanNumber(p.targets?.[k])])), meals, updatedAt: cleanTime(p.updatedAt) };
}
const cleanPowder = (p) => (p && NUMBERS.every((k) => cleanNumber(p[k]) != null) ? { ...Object.fromEntries(NUMBERS.map((k) => [k, p[k]])), use: p.use !== false, updatedAt: cleanTime(p.updatedAt) } : null);
const cleanTime = (n) => (Number.isFinite(n) && n > 0 ? Math.min(n, Date.now()) : 1);
function cleanEntry(e) {
  if (!e || typeof e.id !== 'string' || !/^[\w-]{1,64}$/.test(e.id) || typeof e.name !== 'string' || !e.name.trim()) return null;
  if (!isDay(e.date) || cleanNumber(e.calories) == null) return null;
  return {
    id: e.id, date: e.date, name: e.name.trim().slice(0, 200),
    ...Object.fromEntries(NUMBERS.map((k) => [k, cleanNumber(e[k])])), price: cleanNumber(e.price), ...cleanDetails(e), ...(isSection(e.section) && { section: e.section }),
    createdAt: cleanTime(e.createdAt), updatedAt: cleanTime(e.updatedAt),
  };
}

async function importBackup(file) {
  let data;
  try { data = JSON.parse(await file.text()); } catch { /* handled just below */ }
  if (data?.app !== APP || !Array.isArray(data.entries)) {
    return toast('That isn’t a Calorie Tracker backup. Nothing was changed.');
  }
  if (![1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14].includes(data.format)) return toast('That backup is from a newer version. Go online, reopen the app, then try again.');
  const entries = data.entries.map(cleanEntry).filter(Boolean);
  const givenMeals = Array.isArray(data.meals) ? data.meals : []; // backups from version 1 have none
  const meals = givenMeals.map(cleanMeal).filter(Boolean);
  const givenScanned = Array.isArray(data.scanned) ? data.scanned : []; // new in format 3
  const scanned = givenScanned.map(cleanScanned).filter(Boolean);
  const [givenDays, givenWeights, givenPlans] = [data.days, data.weights, data.plans].map((x) => (Array.isArray(x) ? x : [])); // new in format 5, plans in 6
  const days = givenDays.map(cleanDay).filter(Boolean);
  const weights = givenWeights.map(cleanWeight).filter(Boolean);
  const plans = givenPlans.map(cleanPlan).filter(Boolean);
  await inTurn(settle); // days that have ended keep the numbers they had here
  const t = data.targets;
  const targets = t && typeof t === 'object'
    ? { ...Object.fromEntries(['calories', 'protein', 'carbs', 'fat'].map((k) => [k, cleanNumber(t[k])])), updatedAt: cleanTime(t.updatedAt) }
    : null;
  const { added, updated } = await db.mergeBackup({ entries, meals, scanned, targets, leaveOut: cleanLeaveOut(data.leaveOut), days, weights, plans, powder: cleanPowder(data.powder), profile: cleanProfile(data.profile), cheat: cleanCheat(data.cheat), supplements: cleanSupplements(data.supplements), taken: cleanTaken(data.taken), marks: isDay(data.marks) && data.marks <= dayKey() ? data.marks : null }); // leaveOut is new in format 4, cheat in 11, supplements in 12
  const skipped = data.entries.length - entries.length + givenMeals.length - meals.length + givenScanned.length - scanned.length + givenDays.length - days.length + givenWeights.length - weights.length + givenPlans.length - plans.length;
  dirty = false;
  await refresh();
  toast(`Import done: ${added} added, ${updated} updated${skipped ? `, ${skipped} unreadable and skipped` : ''}.`);
}

async function appVersion() {
  const keys = 'caches' in window ? await caches.keys() : [];
  return Math.max(0, ...keys.filter((k) => k.startsWith(`${APP}-v`)).map((k) => Number(k.slice(APP.length + 2)))) || null;
}

// On iPhone, Safari and the Home Screen app keep separate storage, so food logged in Safari would not show up in the app.
function installNote() {
  if (!isIOS || navigator.standalone) return null;
  return h('p', { class: 'note' }, 'Add this to your Home Screen before you log food: tap Share, then Add to Home Screen. Open it from there, because food saved in the browser won’t carry over.');
}

/* ---------- Moving between screens ---------- */

let dirty = false; // true while something typed has not been saved
let shownDay = dayKey();
let drawing = 0;
let daysFrom = 'history'; // where another day was opened from: History, or Today by swiping or with the calendar
const dayTab = (date) => (date === dayKey() ? 'today' : daysFrom);
const whereTo = (arg) => (arg === 'meal' || isDay(arg) ? arg : dayKey());

async function draw() {
  const turn = ++drawing;
  stopCamera();
  const [route, arg, arg2] = location.hash.slice(1).split('/');
  let tab = route;
  let page;
  let up = null; // the screen the back arrow goes to; the five main screens have none
  if (!(route === 'edit' && draft?.logged === arg) && !['meal', 'restaurants'].includes(route) && !(arg === 'item' || arg === 'meal' || arg2 === 'meal')) leaveLogged();
  try {
    if (route === 'suggest' || ((!idea || idea.planned) && (route === 'idea' || (route === 'build' && arg === 'idea')))) { tab = 'today'; page = await suggestScreen(); up = '#today'; }
    else if (route === 'ideas') { tab = 'today'; page = await ideasScreen(); up = '#suggest'; }
    else if (route === 'idea') { tab = 'today'; page = await ideaScreen(); up = '#ideas'; }
    else if (route === 'add' || route === 'foods') { tab = arg === 'meal' ? 'meals' : 'add'; page = await foodScreen(null, whereTo(arg)); up = arg === 'meal' ? '#meal' : whereTo(arg) !== dayKey() ? `#day/${arg}` : null; } // foods: an address from older versions
    else if (route === 'history') page = await historyScreen();
    else if (route === 'food') { tab = arg2 === 'meal' ? 'meals' : 'add'; page = await foodDetailScreen(arg, whereTo(arg2)); up = previous.startsWith('#start/') ? previous : addPage(whereTo(arg2)); }
    else if (route === 'scan') { tab = arg === 'meal' ? 'meals' : 'add'; page = scanScreen(whereTo(arg)); up = addPage(whereTo(arg)); }
    else if (route === 'label' && tidyCode(arg) === arg) { tab = arg2 === 'meal' ? 'meals' : 'add'; page = await labelScreen(arg, whereTo(arg2)); up = previous.startsWith(`#food/barcode-${arg}/`) ? previous : addPage(whereTo(arg2)); }
    else if (route === 'build') { tab = arg === 'item' || arg2 === 'meal' ? 'meals' : 'add'; page = await buildScreen(arg, arg2);
      const shopId = arg === 'new' ? 'subway' : arg.split('~')[0];
      const before = arg2 === 'meal' ? '#restaurants' : addPage(whereTo(arg2));
      if (arg === 'idea') tab = 'today';
      up = arg === 'idea' ? '#ideas' : arg === 'edit' ? `#edit/${arg2}` : arg === 'item' ? '#meal' : /^#(start|food)\//.test(previous) ? previous
        : isShop(shopId) ? (shopId === 'subway' || (await loadShops()).find((s) => s.id === shopId)?.menu.length ? `#start/${shopId}/${whereTo(arg2)}` : before) : `#food/${arg}/${whereTo(arg2)}`; }
    else if (route === 'start') { tab = arg2 === 'meal' ? 'meals' : 'add'; page = await startScreen(arg, whereTo(arg2)); up = arg2 === 'meal' ? '#restaurants' : addPage(whereTo(arg2)); }
    else if (route === 'restaurants') { tab = 'meals'; page = await restaurantsScreen(); up = '#meal'; }
    else if (route === 'meal' || route === 'meals') { tab = route === 'meal' && draft?.logged ? dayTab(draft.date) : 'meals'; up = route === 'meal' && draft ? draft.back : null; page = up ? await mealScreen() : await mealsScreen(); }
    else if (route === 'settings') { page = await settingsScreen(); up = arg === 'suggest' ? (/^#dayplan\//.test(previous) ? previous : '#suggest') : null; }
    else if (route === 'goal') { tab = 'settings'; page = await goalScreen(); up = '#settings'; }
    else if (['dayplan', 'swap', 'planned'].includes(route) && isDay(arg)) {
      tab = 'today';
      page = arg < dayKey() ? await dayScreen(arg) : route === 'swap' ? await swapScreen(arg, Number(arg2)) : route === 'planned' ? await plannedScreen(arg, Number(arg2)) : await dayPlanScreen(arg);
      up = route === 'dayplan' ? (/^#(day\/|settings$)/.test(previous) ? previous : '#today') : route === 'planned' && ['#today', '', `#day/${arg}`].includes(previous) ? dayHref(arg) : `#dayplan/${arg}`;
    }
    else if (route === 'supplements') { const from = /^#(settings$|day\/)/.test(previous) ? previous : '#today'; tab = from === '#settings' ? 'settings' : from === '#today' ? 'today' : dayTab(from.slice(5)); page = await supplementsScreen(); up = from; }
    else if (route === 'powder') { tab = 'settings'; page = await powderScreen(); up = /^#dayplan\//.test(previous) ? previous : '#settings'; }
    else if (route === 'profile') { tab = 'settings'; page = await profileScreen(); up = previous === '#goal' ? previous : '#settings'; }
    else if (route === 'weight') { const fromSettings = previous === '#settings'; tab = fromSettings ? 'settings' : 'today'; page = await weightScreen(); up = fromSettings ? '#settings' : '#today'; }
    else if (route === 'day' && isDay(arg)) { if (previous === '#history') daysFrom = 'history'; else if (['#today', ''].includes(previous)) daysFrom = 'today'; tab = dayTab(arg); page = await dayScreen(arg); up = `#${daysFrom}`; }
    else {
      const entry = route === 'edit' ? await db.getEntry(arg) : null;
      if (entry?.items?.length) { if (draft?.logged !== arg) openLogged(entry); tab = dayTab(entry.date); page = await mealScreen(); up = draft.back; }
      else if (entry) { tab = dayTab(entry.date); page = await foodScreen(entry); up = entry.date === dayKey() ? '#today' : `#day/${entry.date}`; }
      else { tab = 'today'; page = await dayScreen(dayKey()); }
    }
  } catch (err) {
    console.error(err);
    page = [h('div', { class: 'head' }, h('h1', { tabindex: -1 }, 'Can’t open this screen')),
      h('p', { class: 'empty' }, 'Your saved food has not been changed. Close the app completely and open it again. If you are in a private browsing window, use a normal one.')];
  }
  if (turn !== drawing) return; // a newer screen was asked for while this one loaded
  dirty = false;
  shownDay = dayKey();
  const was = $screen.querySelector('.head[data-day]')?.dataset.day;
  $screen.replaceChildren(...page.filter(Boolean));
  const now = $screen.querySelector('.head[data-day]')?.dataset.day;
  swipe = null;
  clearPages();
  $screen.className = !turned && was && now && was !== now ? `slide ${now > was ? 'later' : 'earlier'}` : ''; // another day comes in from its own side
  if (up) addBack($screen, up);
  for (const link of document.querySelectorAll('.tabs a')) {
    if (link.dataset.tab === tab) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
}
const refresh = draw;
function addBack(root, up) {
  root.querySelector('h1').before(h('a', { class: 'back', href: up, 'aria-label': 'Back', onclick: (e) => { e.preventDefault(); goBack(up); } }, icon('M20 12H5M11 5.5L4.5 12l6.5 6.5')));
}

const addPage = (where) => (where === dayKey() ? '#add' : `#add/${where}`);
let previous = ''; // the screen before this one
// Goes back at once, without asking, even if something typed isn't saved. The owner asked for that.
function goBack(up) {
  dirty = false;
  // Step back when that is where the arrow points, so the phone's own back swipe stays in order.
  if (previous === up) history.back(); else location.hash = up;
}

window.addEventListener('hashchange', async (event) => {
  dirty = false;
  previous = new URL(event.oldURL).hash;
  if (!/^#(meal$|add\/meal|food\/|build\/|start\/|restaurants|scan\/meal|label\/\d+\/meal)/.test(location.hash)) unfinished();
  if (!/^#(add|food|scan|label|build|start|restaurants|meal$)/.test(location.hash)) addTo = null;
  if (event.oldURL.includes('#add')) look.scroll = lastScroll;
  const returning = location.hash.startsWith('#add') && /#(food|build|start|scan|label)\//.test(event.oldURL);
  look.keep = returning;
  if (applyUpdate()) return;
  const swiped = turned;
  await draw();
  turned = false;
  if (!swiped) window.scrollTo(0, returning ? look.scroll : 0);
  else if ($screen.querySelector('.head').getBoundingClientRect().bottom < 48) toast(dayLabel($screen.querySelector('.head').dataset.day)); // the date is scrolled away, so say it
  if (location.hash === '#settings/suggest') document.getElementById('leaveout')?.scrollIntoView();
  lastScroll = window.scrollY;
  $screen.querySelector('h1')?.focus({ preventScroll: true });
});
document.querySelector('.tabs').addEventListener('click', () => { $toast.hidden = true; });
let lastScroll = 0;
window.addEventListener('scroll', () => { if (location.hash.startsWith('#add')) lastScroll = window.scrollY; }, { passive: true });
$screen.addEventListener('input', () => { dirty = true; });

/* ---------- Offline use and automatic updates ---------- */

let updateReady = false;
// Switches to a freshly downloaded version, but waits if something is half typed.
function applyUpdate() {
  if (!updateReady || dirty || draft || /^#(ideas?$|build\/idea|planned\/|swap\/)/.test(location.hash)) return false; // nor while choosing between ideas
  updateReady = false;
  location.reload();
  return true;
}

let registration;
if ('serviceWorker' in navigator) {
  let hadApp = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadApp) { updateReady = true; applyUpdate(); }
    else { hadApp = true; if (!dirty && location.hash === '#settings') refresh(); }
  });
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' })
    .then((reg) => { registration = reg; })
    .catch((err) => console.error('Offline setup failed', err));
}
const checkForUpdate = () => registration?.update().catch(() => {}); // offline is fine; tries again next time

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return stopCamera(); // never left on in the background
  if (location.hash.startsWith('#scan') && !dirty) refresh();
  if (shownDay !== dayKey() && !dirty) refresh(); // opened again on a new day
  checkForUpdate();
});
window.addEventListener('online', checkForUpdate);

// The colour choice is read first, so the app opens in it.
db.getSetting('theme').then(showTheme, () => {}).then(draw);
