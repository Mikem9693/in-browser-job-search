// db.js: a small, promise-based wrapper around IndexedDB.
// Every other file talks to storage through these functions, so if the
// storage approach ever changes, only this file needs to change.

import { migrateRecord } from './stages.js';

const DB_NAME = 'in-browser-job-search';
// Version history:
//   1: the settings, profile and applications stores.
//   2 (6 Dec 2026): application statuses follow the new cycle (stages.js).
const DB_VERSION = 2;

let dbPromise = null;

// Open the database once and reuse the connection.
// onupgradeneeded runs only when the database is new or DB_VERSION goes up.
// It is the only place the structure (the "object stores") can be changed.
export function openDb() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = (event) => {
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
        // From version 1: convert every saved application to the new
        // statuses. This runs inside the upgrade, so if it fails nothing
        // is changed and the database stays at version 1.
        if (event.oldVersion === 1) {
          const store = request.transaction.objectStore('applications');
          store.openCursor().onsuccess = (cursorEvent) => {
            const cursor = cursorEvent.target.result;
            if (!cursor) return;
            cursor.update(migrateRecord(cursor.value));
            cursor.continue();
          };
        }
      };

      // Another tab still has the old version open, so the browser will not
      // upgrade until it closes. Say so instead of waiting silently.
      request.onblocked = () => {
        dbPromise = null;
        reject(new Error('blocked'));
      };
      request.onsuccess = () => {
        const db = request.result;
        // If a newer version opens in another tab, step aside so it can
        // upgrade, and ask the user to reload this one.
        db.onversionchange = () => {
          db.close();
          dbPromise = null;
          document.dispatchEvent(new CustomEvent('storage-outdated'));
        };
        resolve(db);
      };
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
