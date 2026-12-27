import { profileStore } from "./core/profiles";
import { openProfile } from "./core/storage";
import type { StoreName } from "./core/storage";
import type { Item, Valuation, Settings, Planned, Photo, Category, Budget, TaxDetails, ProjectionSettings } from "./core/model";
import { isLiquidItem } from "./core/model";
import type { Rule } from "./core/rules";
import type { MarketSettings } from "./core/market";
import { fromFlow } from "./core/transactions";
import { pathOf } from "./core/budget";
import type { ISODate } from "./core/dates";
import type { Tx } from "./core/transactions";
const all = async <T extends { id: string }>(p: string, s: StoreName) => (await profileStore<T>(p, s)).all();
export type Data = { items: Item[]; vals: Valuation[]; settings?: Settings; planned: Planned[]; txs: Tx[]; cats: Category[]; budgets: Budget[]; rules: Rule[]; photos?: Photo[]; tax?: TaxDetails; projection?: ProjectionSettings; market?: MarketSettings };
export async function loadAll(pid: string) {
  const [items, vals, st, planned, txs, cats, budgets, rules, photos] = await Promise.all([all<Item>(pid, "accounts"), all<Valuation>(pid, "valuations"), all<Settings | TaxDetails | ProjectionSettings | MarketSettings>(pid, "settings"), all<Planned>(pid, "recurring"), all<Tx>(pid, "transactions"), all<Category>(pid, "categories"), all<Budget>(pid, "budgets"), all<Rule>(pid, "rules"), all<Photo>(pid, "photos")]);
  /** Accounts and loans in the order you created them (then by name), not in the random order the database stores them. */
  items.sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.name.localeCompare(b.name));
  return { items, vals, settings: st.find((x): x is Settings => x.id === "settings"), planned, txs, cats, budgets, rules, photos, tax: st.find((x): x is TaxDetails => x.id === "taxdetails"), projection: st.find((x): x is ProjectionSettings => x.id === "projection"), market: st.find((x): x is MarketSettings => x.id === "market") };
}
export const uid = () => crypto.randomUUID();
export const nowISO = () => new Date().toISOString();
export async function addValuation(pid: string, itemId: string, date: string, value: number) {
  const store = await profileStore<Valuation>(pid, "valuations");
  const update = (await store.all()).some(v => v.itemId === itemId);
  await store.put({ id: uid(), itemId, date, value, update: update || undefined, createdAt: nowISO() });
}
export async function addItem(pid: string, i: Omit<Item, "id" | "createdAt">, date: string, value: number) {
  const item: Item = { ...i, id: uid(), createdAt: nowISO() };
  await (await profileStore<Item>(pid, "accounts")).put(item);
  await addValuation(pid, item.id, date, value);
}
/** Sells an asset into a liquid item. The transfer is excluded from income and the sold asset is retained in history. */
export async function sellAsset(pid: string, itemId: string, accountId: string, amount: number, date: ISODate, countsAsIncome = false) {
  const [items, vals, txs] = await Promise.all([
    all<Item>(pid, "accounts"), all<Valuation>(pid, "valuations"), all<Tx>(pid, "transactions"),
  ]);
  const item = items.find(i => i.id === itemId), account = items.find(i => i.id === accountId);
  if (!item || item.kind !== "asset" || item.soldAt) throw new Error("This asset is not available to sell.");
  if (!account || !isLiquidItem(account) || account.id === item.id) throw new Error("Choose an available liquid account to receive the sale proceeds.");
  if (!Number.isSafeInteger(amount) || amount <= 0) throw new Error("Enter sale proceeds above R0.");
  const tx: Tx = {
    id: uid(), date, type: countsAsIncome ? "income" : "transfer",
    ...fromFlow(countsAsIncome ? "income" : "transfer", countsAsIncome ? undefined : item.id, account.id),
    category: "", amount, description: `Sale of ${item.name}`, assetSale: true, assetSaleIncome: countsAsIncome || undefined, createdAt: nowISO(),
  };
  const valuation: Valuation = {
    id: uid(), itemId: item.id, date, value: 0,
    createdAt: new Date(Date.parse(tx.createdAt) + 1).toISOString(),
  };
  const db = await openProfile(pid), transaction = db.transaction(["accounts", "transactions", "valuations"], "readwrite");
  const completed = new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error ?? new Error("Could not save the asset sale."));
  });
  transaction.objectStore("accounts").put({ ...item, soldAt: date });
  transaction.objectStore("transactions").put(tx);
  transaction.objectStore("valuations").put(valuation);
  await completed;
}
/** Deletes an item, its history and its linked transactions, and turns plans that used it as an account into plain planned amounts. */
export async function deleteItem(pid: string, id: string) {
  const vs = await profileStore<Valuation>(pid, "valuations"), ps = await profileStore<Photo>(pid, "photos"), ts = await profileStore<Tx>(pid, "transactions"), rs = await profileStore<Planned>(pid, "recurring");
  await vs.deleteMany((await vs.all()).filter(v => v.itemId === id).map(v => v.id));
  await ps.deleteMany((await ps.allBy("itemId", id)).map(p => p.id));
  await ts.deleteMany((await ts.all()).filter(t => t.accountId === id || t.counterAccountId === id).map(t => t.id));
  await rs.putMany((await rs.all()).filter(p => p.accountId === id).map(p => ({ ...p, accountId: undefined, startDate: undefined })));
  await (await profileStore<Item>(pid, "accounts")).delete(id);
}
export async function renameItem(pid: string, item: Item, name: string) { await (await profileStore<Item>(pid, "accounts")).put({ ...item, name }); }
export const deleteValuation = async (pid: string, id: string) => (await profileStore<Valuation>(pid, "valuations")).delete(id);

/** Deletes a category and its subcategories, removes their budgets, and unlinks any plans that used them. Transactions keep their text. */
export async function deleteCategory(pid: string, ids: string[]) {
  const cs = await profileStore<Category>(pid, "categories"), bs = await profileStore<Budget>(pid, "budgets"), ps = await profileStore<Planned>(pid, "recurring");
  await cs.deleteMany(ids);
  await bs.deleteMany((await bs.all()).filter(b => ids.includes(b.categoryId)).map(b => b.id));
  await ps.putMany((await ps.all()).filter(p => p.categoryId && ids.includes(p.categoryId)).map(p => ({ ...p, categoryId: undefined })));
}

/** Changes a few fields of the profile's settings (for example, that the tutorial has been seen). */
export async function patchSettings(pid: string, patch: Partial<Omit<Settings, "id">>) {
  const s = await profileStore<Settings>(pid, "settings"), cur = await s.get("settings");
  if (cur) await s.put({ ...cur, ...patch });
}

export async function saveTaxDetails(pid: string, tax: TaxDetails) { await (await profileStore<TaxDetails>(pid, "settings")).put(tax); }
export async function saveRule(pid: string, rule: Rule) { await (await profileStore<Rule>(pid, "rules")).put(rule); }
export async function resetRule(pid: string, id: string) { await (await profileStore<Rule>(pid, "rules")).delete(id); }

/** Records a plan as paid (or received) today, as a real transaction. This only records it in the app. It does not move any money. */
export async function payPlan(pid: string, p: Planned, cats: Category[], date: ISODate): Promise<{ txId: string; prevDone: number }> {
  if (!p.accountId) throw new Error("Choose an account for this plan first (Edit).");
  const account = await (await profileStore<Item>(pid, "accounts")).get(p.accountId);
  if (!account || !isLiquidItem(account)) throw new Error("Choose a liquid account for this plan first (Edit).");
  const type = p.kind === "expense" ? "expense" : "income", cid = p.categoryId && cats.some(c => c.id === p.categoryId) ? p.categoryId : undefined;
  const t: Tx = { id: uid(), date, type, ...fromFlow(type, p.kind === "expense" ? p.accountId : undefined, p.kind === "income" ? p.accountId : undefined), category: cid ? pathOf(cats, cid) : "", categoryId: cid, amount: p.amount, description: p.name, notes: "Recorded from a recurring plan", createdAt: nowISO() };
  await (await profileStore<Tx>(pid, "transactions")).put(t);
  const prevDone = p.done ?? 0;
  if (p.startDate) await (await profileStore<Planned>(pid, "recurring")).put({ ...p, done: prevDone + 1 });   // paying counts as the next occurrence
  return { txId: t.id, prevDone };
}
/** Takes back a payment made with payPlan: removes the transaction and restores the plan. */
export async function undoPay(pid: string, plan: Planned, txId: string) {
  await (await profileStore<Tx>(pid, "transactions")).delete(txId);
  await (await profileStore<Planned>(pid, "recurring")).put(plan);
}
export async function saveProjection(pid: string, p: ProjectionSettings) { await (await profileStore<ProjectionSettings>(pid, "settings")).put(p); }
export async function saveMarket(pid: string, m: MarketSettings) { await (await profileStore<MarketSettings>(pid, "settings")).put(m); }
