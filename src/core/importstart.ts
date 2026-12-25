import type { Category, Kind } from "./model";
import { nextOrder, type Side } from "./budget";
import { guessMap, type ColMap } from "./csv";
import { TEMPLATES } from "./templates";
import type { TxType } from "./transactions";

export interface StartAccount { name: string; type: string }
const KNOWN = new Set(TEMPLATES.map(t => t.type));
export const typeInfo = (type: string): { kind: Kind; isAccount: boolean } => { const t = TEMPLATES.find(x => x.type === type); return t ? { kind: t.kind, isAccount: t.isAccount } : { kind: "asset", isAccount: false }; };

/** A best guess from the name alone, used only when the file does not say what kind of account it is. You can change it before importing. */
export function guessAccountType(name: string): string {
  const n = name.toLowerCase();
  const rules: [RegExp, string][] = [[/debit|cheque|current|transact/, "cheque"], [/store (account|card)/, "store-account"], [/credit|visa|mastercard|amex|\bcard\b/, "credit-card"], [/home loan|bond|mortgage/, "home-loan"],
    [/vehicle finance|car finance|instal?ment/, "vehicle-finance"], [/student loan/, "student-loan"], [/overdraft/, "overdraft"], [/loan/, "personal-loan"], [/tfsa|tax.?free/, "tfsa"], [/retirement annuity|\bra\b/, "ra"],
    [/pension|provident/, "pension"], [/unit trust|\betf\b|invest/, "unit-trust"], [/share|stock|equit/, "shares"], [/\bcash\b/, "cash"], [/saving|money market|notice|deposit/, "savings"]];
  return rules.find(([re]) => re.test(n))?.[1] ?? "cheque";
}
const clean = (s: string) => s.trim().replace(/^'(?=[=+\-@])/, "");
export const MAX_ACCOUNTS = 100;
/** Finds the columns and the accounts a transactions CSV mentions (the file made by Export CSV). */
export function readStartFile(rows: string[][]): { map: ColMap; accounts: StartAccount[]; problem: string | null } {
  const header = rows[0] ?? [], map = guessMap(header);
  if (rows.length < 2) return { map, accounts: [], problem: "That file has no data rows." };
  if (map.date < 0 || map.amount < 0) return { map, accounts: [], problem: "I could not find a Date column and an Amount column. Use a file made with Export CSV on the Transactions tab. Or set up a profile first and import from the Transactions tab, where you can choose the columns." };
  const ft = header.findIndex(h => /^from_?type$/i.test(h.trim())), tt = header.findIndex(h => /^to_?type$/i.test(h.trim())), seen = new Map<string, StartAccount>();
  const add = (raw: string, type: string) => { const name = clean(raw); if (!name || seen.has(name.toLowerCase())) return; seen.set(name.toLowerCase(), { name, type: KNOWN.has(type.trim()) ? type.trim() : guessAccountType(name) }); };
  for (const r of rows.slice(1)) { if (map.account >= 0) add(r[map.account] ?? "", ft >= 0 ? r[ft] ?? "" : ""); if (map.counter >= 0) add(r[map.counter] ?? "", tt >= 0 ? r[tt] ?? "" : ""); }
  if (seen.size > MAX_ACCOUNTS) return { map, accounts: [], problem: `That file mentions more than ${MAX_ACCOUNTS} different accounts, which looks wrong. Check the account columns.` };
  return { map, accounts: [...seen.values()], problem: null };
}
export const sideKind = (type: TxType): Side => (type === "income" || type === "interest" || type === "investment-return" ? "income" : "expense");
/** Builds the category tree from category text such as "Groceries › Eggs". Each distinct name is created once. */
export function categoriesFromPaths(paths: { path: string; kind: Side }[], newId: () => string, now: string): Category[] {
  const out: Category[] = [];
  for (const { path, kind } of paths) {
    const parts = path.split(/\s*[›>]\s*/).map(s => s.trim().slice(0, 80)).filter(Boolean); if (!parts.length || parts.length > 4) continue;
    let parent: string | null = null;
    for (const name of parts) {
      let c = out.find(x => x.parentId === parent && x.name.toLowerCase() === name.toLowerCase() && (parent !== null || x.kind === kind));
      if (!c) { c = { id: newId(), name, parentId: parent, kind: parent ? out.find(x => x.id === parent)!.kind : kind, order: nextOrder(out, parent, parent === null ? kind : undefined), createdAt: now }; out.push(c); }
      parent = c.id;
    }
  }
  return out;
}
