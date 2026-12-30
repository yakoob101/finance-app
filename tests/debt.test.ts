import { describe, it, expect } from "vitest";
import { minimumOnly, payoff, type Debt } from "../src/core/debt";
import { addMonths } from "../src/core/dates";

const debt = (id: string, balance: number, rate: number, minPayment: number): Debt => ({ id, name: id, balance, rate, minPayment });
const START = "2026-01-15";

describe("debt payoff planner", () => {
  it("clears a debt with no interest in the expected number of months", () => {
    const plan = payoff([debt("Card", 1000_00, 0, 400_00)], 0, "avalanche", START)!;
    expect(plan.months).toBe(3);
    expect(plan.payoffDate).toBe(addMonths(START, 3));
    expect(plan.totalInterest).toBe(0);
    expect(plan.order).toEqual([{ id: "Card", name: "Card", payoffDate: addMonths(START, 3), interest: 0 }]);
    expect(payoff([debt("Card", 1000_00, 0, 400_00)], 100_00, "avalanche", START)!.months).toBe(2);
  });

  it("rolls a cleared debt's minimum onto the remaining debt", () => {
    const debts = [debt("A", 1000_00, 0, 600_00), debt("B", 500_00, 0, 100_00)];
    const snow = payoff(debts, 0, "snowball", START)!;
    expect(snow.order.map(d => d.name)).toEqual(["B", "A"]);
    expect(snow.months).toBe(3);                  // B: 100+100+100, then A's freed 600 clears the rest in month 3
    expect(minimumOnly(debts, START)!.months).toBe(5);   // paying each minimum alone takes 5 months
  });

  it("orders avalanche by rate and snowball by balance, and both beat minimums on interest", () => {
    const debts = [debt("Card", 10_000_00, 21, 500_00), debt("Store", 3_000_00, 15, 200_00), debt("Bond", 50_000_00, 11, 600_00)];
    const av = payoff(debts, 500_00, "avalanche", START)!, sn = payoff(debts, 500_00, "snowball", START)!, base = minimumOnly(debts, START)!;
    expect(av.order.map(d => d.name)).toEqual(["Card", "Store", "Bond"]);
    expect(sn.order.map(d => d.name)).toEqual(["Store", "Card", "Bond"]);
    expect(av.totalInterest).toBeLessThanOrEqual(base.totalInterest);
    expect(sn.totalInterest).toBeLessThanOrEqual(base.totalInterest);
    expect(av.payoffDate).toBe(addMonths(START, av.months));
    expect(av.order.reduce((s, d) => s + d.interest, 0)).toBe(av.totalInterest);
    expect(av.months).toBeLessThanOrEqual(base.months);
  });

  it("returns null when payments never cover the interest, and warns when minimums alone never clear it", () => {
    const heavy = [debt("Loan", 100_000_00, 24, 500_00)];
    expect(payoff(heavy, 0, "avalanche", START)).toBeNull();
    expect(payoff(heavy, 0, "snowball", START)).toBeNull();
    expect(minimumOnly(heavy, START)).toBeNull();
    const withExtra = payoff(heavy, 2_500_00, "avalanche", START)!;
    expect(withExtra.months).toBeGreaterThan(0);
    expect(withExtra.totalInterest).toBeGreaterThan(0);
    expect(payoff([], 0, "avalanche", START)).toBeNull();
  });
});
