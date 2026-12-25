import { describe, it, expect } from "vitest";
import { isValidDate, taxYear, taxYearRange, ageOn } from "../src/core/dates";

describe("dates", () => {
  it("validates real calendar dates", () => {
    expect(isValidDate("2028-02-29")).toBe(true);
    expect(isValidDate("2027-02-29")).toBe(false);
    expect(isValidDate("2026-13-01")).toBe(false);
  });
  it("assigns SA tax years (1 Mar - end Feb)", () => {
    expect(taxYear("2026-02-28")).toBe(2026);
    expect(taxYear("2026-03-01")).toBe(2027);
    expect(taxYear("2027-02-28")).toBe(2027);
  });
  it("gives tax year ranges incl. leap years", () => {
    expect(taxYearRange(2027)).toEqual({ start: "2026-03-01", end: "2027-02-28" });
    expect(taxYearRange(2028)).toEqual({ start: "2027-03-01", end: "2028-02-29" });
  });
  it("computes age from birth month and flags uncertainty in birth month", () => {
    expect(ageOn("2027-02-28", 1962, 2)).toEqual({ years: 65, uncertain: false }); // month-end: birthday passed
    expect(ageOn("2027-02-28", 1962, 3)).toEqual({ years: 64, uncertain: false });
    expect(ageOn("2026-10-24", 2000, 10)).toEqual({ years: 26, uncertain: true });
  });
});

import { addMonths, addDays } from "../src/core/dates";
describe("date arithmetic", () => {
  it("adds months with clamping, and days", () => {
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28"); expect(addMonths("2028-01-31", 1)).toBe("2028-02-29");
    expect(addMonths("2026-03-15", -12)).toBe("2025-03-15"); expect(addMonths("2026-11-30", 3)).toBe("2027-02-28");
    expect(addDays("2026-02-28", 1)).toBe("2026-03-01");
  });
});
