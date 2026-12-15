// Synchronous file view for the P2 updater, scoped to a single worker transaction.
import equal from "fast-deep-equal";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
export const isDeepStrictEqual = equal;
export const createHash = () => ({
  update: (raw: string | Uint8Array) => ({
    digest: () =>
      bytesToHex(
        sha256(typeof raw === "string" ? new TextEncoder().encode(raw) : raw),
      ),
  }),
});
export const randomUUID = () => crypto.randomUUID();
export const join = (...parts: string[]) => parts.join("/");
const changed = new Set<string>();
const files = new Map<string, string>();
export const existsSync = (key: string) => files.has(key);
export function readFileSync(key: string) {
  if (!files.has(key)) throw Error("缓存文件缺失");
  return files.get(key)!;
}
export const mkdirSync = () => {};
export function writeFileSync(k: string, v: string) {
  files.set(k, v);
}
export function renameSync(k: string, d: string) {
  changed.add(d);
  files.set(d, readFileSync(k));
  files.delete(k);
}
export async function mount(db: IDBDatabase) {
  files.clear();
  const seed = await (await fetch("seed.json")).json();
  for (const [name, text] of Object.entries(seed))
    files.set("seed/" + name, text as string);
  await new Promise<void>((ok, no) => {
    const tx = db.transaction("public");
    const c = tx.objectStore("public").openCursor();
    c.onsuccess = () => {
      const row = c.result;
      if (row) {
        files.set(String(row.key), row.value);
        row.continue();
      }
    };
    tx.oncomplete = () => ok();
    tx.onabort = () => no(tx.error);
  });
}
export function manifest(id: string) {
  return JSON.parse(
    readFileSync(id ? "live/" + id + ".json" : "seed/manifest.json"),
  );
}
export function commit(db: IDBDatabase) {
  const keep = new Set<string>();
  for (const key of ["live/current.json", "live/previous.json"]) {
    if (!files.has(key)) continue;
    const id = JSON.parse(readFileSync(key)).id;
    const m = manifest(id);
    keep.add(key);
    keep.add("live/" + id + ".json");
    for (const h of [...Object.values(m.files), m.auditDigest])
      if (h) keep.add("live/" + h + ".json");
  }
  return new Promise<void>((ok, no) => {
    const tx = db.transaction("public", "readwrite"),
      s = tx.objectStore("public");
    for (const [k, v] of files)
      if (k.startsWith("live/")) {
        if (!keep.has(k)) {
          s.delete(k);
          files.delete(k);
        } else if (changed.has(k)) s.put(v, k);
      }
    tx.oncomplete = () => {
      changed.clear();
      ok();
    };
    tx.onabort = () => no(tx.error);
  });
}
