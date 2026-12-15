export const openDB = () =>
  new Promise<IDBDatabase>((ok, no) => {
    const req = indexedDB.open("gbp-team", 2);
    req.onupgradeneeded = () => {
      for (const name of [
        "public",
        "profiles",
        "history",
        "images",
        "charts",
        "jobs",
      ])
        if (!req.result.objectStoreNames.contains(name))
          req.result.createObjectStore(name);
    };
    req.onsuccess = () => ok(req.result);
    req.onerror = () => no(req.error);
  });
export async function store<T = any>(
  db: IDBDatabase,
  name: string,
  fn: (s: IDBObjectStore) => IDBRequest,
  write = false,
) {
  return new Promise<T>((ok, no) => {
    const tx = db.transaction(name, write ? "readwrite" : "readonly");
    const r = fn(tx.objectStore(name));
    tx.oncomplete = () => ok(r.result);
    tx.onabort = () => no(tx.error);
  });
}
