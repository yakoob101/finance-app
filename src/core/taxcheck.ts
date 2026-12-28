import { applyRate, type Cents } from "./money";
import { ageOn, taxYear, taxYearRange, type ISODate } from "./dates";
import type { Item } from "./model";
import { flow, type Tx } from "./transactions";
import { moneyOf, percentOf, tableOf, type Bracket, type Rule } from "./rules";

/** Tax from a bracket table: base + rate x (income - threshold) for the highest bracket the income is above. */
export function bracketTax(table: Bracket[], income: Cents): Cents {
  const rows = [...table].sort((a, b) => a.min - b.min);
  if (income <= 0 || !rows.length || income <= rows[0].min) return 0;
  let hit = rows[0]; for (const x of rows) if (income > x.min) hit = x;
  return hit.base + applyRate(income - hit.min, hit.rate);
}
export const marginalRate = (table: Bracket[], income: Cents): number => { const rows = [...table].sort((a, b) => a.min - b.min); if (income <= 0 || !rows.length || income <= rows[0].min) return 0; let hit = rows[0]; for (const x of rows) if (income > x.min) hit = x; return hit.rate; };

/** Income tax estimate. Returns null if a rule it needs is missing or unconfirmed. Medical credits and other credits are not included. */
export function incomeTax(rules: Rule[], taxable: Cents, age: number) {
  const table = tableOf(rules, "tax.brackets"), prim = moneyOf(rules, "tax.rebate_primary"), sec = moneyOf(rules, "tax.rebate_secondary"), ter = moneyOf(rules, "tax.rebate_tertiary");
  if (!table || prim === null || sec === null || ter === null) return null;
  const before = bracketTax(table, taxable), rebates = prim + (age >= 65 ? sec : 0) + (age >= 75 ? ter : 0), tax = Math.max(0, before - rebates);
  return { before, rebates, tax, marginal: marginalRate(table, taxable), average: taxable > 0 ? tax / taxable : 0 };
}
/** The most you can deduct for retirement contributions: the lower of the cap and the rate x income. */
export function retirementLimit(rules: Rule[], income: Cents): Cents | null {
  const pct = percentOf(rules, "ret.deduction_pct"), cap = moneyOf(rules, "ret.deduction_cap");
  return pct === null || cap === null ? null : Math.min(cap, applyRate(Math.max(0, income), pct));
}
export const ageAtYearEnd = (year: number, birthYear: number, birthMonth: number) => ageOn(taxYearRange(year).end, birthYear, birthMonth);

const inRange = (d: ISODate, r?: { start: ISODate; end: ISODate }) => !r || (d >= r.start && d <= r.end);
/** Money paid into accounts of the given types (contributions and transfers in from outside those types), optionally within a date range. Moves between accounts of the same type do not count. */
export function paidInto(types: string[], items: Item[], txs: Tx[], range?: { start: ISODate; end: ISODate }): Cents {
  const type = (id?: string) => items.find(i => i.id === id)?.type;
  let sum = 0;
  for (const t of txs) {
    if ((t.type !== "contribution" && t.type !== "transfer") || !inRange(t.date, range)) continue;
    const f = flow(t); if (!types.includes(type(f.to) ?? "")) continue;
    if (f.from && types.includes(type(f.from) ?? "")) continue;
    sum += t.amount;
  }
  return sum;
}
/** Interest received (interest transactions) in accounts that use the interest exemption. TFSAs and retirement funds do not. */
export function interestReceived(items: Item[], txs: Tx[], range: { start: ISODate; end: ISODate }): Cents {
  const exempt = ["tfsa", "ra", "pension"];
  return txs.reduce((s, t) => { const it = items.find(i => i.id === flow(t).to); return t.type === "interest" && inRange(t.date, range) && it && it.kind === "asset" && !exempt.includes(it.type) ? s + t.amount : s; }, 0);
}
export interface TfsaInput { earlier: Cents; thisYearOutside: Cents; inApp: Cents; inAppThisYear: Cents }
/** Room left under the yearly and lifetime limits, and a rough penalty estimate (SARS works out the real one from your provider's data). */
export function tfsaCheck(rules: Rule[], x: TfsaInput) {
  const annual = moneyOf(rules, "tfsa.annual_limit"), life = moneyOf(rules, "tfsa.lifetime_limit"), pen = percentOf(rules, "tfsa.penalty");
  if (annual === null || life === null || pen === null) return null;
  const thisYear = x.inAppThisYear + x.thisYearOutside, lifetime = x.earlier + x.thisYearOutside + x.inApp;
  const annualLeft = Math.max(0, annual - thisYear), lifeLeft = Math.max(0, life - lifetime), excess = Math.max(thisYear - annual, lifetime - life, 0);
  return { annual, life, thisYear, lifetime, annualLeft, lifeLeft, canPay: Math.min(annualLeft, lifeLeft), excess, penalty: applyRate(excess, pen) };
}
export { taxYear };
