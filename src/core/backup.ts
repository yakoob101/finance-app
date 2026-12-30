import { createProfile, deleteProfile, listProfiles, profileStore, setActiveProfile } from "./profiles";
import { openMeta, PROFILE_STORES, Store, type StoreName } from "./storage";
import { validateRule } from "./rules";
import { validateQuote } from "./market";
import { TX_TYPES } from "./transactions";
import { ACCOUNT_TYPES } from "./projection";
import { isValidDate } from "./dates";

export const BACKUP_FORMAT = "my-money-backup";
export const BACKUP_VERSION = 1;
type Row = { id: string } & Record<string, unknown>;
export interface ProfileBackup { name: string; stores: Record<StoreName, Row[]> }
export interface BackupFile { format: typeof BACKUP_FORMAT; version: number; exportedAt: string; profiles: ProfileBackup[] }
export interface SkippedRows { store: StoreName; count: number }
export interface RestoreResult { profiles: { id: string; name: string }[]; skipped: SkippedRows[] }
export interface SnapshotInfo { id: string; createdAt: string; reason: string }
interface SnapshotRow extends SnapshotInfo { data: BackupFile }
export const MAX_SNAPSHOTS = 3;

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

// ---------- automatic local snapshots ----------
const snapshotStore = async () => new Store<SnapshotRow>(await openMeta(), "snapshots");
/** Keeps a copy of the current data before a restore or import, keeping only the last few. Skipped while there is nothing to protect. */
export async function saveSnapshot(reason: string): Promise<void> {
  const data = await createBackup();
  if (!data.profiles.length) return;
  const s = await snapshotStore();
  await s.put({ id: crypto.randomUUID(), createdAt: new Date().toISOString(), reason, data });
  const all = (await s.all()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  if (all.length > MAX_SNAPSHOTS) await s.deleteMany(all.slice(MAX_SNAPSHOTS).map(x => x.id));
}
export async function listSnapshots(): Promise<SnapshotInfo[]> {
  return (await (await snapshotStore()).all()).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map(({ id, createdAt, reason }) => ({ id, createdAt, reason }));
}
/** Restores a saved snapshot as new profile(s), like restoring a backup file. */
export async function restoreSnapshot(id: string): Promise<RestoreResult> {
  const row = await (await snapshotStore()).get(id);
  if (!row) throw new Error("That automatic snapshot is no longer available.");
  return restoreBackup(JSON.stringify(row.data));
}

// ---------- last exported backup reminder ----------
const LAST_BACKUP_KEY = "my-money-last-backup";
export function markBackupExported(at = new Date().toISOString()) {
  try { localStorage.setItem(LAST_BACKUP_KEY, at); } catch { /* storage blocked: the reminder just stays as it was */ }
}
export function lastBackupAt(): string | null {
  try { return localStorage.getItem(LAST_BACKUP_KEY); } catch { return null; }
}
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
/** Plain-language reminder of when a backup file was last exported, with a nudge when it is missing or old. */
export function backupNotice(now = new Date(), last = lastBackupAt()): { text: string; nudge: boolean } {
  if (!last) return { text: "No backup has been exported on this device yet.", nudge: true };
  const then = new Date(last);
  if (isNaN(then.getTime())) return { text: "No backup has been exported on this device yet.", nudge: true };
  const days = Math.max(0, Math.round((startOfDay(now) - startOfDay(then)) / 86400000));
  const when = days === 0 ? "today" : days === 1 ? "yesterday" : `${days} days ago`;
  return { text: `Last backup was ${when}.`, nudge: days >= 7 };
}

const isRow = (x: unknown): x is Row => typeof x === "object" && x !== null && typeof (x as { id?: unknown }).id === "string";
const isStr = (v: unknown) => typeof v === "string";
const isNum = (v: unknown) => typeof v === "number" && Number.isFinite(v);
const isSafeInt = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v);
const isOneOf = (v: unknown, xs: readonly string[]) => typeof v === "string" && xs.includes(v);
const isOptStr = (v: unknown) => v === undefined || typeof v === "string";
const isOptNum = (v: unknown) => v === undefined || isNum(v);
const isOptBool = (v: unknown) => v === undefined || typeof v === "boolean";
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const FREQS = ["once-off", "weekly", "monthly", "annual"];
/** Settings stores four different records under one store name. */
function validSettings(r: Row): boolean {
  if (r.id.startsWith("goal:")) return isStr(r.name) && !!r.name.trim() && isSafeInt(r.target) && r.target > 0 && isSafeInt(r.saved) && r.saved >= 0 && isStr(r.createdAt) && (r.targetDate === undefined || (isStr(r.targetDate) && isValidDate(r.targetDate)));
  if (r.id === "settings") return isStr(r.name) && isNum(r.incomeAmount) && isOneOf(r.incomePeriod, FREQS) && isOptNum(r.age) && isOptNum(r.birthMonth) && isOptNum(r.birthYear) && isOptNum(r.totalBudget) && (r.totalBudgetPeriod === undefined || isOneOf(r.totalBudgetPeriod, ["weekly", "monthly"])) && isOptBool(r.tutorialDone) && isOptBool(r.hideChecklist);
  if (r.id === "taxdetails") return isOneOf(r.resident, ["", "yes", "no", "unsure"]) && isNum(r.tfsaEarlier) && isNum(r.tfsaThisYearOutside) && isNum(r.interestOutside) && isOptNum(r.birthYear) && isOptNum(r.birthMonth) && isOptNum(r.annualIncome);
  if (r.id === "projection") {
    const rt = r.rates;
    const rates = isObj(rt) && ["conservative", "middle", "optimistic"].every(k => isStr(rt[k]));
    const fees = isObj(r.fees) && Object.values(r.fees).every(f => isObj(f) && isStr(f.pct) && isStr(f.fixed) && isStr(f.contrib));
    return ["years", "start", "contribution", "escalation", "inflation"].every(k => isStr(r[k])) && isOneOf(r.freq, ["weekly", "monthly", "annual"]) && isOneOf(r.timing, ["start", "end"]) && rates && Array.isArray(r.accounts) && r.accounts.every(a => isOneOf(a, ACCOUNT_TYPES)) && fees;
  }
  if (r.id === "market") return isObj(r.rates) && Object.values(r.rates).every(q => validateQuote(q, "rate") === null) && isObj(r.fx) && Object.values(r.fx).every(q => validateQuote(q, "fx") === null);
  return false;
}
/** Required shape of every store, so a damaged row is skipped before it can break a profile. */
const validRow: Record<StoreName, (r: Row) => boolean> = {
  accounts: r => isOneOf(r.kind, ["asset", "liability"]) && isStr(r.name) && isStr(r.type) && isStr(r.createdAt) && isOptBool(r.isAccount) && isOptBool(r.liquid) && isOptStr(r.soldAt) && isOptNum(r.rate) && isOptNum(r.minPayment),
  transactions: r => isStr(r.date) && isOneOf(r.type, TX_TYPES) && isStr(r.accountId) && isStr(r.category) && isNum(r.amount) && isStr(r.description) && isStr(r.createdAt) && isOptStr(r.counterAccountId) && isOptStr(r.categoryId) && isOptStr(r.notes),
  valuations: r => isStr(r.itemId) && isStr(r.date) && isNum(r.value) && isStr(r.createdAt) && isOptBool(r.update),
  categories: r => isStr(r.name) && (r.parentId === null || isStr(r.parentId)) && isOneOf(r.kind, ["expense", "income"]) && isNum(r.order) && isStr(r.createdAt),
  budgets: r => isStr(r.categoryId) && isOneOf(r.period, ["weekly", "monthly"]) && isNum(r.amount),
  recurring: r => isOneOf(r.kind, ["expense", "income"]) && isStr(r.name) && isNum(r.amount) && isOneOf(r.frequency, FREQS) && isOptStr(r.startDate) && isOptStr(r.accountId) && isOptStr(r.categoryId) && isOptNum(r.done),
  rules: r => validateRule(r) === null,
  settings: validSettings,
  photos: r => isStr(r.itemId) && isStr(r.name) && isStr(r.dataUrl) && isStr(r.createdAt),
};
/** Drops categories whose parent is missing and any loop, repeating so their children go too. */
function validCategoryRows(rows: Row[]): Row[] {
  let keep = rows;
  for (;;) {
    const byId = new Map(keep.map(r => [r.id, r]));
    const next = keep.filter(start => {
      const seen = new Set<string>();
      let cur: Row | undefined = start;
      while (cur) {
        if (seen.has(cur.id)) return false;
        seen.add(cur.id);
        if (cur.parentId === null) return true;
        cur = byId.get(cur.parentId as string);
      }
      return false;
    });
    if (next.length === keep.length) return keep;
    keep = next;
  }
}

function parseBackup(text: string): { backup: BackupFile; skipped: SkippedRows[] } {
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { throw new Error("That file is not valid JSON."); }
  const b = raw as Partial<BackupFile> | null;
  if (!b || b.format !== BACKUP_FORMAT) throw new Error("That is not a My Money backup file.");
  if (b.version !== BACKUP_VERSION) throw new Error("That backup was made by a different version of the app.");
  if (!Array.isArray(b.profiles) || !b.profiles.length) throw new Error("That backup has no profiles in it.");
  const skipped: SkippedRows[] = [];
  const profiles: ProfileBackup[] = b.profiles.map(p => {
    if (!p || typeof p.name !== "string" || !p.name.trim() || !p.stores || typeof p.stores !== "object") throw new Error("That backup is missing profile data.");
    const stores = {} as Record<StoreName, Row[]>;
    for (const s of PROFILE_STORES) {
      const rawRows = (p.stores as unknown as Record<string, unknown>)[s];
      if (!Array.isArray(rawRows)) throw new Error(`That backup has damaged ${s} data.`);
      let rows = rawRows.filter(isRow).filter(validRow[s]);
      if (s === "categories") rows = validCategoryRows(rows);
      if (rows.length < rawRows.length) skipped.push({ store: s, count: rawRows.length - rows.length });
      stores[s] = rows;
    }
    return { name: p.name.trim().slice(0, 80), stores };
  });
  return { backup: { format: BACKUP_FORMAT, version: BACKUP_VERSION, exportedAt: typeof b.exportedAt === "string" ? b.exportedAt : "", profiles }, skipped };
}

/** Checks a backup file before anything is written and drops damaged records. Throws a message fit to show the user. */
export function readBackup(text: string): BackupFile {
  return parseBackup(text).backup;
}

/** A short message for after a restore, including anything damaged that had to be skipped. */
export function restoreSummary(r: RestoreResult): string {
  const n = r.profiles.length;
  const base = `Restored ${n} profile${n === 1 ? "" : "s"}: ${r.profiles.map(x => x.name).join(", ")}.`;
  if (!r.skipped.length) return base;
  return `${base} Skipped damaged entries: ${r.skipped.map(x => `${x.store} (${x.count})`).join(", ")}.`;
}

/** A name not already in use, so restoring never overwrites an existing profile. */
export function freeProfileName(wanted: string, taken: Set<string>): string {
  const base = wanted.trim().slice(0, 80) || "Restored profile";
  let name = base, n = 1;
  while (taken.has(name.toLowerCase())) {
    n++;
    const suffix = ` (restored${n > 2 ? ` ${n - 1}` : ""})`;
    name = base.slice(0, 80 - suffix.length).trimEnd() + suffix;
  }
  taken.add(name.toLowerCase());
  return name;
}

/** Restores every profile as a new profile. Existing data is left alone; `activate` opens the first restored profile (onboarding does, an already-open app does not). */
export async function restoreBackup(text: string, activate = false): Promise<RestoreResult> {
  const { backup, skipped } = parseBackup(text);
  try { await saveSnapshot("Before restoring a backup"); } catch { /* the restore itself must still go ahead */ }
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
  return { profiles: made, skipped };
}
