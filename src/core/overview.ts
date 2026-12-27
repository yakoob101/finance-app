import type { Cents } from "./money";
import type { ISODate } from "./dates";
import type { Item, Valuation } from "./model";
import { balanceOn, type Tx } from "./transactions";

export interface Group { key: string; label: string; types: string[]; hint: string }
export const GROUPS: Group[] = [
  { key: "cash", label: "Bank and cash", types: ["cheque", "cash"], hint: "Everyday bank accounts and cash on hand." },
  { key: "savings", label: "Savings", types: ["savings", "tfsa"], hint: "Savings accounts and tax-free savings accounts (TFSAs)." },
  { key: "investments", label: "Investments and retirement", types: ["unit-trust", "shares", "ra", "pension"], hint: "Unit trusts, shares, retirement annuities and pension funds." },
];
/** Where your assets are: each asset is counted in exactly one group, so the groups add up to your total assets. */
export function groupBalances(items: Item[], vals: Valuation[], txs: Tx[], date: ISODate) {
  const rows = [...GROUPS.map(g => ({ key: g.key, label: g.label, hint: g.hint, total: 0, count: 0 })), { key: "other", label: "Property, vehicles and other", hint: "Anything else you own.", total: 0, count: 0 }];
  for (const it of items) {
    if (it.kind !== "asset" || (it.soldAt && it.soldAt <= date)) continue;
    const row = rows[GROUPS.findIndex(g => g.types.includes(it.type)) >= 0 ? GROUPS.findIndex(g => g.types.includes(it.type)) : rows.length - 1];
    row.total += balanceOn(it, vals, txs, date).expected; row.count++;
  }
  return { rows: rows.filter(r => r.count > 0), total: rows.reduce((s, r) => s + r.total, 0) };
}
/** Net worth change between two dates, counting only items that already had a recorded value on the earlier date, so adding an account does not look like growth. */
export function changeSince(items: Item[], vals: Valuation[], txs: Tx[], from: ISODate, to: ISODate) {
  const eligible = items.filter(i => !i.soldAt || i.soldAt > from);
  const old = eligible.filter(i => vals.some(v => v.itemId === i.id && v.date <= from));
  if (!old.length) return null;
  const net = (d: ISODate): Cents => old.reduce((s, i) => s + (i.kind === "asset" ? 1 : -1) * balanceOn(i, vals, txs, d).expected, 0);
  const before = net(from), after = net(to);
  return { before, after, change: after - before, skipped: eligible.length - old.length };
}
