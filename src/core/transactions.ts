import type { Cents } from "./money";
import { isValidDate } from "./dates";
import type { Item, Valuation } from "./model";

export const TX_TYPES = [
  "income",
  "expense",
  "transfer",
  "contribution",
  "withdrawal",
  "interest",
  "investment-return",
  "fee",
  "debt-payment",
] as const;
export type TxType = (typeof TX_TYPES)[number];
/** amount is always positive; the type decides the direction. */
export interface Tx {
  id: string;
  date: string;
  type: TxType;
  accountId: string;
  counterAccountId?: string;
  category: string;
  categoryId?: string;
  amount: Cents;
  description: string;
  notes?: string;
  assetSale?: boolean;
  assetSaleIncome?: boolean;
  createdAt: string;
}
export type TxDraft = Omit<Tx, "id" | "createdAt">;

export const INCOME_LIKE: TxType[] = [
  "income",
  "interest",
  "investment-return",
];
/** Whether a transaction type counts as income, an expense, or neither (transfers, contributions, withdrawals, debt payments). */
export const sideOfType = (type: TxType): "income" | "expense" | null => (type === "income" || type === "interest" || type === "investment-return" ? "income" : type === "expense" || type === "fee" ? "expense" : null);
type Need = "required" | "optional" | "none";
/** Which of "Account from" / "Account to" each type uses. Income-like money comes from outside, so only "to" is used. */
export const FLOW_RULES: Record<TxType, { from: Need; to: Need }> = {
  income: { from: "none", to: "required" },
  interest: { from: "none", to: "required" },
  "investment-return": { from: "none", to: "required" },
  expense: { from: "required", to: "none" },
  fee: { from: "required", to: "none" },
  transfer: { from: "required", to: "required" },
  "debt-payment": { from: "required", to: "required" },
  contribution: { from: "optional", to: "required" },
  withdrawal: { from: "required", to: "optional" },
};
/** Stored fields (accountId = main account, counterAccountId = other side) -> "from" and "to". */
export function flow(t: TxDraft): { from?: string; to?: string } {
  if (INCOME_LIKE.includes(t.type)) return { to: t.accountId };
  if (t.type === "expense" || t.type === "fee") return { from: t.accountId };
  if (t.type === "contribution")
    return { from: t.counterAccountId, to: t.accountId };
  return { from: t.accountId, to: t.counterAccountId };
}
export function fromFlow(
  type: TxType,
  from?: string,
  to?: string,
): { accountId: string; counterAccountId?: string } {
  if (INCOME_LIKE.includes(type)) return { accountId: to ?? "" };
  if (type === "expense" || type === "fee") return { accountId: from ?? "" };
  if (type === "contribution")
    return { accountId: to ?? "", counterAccountId: from };
  return { accountId: from ?? "", counterAccountId: to };
}

export function validateTx(t: TxDraft, items: Item[]): string | null {
  const find = (id?: string) => items.find((i) => i.id === id),
    r = FLOW_RULES[t.type],
    f = flow(t);
  if (!isValidDate(t.date)) return "Enter a valid date.";
  if (!Number.isSafeInteger(t.amount) || t.amount <= 0)
    return "Amount must be above 0.";
  if (r.from === "required" && !find(f.from))
    return "Choose the account the money comes from.";
  if (r.to === "required" && !find(f.to))
    return "Choose the account the money goes to.";
  if (f.from && !find(f.from))
    return "The account the money comes from no longer exists.";
  if (f.to && !find(f.to))
    return "The account the money goes to no longer exists.";
  if (f.from && f.to && f.from === f.to)
    return "Account from and account to must be different.";
  if (t.type === "debt-payment" && find(f.to)?.kind !== "liability")
    return 'For a debt payment, "Account to" must be the debt (a liability).';
  return null;
}

/** Money movements as changes to an account's "money in" balance (+ in, - out). A liability's owed amount moves the opposite way. */
export function postings(t: TxDraft): { accountId: string; delta: Cents }[] {
  const a = t.amount,
    acc = t.accountId,
    c = t.counterAccountId,
    out: { accountId: string; delta: Cents }[] = [];
  switch (t.type) {
    case "income":
    case "interest":
    case "investment-return":
      out.push({ accountId: acc, delta: a });
      break;
    case "expense":
    case "fee":
      out.push({ accountId: acc, delta: -a });
      break;
    case "transfer":
    case "debt-payment":
      out.push({ accountId: acc, delta: -a });
      if (c) out.push({ accountId: c, delta: a });
      break;
    case "contribution":
      out.push({ accountId: acc, delta: a });
      if (c) out.push({ accountId: c, delta: -a });
      break;
    case "withdrawal":
      out.push({ accountId: acc, delta: -a });
      if (c) out.push({ accountId: c, delta: a });
      break;
  }
  return out;
}

/** Transfers, contributions and withdrawals only move money between your own accounts, so they are never income or expenses. */
export function summarize(txs: Tx[]) {
  const s = {
    income: 0,
    investmentIncome: 0,
    expenses: 0,
    debtPayments: 0,
    moved: 0,
  };
  for (const t of txs) {
    const side = sideOfType(t.type);
    if (side === "income") { if (t.type === "income") s.income += t.amount; else s.investmentIncome += t.amount; }
    else if (side === "expense") s.expenses += t.amount;
    else if (t.type === "debt-payment") s.debtPayments += t.amount;
    else s.moved += t.amount;
  }
  return s;
}

/**
 * Current balance = latest recorded value on or before `date`, plus transactions that came AFTER it
 * (a later date, or the same date but entered after the value was recorded) and are dated on or before `date`.
 * For a liability, money in lowers the amount owed.
 */
export function balanceOn(
  item: Item,
  vals: Valuation[],
  txs: Tx[],
  date = "9999-12-31",
) {
  let snap: Valuation | null = null;
  for (const v of vals)
    if (
      v.itemId === item.id &&
      v.date <= date &&
      (!snap ||
        v.date > snap.date ||
        (v.date === snap.date && v.createdAt >= snap.createdAt))
    )
      snap = v;
  const base = snap ? snap.value : 0;
  let delta = 0;
  for (const t of txs) {
    if (t.date > date) continue;
    if (
      snap &&
      !(
        t.date > snap.date ||
        (t.date === snap.date && t.createdAt > snap.createdAt)
      )
    )
      continue;
    for (const p of postings(t)) if (p.accountId === item.id) delta += p.delta;
  }
  const activity = item.kind === "asset" ? delta : -delta;
  return {
    base,
    baseDate: snap?.date ?? "",
    activity,
    expected: base + activity,
  };
}
export const expectedBalance = balanceOn;

/** Balance immediately after a transaction, including earlier same-day activity but not later entries. */
export function balanceAfterTx(
  item: Item,
  vals: Valuation[],
  txs: Tx[],
  tx: Tx,
) {
  const relevant = txs.filter(
    (t) =>
      t.date < tx.date || (t.date === tx.date && t.createdAt <= tx.createdAt),
  );
  return balanceOn(item, vals, relevant, tx.date);
}

/** Net worth = assets - liabilities, using each item's balance including transactions. Every item is counted once. */
export function netWorthTx(
  items: Item[],
  vals: Valuation[],
  txs: Tx[],
  date: string,
) {
  let assets = 0,
    liabilities = 0;
  for (const it of items) {
    if (it.soldAt && it.soldAt <= date) continue;
    const b = balanceOn(it, vals, txs, date).expected;
    if (it.kind === "asset") assets += b;
    else liabilities += b;
  }
  return { assets, liabilities, net: assets - liabilities };
}

export interface Filters {
  q: string;
  type: string;
  accountId: string;
  from: string;
  to: string;
}
export function filterTx(txs: Tx[], f: Filters): Tx[] {
  const q = f.q.trim().toLowerCase();
  return txs
    .filter(
      (t) =>
        (!f.type || t.type === f.type) &&
        (!f.accountId ||
          t.accountId === f.accountId ||
          t.counterAccountId === f.accountId) &&
        (!f.from || t.date >= f.from) &&
        (!f.to || t.date <= f.to) &&
        (!q ||
          `${t.description} ${t.notes ?? ""} ${t.category}`
            .toLowerCase()
            .includes(q)),
    )
    .sort(
      (a, b) =>
        b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt),
    );
}
