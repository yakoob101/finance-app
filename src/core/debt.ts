// Debt payoff planner: avalanche (highest rate first) vs snowball (smallest balance first).
import type { Cents } from "./money";
import { addMonths, type ISODate } from "./dates";

export type Strategy = "avalanche" | "snowball";
export interface Debt { id: string; name: string; balance: Cents; rate: number; minPayment: Cents }
export interface DebtPayoff { id: string; name: string; payoffDate: ISODate; interest: Cents }
export interface Payoff { strategy: Strategy; months: number; payoffDate: ISODate; totalInterest: Cents; order: DebtPayoff[] }
const MAX_MONTHS = 600; // 50 years; beyond this the payments are not covering the interest

function simulate(debts: Debt[], extra: Cents, strategy: Strategy, start: ISODate, rollover: boolean): Payoff | null {
  const list = debts.filter(d => d.balance > 0).map(d => ({ ...d, left: d.balance, interest: 0, payoffMonth: 0 }));
  if (!list.length) return null;
  // Priority order is fixed at the start, as most people do not re-sort every month.
  const order = list.sort((a, b) => strategy === "avalanche" ? b.rate - a.rate || b.left - a.left : a.left - b.left || b.rate - a.rate);
  let month = 0;
  while (order.some(d => d.left > 0)) {
    if (++month > MAX_MONTHS) return null;
    for (const d of order) if (d.left > 0) { const i = Math.round((d.left * d.rate) / 1200); d.interest += i; d.left += i; }
    let pool = Math.max(0, extra);
    for (const d of order) {
      if (d.left > 0) {
        const pay = Math.min(d.left, Math.max(0, d.minPayment));
        d.left -= pay;
        if (rollover) pool += Math.max(0, d.minPayment) - pay;   // a cleared or overpaid minimum rolls onto the next debt
        if (d.left === 0) d.payoffMonth = month;
      } else if (rollover && d.payoffMonth > 0) pool += Math.max(0, d.minPayment);   // freed minimum goes to the priority debt
    }
    if (rollover) for (const d of order) {   // attack the priority debt with what is left
      if (pool <= 0) break;
      if (d.left <= 0) continue;
      const pay = Math.min(d.left, pool);
      d.left -= pay; pool -= pay;
      if (d.left === 0) d.payoffMonth = month;
    }
  }
  const months = Math.max(...order.map(d => d.payoffMonth));
  return {
    strategy, months, payoffDate: addMonths(start, months),
    totalInterest: order.reduce((s, d) => s + d.interest, 0),
    order: order.map(d => ({ id: d.id, name: d.name, payoffDate: addMonths(start, d.payoffMonth), interest: d.interest })),
  };
}

/** Avalanche or snowball with any extra monthly payment rolled over as debts are cleared. Null if the payments never clear the debt. */
export const payoff = (debts: Debt[], extra: Cents, strategy: Strategy, start: ISODate): Payoff | null => simulate(debts, extra, strategy, start, true);
/** Each debt paying only its own minimum, with no extra and no rollover: the baseline for interest saved. */
export const minimumOnly = (debts: Debt[], start: ISODate): Payoff | null => simulate(debts, 0, "avalanche", start, false);
