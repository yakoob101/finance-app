// Month-by-month net worth, income vs expenses and savings rate, worked out from existing records.
import type { Cents } from "./money";
import { addMonths, daysInMonth, type ISODate } from "./dates";
import type { Item, Valuation } from "./model";
import { netWorthTx, summarize, type Tx } from "./transactions";

export interface TrendPoint { month: ISODate; asOf: ISODate; netWorth: Cents; income: Cents; expenses: Cents; debtPayments: Cents; savings: Cents; savingsRate: number | null }
export const TREND_MONTHS = 12;

/** The last `months` calendar months ending with the month containing today; the current month counts up to today only. */
export function monthlyTrends(items: Item[], vals: Valuation[], txs: Tx[], today: ISODate, months = TREND_MONTHS): TrendPoint[] {
  const out: TrendPoint[] = [];
  for (let k = months - 1; k >= 0; k--) {
    const first = addMonths(`${today.slice(0, 7)}-01`, -k), [y, m] = first.split("-").map(Number);
    const end = `${first.slice(0, 7)}-${String(daysInMonth(y, m)).padStart(2, "0")}`, asOf = end < today ? end : today;
    const s = summarize(txs.filter(t => t.date >= first && t.date <= asOf));
    const income = s.income + s.investmentIncome, savings = income - s.expenses - s.debtPayments;
    out.push({
      month: first, asOf, netWorth: netWorthTx(items, vals, txs, asOf).net,
      income, expenses: s.expenses, debtPayments: s.debtPayments, savings, savingsRate: income > 0 ? savings / income : null,
    });
  }
  return out;
}
