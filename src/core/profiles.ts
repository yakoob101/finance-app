import { openMeta, openProfile, Store, deleteProfileDb, type StoreName } from "./storage";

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
/** Deletes the profile and ALL its data. Switches active profile to another one if available. */
export async function deleteProfile(id: string) {
  await deleteProfileDb(id);
  if ((await getActiveProfileId()) === id) {
    const next = (await listProfiles()).find(p => p.id !== id);
    await (await app()).put({ id: "active", profileId: next?.id ?? null });
  }
  await (await profiles()).delete(id);
}
/** Typed access to one store inside one profile's isolated database. */
export async function profileStore<T extends { id: string }>(profileId: string, store: StoreName) {
  return new Store<T>(await openProfile(profileId), store);
}
