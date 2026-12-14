import Dexie from "dexie";

// Same DB name, store names, and keyPaths as the original hand-rolled
// IndexedDB schema, so any data from the prior prototype still opens here.
// "orbs" is the app's old name. Don't rename it: a new name opens an empty
// database and every device loses whatever hasn't synced yet.
export const db = new Dexie("orbs");
db.version(1).stores({
  meta: "key",
  interests: "id",
  photos: "id",
  entries: "id",
});

// A save on this device can fail: the phone is out of space, or the browser
// is refusing storage (some private modes). Most saves aren't waited on, so
// a failure used to pass silently: the screen showed the change, and it was
// gone the next time the app opened. Now every failure is reported to
// whoever is listening (App shows a message), at most once a minute so a
// burst of failed saves is one message.
const failureListeners = new Set();
let lastFailureAt = -Infinity;
const FAILURE_QUIET_MS = 60000;

/** @param {(err: unknown) => void} fn  @returns {() => void} stop listening */
export function onStorageFailure(fn) {
  failureListeners.add(fn);
  return () => { failureListeners.delete(fn); };
}

/** @param {unknown} err */
export function reportStorageFailure(err) {
  console.error("Saving on this device failed:", err);
  const now = Date.now();
  if (now - lastFailureAt < FAILURE_QUIET_MS) return;
  lastFailureAt = now;
  failureListeners.forEach((fn) => fn(err));
}

// Reported rather than thrown: nearly every caller fires and forgets, and an
// unhandled rejection would only reach the console. Resolves to false.
function reported(promise) {
  return promise.catch((err) => { reportStorageFailure(err); return false; });
}

export function getAll(store) {
  return db[store].toArray();
}

export function get(store, id) {
  return db[store].get(id);
}

export function put(store, obj) {
  return reported(db[store].put(obj));
}

export function del(store, id) {
  return reported(db[store].delete(id));
}

export function clearAll() {
  return Promise.all(["meta", "interests", "photos", "entries"].map((s) => db[s].clear()));
}

// Everything the user planted, but not the `meta` row that holds their
// profile — see StoreContext's clearGarden for why the two differ.
export function clearGarden() {
  return Promise.all(["interests", "photos", "entries"].map((s) => db[s].clear()));
}
