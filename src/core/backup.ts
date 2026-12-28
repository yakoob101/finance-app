import { createProfile, deleteProfile, listProfiles, profileStore, setActiveProfile } from "./profiles";
import { PROFILE_STORES, type StoreName } from "./storage";

export const BACKUP_FORMAT = "my-money-backup";
export const BACKUP_VERSION = 1;
type Row = { id: string };
export interface ProfileBackup { name: string; stores: Record<StoreName, Row[]> }
export interface BackupFile { format: typeof BACKUP_FORMAT; version: number; exportedAt: string; profiles: ProfileBackup[] }

/** Everything in every profile, including photos and settings, as one JSON file. */
export async function createBackup(): Promise<BackupFile> {
  const profiles: ProfileBackup[] = [];
  for (const p of await listProfiles()) {
    const stores = {} as Record<StoreName, Row[]>;
    for (const s of PROFILE_STORES) stores[s] = await (await profileStore<Row>(p.id, s)).all();
    profiles.push({ name: p.name, stores });
  }
  return { format: BACKUP_FORMAT, version: BACKUP_VERSION, exportedAt: new Date().toISOString(), profiles };
}
export async function backupJson(): Promise<string> { return JSON.stringify(await createBackup(), null, 2); }

const isRow = (x: unknown): x is Row => typeof x === "object" && x !== null && typeof (x as { id?: unknown }).id === "string";

/** Checks a backup file before anything is written. Throws a message fit to show the user. */
export function readBackup(text: string): BackupFile {
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { throw new Error("That file is not valid JSON."); }
  const b = raw as Partial<BackupFile> | null;
  if (!b || b.format !== BACKUP_FORMAT) throw new Error("That is not a My Money backup file.");
  if (b.version !== BACKUP_VERSION) throw new Error("That backup was made by a different version of the app.");
  if (!Array.isArray(b.profiles) || !b.profiles.length) throw new Error("That backup has no profiles in it.");
  const profiles: ProfileBackup[] = b.profiles.map(p => {
    if (!p || typeof p.name !== "string" || !p.name.trim() || !p.stores || typeof p.stores !== "object") throw new Error("That backup is missing profile data.");
    const stores = {} as Record<StoreName, Row[]>;
    for (const s of PROFILE_STORES) {
      const rows = (p.stores as unknown as Record<string, unknown>)[s];
      if (!Array.isArray(rows) || !rows.every(isRow)) throw new Error(`That backup has damaged ${s} data.`);
      stores[s] = rows as Row[];
    }
    return { name: p.name.trim().slice(0, 80), stores };
  });
  return { format: BACKUP_FORMAT, version: BACKUP_VERSION, exportedAt: typeof b.exportedAt === "string" ? b.exportedAt : "", profiles };
}

/** A name not already in use, so restoring never overwrites an existing profile. */
export function freeProfileName(wanted: string, taken: Set<string>): string {
  const base = wanted.trim().slice(0, 80) || "Restored profile";
  let name = base, n = 1;
  while (taken.has(name.toLowerCase())) { n++; name = `${base} (restored${n > 2 ? ` ${n - 1}` : ""})`.slice(0, 80); }
  taken.add(name.toLowerCase());
  return name;
}

/** Restores every profile as a new profile. Existing data is left alone; `activate` opens the first restored profile (onboarding does, an already-open app does not). */
export async function restoreBackup(text: string, activate = false): Promise<{ id: string; name: string }[]> {
  const backup = readBackup(text);
  const taken = new Set((await listProfiles()).map(p => p.name.toLowerCase())), made: { id: string; name: string }[] = [];
  try {
    for (const p of backup.profiles) {
      const name = freeProfileName(p.name, taken), created = await createProfile(name);
      made.push({ id: created.id, name });
      try {
        for (const s of PROFILE_STORES) await (await profileStore<Row>(created.id, s)).putMany(p.stores[s]);
      } catch (e) { await deleteProfile(created.id); made.pop(); throw e; }
    }
  } catch (e) { for (const p of made) { try { await deleteProfile(p.id); } catch { /* keep the original error */ } } throw e; }
  if (activate) await setActiveProfile(made[0].id);
  return made;
}
