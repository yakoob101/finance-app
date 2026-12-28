import { describe, it, expect } from "vitest";
import { isLiquidItem, type Item, type Valuation } from "../src/core/model";
import { balanceOn, netWorthTx } from "../src/core/transactions";
const item = (id: string, kind: "asset" | "liability", isAccount = false): Item => ({ id, kind, type: "x", name: id, isAccount, createdAt: "" });
const val = (itemId: string, date: string, value: number, createdAt = "1"): Valuation => ({ id: itemId + date + createdAt, itemId, date, value, createdAt });
describe("valuation history", () => {
  const vs = [val("a", "2026-01-01", 100_00), val("a", "2026-03-01", 150_00), val("a", "2026-03-01", 160_00, "2")];
  const a = item("a", "asset");
  it("carries the last value forward", () => expect(balanceOn(a, vs, [], "2026-02-15").expected).toBe(100_00));
  it("is zero before the first valuation", () => expect(balanceOn(a, vs, [], "2025-12-31").expected).toBe(0));
  it("later entry wins on the same day", () => expect(balanceOn(a, vs, [], "2026-03-01").expected).toBe(160_00));
});
describe("net worth", () => {
  it("is assets minus liabilities, counting each item once", () => {
    const items = [item("bank", "asset", true), item("car", "asset"), item("loan", "liability")];
    const vals = [val("bank", "2026-01-01", 10_000_00), val("car", "2026-01-01", 200_000_00), val("loan", "2026-01-01", 150_000_00)];
    expect(netWorthTx(items, vals, [], "2026-06-01")).toEqual({ assets: 210_000_00, liabilities: 150_000_00, net: 60_000_00 });
  });
  describe("liquid item classification", () => {
    it("infers liquidity for legacy cash, savings and payment accounts, while explicit settings win", () => {
      expect(isLiquidItem({ kind: "asset", type: "cash" })).toBe(true);
      expect(isLiquidItem({ kind: "asset", type: "cheque" })).toBe(true);
      expect(isLiquidItem({ kind: "asset", type: "savings" })).toBe(true);
      expect(isLiquidItem({ kind: "asset", type: "tfsa" })).toBe(true);
      expect(isLiquidItem({ kind: "liability", type: "credit-card" })).toBe(true);
      expect(isLiquidItem({ kind: "asset", type: "vehicle" })).toBe(false);
      expect(isLiquidItem({ kind: "asset", type: "cheque", liquid: false })).toBe(false);
      expect(isLiquidItem({ kind: "liability", type: "credit-card", liquid: false })).toBe(false);
    });
  });
  it("ignores items with no value yet, and can go negative", () => {
    const items = [item("loan", "liability"), item("new", "asset")];
    expect(netWorthTx(items, [val("loan", "2026-01-01", 5_000_00)], [], "2026-02-01").net).toBe(-5_000_00);
  });
});
