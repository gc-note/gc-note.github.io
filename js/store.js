import { uid, toast } from './util.js';

let db;
let account = null;
let opening = null;
let lastWarn = 0;
const records = new Map();
const listeners = new Set();

const stalled = () => new Error('Storage is not responding');
const limit = (promise, ms = 20000) => new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(stalled()), ms);
  promise.then((value) => { clearTimeout(timer); resolve(value); }, (error) => { clearTimeout(timer); reject(error); });
});
const wrap = (req) => limit(new Promise((resolve, reject) => {
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
}));
const done = (tx) => limit(new Promise((resolve, reject) => {
  tx.oncomplete = () => resolve();
  tx.onerror = tx.onabort = () => reject(tx.error);
}));

function openOnce(name) {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(name, 1);
    req.onupgradeneeded = () => {
      for (const store of ['records', 'blobs']) req.result.createObjectStore(store, { keyPath: 'id' });
      req.result.createObjectStore('outbox');
      req.result.createObjectStore('meta');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function openWithRetry(name) {
  const attempts = [];
  let opened = null;
  for (let i = 0; i < 4 && !opened; i++) {
    attempts.push(openOnce(name));
    opened = await Promise.race([Promise.any(attempts), new Promise((resolve) => setTimeout(() => resolve(null), 3000))]);
  }
  if (!opened) throw stalled();
  for (const attempt of attempts) attempt.then((other) => { if (other !== opened) other.close(); }, () => {});
  return opened;
}

function connect() {
  if (db) return Promise.resolve(db);
  if (!account) return Promise.reject(new Error('No account is open'));
  opening ??= (async () => {
    const opened = await openWithRetry(`gachon-note:${account}`);
    opened.onclose = () => { if (db === opened) db = null; };
    opened.onversionchange = () => {
      opened.close();
      if (db === opened) db = null;
    };
    db = opened;
    return opened;
  })().finally(() => { opening = null; });
  return opening;
}

async function begin(names, mode) {
  for (let attempt = 0; ; attempt++) {
    const open = await connect();
    try {
      return open.transaction(names, mode);
    } catch (error) {
      if (attempt || error.name !== 'InvalidStateError') throw error;
      db = null;
    }
  }
}
const request = async (name, mode, run) => wrap(run((await begin(name, mode)).objectStore(name)));

export async function open(name) {
  account = name;
  db?.close();
  db = null;
  records.clear();
  await connect();
  for (const r of await request('records', 'readonly', (s) => s.getAll())) records.set(r.id, r);
}

export function wipe(name) {
  account = null;
  db?.close();
  db = null;
  records.clear();
  return new Promise((resolve) => {
    const req = indexedDB.deleteDatabase(`gachon-note:${name}`);
    req.onsuccess = req.onerror = req.onblocked = () => resolve();
  });
}

export const get = (id) => {
  const r = records.get(id);
  return r && !r.del ? r : null;
};
export const all = (kind, filter = () => true) =>
  [...records.values()].filter((r) => r.kind === kind && !r.del && filter(r));
export const everything = () => [...records.values()];

export function onChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
const emit = (changed, remote) => listeners.forEach((fn) => fn(changed, remote));

export function put(list) {
  const stamped = list.map((r) => {
    const prev = records.get(r.id);
    return { ...r, u: Math.max(Date.now(), (prev?.u ?? 0) + 1) };
  });
  for (const r of stamped) records.set(r.id, r);
  emit(stamped, false);
  return (async () => {
    const tx = await begin(['records', 'outbox'], 'readwrite');
    for (const r of stamped) {
      tx.objectStore('records').put(r);
      tx.objectStore('outbox').put(r.u, r.id);
    }
    await done(tx);
  })().catch((error) => {
    console.warn(error);
    if (Date.now() - lastWarn > 6000) {
      lastWarn = Date.now();
      toast('Could not save to this device. Storage may be full');
    }
  });
}

export const patch = (id, fields) => put([{ ...records.get(id), ...fields }]);
export const remove = (ids) => put(ids.filter((id) => records.has(id))
  .map((id) => ({ id, kind: records.get(id).kind, del: true })));

export async function merge(list) {
  const changed = list.filter((r) => !records.has(r.id) || r.u > records.get(r.id).u);
  if (!changed.length) return;
  const tx = await begin('records', 'readwrite');
  for (const r of changed) {
    records.set(r.id, r);
    tx.objectStore('records').put(r);
  }
  await done(tx);
  emit(changed, true);
}

export async function pending() {
  const ids = await request('outbox', 'readonly', (o) => o.getAllKeys());
  return ids.map((id) => records.get(id)).filter(Boolean);
}

export async function clearPending(sent) {
  const tx = await begin('outbox', 'readwrite');
  const box = tx.objectStore('outbox');
  for (const r of sent) {
    const req = box.get(r.id);
    req.onsuccess = () => { if (req.result <= r.u) box.delete(r.id); };
  }
  await done(tx);
}

export async function addBlob(blob, id = uid(), uploaded = false) {
  await request('blobs', 'readwrite', (o) => o.put({ id, blob, uploaded }));
  return id;
}
export const localBlob = (id) => request('blobs', 'readonly', (o) => o.get(id));
export const blobEntries = () => request('blobs', 'readonly', (o) => o.getAll());
export const deleteBlob = (id) => request('blobs', 'readwrite', (o) => o.delete(id));

export const getMeta = (key) => request('meta', 'readonly', (o) => o.get(key));
export const setMeta = (key, value) => request('meta', 'readwrite', (o) => o.put(value, key));
export const deleteMeta = (key) => request('meta', 'readwrite', (o) => o.delete(key));
export const metaList = (prefix) => request('meta', 'readonly', (o) => o.getAll(IDBKeyRange.bound(prefix, `${prefix}\uffff`)));
