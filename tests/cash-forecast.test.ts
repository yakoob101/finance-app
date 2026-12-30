import { describe, expect, it } from "vitest";
import { cashForecast } from "../src/core/cashForecast";
import type { Item, Planned, Valuation } from "../src/core/model";

const bank: Item = { id: "bank", kind: "asset", type: "cheque", name: "Bank", isAccount: true, liquid: true, createdAt: "" };
const value: Valuation = { id: "v", itemId: "bank", date: "2026-12-01", value: 100_000, createdAt: "2026-12-01" };
const plan = (id: string, kind: "income" | "expense", amount: number, frequency: Planned["frequency"], startDate: string): Planned => ({ id, kind, name: id, amount, frequency, startDate });

describe("30-day cash-flow estimate", () => {
  it("includes only upcoming occurrences, leaving overdue plans out of the forecast", () => {
    const result = cashForecast([
      plan("rent", "expense", 5_000, "monthly", "2026-12-01"),
      plan("gift", "income", 30_000, "once-off", "2027-01-10"),
    ], [bank], [value], [], "2026-12-29");
    expect(result.starting).toBe(100_000);
    expect(result.income).toBe(30_000);
    expect(result.expenses).toBe(5_000);
    expect(result.ending).toBe(125_000);
    expect(result.days.map(d => [d.date, d.events.length])).toEqual([["2027-01-01", 1], ["2027-01-10", 1]]);
  });

  it("subtracts liquid liabilities and excludes undated plans", () => {
    const card: Item = { id: "card", kind: "liability", type: "credit-card", name: "Card", isAccount: true, liquid: true, createdAt: "" };
    const cardValue: Valuation = { id: "c", itemId: "card", date: "2026-12-01", value: 20_000, createdAt: "2026-12-01" };
    const result = cashForecast([plan("unplanned", "expense", 500, "once-off", "")], [bank, card], [value, cardValue], [], "2026-12-29");
    expect(result.starting).toBe(80_000);
    expect(result.ending).toBe(80_000);
    expect(result.days).toEqual([]);
  });
});
