// db.js: a small, promise-based wrapper around IndexedDB.
// Every other file talks to storage through these functions, so if the
// storage approach ever changes, only this file needs to change.

const DB_NAME = 'in-browser-job-search';
const DEMO_DB_NAME = 'in-browser-job-search-demo';
const DB_VERSION = 1;

// Demo mode uses a separate database, so demo data can never mix with
// real data. The switch lives in sessionStorage: it belongs to one tab and
// is forgotten when the tab closes.
const DEMO_FLAG = 'in-browser-job-search-demo';

export function isDemo() {
  try {
    return sessionStorage.getItem(DEMO_FLAG) === 'on';
  } catch {
    return false;  // storage blocked: never in demo mode
  }
}

// Switching database needs a fresh page load, so callers reload afterwards.
export function startDemo() {
  sessionStorage.setItem(DEMO_FLAG, 'on');
}

export async function endDemo() {
  sessionStorage.removeItem(DEMO_FLAG);
  if (dbPromise) (await dbPromise).close();
  dbPromise = null;
  await deleteDemoDatabase();
}

// Removes any demo data left behind, for example by closing a demo tab.
export function deleteDemoDatabase() {
  return new Promise((resolve) => {
    const request = indexedDB.deleteDatabase(DEMO_DB_NAME);
    request.onsuccess = () => resolve();
    request.onerror = () => resolve();    // nothing to delete is fine
    request.onblocked = () => resolve();  // another demo tab is open: leave it
  });
}

let dbPromise = null;

// Open the database once and reuse the connection.
// onupgradeneeded runs only when the database is new or DB_VERSION goes up.
// It is the only place the structure (the "object stores") can be changed.
export function openDb() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(isDemo() ? DEMO_DB_NAME : DB_NAME, DB_VERSION);

      request.onupgradeneeded = () => {
        const db = request.result;
        // keyPath names the property that uniquely identifies each record.
        if (!db.objectStoreNames.contains('settings')) {
          db.createObjectStore('settings', { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains('profile')) {
          db.createObjectStore('profile', { keyPath: 'section' });
        }
        if (!db.objectStoreNames.contains('applications')) {
          db.createObjectStore('applications', { keyPath: 'id' });
        }
      };

      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }
  return dbPromise;
}

// Run one action inside a transaction and resolve when the transaction
// has completed, so the caller knows the data really has been written.
async function run(storeName, mode, action) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const request = action(tx.objectStore(storeName));
    tx.oncomplete = () => resolve(request ? request.result : undefined);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export function getItem(storeName, key) {
  return run(storeName, 'readonly', (store) => store.get(key));
}

export function getAll(storeName) {
  return run(storeName, 'readonly', (store) => store.getAll());
}

export function putItem(storeName, value) {
  return run(storeName, 'readwrite', (store) => store.put(value));
}

// Write several records in ONE transaction: either all are saved or none are.
export function putMany(storeName, values) {
  return run(storeName, 'readwrite', (store) => {
    values.forEach((value) => store.put(value));
    return null;
  });
}

export function deleteItem(storeName, key) {
  return run(storeName, 'readwrite', (store) => store.delete(key));
}

// Replace the contents of several stores in ONE transaction, for importing
// a backup. If anything fails, the whole transaction is cancelled and the
// existing data is left exactly as it was.
// data looks like { settings: [...], profile: [...], applications: [...] }.
export async function replaceAll(data) {
  const db = await openDb();
  const storeNames = Object.keys(data);
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeNames, 'readwrite');
    storeNames.forEach((name) => {
      const store = tx.objectStore(name);
      store.clear();
      data[name].forEach((value) => store.put(value));
    });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

// Ask the browser not to clear this site's data when space runs low.
// Returns 'granted', 'denied' or 'unsupported'.
export async function requestPersistence() {
  if (!navigator.storage || !navigator.storage.persist) return 'unsupported';
  if (await navigator.storage.persisted()) return 'granted';
  return (await navigator.storage.persist()) ? 'granted' : 'denied';
}
