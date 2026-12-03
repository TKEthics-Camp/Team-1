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

export function getAll(store) {
  return db[store].toArray();
}

export function get(store, id) {
  return db[store].get(id);
}

export function put(store, obj) {
  return db[store].put(obj);
}

export function del(store, id) {
  return db[store].delete(id);
}

export function clearAll() {
  return Promise.all(["meta", "interests", "photos", "entries"].map((s) => db[s].clear()));
}

// Everything the user planted, but not the `meta` row that holds their
// profile — see StoreContext's clearGarden for why the two differ.
export function clearGarden() {
  return Promise.all(["interests", "photos", "entries"].map((s) => db[s].clear()));
}
