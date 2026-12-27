import { describe, it, expect } from "vitest";
import { validateTx, flow, fromFlow, FLOW_RULES, TX_TYPES, postings, summarize, expectedBalance, balanceOn, balanceAfterTx, netWorthTx, filterTx, sideOfType, type Tx, type TxDraft } from "../src/core/transactions";
import type { Item, Valuation } from "../src/core/model";
const item = (id: string, kind: "asset" | "liability"): Item => ({ id, kind, type: "x", name: id, isAccount: true, createdAt: "" });
const items = [item("bank", "asset"), item("save", "asset"), item("loan", "liability")];
const d = (o: Partial<TxDraft>): TxDraft => ({ date: "2026-05-10", type: "expense", accountId: "bank", category: "", amount: 100_00, description: "", ...o });
const tx = (o: Partial<TxDraft>, id = "t"): Tx => ({ ...d(o), id, createdAt: id });

describe("validation", () => {
  it("accepts a normal expense", () => expect(validateTx(d({}), items)).toBeNull());
  it("rejects bad date, zero amount, unknown account", () => {
    expect(validateTx(d({ date: "2026-02-30" }), items)).toBeTruthy();
    expect(validateTx(d({ amount: 0 }), items)).toBeTruthy();
    expect(validateTx(d({ accountId: "nope" }), items)).toBeTruthy();
  });
  it("transfers need a different second account; debt payments need a liability", () => {
    expect(validateTx(d({ type: "transfer" }), items)).toBeTruthy();
    expect(validateTx(d({ type: "transfer", counterAccountId: "bank" }), items)).toBeTruthy();
    expect(validateTx(d({ type: "transfer", counterAccountId: "save" }), items)).toBeNull();
    expect(validateTx(d({ type: "debt-payment", counterAccountId: "save" }), items)).toBeTruthy();
    expect(validateTx(d({ type: "debt-payment", counterAccountId: "loan" }), items)).toBeNull();
  });
});
describe("postings and totals", () => {
  it("a transfer moves money without creating or losing any", () => {
    const p = postings(d({ type: "transfer", counterAccountId: "save" }));
    expect(p.reduce((s, x) => s + x.delta, 0)).toBe(0);
  });
  it("transfers, contributions and withdrawals are not income or expenses", () => {
    const s = summarize([tx({ type: "income", amount: 1000_00 }, "a"), tx({ type: "expense", amount: 300_00 }, "b"), tx({ type: "fee", amount: 5_00 }, "c"),
      tx({ type: "transfer", counterAccountId: "save", amount: 400_00 }, "d"), tx({ type: "contribution", counterAccountId: "bank", accountId: "save", amount: 200_00 }, "e"),
      tx({ type: "interest", accountId: "save", amount: 7_00 }, "f"), tx({ type: "debt-payment", counterAccountId: "loan", amount: 250_00 }, "g")]);
    expect(s).toEqual({ income: 1000_00, investmentIncome: 7_00, expenses: 305_00, debtPayments: 250_00, moved: 600_00 });
  });
  it("classifies every type once, consistently", () => {
    expect(TX_TYPES.map(sideOfType)).toEqual(["income", "expense", null, null, null, "income", "income", "expense", null]);
  });
});
describe("expected balance", () => {
  const v = (itemId: string, date: string, value: number): Valuation => ({ id: itemId + date, itemId, date, value, createdAt: "1" });
  const vals = [v("bank", "2026-05-01", 5000_00), v("save", "2026-05-01", 1000_00), v("loan", "2026-05-01", 10000_00)];
  const txs = [tx({ type: "income", amount: 2000_00, date: "2026-05-02" }, "a"), tx({ type: "transfer", counterAccountId: "save", amount: 500_00, date: "2026-05-03" }, "b"),
    tx({ type: "debt-payment", counterAccountId: "loan", amount: 800_00, date: "2026-05-04" }, "c"), tx({ type: "expense", amount: 99_00, date: "2026-04-20" }, "old")];
  it("adds only activity after the recorded value, in the right direction", () => {
    expect(expectedBalance(items[0], vals, txs).expected).toBe(5000_00 + 2000_00 - 500_00 - 800_00);
    expect(expectedBalance(items[1], vals, txs).expected).toBe(1500_00);
    expect(expectedBalance(items[2], vals, txs).expected).toBe(10000_00 - 800_00);   // paying a debt lowers the amount owed
  });
  it("calculates the balance immediately after a transaction", () => {
    const expense = tx({ amount: 100_00, date: "2026-05-02", createdAt: "2" } as Partial<TxDraft>);
    expect(balanceAfterTx(items[0], vals, [expense], expense).expected).toBe(4900_00);
  });
});
describe("filters", () => {
  const list = [tx({ description: "Woolworths groceries", date: "2026-05-01" }, "1"), tx({ type: "income", description: "Salary", date: "2026-05-25" }, "2"), tx({ category: "Rent", date: "2026-04-01" }, "3")];
  const none = { q: "", type: "", accountId: "", from: "", to: "" };
  it("searches text, type and dates, newest first", () => {
    expect(filterTx(list, { ...none, q: "grocer" }).map(t => t.id)).toEqual(["1"]);
    expect(filterTx(list, { ...none, type: "income" }).map(t => t.id)).toEqual(["2"]);
    expect(filterTx(list, { ...none, from: "2026-05-01" }).map(t => t.id)).toEqual(["2", "1"]);
    expect(filterTx(list, { ...none, q: "rent" }).map(t => t.id)).toEqual(["3"]);
  });
});

describe("transactions change balances and net worth", () => {
  const v = (itemId: string, date: string, value: number, createdAt = "1"): Valuation => ({ id: itemId + date + createdAt, itemId, date, value, createdAt });
  const vals = [v("bank", "2026-05-01", 5000_00), v("save", "2026-05-01", 1000_00), v("loan", "2026-05-01", 4000_00)];
  const nw = (txs: Tx[]) => netWorthTx(items, vals, txs, "2026-06-01").net;
  const base = nw([]);
  it("starts at assets minus liabilities", () => expect(base).toBe(2000_00));
  it("income raises and expenses lower net worth", () => {
    expect(nw([tx({ type: "income", amount: 300_00, date: "2026-05-05" })])).toBe(base + 300_00);
    expect(nw([tx({ amount: 120_00, date: "2026-05-05" })])).toBe(base - 120_00);
  });
  it("transfers and debt payments leave net worth unchanged", () => {
    expect(nw([tx({ type: "transfer", counterAccountId: "save", amount: 500_00, date: "2026-05-05" })])).toBe(base);
    expect(nw([tx({ type: "debt-payment", counterAccountId: "loan", amount: 700_00, date: "2026-05-05" })])).toBe(base);
  });
  it("spending on a credit card raises what you owe", () => {
    expect(nw([tx({ accountId: "loan", amount: 250_00, date: "2026-05-05" })])).toBe(base - 250_00);
  });
  it("counts a same-day transaction only if it was entered after the value was recorded", () => {
    const after = tx({ amount: 100_00, date: "2026-05-01" }, "2"), before = tx({ amount: 100_00, date: "2026-05-01" }, "0");
    expect(balanceOn(items[0], vals, [after]).expected).toBe(4900_00);
    expect(balanceOn(items[0], vals, [before]).expected).toBe(5000_00);
  });
  it("ignores transactions dated after the chosen date", () => {
    expect(nw([tx({ amount: 100_00, date: "2026-07-01" })])).toBe(base);
  });
});

describe("account from / account to", () => {
  it("round-trips for every type, so existing saved transactions keep working", () => {
    for (const type of TX_TYPES) {
      const r = FLOW_RULES[type], from = r.from === "none" ? undefined : "bank", to = r.to === "none" ? undefined : "save";
      expect(flow({ ...d({ type }), ...fromFlow(type, from, to) })).toEqual({ from, to });
    }
  });
  it("income lands in 'to'; a contribution goes from the bank to the investment", () => {
    expect(postings(d({ type: "income", ...fromFlow("income", undefined, "bank") }))).toEqual([{ accountId: "bank", delta: 100_00 }]);
    expect(postings(d({ type: "contribution", ...fromFlow("contribution", "bank", "save") }))).toEqual([{ accountId: "save", delta: 100_00 }, { accountId: "bank", delta: -100_00 }]);
    expect(postings(d({ type: "withdrawal", ...fromFlow("withdrawal", "save", "bank") }))).toEqual([{ accountId: "save", delta: -100_00 }, { accountId: "bank", delta: 100_00 }]);
  });
  it("asks for the right side of each type", () => {
    expect(validateTx(d({ type: "income", ...fromFlow("income", undefined, undefined) }), items)).toContain("goes to");
    expect(validateTx(d({ type: "expense", ...fromFlow("expense", undefined, undefined) }), items)).toContain("comes from");
    expect(validateTx(d({ type: "contribution", ...fromFlow("contribution", undefined, "save") }), items)).toBeNull();     // 'from' is optional
    expect(validateTx(d({ type: "withdrawal", ...fromFlow("withdrawal", "save", undefined) }), items)).toBeNull();        // 'to' is optional
    expect(validateTx(d({ type: "transfer", ...fromFlow("transfer", "bank", "bank") }), items)).toContain("different");
  });
});
