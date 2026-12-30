import { describe, expect, it } from "vitest";
import { taxYearCsv, taxYearReport } from "../src/core/taxReport";
import type { Category, Item } from "../src/core/model";
import type { Tx } from "../src/core/transactions";

const cats: Category[] = [{ id: "food", name: "Food", parentId: null, kind: "expense", order: 0, createdAt: "" }];
const bank: Item = { id: "bank", kind: "asset", type: "cheque", name: "Bank", isAccount: true, createdAt: "" };
const tx = (id: string, date: string, type: Tx["type"], amount: number, category = "", accountId = "bank"): Tx => ({ id, date, type, amount, category, accountId, description: id, createdAt: "" });

describe("South African tax-year reporting", () => {
  const txs = [
    tx("before", "2026-02-28", "income", 99_00),
    tx("salary", "2026-03-01", "income", 100_000),
    tx("interest", "2026-04-01", "interest", 500),
    tx("groceries", "2027-02-28", "expense", 5_000, "Food"),
    tx("transfer", "2026-05-01", "transfer", 20_000),
    tx("debt", "2026-06-01", "debt-payment", 10_000),
  ];

  it("uses the March-to-February range and excludes transfers and debt payments from income/expense totals", () => {
    const report = taxYearReport(txs, cats, 2027);
    expect(report).toMatchObject({ start: "2026-03-01", end: "2027-02-28", income: 100_000, investmentIncome: 500, expenses: 5_000 });
    expect(report.transactions.map(t => t.id)).toEqual(["salary", "interest", "groceries"]);
    expect(report.categories).toContainEqual({ kind: "expense", category: "Food", amount: 5_000, transactions: 1 });
  });

  it("exports the selected tax year with categorized transactions and a plain-language limitation", () => {
    const csv = taxYearCsv(txs, cats, [bank], 2027);
    expect(csv).toContain("2026/27");
    expect(csv).toContain("2026-03-01");
    expect(csv).toContain("Amounts are recorded totals, not a determination of tax treatment.");
    expect(csv).toContain("groceries");
    expect(csv).not.toContain("before");
    expect(csv).not.toContain("transfer");
  });
});
