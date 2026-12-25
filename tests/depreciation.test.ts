import { describe, it, expect } from "vitest";
import { valueAfter, schedule } from "../src/core/depreciation";
describe("depreciation", () => {
  it("reducing balance: 20% a year on R100 000", () => {
    expect(valueAfter(100_000_00, 0.2, 1, "reducing")).toBe(80_000_00);
    expect(valueAfter(100_000_00, 0.2, 2, "reducing")).toBe(64_000_00);
  });
  it("straight line: 15% of the purchase price a year, never below the floor", () => {
    expect(valueAfter(200_000_00, 0.15, 3, "straight")).toBe(110_000_00);
    expect(valueAfter(200_000_00, 0.15, 10, "straight")).toBe(0);
    expect(valueAfter(200_000_00, 0.15, 10, "straight", 20_000_00)).toBe(20_000_00);
  });
  it("handles part-years and day zero", () => {
    expect(valueAfter(100_000_00, 0.2, 0, "reducing")).toBe(100_000_00);
    expect(valueAfter(100_000_00, 0.2, 0.5, "reducing")).toBe(Math.round(100_000_00 * Math.sqrt(0.8)));
  });
  it("builds a schedule that starts at the price and never rises", () => {
    const s = schedule(50_000_00, 0.18, 5, "reducing");
    expect(s).toHaveLength(6); expect(s[0].value).toBe(50_000_00);
    for (let i = 1; i < s.length; i++) expect(s[i].value).toBeLessThan(s[i - 1].value);
  });
});
