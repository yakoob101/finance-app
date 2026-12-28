import { describe, it, expect } from "vitest";
import { bracketTax, incomeTax, retirementLimit, tfsaCheck, paidInto, interestReceived, marginalRate, ageAtYearEnd } from "../src/core/taxcheck";
import { effectiveRules, tableOf, type Rule } from "../src/core/rules";
import type { Item } from "../src/core/model";
import type { Tx } from "../src/core/transactions";

const rules = effectiveRules([]), brackets = tableOf(rules, "tax.brackets")!;
const R = (n: number) => n * 100;
describe("income tax estimate (2026/27)", () => {
  it("matches hand-worked figures", () => {
    expect(bracketTax(brackets, R(245_100))).toBe(R(44_118)); expect(bracketTax(brackets, R(500_000))).toBe(R(79_998) + Math.round(R(116_900) * 0.31));
    expect(incomeTax(rules, R(500_000), 30)!.tax).toBe(R(79_998) + Math.round(R(116_900) * 0.31) - R(17_820));
    expect(incomeTax(rules, R(2_000_000), 40)!.tax).toBe(R(666_339) + Math.round(R(121_400) * 0.45) - R(17_820));
  });
  it("pays nothing at each published threshold", () => {
    expect(incomeTax(rules, R(99_000), 30)!.tax).toBe(0); expect(incomeTax(rules, R(153_250), 65)!.tax).toBe(0); expect(incomeTax(rules, R(171_300), 75)!.tax).toBe(0);
    expect(incomeTax(rules, R(100_000), 30)!.tax).toBeGreaterThan(0);
  });
  it("older people get bigger rebates", () => { const a = incomeTax(rules, R(300_000), 40)!.tax, b = incomeTax(rules, R(300_000), 66)!.tax, c = incomeTax(rules, R(300_000), 76)!.tax; expect(a - b).toBe(R(9_765)); expect(b - c).toBe(R(3_249)); });
  it("gives the marginal and average rate", () => { expect(marginalRate(brackets, R(400_000))).toBe(0.31); const e = incomeTax(rules, R(400_000), 30)!; expect(e.marginal).toBe(0.31); expect(e.average).toBeCloseTo(e.tax / R(400_000)); });
  it("charges nothing below the first bracket's threshold", () => {
    const table = [{ min: R(10_000), base: 0, rate: 0.18 }];
    expect(bracketTax(table, R(5_000))).toBe(0); expect(bracketTax(table, R(10_000))).toBe(0); expect(bracketTax(table, R(20_000))).toBe(R(1_800));
    expect(marginalRate(table, R(5_000))).toBe(0); expect(marginalRate(table, R(10_000))).toBe(0);
  });
  it("returns nothing rather than guessing when a needed rule is unconfirmed", () => {
    const unconfirmed = rules.map(x => (x.id === "tax.rebate_primary" ? { ...x, status: "unverified" as const } : x)); expect(incomeTax(unconfirmed, R(300_000), 30)).toBeNull();
  });
  it("works out age on the last day of the tax year from birth month and year", () => { expect(ageAtYearEnd(2027, 1962, 2).years).toBe(65); expect(ageAtYearEnd(2027, 1962, 3).years).toBe(64); });
});
describe("retirement deduction", () => {
  it("is 27.5% of income, up to the R430 000 cap", () => { expect(retirementLimit(rules, R(1_000_000))).toBe(R(275_000)); expect(retirementLimit(rules, R(2_000_000))).toBe(R(430_000)); expect(retirementLimit(rules, R(100_000))).toBe(R(27_500)); });
  it("saves tax at your marginal rate", () => {
    const income = R(600_000), before = incomeTax(rules, income, 30)!.tax, after = incomeTax(rules, income - R(60_000), 30)!.tax; expect(before - after).toBe(Math.round(R(60_000) * 0.36));
  });
});
describe("TFSA limits", () => {
  it("reproduces the SARS example: R50 000 against a R46 000 limit costs R1 600", () => {
    const c = tfsaCheck(rules, { earlier: 0, thisYearOutside: 0, inApp: R(50_000), inAppThisYear: R(50_000) })!; expect(c.excess).toBe(R(4_000)); expect(c.penalty).toBe(R(1_600)); expect(c.canPay).toBe(0);
  });
  it("shows the room left under both limits", () => {
    const c = tfsaCheck(rules, { earlier: R(375_000), thisYearOutside: R(10_000), inApp: R(5_000), inAppThisYear: R(5_000) })!;
    expect(c.thisYear).toBe(R(15_000)); expect(c.annualLeft).toBe(R(31_000)); expect(c.lifetime).toBe(R(390_000)); expect(c.lifeLeft).toBe(R(110_000)); expect(c.canPay).toBe(R(31_000)); expect(c.penalty).toBe(0);
  });
  it("the lifetime limit can bite before the yearly one", () => { const c = tfsaCheck(rules, { earlier: R(480_000), thisYearOutside: 0, inApp: 0, inAppThisYear: 0 })!; expect(c.canPay).toBe(R(20_000)); });
  it("returns nothing when a limit is unconfirmed", () => { expect(tfsaCheck(rules.map((x): Rule => (x.id === "tfsa.annual_limit" ? { ...x, status: "unverified" } : x)), { earlier: 0, thisYearOutside: 0, inApp: 0, inAppThisYear: 0 })).toBeNull(); });
});
describe("counting your own transactions", () => {
  const it_ = (id: string, type: string, kind: "asset" | "liability" = "asset"): Item => ({ id, kind, type, name: id, isAccount: true, createdAt: "" });
  const items = [it_("bank", "cheque"), it_("tf", "tfsa"), it_("tf2", "tfsa"), it_("ra", "ra"), it_("sav", "savings")];
  const tx = (o: Partial<Tx> & { id: string }): Tx => ({ date: "2026-06-01", type: "contribution", accountId: "tf", category: "", amount: 0, description: "", createdAt: "1", ...o });
  const range = { start: "2026-03-01", end: "2027-02-28" };
  it("counts payments into a TFSA, but not moves between your own TFSAs", () => {
    const txs = [tx({ id: "1", amount: R(1000) }), tx({ id: "2", type: "transfer", accountId: "bank", counterAccountId: "tf", amount: R(500) }), tx({ id: "3", type: "transfer", accountId: "tf", counterAccountId: "tf2", amount: R(700) }),
      tx({ id: "4", amount: R(9999), date: "2026-02-01" }), tx({ id: "5", type: "interest", accountId: "tf", amount: R(300) })];
    expect(paidInto(["tfsa"], items, txs, range)).toBe(R(1500)); expect(paidInto(["tfsa"], items, txs)).toBe(R(1500) + R(9999));
  });
  it("counts retirement contributions separately", () => { expect(paidInto(["ra", "pension"], items, [tx({ id: "1", accountId: "ra", amount: R(2000) }), tx({ id: "2", amount: R(5) })], range)).toBe(R(2000)); });
  it("counts interest only where the interest exemption applies", () => {
    const txs = [tx({ id: "1", type: "interest", accountId: "sav", amount: R(800) }), tx({ id: "2", type: "interest", accountId: "tf", amount: R(900) }), tx({ id: "3", type: "interest", accountId: "ra", amount: R(100) }), tx({ id: "4", type: "interest", accountId: "bank", amount: R(50), date: "2025-01-01" })];
    expect(interestReceived(items, txs, range)).toBe(R(800));
  });
});
