// Everything the app remembers lives in this one IndexedDB database on the phone.
// Never rename DB_NAME, and only ever ADD to upgrade(): changing either can lose saved food.
const DB_NAME = 'calorie-tracker';
const DB_VERSION = 5;

function upgrade(db, oldVersion) {
  if (oldVersion < 1) {
    db.createObjectStore('entries', { keyPath: 'id' }).createIndex('date', 'date');
    db.createObjectStore('settings', { keyPath: 'key' });
  }
  if (oldVersion < 2) db.createObjectStore('meals', { keyPath: 'id' });
  if (oldVersion < 3) db.createObjectStore('scanned', { keyPath: 'id' }); // foods looked up by barcode; the id is the barcode
  if (oldVersion < 4) { // one for each date: that day's sessions and targets, and the morning weight
    db.createObjectStore('days', { keyPath: 'date' });
    db.createObjectStore('weights', { keyPath: 'date' });
  }
  if (oldVersion < 5) db.createObjectStore('plans', { keyPath: 'date' }); // the meals planned for a date
}

let opening;
function open() {
  opening ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => upgrade(req.result, e.oldVersion);
    req.onsuccess = () => {
      const db = req.result;
      const forget = () => { opening = undefined; };
      db.onversionchange = () => { db.close(); forget(); };
      db.onclose = forget;
      resolve(db);
    };
    req.onerror = () => { opening = undefined; reject(req.error); };
  });
  return opening;
}

// Runs work(tx) in one all-or-nothing transaction. If work returns a request, gives back its result.
async function run(stores, mode, work) {
  let tx;
  try {
    tx = (await open()).transaction(stores, mode);
  } catch (err) {
    if (err?.name !== 'InvalidStateError') throw err;
    opening = undefined; // phones sometimes drop the connection in the background
    tx = (await open()).transaction(stores, mode);
  }
  return new Promise((resolve, reject) => {
    const req = work(tx);
    tx.oncomplete = () => resolve(req?.result);
    tx.onabort = tx.onerror = () => reject(tx.error ?? new Error('Saving failed'));
  });
}

const inOrder = (list) => list.sort((a, b) => a.createdAt - b.createdAt);

export const getEntry = (id) => run('entries', 'readonly', (tx) => tx.objectStore('entries').get(id));
export const allEntries = async () => inOrder(await run('entries', 'readonly', (tx) => tx.objectStore('entries').getAll()));
export const entriesOn = async (date) =>
  inOrder(await run('entries', 'readonly', (tx) => tx.objectStore('entries').index('date').getAll(date)));
export const putEntry = (entry) => run('entries', 'readwrite', (tx) => { tx.objectStore('entries').put(entry); });
export const deleteEntry = (id) => run('entries', 'readwrite', (tx) => { tx.objectStore('entries').delete(id); });

export const getMeal = (id) => run('meals', 'readonly', (tx) => tx.objectStore('meals').get(id));
export const allMeals = async () => inOrder(await run('meals', 'readonly', (tx) => tx.objectStore('meals').getAll()));
export const putMeal = (meal) => run('meals', 'readwrite', (tx) => { tx.objectStore('meals').put(meal); });
export const deleteMeal = (id) => run('meals', 'readwrite', (tx) => { tx.objectStore('meals').delete(id); });

export const getScanned = (id) => run('scanned', 'readonly', (tx) => tx.objectStore('scanned').get(id));
export const allScanned = async () => inOrder(await run('scanned', 'readonly', (tx) => tx.objectStore('scanned').getAll()));
export const putScanned = (food) => run('scanned', 'readwrite', (tx) => { tx.objectStore('scanned').put(food); });

const byDate = (list) => list.sort((a, b) => (a.date < b.date ? -1 : 1));
export const getDay = (date) => run('days', 'readonly', (tx) => tx.objectStore('days').get(date));
export const allDays = async () => byDate(await run('days', 'readonly', (tx) => tx.objectStore('days').getAll()));
// Days that have ended, and the profile that says how far this got, together or not at all.
export const putDays = (days, profile) => run(['days', 'settings'], 'readwrite', (tx) => {
  for (const day of days) tx.objectStore('days').put(day);
  tx.objectStore('settings').put({ key: 'profile', value: profile });
});
export const allWeights = async () => byDate(await run('weights', 'readonly', (tx) => tx.objectStore('weights').getAll()));
export const putWeight = (weight) => run('weights', 'readwrite', (tx) => { tx.objectStore('weights').put(weight); });
export const deleteWeight = (date) => run('weights', 'readwrite', (tx) => { tx.objectStore('weights').delete(date); });

export const getPlan = (date) => run('plans', 'readonly', (tx) => tx.objectStore('plans').get(date));
export const allPlans = async () => byDate(await run('plans', 'readonly', (tx) => tx.objectStore('plans').getAll()));
export const putPlan = (plan) => run('plans', 'readwrite', (tx) => { tx.objectStore('plans').put(plan); });
export const deletePlan = (date) => run('plans', 'readwrite', (tx) => { tx.objectStore('plans').delete(date); });

export const getSetting = async (key) => (await run('settings', 'readonly', (tx) => tx.objectStore('settings').get(key)))?.value;
export const putSetting = (key, value) => run('settings', 'readwrite', (tx) => { tx.objectStore('settings').put({ key, value }); });

// Adds a backup to what is already here. Nothing is removed; if both have the same item, the newest one wins.
export async function mergeBackup({ entries, meals, scanned, targets, leaveOut, days, weights, profile, plans, powder, cheat, supplements, taken, marks }) {
  const count = { added: 0, updated: 0 };
  await run(['entries', 'meals', 'scanned', 'days', 'weights', 'plans', 'settings'], 'readwrite', (tx) => {
    for (const [name, items] of [['entries', entries], ['meals', meals], ['scanned', scanned], ['days', days], ['weights', weights], ['plans', plans]]) {
      const store = tx.objectStore(name);
      for (const item of items) {
        const req = store.get(item.id ?? item.date);
        req.onsuccess = () => {
          if (req.result && !(item.updatedAt > req.result.updatedAt)) return;
          if (name !== 'days') count[req.result ? 'updated' : 'added']++; // the app makes those itself
          store.put(item);
        };
      }
    }
    const settings = tx.objectStore('settings');
    for (const [key, value] of [['targets', targets], ['powder', powder]]) {
      if (!value) continue;
      const req = settings.get(key);
      req.onsuccess = () => {
        if (!req.result || value.updatedAt > req.result.value.updatedAt) settings.put({ key, value });
      };
    }
    if (profile) {
      const req = settings.get('profile');
      req.onsuccess = () => {
        const here = req.result?.value;
        if (here && !(profile.updatedAt > here.updatedAt)) return;
        settings.put({ key: 'profile', value: { ...profile, settled: here?.settled > profile.settled ? here.settled : profile.settled } }); // days that are already saved stay as they are
      };
    }
    // The first day with marks: the earliest of both.
    if (marks) {
      const req = settings.get('marks');
      req.onsuccess = () => { if (!(req.result?.value <= marks)) settings.put({ key: 'marks', value: marks }); };
    }
    // Cheat days, each date by itself.
    if (Object.keys(cheat).length) {
      const req = settings.get('cheat');
      req.onsuccess = () => {
        const both = { ...req.result?.value };
        for (const [date, d] of Object.entries(cheat)) if (!both[date] || d.updatedAt > both[date].updatedAt) both[date] = d;
        settings.put({ key: 'cheat', value: both });
      };
    }
    // Supplements, each by itself, and each tick by itself.
    if (supplements.length) {
      const req = settings.get('supplements');
      req.onsuccess = () => {
        const both = new Map((req.result?.value ?? []).map((s) => [s.id, s]));
        for (const s of supplements) if (!both.has(s.id) || s.updatedAt > both.get(s.id).updatedAt) both.set(s.id, s);
        settings.put({ key: 'supplements', value: [...both.values()] });
      };
    }
    if (Object.keys(taken).length) {
      const req = settings.get('taken');
      req.onsuccess = () => {
        const both = { ...req.result?.value };
        for (const [date, ticks] of Object.entries(taken)) {
          both[date] = { ...both[date] };
          for (const [id, t] of Object.entries(ticks)) if (!both[date][id] || t.updatedAt > both[date][id].updatedAt) both[date][id] = t;
        }
        settings.put({ key: 'taken', value: both });
      };
    }
    // What Suggest a meal leaves out. Never suggest keeps every word from both, so importing can't bring back something the owner avoids.
    if (leaveOut) {
      const req = settings.get('leaveOut');
      req.onsuccess = () => {
        const here = req.result?.value;
        const newest = !here || leaveOut.updatedAt > here.updatedAt ? leaveOut : here;
        settings.put({ key: 'leaveOut', value: { ...newest, never: [...new Set([...(here?.never ?? []), ...leaveOut.never])] } });
      };
    }
  });
  return count;
}
