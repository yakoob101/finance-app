import { describe, it, expect } from "vitest";
import { valueOn, type Item, type Valuation } from "../src/core/model";
import { netWorthTx } from "../src/core/transactions";
const item = (id: string, kind: "asset" | "liability", isAccount = false): Item => ({ id, kind, type: "x", name: id, isAccount, createdAt: "" });
const val = (itemId: string, date: string, value: number, createdAt = "1"): Valuation => ({ id: itemId + date + createdAt, itemId, date, value, createdAt });
describe("valuation history", () => {
  const vs = [val("a", "2026-01-01", 100_00), val("a", "2026-03-01", 150_00), val("a", "2026-03-01", 160_00, "2")];
  it("carries the last value forward", () => expect(valueOn(vs, "a", "2026-02-15")).toBe(100_00));
  it("is null before the first valuation", () => expect(valueOn(vs, "a", "2025-12-31")).toBeNull());
  it("later entry wins on the same day", () => expect(valueOn(vs, "a", "2026-03-01")).toBe(160_00));
});
describe("net worth", () => {
  it("is assets minus liabilities, counting each item once", () => {
    const items = [item("bank", "asset", true), item("car", "asset"), item("loan", "liability")];
    const vals = [val("bank", "2026-01-01", 10_000_00), val("car", "2026-01-01", 200_000_00), val("loan", "2026-01-01", 150_000_00)];
    expect(netWorthTx(items, vals, [], "2026-06-01")).toEqual({ assets: 210_000_00, liabilities: 150_000_00, net: 60_000_00 });
  });
  it("ignores items with no value yet, and can go negative", () => {
    const items = [item("loan", "liability"), item("new", "asset")];
    expect(netWorthTx(items, [val("loan", "2026-01-01", 5_000_00)], [], "2026-02-01").net).toBe(-5_000_00);
  });
});
