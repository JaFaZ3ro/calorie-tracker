// Scanned foods: reading a barcode with the camera, asking Open Food Facts about it, and making sense of the answer.
// Only the barcode number leaves the phone. The camera picture never does.

/* ---------- Barcode numbers ---------- */

const checks = (code) => [...code].reverse().reduce((sum, d, i) => sum + d * (i % 2 ? 3 : 1), 0) % 10 === 0; // the last digit confirms the others
// Short US barcodes (UPC-E) are a squeezed 12 digit one.
function unsqueeze(c) {
  const [n, a, b, d, e, f, g, last] = c;
  const middle = g < 3 ? `${a}${b}${g}0000${d}${e}${f}` : g === '3' ? `${a}${b}${d}00000${e}${f}` : g === '4' ? `${a}${b}${d}${e}00000${f}` : `${a}${b}${d}${e}${f}0000${g}`;
  return n + middle + last;
}
// One spelling for each barcode, the way Open Food Facts does it. Null if a digit must be wrong.
export function tidyCode(text) {
  let code = String(text ?? '').replace(/[\s-]/g, '');
  if (!/^\d{8,14}$/.test(code) || !checks(code)) return null;
  code = code.replace(/^0+/, '');
  if (!code) return null;
  return code.length <= 8 ? code.padStart(8, '0') : code.padStart(13, '0');
}

// The same for a number typed by hand. Eight digits starting with 0 or 1 are nearly always a short US barcode; the camera tells them apart by itself.
export function typedCode(text) {
  const code = text.replace(/[\s-]/g, '');
  return (/^[01]\d{7}$/.test(code) && tidyCode(unsqueeze(code))) || tidyCode(code);
}

/* ---------- Camera ---------- */

let reader;
// The reader (lib/zxing) is the same on every phone, because Safari has none of its own.
function loadReader() {
  reader ??= import('../lib/zxing/reader/index.js').then(async (lib) => {
    await lib.prepareZXingModule({ overrides: { locateFile: () => new URL('../lib/zxing/zxing_reader.wasm', import.meta.url).href }, fireImmediately: true });
    return lib.readBarcodes;
  }).catch((err) => { reader = undefined; throw err; });
  return reader;
}

let stream = null;
let run = 0;
export function stopCamera() {
  run++;
  stream?.getTracks().forEach((track) => track.stop());
  stream = null;
}

// Shows the camera in the video and calls found(code) once, when the same barcode was read twice in a row.
export async function startCamera(video, found) {
  stopCamera();
  const mine = run;
  if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error('No camera'), { name: 'NotFoundError' });
  const reading = loadReader();
  reading.catch(() => {}); // reported below, once the camera is on
  const opened = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } } });
  if (mine !== run || !video.isConnected) { opened.getTracks().forEach((track) => track.stop()); return null; } // left the screen meanwhile
  stream = opened;
  video.muted = true; // iPhones only play a video by itself when it is muted
  video.srcObject = opened;
  try {
    await video.play();
    const read = await reading;
    look(video, read, found, mine);
  } catch (err) {
    if (mine !== run) return null; // leaving the screen stops the video, which is not a problem
    stopCamera();
    throw err;
  }
  return opened.getVideoTracks()[0];
}

async function look(video, read, found, mine) {
  const canvas = document.createElement('canvas');
  const pen = canvas.getContext('2d', { willReadFrequently: true });
  let last = null;
  while (mine === run) {
    if (video.videoWidth) {
      const scale = Math.min(1, 1920 / Math.max(video.videoWidth, video.videoHeight));
      canvas.width = Math.round(video.videoWidth * scale);
      canvas.height = Math.round(video.videoHeight * scale);
      pen.drawImage(video, 0, 0, canvas.width, canvas.height);
      let code = null;
      try {
        const [hit] = await read(pen.getImageData(0, 0, canvas.width, canvas.height), { formats: ['EAN13', 'EAN8', 'UPCA', 'UPCE'], tryHarder: true, tryInvert: false, maxNumberOfSymbols: 1 });
        code = hit?.isValid ? tidyCode(hit.text) : null;
      } catch (err) { console.warn('Could not read this picture', err); }
      if (mine !== run) return;
      if (code && code === last) { stopCamera(); found(code); return; }
      if (code) last = code;
    }
    await new Promise((done) => { setTimeout(done, 120); });
  }
}

/* ---------- Open Food Facts ---------- */

const FIELDS = 'code,product_name,product_name_en,brands,product_quantity,product_quantity_unit,serving_size,serving_quantity,serving_quantity_unit,nutrition';

// Gives back { food } or { problem: 'missing' | 'offline' | 'busy' }.
export async function askOpenFoodFacts(code) {
  if (navigator.onLine === false) return { problem: 'offline' };
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 12000);
  try {
    const res = await fetch(`https://world.openfoodfacts.org/api/v3.6/product/${code}.json?fields=${FIELDS}&app_name=calorie-tracker`, { signal: stop.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
    if (res.status === 404) return { problem: 'missing' };
    if (!res.ok) return { problem: 'busy' };
    const { product } = await res.json();
    return product ? { food: fromOpenFoodFacts(product, code) } : { problem: 'missing' };
  } catch (err) {
    console.warn('Open Food Facts did not answer', err);
    return { problem: navigator.onLine === false || !stop.signal.aborted ? 'offline' : 'busy' };
  } finally { clearTimeout(timer); }
}

export const KEYS = ['calories', 'protein', 'carbs', 'fat'];
const KJ = 4.184; // kilojoules in one kcal
const scale = (numbers, times) => Object.fromEntries(KEYS.map((k) => [k, numbers[k] == null ? null : numbers[k] * times]));
const howMany = (numbers) => KEYS.filter((k) => numbers?.[k] != null).length;
const positive = (n) => (n !== null && n !== '' && Number(n) > 0 && Number(n) <= 10000 ? Number(n) : null);
const plainText = (t) => String(t ?? '').replace(/&(quot|amp|lt|gt|#0?39|apos);/g, (_, c) => ({ quot: '"', amp: '&', lt: '<', gt: '>' }[c] ?? '\'')).replace(/\s+/g, ' ').trim();

// A number somebody read off the package. "~" marks one worked out or guessed from the ingredients: those are never used.
function stated(nutrient, unit) {
  const { value, modifier } = nutrient ?? {};
  if (value == null || value === '' || !(Number(value) >= 0) || (modifier && !['<', '<=', '≤', '='].includes(modifier))) return null;
  if (nutrient.unit === unit) return Number(value);
  return unit === 'g' && nutrient.unit === 'mg' ? Number(value) / 1000 : null;
}

// One set of numbers from the answer: kcal, never kJ. If the package only gave kJ, it is turned into kcal.
function readSet(set) {
  const n = set.nutrients ?? {};
  const kcal = stated(n['energy-kcal'], 'kcal');
  const kj = stated(n['energy-kj'], 'kJ') ?? stated(n.energy, 'kJ');
  const out = {
    calories: kcal ?? (kj == null ? null : kj / KJ),
    protein: stated(n.proteins, 'g'), carbs: stated(n['carbohydrates-total'], 'g') ?? stated(n.carbohydrates, 'g'), fat: stated(n.fat, 'g'),
  };
  const info = { per: set.per, amount: positive(set.per_quantity), unit: ['g', 'ml'].includes(set.per_unit) ? set.per_unit : null, fiber: stated(n.fiber, 'g') ?? 0, fromKj: kcal == null && kj != null, looksKj: false };
  // Somebody typed kJ into the kcal box: then "kcal" is about 4 times what the protein, carbs and fat add up to.
  if (kcal != null && howMany(out) === 4) {
    const expected = 4 * out.protein + 4 * out.carbs + 9 * out.fat;
    if (expected > 5 && kcal / expected > 3.6 && kcal / expected < 4.8) { out.calories = null; info.looksKj = true; }
  }
  return { ...info, numbers: out };
}

// Do the calories fit with 4, 4 and 9 per gram? Labels round, and some count fibre and others don't, so this is loose.
function addsUp({ numbers: { calories, protein, carbs, fat }, fiber }) {
  if ([calories, protein, carbs, fat].includes(null)) return true;
  const most = 4 * protein + 4 * carbs + 9 * fat + 2 * fiber;
  const least = Math.max(0, most - 6 * fiber);
  const room = 15 + calories * 0.2;
  return calories >= least - room && calories <= most + room;
}

// What is kept for a scanned food:
// { id: the barcode, name, unit: 'g' or 'ml', per100: numbers or null, serving: numbers or null, size: { label, amount } or null, pack, source, notes }
export function fromOpenFoodFacts(product, code) {
  const notes = [];
  const all = (product.nutrition?.input_sets ?? []).filter((s) => s?.nutrients && s.source !== 'estimate');
  const sold = all.filter((s) => s.preparation !== 'prepared');
  const prepared = !sold.some((s) => howMany(readSet(s).numbers));
  const sets = (prepared ? all : sold).map((s) => ({ ...readSet(s), rank: { manufacturer: 0, packaging: 1 }[s.source] ?? 2 }));
  if (prepared && sets.some((s) => howMany(s.numbers))) notes.push('These numbers are for the food once it is prepared.');
  const best = (kind) => sets.filter((s) => kind.includes(s.per) && howMany(s.numbers))
    .sort((a, b) => howMany(b.numbers) - howMany(a.numbers) || a.fromKj - b.fromKj || a.rank - b.rank)[0] ?? null;
  let hundred = best(['100g', '100ml']);
  let serving = best(['serving']);

  // How big is a serving, and is this food weighed or poured?
  const said = prepared ? null : positive(product.serving_quantity);
  let amount = said ?? serving?.amount ?? null;
  const servingUnit = (said ? product.serving_quantity_unit : serving?.unit) || 'g';
  const packUnit = product.product_quantity_unit;
  // Drinks are often filed under "100g" although the package says 100 ml.
  const unit = hundred?.per === '100ml' || servingUnit === 'ml' || (packUnit === 'ml' && !amount) ? 'ml' : 'g';
  if (servingUnit !== unit) amount = null; // grams can't be turned into ml without guessing

  // Impossible for any food, so left out and asked for.
  if (hundred) {
    const n = hundred.numbers;
    if (n.calories > 930) n.calories = null;
    for (const k of ['protein', 'carbs', 'fat']) if (n[k] > (unit === 'ml' ? 150 : 100.5)) n[k] = null;
  }
  // Both given for the same food: they should agree. If only one of them adds up, the other is dropped.
  if (hundred && serving && amount) {
    const should = scale(hundred.numbers, amount / 100);
    const apart = KEYS.some((k) => should[k] != null && serving.numbers[k] != null && Math.abs(should[k] - serving.numbers[k]) > Math.max(k === 'calories' ? 12 : 1.2, 0.2 * Math.max(should[k], serving.numbers[k])));
    if (apart) {
      const [h, s] = [addsUp(hundred) && howMany(hundred.numbers) === 4, addsUp(serving) && howMany(serving.numbers) === 4];
      if (h && !s) serving = null;
      else if (s && !h) hundred = null;
      else notes.push('The numbers for a serving and for 100 don’t agree with each other. Check them against the label.');
    } else {
      // They agree, so each can fill the other's gaps.
      const back = scale(serving.numbers, 100 / amount);
      for (const k of KEYS) { const [a, b] = [hundred.numbers[k], serving.numbers[k]]; hundred.numbers[k] ??= b == null ? null : back[k]; serving.numbers[k] ??= a == null ? null : should[k]; }
    }
  }
  const used = [hundred, serving].filter(Boolean);
  if (used.some((s) => s.fromKj)) notes.push('The label only gave kJ, so the calories were worked out from that (4.184 kJ is 1 calorie).');
  if (sets.some((s) => s.looksKj) && used.some((s) => s.numbers.calories == null)) notes.push('The calories listed look like kJ, so they were left out.');
  if (used.some((s) => !addsUp(s))) notes.push('The calories don’t fit with the protein, carbs and fat. That can be right for alcohol or sweeteners, but check the label.');

  const brands = plainText(product.brands).split(',').map((b) => b.trim()).filter(Boolean);
  const title = plainText(product.product_name_en) || plainText(product.product_name);
  const named = brands.some((b) => title.toLowerCase().includes(b.split(' ')[0].toLowerCase())); // the name already says the brand
  const name = (title && brands.length && !named ? `${brands[0]} ${title}` : title || brands[0] || '').slice(0, 120);
  const size = !prepared && plainText(product.serving_size).slice(0, 60);
  const pack = packUnit === unit ? positive(product.product_quantity) : null;
  return {
    id: code, name, unit, per100: hundred && scale(hundred.numbers, 1), serving: serving && scale(serving.numbers, 1),
    size: serving || amount ? { label: servingLabel(size, amount, unit), amount } : null,
    pack, source: `Open Food Facts (barcode ${code})`, notes,
  };
}

const short = (n) => Math.round(n * 10) / 10;
// "1 tbsp (15 g)" is kept as it is; a bare "28 g" becomes "1 serving (28 g)".
export function servingLabel(text, amount, unit) {
  if (text && /[a-z]{3}/i.test(text)) return /\d ?(g|ml)\b/i.test(text) || !amount ? text : `${text} (${short(amount)} ${unit})`;
  return amount ? `1 serving (${short(amount)} ${unit})` : '1 serving';
}

// The amounts to choose from. "of" holds the numbers it counts from, so the label's own numbers are used where there are any.
export function scannedPortions({ unit, per100, serving, size, pack }) {
  const base = per100 ?? (serving && size?.amount ? scale(serving, 100 / size.amount) : null);
  const list = [];
  if (serving || (size && base)) list.push(serving ? { label: size?.label ?? '1 serving', times: 1, of: serving } : { label: size.label, times: size.amount / 100, of: base });
  if (base) {
    if (pack && pack !== size?.amount) list.push({ label: `Whole package (${short(pack)} ${unit})`, times: pack / 100, of: base });
    list.push({ label: unit === 'ml' ? 'Millilitres (type the amount)' : 'Grams (type the weight)', times: 0.01, of: base, grams: true, unit });
  }
  return list;
}

export const isComplete = (food) => Boolean(food.name) && [food.per100, food.serving].some((n) => howMany(n) === 4);
// The numbers to start from when typing in what is missing, and the amount they are for.
export function labelStart(food) {
  const useServing = food?.serving && howMany(food.serving) >= howMany(food.per100);
  const numbers = (useServing ? food.serving : food?.per100) ?? {};
  const amount = useServing ? food.size?.amount : food?.per100 ? 100 : food?.size?.amount;
  return { amount: amount ?? '', unit: food?.unit ?? 'g', numbers };
}
// A food whose numbers were typed in from its label. was: what was known before, if anything.
export function fromLabel(was, { id, name, amount, unit, numbers }) {
  const hundred = amount === 100;
  const sameSize = was?.unit === unit && was.size && (hundred ? was.size.amount : was.size.amount === amount);
  const size = sameSize ? was.size : hundred || !amount ? null : { label: servingLabel('', amount, unit), amount };
  const typed = `Typed in by you from the label (barcode ${id})`;
  const known = was?.source?.startsWith('Open Food Facts') && (howMany(was.per100) || howMany(was.serving));
  return {
    id, name, unit, per100: hundred ? numbers : null, serving: hundred ? null : numbers, size,
    pack: was?.unit === unit ? was.pack ?? null : null,
    source: known ? `Open Food Facts (barcode ${id}), with numbers typed in by you` : typed, notes: [],
  };
}
