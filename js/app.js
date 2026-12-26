import * as db from './db.js';

const APP = 'calorie-tracker';
const MACROS = [['protein', 'Protein'], ['carbs', 'Carbs'], ['fat', 'Fat']];
const NUMBERS = ['calories', 'protein', 'carbs', 'fat', 'price'];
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

const whole = (n) => Math.round(n).toLocaleString();
const grams = (n) => n.toLocaleString(undefined, { maximumFractionDigits: 1 });
const money = (n) => `$${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const add = (entries, key) => entries.reduce((sum, e) => sum + (e[key] ?? 0), 0);
const totalsOf = (entries) => Object.fromEntries(NUMBERS.map((k) => [k, add(entries, k)]));
const hasPrice = (entries) => entries.some((e) => e.price != null);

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

function stack(entries, total, target) {
  const scale = Math.max(target ?? 0, total) || 1;
  const eaten = entries.map((e, i) => [e, i]).filter(([e]) => e.calories > 0);
  return h('div', {
    class: 'stack', role: 'img',
    'aria-label': target ? `${whole(total)} of ${whole(target)} calories` : `${whole(total)} calories`,
  },
  h('div', { class: 'slabs', style: `height:${total / scale * 100}%` },
    eaten.map(([e, i]) => h('div', {
      class: `slab c${i % 4}${e.id === justAdded ? ' new' : ''}`, style: `flex-grow:${e.calories}`,
    }, e.calories / scale > 0.09 && h('span', {}, e.name)))),
  target && total > target && h('div', { class: 'goal', style: `bottom:${target / scale * 100}%` }));
}

function summary(total, targets) {
  const goal = targets?.calories;
  const left = goal ? Math.round(goal) - Math.round(total.calories) : null;
  return h('div', {},
    h('p', { class: 'big num' }, whole(goal ? Math.abs(left) : total.calories)),
    h('p', { class: 'bigword' }, !goal ? 'calories' : left < 0 ? 'calories over' : 'calories left'),
    goal && h('p', { class: 'soft num' }, `${whole(total.calories)} of ${whole(goal)} eaten`),
    h('div', { class: 'macros' }, MACROS.map(([key, label]) => {
      const t = targets?.[key];
      return h('div', { class: 'macro' },
        h('div', {}, h('b', {}, label), h('span', { class: 'num' }, t ? `${grams(total[key])} / ${grams(t)} g` : `${grams(total[key])} g`)),
        t && h('div', { class: 'bar' }, h('i', { style: `width:${Math.min(100, total[key] / t * 100)}%` })));
    })));
}

const macroLine = (e) => [
  ...MACROS.filter(([k]) => e[k] != null).map(([k, label]) => `${label} ${grams(e[k])}`),
].join(', ');

async function dayScreen(date) {
  const isToday = date === dayKey();
  const [entries, targets] = await Promise.all([db.entriesOn(date), db.getSetting('targets')]);
  const total = totalsOf(entries);
  const hasTargets = targets && ['calories', 'protein', 'carbs', 'fat'].some((k) => targets[k]);
  const page = [
    h('div', { class: 'head' },
      h('h1', { tabindex: -1 }, dayName(date)),
      h('p', { class: 'soft' }, longDay(date))),
    installNote(),
    !hasTargets && h('p', { class: 'note' }, 'Set your daily targets to see how much you have left. ', h('a', { href: '#settings' }, 'Set targets')),
    h('div', { class: 'day' }, stack(entries, total.calories, targets?.calories), summary(total, targets)),
    h('a', { class: 'btn main', href: isToday ? '#add' : `#add/${date}` }, isToday ? 'Add food' : 'Add food to this day'),
    entries.length
      ? h('ul', { class: 'list' }, entries.map((e, i) => h('li', {}, h('a', { href: `#edit/${e.id}`, 'aria-label': `Edit ${e.name}, ${whole(e.calories)} calories` },
        h('span', { class: `swatch c${i % 4}` }),
        h('span', {}, h('span', { class: 'name' }, e.name), h('div', { class: 'detail num' }, macroLine(e))),
        h('span', { class: 'cal num' }, whole(e.calories), e.price != null && h('small', {}, money(e.price)))))))
      : h('p', { class: 'empty soft' }, isToday ? 'Nothing logged yet today. Your first food starts the stack.' : 'Nothing logged on this day.'),
    entries.length > 0 && h('p', { class: 'empty soft num' }, 'Tap a food to change or delete it.', hasPrice(entries) && ` Spent ${isToday ? 'today' : 'this day'}: ${money(total.price)}.`),
  ];
  justAdded = null;
  return page;
}

/* ---------- Add Food and Edit Food ---------- */

const field = (label, name, value, hint, extra = {}) => h('label', {}, h('span', {}, label, hint && h('small', {}, ` ${hint}`)),
  h('input', { name, value: value ?? '', autocomplete: 'off', type: 'text', ...extra }));
const numberField = (label, name, value, hint) => field(label, name, value, hint, { inputmode: 'decimal' });

function clearErrors(form) {
  form.querySelectorAll('.error').forEach((el) => el.remove());
  form.querySelectorAll('[aria-invalid]').forEach((el) => el.removeAttribute('aria-invalid'));
}
function showError(form, name, message) {
  const input = form.elements[name];
  input.setAttribute('aria-invalid', 'true');
  // Goes under the whole row, so narrow side-by-side boxes stay lined up.
  (input.closest('.three, .two') ?? input.closest('label')).after(h('p', { class: 'error', role: 'alert' }, message));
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

async function foodScreen(entry, date) {
  const past = entry ? [] : recentFoods(await db.allEntries());
  const back = (day) => { location.hash = day === dayKey() ? '#today' : `#day/${day}`; };

  const save = guard(async (event) => {
    event.preventDefault();
    clearErrors(form);
    const name = form.elements.name.value.trim();
    if (!name) return showError(form, 'name', 'Enter a name for this food.');
    const numbers = readNumbers(form, NUMBERS);
    if (!numbers) return;
    if (numbers.calories == null) return showError(form, 'calories', 'Enter the calories. Use 0 if there are none.');
    const day = form.elements.date.value;
    if (!isDay(day)) return showError(form, 'date', 'Choose a date.');

    const button = form.querySelector('[type=submit]');
    if (button.disabled) return;
    button.disabled = true;
    try {
      const now = Date.now();
      const saved = { id: entry?.id ?? crypto.randomUUID(), date: day, name, ...numbers, createdAt: entry?.createdAt ?? now, updatedAt: now };
      await db.putEntry(saved);
      dirty = false;
      if (!entry) justAdded = saved.id;
      toast(entry ? 'Changes saved' : `Added ${name}`);
      navigator.storage?.persist?.().catch(() => {}); // ask the phone not to clear this app's storage
      back(day);
    } finally { button.disabled = false; }
  }, 'Not saved. Your phone may be out of storage. Free some space and try again.');

  const remove = guard(async () => {
    await db.deleteEntry(entry.id);
    dirty = false;
    back(entry.date);
    toast(`Deleted ${entry.name}`, {
      label: 'Undo',
      run: guard(async () => { await db.putEntry(entry); if (!dirty) refresh(); }, 'Could not bring it back. Add it again.'),
    });
  }, 'Not deleted. Try again.');

  const chips = h('div', { class: 'chips' });
  const drawChips = () => {
    const typed = form.elements.name.value.trim().toLowerCase();
    const matches = past.filter((p) => p.name.toLowerCase().includes(typed) && p.name.toLowerCase() !== typed).slice(0, 5);
    chips.parentElement.hidden = !matches.length;
    chips.replaceChildren(...matches.map((p) => h('button', {
      type: 'button',
      onclick: () => {
        form.elements.name.value = p.name;
        for (const key of NUMBERS) form.elements[key].value = p[key] ?? '';
        clearErrors(form);
        dirty = true;
        drawChips();
      },
    }, p.name)));
  };

  const form = h('form', { novalidate: true, onsubmit: save },
    field('Food', 'name', entry?.name, null, { maxlength: 120, autocapitalize: 'sentences', enterkeyhint: 'next', oninput: () => drawChips() }),
    h('div', { class: 'field' }, h('small', { class: 'soft' }, 'Eaten before'), chips),
    numberField('Calories', 'calories', entry?.calories),
    h('div', { class: 'three' }, MACROS.map(([key, label]) => numberField(label, key, entry?.[key], '(g)'))),
    h('div', { class: 'two' },
      numberField('Price', 'price', entry?.price, '(optional)'),
      field('Date', 'date', entry?.date ?? date, null, { type: 'date', required: true })),
    h('div', { class: 'btns', style: 'margin-top:.5rem' },
      h('button', { class: 'btn main', type: 'submit' }, entry ? 'Save changes' : 'Add food'),
      entry && h('button', { class: 'btn', type: 'button', onclick: remove }, 'Delete food')));
  drawChips();

  return [h('div', { class: 'head' }, h('h1', { tabindex: -1 }, entry ? 'Edit Food' : 'Add Food')), !entry && installNote(), form];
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

/* ---------- History ---------- */

async function historyScreen() {
  const [entries, targets] = await Promise.all([db.allEntries(), db.getSetting('targets')]);
  const days = new Map();
  for (const e of entries) days.set(e.date, [...(days.get(e.date) ?? []), e]);
  const sorted = [...days].sort(([a], [b]) => (a < b ? 1 : -1)).map(([date, list]) => ({ date, list, total: totalsOf(list) }));
  const scale = Math.max(targets?.calories ?? 0, ...sorted.map((d) => d.total.calories)) || 1;
  const page = [h('div', { class: 'head' }, h('h1', { tabindex: -1 }, 'History'),
    sorted.length > 0 && h('p', { class: 'soft' }, 'Tap a day to see or change its foods.'))];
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
    list.append(h('li', {}, h('a', { href: `#day/${date}` },
      h('span', {}, h('span', { class: 'name' }, dayName(date)),
        h('div', { class: 'detail num' }, MACROS.map(([k, label]) => `${label} ${whole(total[k])}`).join(', '))),
      h('span', { class: 'cal num' }, whole(total.calories), h('small', {}, hasPrice(foods) ? money(total.price) : 'calories')),
      h('div', { class: 'bar' }, h('i', { style: `width:${total.calories / scale * 100}%` })))));
  }
  return page;
}

/* ---------- Settings ---------- */

async function settingsScreen() {
  const [targets, lastBackup, version] = await Promise.all([db.getSetting('targets'), db.getSetting('lastBackup'), appVersion()]);

  const saveTargets = guard(async (event) => {
    event.preventDefault();
    clearErrors(form);
    const numbers = readNumbers(form, ['calories', 'protein', 'carbs', 'fat']);
    if (!numbers) return;
    await db.putSetting('targets', { ...numbers, updatedAt: Date.now() });
    dirty = false;
    toast('Targets saved');
    applyUpdate();
  }, 'Targets not saved. Try again.');

  const form = h('form', { novalidate: true, onsubmit: saveTargets },
    numberField('Calories', 'calories', targets?.calories),
    h('div', { class: 'three' }, MACROS.map(([key, label]) => numberField(label, key, targets?.[key], '(g)'))),
    h('button', { class: 'btn main', type: 'submit' }, 'Save targets'));

  const picker = h('input', { type: 'file', accept: '.json,application/json', hidden: true, 'aria-label': 'Backup file' });
  picker.addEventListener('change', guard(async () => {
    const file = picker.files[0];
    picker.value = '';
    if (file) await importBackup(file);
  }, 'Import failed. Nothing was changed. Try again.'));

  return [
    h('div', { class: 'head' }, h('h1', { tabindex: -1 }, 'Settings')),
    installNote(),
    h('section', {}, h('h2', {}, 'Daily targets'), h('p', { class: 'soft' }, 'Leave a box empty if you don’t want a target for it.'), form),
    h('section', {}, h('h2', {}, 'Backup'),
      h('p', {}, 'Your food is saved only on this phone. Export a backup now and then, and keep the file somewhere safe.'),
      h('p', { class: 'soft' }, lastBackup ? `Last export: ${longDay(dayKey(new Date(lastBackup)))}` : 'You have not exported a backup yet.'),
      h('div', { class: 'btns' },
        h('button', { class: 'btn', type: 'button', onclick: guard(exportBackup, 'Export failed. Try again.') }, 'Export Backup'),
        h('button', { class: 'btn', type: 'button', onclick: () => picker.click() }, 'Import Backup')),
      picker,
      h('p', { class: 'soft', style: 'margin-top:1rem' }, 'Importing adds to what is here and never removes food. If both have the same item, the newest one is kept. Foods you deleted after making the backup will come back.')),
    h('section', {}, h('h2', {}, 'About'),
      h('p', { class: 'soft' }, version ? `Version ${version}. Works offline and updates itself when you’re online.` : 'Open the app once while online so it can work offline.')),
  ];
}

const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

async function exportBackup() {
  const [entries, targets] = await Promise.all([db.allEntries(), db.getSetting('targets')]);
  const data = { app: APP, format: 1, exportedAt: new Date().toISOString(), targets: targets ?? null, entries };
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
const cleanTime = (n) => (Number.isFinite(n) && n > 0 ? Math.min(n, Date.now()) : 1);
function cleanEntry(e) {
  if (!e || typeof e.id !== 'string' || !/^[\w-]{1,64}$/.test(e.id) || typeof e.name !== 'string' || !e.name.trim()) return null;
  if (!isDay(e.date) || cleanNumber(e.calories) == null) return null;
  return {
    id: e.id, date: e.date, name: e.name.trim().slice(0, 120),
    ...Object.fromEntries(NUMBERS.map((k) => [k, cleanNumber(e[k])])),
    createdAt: cleanTime(e.createdAt), updatedAt: cleanTime(e.updatedAt),
  };
}

async function importBackup(file) {
  let data;
  try { data = JSON.parse(await file.text()); } catch { /* handled just below */ }
  if (data?.app !== APP || !Array.isArray(data.entries)) {
    return toast('That isn’t a Calorie Tracker backup. Nothing was changed.');
  }
  if (data.format !== 1) return toast('That backup is from a newer version. Go online, reopen the app, then try again.');
  const entries = data.entries.map(cleanEntry).filter(Boolean);
  const t = data.targets;
  const targets = t && typeof t === 'object'
    ? { ...Object.fromEntries(['calories', 'protein', 'carbs', 'fat'].map((k) => [k, cleanNumber(t[k])])), updatedAt: cleanTime(t.updatedAt) }
    : null;
  const { added, updated } = await db.mergeBackup(entries, targets);
  const skipped = data.entries.length - entries.length;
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

async function draw() {
  const turn = ++drawing;
  const [route, arg] = location.hash.slice(1).split('/');
  let tab = route;
  let page;
  try {
    if (route === 'add') page = await foodScreen(null, isDay(arg) ? arg : dayKey());
    else if (route === 'history') page = await historyScreen();
    else if (route === 'settings') page = await settingsScreen();
    else if (route === 'day' && isDay(arg)) { tab = arg === dayKey() ? 'today' : 'history'; page = await dayScreen(arg); }
    else {
      const entry = route === 'edit' ? await db.getEntry(arg) : null;
      if (entry) { tab = entry.date === dayKey() ? 'today' : 'history'; page = await foodScreen(entry); }
      else { tab = 'today'; page = await dayScreen(dayKey()); }
    }
  } catch (err) {
    console.error(err);
    page = [h('h1', { tabindex: -1 }, 'Can’t open your saved food'),
      h('p', { class: 'empty' }, 'Close the app completely and open it again. If you are in a private browsing window, use a normal one.')];
  }
  if (turn !== drawing) return; // a newer screen was asked for while this one loaded
  dirty = false;
  shownDay = dayKey();
  $screen.replaceChildren(...page.filter(Boolean));
  for (const link of document.querySelectorAll('.tabs a')) {
    if (link.dataset.tab === tab) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
}
const refresh = draw;

window.addEventListener('hashchange', async () => {
  dirty = false;
  if (applyUpdate()) return;
  await draw();
  window.scrollTo(0, 0);
  $screen.querySelector('h1')?.focus({ preventScroll: true });
});
document.querySelector('.tabs').addEventListener('click', () => { $toast.hidden = true; });
$screen.addEventListener('input', () => { dirty = true; });

/* ---------- Offline use and automatic updates ---------- */

let updateReady = false;
// Switches to a freshly downloaded version, but waits if something is half typed.
function applyUpdate() {
  if (!updateReady || dirty) return false;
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
  if (document.visibilityState !== 'visible') return;
  if (shownDay !== dayKey() && !dirty) refresh(); // opened again on a new day
  checkForUpdate();
});
window.addEventListener('online', checkForUpdate);

draw();
