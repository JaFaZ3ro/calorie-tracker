// Everything the app remembers lives in this one IndexedDB database on the phone.
// Never rename DB_NAME, and only ever ADD to upgrade(): changing either can lose saved food.
const DB_NAME = 'calorie-tracker';
const DB_VERSION = 1;

function upgrade(db, oldVersion) {
  if (oldVersion < 1) {
    db.createObjectStore('entries', { keyPath: 'id' }).createIndex('date', 'date');
    db.createObjectStore('settings', { keyPath: 'key' });
  }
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

export const getSetting = async (key) => (await run('settings', 'readonly', (tx) => tx.objectStore('settings').get(key)))?.value;
export const putSetting = (key, value) => run('settings', 'readwrite', (tx) => { tx.objectStore('settings').put({ key, value }); });

// Adds a backup to what is already here. Nothing is removed; if both have the same item, the newest one wins.
export async function mergeBackup(entries, targets) {
  const count = { added: 0, updated: 0 };
  await run(['entries', 'settings'], 'readwrite', (tx) => {
    const store = tx.objectStore('entries');
    for (const entry of entries) {
      const req = store.get(entry.id);
      req.onsuccess = () => {
        if (!req.result) count.added++;
        else if (entry.updatedAt > req.result.updatedAt) count.updated++;
        else return;
        store.put(entry);
      };
    }
    if (targets) {
      const settings = tx.objectStore('settings');
      const req = settings.get('targets');
      req.onsuccess = () => {
        if (!req.result || targets.updatedAt > req.result.value.updatedAt) settings.put({ key: 'targets', value: targets });
      };
    }
  });
  return count;
}
