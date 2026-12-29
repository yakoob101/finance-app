// Minimal promise wrapper over IndexedDB. One database per profile; all data stays on this device.
import { announceChange } from "./sync";
export const PROFILE_STORES = ["accounts","transactions","valuations","categories","budgets","recurring","rules","settings","photos"] as const;
export type StoreName = typeof PROFILE_STORES[number];
const META_DB = "fin-meta";
const META_VERSION = 2;
const profileDbName = (id: string) => `fin-profile-${id}`;
const PROFILE_VERSION = 2;

const wrap = <T>(r: IDBRequest<T>) => new Promise<T>((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const done = (tx: IDBTransaction) => new Promise<void>((res, rej) => { tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error ?? new Error("Database write failed")); tx.onabort = () => rej(tx.error ?? new Error("Database write aborted")); });

// One cached connection per database, so a profile can be deleted cleanly (open connections block deletion).
const conns = new Map<string, Promise<IDBDatabase>>();
function open(name: string, stores: readonly string[], version = 1): Promise<IDBDatabase> {
  const cached = conns.get(name);
  if (cached) return cached;
  const p = new Promise<IDBDatabase>((res, rej) => {
    const req = indexedDB.open(name, version);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const s of stores) if (!db.objectStoreNames.contains(s)) db.createObjectStore(s, { keyPath: "id" });
      if (stores.includes("photos")) {
        const photos = req.transaction!.objectStore("photos");
        if (!photos.indexNames.contains("itemId")) photos.createIndex("itemId", "itemId");
      }
    };
    req.onsuccess = () => { req.result.onversionchange = () => { req.result.close(); conns.delete(name); }; res(req.result); };
    req.onerror = () => { conns.delete(name); rej(req.error); };
  });
  conns.set(name, p);
  return p;
}
export const openMeta = () => open(META_DB, ["profiles", "app", "snapshots"], META_VERSION);
export const openProfile = (id: string) => open(profileDbName(id), PROFILE_STORES, PROFILE_VERSION);

export class Store<T extends { id: string }> {
  constructor(private db: IDBDatabase, private name: string) {}
  private os(mode: IDBTransactionMode) { return this.db.transaction(this.name, mode).objectStore(this.name); }
  private write(fn: (os: IDBObjectStore) => void) {
    const tx = this.db.transaction(this.name, "readwrite");
    try { fn(tx.objectStore(this.name)); } catch (e) { tx.abort(); return Promise.reject(e); }
    return done(tx).then(() => { announceChange(); });
  }
  put(v: T) { return this.write(os => os.put(v)); }
  putMany(vs: T[]) { return this.write(os => { for (const v of vs) os.put(v); }); }
  get(id: string) { return wrap(this.os("readonly").get(id)) as Promise<T | undefined>; }
  all() { return wrap(this.os("readonly").getAll()) as Promise<T[]>; }
  allBy(index: string, value: IDBValidKey) { return wrap(this.os("readonly").index(index).getAll(value)) as Promise<T[]>; }
  delete(id: string) { return this.write(os => os.delete(id)); }
  deleteMany(ids: string[]) { return this.write(os => { for (const id of ids) os.delete(id); }); }
}
/** Asks the browser not to evict this site's data automatically. Best effort: not all browsers grant it. */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (typeof navigator === "undefined" || !navigator.storage?.persist) return false;
    return (await navigator.storage.persisted?.()) || (await navigator.storage.persist());
  } catch { return false; }
}
export async function isStoragePersisted(): Promise<boolean> {
  try { return (await navigator.storage?.persisted?.()) ?? false; } catch { return false; }
}
/** How many bytes this site uses, and the browser's allowance if it reports one. */
export async function storageUsage(): Promise<{ usage: number; quota: number } | null> {
  try { const e = await navigator.storage?.estimate?.(); return e && typeof e.usage === "number" ? { usage: e.usage, quota: e.quota ?? 0 } : null; } catch { return null; }
}
export async function deleteProfileDb(id: string) {
  const name = profileDbName(id), c = conns.get(name);
  if (c) { (await c).close(); conns.delete(name); }
  await new Promise<void>((res, rej) => {
    const r = indexedDB.deleteDatabase(name); r.onsuccess = () => res(); r.onerror = () => rej(r.error); r.onblocked = () => rej(new Error("Another tab or window still has this profile open. Close it and try again."));
  });
}
