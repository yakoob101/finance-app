import { describe, it, expect } from "vitest";
import { monthlyTrends, TREND_MONTHS } from "../src/core/trends";
import type { Item, Valuation } from "../src/core/model";
import type { Tx } from "../src/core/transactions";

const item = (id: string, kind: Item["kind"], name: string): Item => ({ id, kind, type: kind === "asset" ? "cheque" : "credit-card", name, isAccount: false, createdAt: "2026-01-01" });
const val = (itemId: string, date: string, value: number): Valuation => ({ id: `${itemId}-${date}`, itemId, date, value, createdAt: date });
const tx = (id: string, date: string, type: Tx["type"], amount: number, accountId: string, counterAccountId?: string): Tx => ({ id, date, type, amount, accountId, counterAccountId, category: "", description: "", createdAt: date });

describe("monthly trends", () => {
  it("returns a point for each of the last 12 months, with zero/null months left empty", () => {
    const trends = monthlyTrends([], [], [], "2026-12-15");
    expect(trends).toHaveLength(TREND_MONTHS);
    expect(trends[0]).toMatchObject({ month: "2026-01-01", asOf: "2026-01-31", netWorth: 0, income: 0, expenses: 0, savings: 0, savingsRate: null });
    expect(trends[11]).toMatchObject({ month: "2026-12-01", asOf: "2026-12-15" });
  });

  it("works out net worth, income, expenses, debt payments and savings rate from existing records", () => {
    const items = [item("bank", "asset", "Bank"), item("card", "liability", "Card")];
    const vals = [val("bank", "2026-11-10", 1000_00), val("card", "2026-11-10", 500_00), val("bank", "2026-12-01", 2000_00)];
    const txs = [
      tx("i", "2026-12-05", "income", 500_00, "bank"),
      tx("e", "2026-12-06", "expense", 200_00, "bank"),
      tx("d", "2026-12-07", "debt-payment", 100_00, "bank", "card"),
      tx("future", "2026-12-20", "expense", 999_00, "bank"),
    ];
    const trends = monthlyTrends(items, vals, txs, "2026-12-15");
    const nov = trends[10], dec = trends[11];
    expect(nov).toMatchObject({ month: "2026-11-01", asOf: "2026-11-30", netWorth: 500_00, income: 0, expenses: 0, debtPayments: 0, savings: 0, savingsRate: null });
    // Bank: 2000 + 500 - 200 - 100 = 2200. Card: 500 - 100 = 400. Net worth = 1800.
    expect(dec).toMatchObject({ asOf: "2026-12-15", netWorth: 1800_00, income: 500_00, expenses: 200_00, debtPayments: 100_00, savings: 200_00, savingsRate: 0.4 });
  });
});
