import { describe, expect, it } from "vitest";
import { goalProgress, monthlyGoalAmount } from "../src/core/goals";
import type { Goal } from "../src/core/model";

const goal: Goal = { id: "goal:1", name: "Emergency fund", target: 1_000_000, saved: 100_000, targetDate: "2027-03-01", createdAt: "" };

describe("savings goals", () => {
  it("clamps progress and computes the monthly amount needed before a target date", () => {
    expect(goalProgress(goal)).toBe(10);
    expect(monthlyGoalAmount(goal, "2026-12-29")).toBe(300_000);
    expect(goalProgress({ ...goal, saved: 1_200_000 })).toBe(100);
    expect(monthlyGoalAmount({ ...goal, saved: 1_200_000 }, "2026-12-29")).toBe(0);
  });

  it("does not invent a monthly amount without a future deadline", () => {
    expect(monthlyGoalAmount({ ...goal, targetDate: undefined }, "2026-12-29")).toBeNull();
    expect(monthlyGoalAmount(goal, "2027-03-02")).toBeNull();
    expect(monthlyGoalAmount({ ...goal, targetDate: "2026-12-29" }, "2026-12-29")).toBe(900_000);
  });
});
