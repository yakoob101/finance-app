import { describe, it, expect } from "vitest";
import { parseRand, formatRand, sum, applyRate, allocate } from "../src/core/money";

describe("money", () => {
  it("parses common formats to cents", () => {
    expect(parseRand("1234.56")).toBe(123456);
    expect(parseRand("R1 234,56")).toBe(123456);
    expect(parseRand("R1,234.50")).toBe(123450);
    expect(parseRand("-12")).toBe(-1200);
    expect(parseRand("0.5")).toBe(50);
  });
  it("rejects bad input and >2 decimals", () => {
    expect(() => parseRand("abc")).toThrow();
    expect(() => parseRand("1.234")).toThrow();
  });
  it("has no float drift: 0.10 + 0.20 = 0.30", () => {
    expect(sum([parseRand("0.10"), parseRand("0.20")])).toBe(parseRand("0.30"));
  });
  it("rounds half away from zero", () => {
    expect(applyRate(5, 0.5)).toBe(3);     // 2.5 -> 3
    expect(applyRate(-5, 0.5)).toBe(-3);   // -2.5 -> -3
    expect(applyRate(1000000, 0.275)).toBe(275000); // 27.5% of R10 000.00
  });
  it("allocates without losing a cent", () => {
    const parts = allocate(100, 3);
    expect(parts).toEqual([34, 33, 33]);
    expect(sum(parts)).toBe(100);
    expect(sum(allocate(-100, 3))).toBe(-100);
  });
  it("formats as ZAR", () => {
    const s = formatRand(123456).replace(/\s|\u00a0/g, "");
    expect(s).toContain("R1234,56");
  });
});
