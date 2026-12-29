import { openMeta, openProfile, Store, deleteProfileDb, type StoreName } from "./storage";
import { announceChange } from "./sync";

export interface Profile { id: string; name: string; createdAt: string }
interface AppState { id: "active"; profileId: string | null }

async function profiles() { return new Store<Profile>(await openMeta(), "profiles"); }
async function app() { return new Store<AppState>(await openMeta(), "app"); }

export async function createProfile(name: string): Promise<Profile> {
  const clean = name.trim();
  if (!clean) throw new Error("Profile name is required");
  const existing = await listProfiles();
  if (existing.some(p => p.name.toLowerCase() === clean.toLowerCase())) throw new Error(`A profile named "${clean}" already exists`);
  const p: Profile = { id: crypto.randomUUID(), name: clean, createdAt: new Date().toISOString() };
  await (await profiles()).put(p);
  if (!(await getActiveProfileId())) await setActiveProfile(p.id);
  return p;
}
export async function listProfiles(): Promise<Profile[]> {
  return (await (await profiles()).all()).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}
export async function renameProfile(id: string, name: string) {
  const s = await profiles(), p = await s.get(id);
  if (!p) throw new Error("Profile not found");
  const clean = name.trim();
  if (!clean) throw new Error("Profile name is required");
  if ((await listProfiles()).some(x => x.id !== id && x.name.toLowerCase() === clean.toLowerCase())) throw new Error(`A profile named "${clean}" already exists`);
  await s.put({ ...p, name: clean });
}
export async function getActiveProfileId(): Promise<string | null> { return (await (await app()).get("active"))?.profileId ?? null; }
export async function setActiveProfile(id: string) {
  if (!(await (await profiles()).get(id))) throw new Error("Profile not found");
  await (await app()).put({ id: "active", profileId: id });
}
/** Writes the profile list and the active pointer in one transaction, so they change together or not at all. */
async function metaWrite(fn: (profiles: IDBObjectStore, app: IDBObjectStore) => void) {
  const db = await openMeta();
  await new Promise<void>((res, rej) => {
    const tx = db.transaction(["profiles", "app"], "readwrite");
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error ?? new Error("Database write failed"));
    tx.onabort = () => rej(tx.error ?? new Error("Database write aborted"));
    try { fn(tx.objectStore("profiles"), tx.objectStore("app")); } catch (e) { try { tx.abort(); } catch { /* already stopping */ } rej(e); }
  });
  announceChange();
}
/** Deletes the profile and ALL its data. Switches active profile to another one if available. */
export async function deleteProfile(id: string) {
  const profile = await (await profiles()).get(id);
  if (!profile) { await deleteProfileDb(id); return; }
  const prevActive = await (await app()).get("active"), wasActive = prevActive?.profileId === id;
  const next = wasActive ? (await listProfiles()).find(p => p.id !== id) : undefined;
  // Remove it from the list first, in one transaction with the active pointer, then erase its database.
  await metaWrite((ps, as) => { ps.delete(id); if (wasActive) as.put({ id: "active", profileId: next?.id ?? null }); });
  try { await deleteProfileDb(id); }
  catch (e) {
    // Could not erase the database (for example another tab still has it open): put the profile back so nothing is half-deleted.
    try {
      await metaWrite((ps, as) => {
        ps.put(profile);
        if (wasActive) { if (prevActive) as.put(prevActive); else as.delete("active"); }
      });
    } catch { /* keep the original delete error */ }
    throw e;
  }
}
/** Typed access to one store inside one profile's isolated database. */
export async function profileStore<T extends { id: string }>(profileId: string, store: StoreName) {
  return new Store<T>(await openProfile(profileId), store);
}
