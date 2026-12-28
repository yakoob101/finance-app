import { createProfile, deleteProfile, listProfiles, profileStore, setActiveProfile } from "./profiles";
import { PROFILE_STORES, type StoreName } from "./storage";
import { validateRule } from "./rules";
import { validateQuote } from "./market";
import { TX_TYPES } from "./transactions";
import { ACCOUNT_TYPES } from "./projection";

export const BACKUP_FORMAT = "my-money-backup";
export const BACKUP_VERSION = 1;
type Row = { id: string } & Record<string, unknown>;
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
const isStr = (v: unknown) => typeof v === "string";
const isNum = (v: unknown) => typeof v === "number" && Number.isFinite(v);
const isOneOf = (v: unknown, xs: readonly string[]) => typeof v === "string" && xs.includes(v);
const isOptStr = (v: unknown) => v === undefined || typeof v === "string";
const isOptNum = (v: unknown) => v === undefined || isNum(v);
const isOptBool = (v: unknown) => v === undefined || typeof v === "boolean";
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const FREQS = ["once-off", "weekly", "monthly", "annual"];
/** Settings stores four different records under one store name. */
function validSettings(r: Row): boolean {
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
/** Required shape of every store, so a damaged backup is refused before it can break a profile. */
const validRow: Record<StoreName, (r: Row) => boolean> = {
  accounts: r => isOneOf(r.kind, ["asset", "liability"]) && isStr(r.name) && isStr(r.type) && isStr(r.createdAt) && isOptBool(r.isAccount) && isOptBool(r.liquid) && isOptStr(r.soldAt),
  transactions: r => isStr(r.date) && isOneOf(r.type, TX_TYPES) && isStr(r.accountId) && isStr(r.category) && isNum(r.amount) && isStr(r.description) && isStr(r.createdAt) && isOptStr(r.counterAccountId) && isOptStr(r.categoryId) && isOptStr(r.notes),
  valuations: r => isStr(r.itemId) && isStr(r.date) && isNum(r.value) && isStr(r.createdAt) && isOptBool(r.update),
  categories: r => isStr(r.name) && (r.parentId === null || isStr(r.parentId)) && isOneOf(r.kind, ["expense", "income"]) && isNum(r.order) && isStr(r.createdAt),
  budgets: r => isStr(r.categoryId) && isOneOf(r.period, ["weekly", "monthly"]) && isNum(r.amount),
  recurring: r => isOneOf(r.kind, ["expense", "income"]) && isStr(r.name) && isNum(r.amount) && isOneOf(r.frequency, FREQS) && isOptStr(r.startDate) && isOptStr(r.accountId) && isOptStr(r.categoryId) && isOptNum(r.done),
  rules: r => validateRule(r) === null,
  settings: validSettings,
  photos: r => isStr(r.itemId) && isStr(r.name) && isStr(r.dataUrl) && isStr(r.createdAt),
};
/** Categories must point at a parent that exists and must not form a loop. */
function validCategoryTree(rows: Row[]): boolean {
  const byId = new Map(rows.map(r => [r.id, r]));
  for (const start of rows) {
    let cur = start, steps = 0;
    while (cur.parentId !== null) {
      const parent = byId.get(cur.parentId as string);
      if (!parent || ++steps > rows.length) return false;
      cur = parent;
    }
  }
  return true;
}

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
      if (!Array.isArray(rows) || !rows.every(isRow) || !rows.every(validRow[s])) throw new Error(`That backup has damaged ${s} data.`);
      if (s === "categories" && !validCategoryTree(rows)) throw new Error(`That backup has damaged ${s} data.`);
      stores[s] = rows;
    }
    return { name: p.name.trim().slice(0, 80), stores };
  });
  return { format: BACKUP_FORMAT, version: BACKUP_VERSION, exportedAt: typeof b.exportedAt === "string" ? b.exportedAt : "", profiles };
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
