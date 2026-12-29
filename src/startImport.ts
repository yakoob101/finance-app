import { addDays, type ISODate } from "./core/dates";
import type { Cents } from "./core/money";
import type { Category, Item, Settings } from "./core/model";
import { buildImport, type ColMap } from "./core/csv";
import { categoriesFromPaths, sideKind, typeInfo } from "./core/importstart";
import type { TxType } from "./core/transactions";
import { createProfile, deleteProfile, profileStore, setActiveProfile } from "./core/profiles";
import type { Tx } from "./core/transactions";
import { addItem, loadAll, nowISO, uid } from "./data";
import { saveSnapshot } from "./core/backup";

export interface StartPlan { profileName: string; accounts: { name: string; type: string; opening: Cents }[] }
const provisional = (plan: StartPlan): Item[] => plan.accounts.map((a, i) => ({ id: `p${i}`, ...typeInfo(a.type), type: a.type, name: a.name, createdAt: "" }));
const pathsOf = (drafts: { category: string; type: TxType }[]) => drafts.filter(d => d.category.trim()).map(d => ({ path: d.category, kind: sideKind(d.type) }));

/** Counts what an import would do, without saving anything. */
export function previewStart(rows: string[][], map: ColMap, plan: StartPlan) {
  const items = provisional(plan); if (!items.length) return { ok: 0, errors: [] as { row: number; msg: string }[], categories: 0, earliest: null as ISODate | null };
  const { ok, errors } = buildImport(rows, map, items, [], items[0].id, []);
  let n = 0; const cats = categoriesFromPaths(pathsOf(ok), () => String(n++), "");
  return { ok: ok.length, errors, categories: cats.length, earliest: ok.map(d => d.date).sort()[0] ?? null };
}
/**
 * Creates a profile from a transactions CSV: the accounts it mentions, the categories it uses and the transactions.
 * Each account starts with the balance you give it on the day before the first transaction, so balances rebuild from the file.
 * If anything fails, the half-made profile is removed.
 */
export async function runStart(rows: string[][], map: ColMap, plan: StartPlan, today: ISODate) {
  if (!plan.accounts.length) throw new Error("There is no account to import into.");
  try { await saveSnapshot("Before CSV import"); } catch { /* the snapshot is a safety net; do not block the import */ }
  const { ok: first } = buildImport(rows, map, provisional(plan), [], "p0", []), earliest = first.map(d => d.date).sort()[0] ?? today;
  const p = await createProfile(plan.profileName);
  try {
    for (const a of plan.accounts) await addItem(p.id, { ...typeInfo(a.type), type: a.type, name: a.name }, addDays(earliest, -1), a.opening);
    const items = (await loadAll(p.id)).items, byName = new Map(items.map(i => [i.name.toLowerCase(), i]));
    const cats: Category[] = categoriesFromPaths(pathsOf(first), uid, nowISO()), cs = await profileStore<Category>(p.id, "categories"); await cs.putMany(cats);
    const { ok, errors } = buildImport(rows, map, items, [], byName.get(plan.accounts[0].name.toLowerCase())!.id, cats), ts = await profileStore<Tx>(p.id, "transactions");
    await ts.putMany(ok.map(d => ({ ...d, id: uid(), createdAt: nowISO() })));
    await (await profileStore<Settings>(p.id, "settings")).put({ id: "settings", name: plan.profileName, incomeAmount: 0, incomePeriod: "monthly", tutorialDone: true });
    await setActiveProfile(p.id);
    return { profileId: p.id, imported: ok.length, skipped: errors.length, categories: cats.length };
  } catch (e) { await deleteProfile(p.id); throw e; }
}
