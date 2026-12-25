// Minimal promise wrapper over IndexedDB. One database per profile; all data stays on this device.
export const PROFILE_STORES = ["accounts","transactions","valuations","categories","budgets","recurring","rules","settings","photos"] as const;
export type StoreName = typeof PROFILE_STORES[number];
const META_DB = "fin-meta";
const profileDbName = (id: string) => `fin-profile-${id}`;

const wrap = <T>(r: IDBRequest<T>) => new Promise<T>((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

// One cached connection per database, so a profile can be deleted cleanly (open connections block deletion).
const conns = new Map<string, Promise<IDBDatabase>>();
function open(name: string, stores: readonly string[]): Promise<IDBDatabase> {
  const cached = conns.get(name);
  if (cached) return cached;
  const p = new Promise<IDBDatabase>((res, rej) => {
    const req = indexedDB.open(name, 1);
    req.onupgradeneeded = () => stores.forEach(s => req.result.createObjectStore(s, { keyPath: "id" }));
    req.onsuccess = () => { req.result.onversionchange = () => { req.result.close(); conns.delete(name); }; res(req.result); };
    req.onerror = () => { conns.delete(name); rej(req.error); };
  });
  conns.set(name, p);
  return p;
}
export const openMeta = () => open(META_DB, ["profiles", "app"]);
export const openProfile = (id: string) => open(profileDbName(id), PROFILE_STORES);

export class Store<T extends { id: string }> {
  constructor(private db: IDBDatabase, private name: string) {}
  private os(mode: IDBTransactionMode) { return this.db.transaction(this.name, mode).objectStore(this.name); }
  put(v: T) { return wrap(this.os("readwrite").put(v)); }
  get(id: string) { return wrap(this.os("readonly").get(id)) as Promise<T | undefined>; }
  all() { return wrap(this.os("readonly").getAll()) as Promise<T[]>; }
  delete(id: string) { return wrap(this.os("readwrite").delete(id)); }
}
export async function deleteProfileDb(id: string) {
  const name = profileDbName(id), c = conns.get(name);
  if (c) { (await c).close(); conns.delete(name); }
  await new Promise<void>((res, rej) => {
    const r = indexedDB.deleteDatabase(name); r.onsuccess = () => res(); r.onerror = () => rej(r.error);
  });
}
