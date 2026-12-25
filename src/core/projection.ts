import { applyRate, type Cents } from "./money";
import { incomeTax, retirementLimit } from "./taxcheck";
import { moneyOf, percentOf, tableOf, type Rule } from "./rules";
import { bracketTax } from "./taxcheck";

export type Freq = "weekly" | "monthly" | "annual";
export const ACCOUNT_TYPES = ["savings", "investment", "tfsa", "ra", "pension"] as const;
export type AccountType = typeof ACCOUNT_TYPES[number];
export const SCENARIOS = ["conservative", "middle", "optimistic"] as const;
export type Scenario = typeof SCENARIOS[number];
export interface Fees { annualPct: number; fixedAnnual: Cents; contribPct: number }
export const NO_FEES: Fees = { annualPct: 0, fixedAnnual: 0, contribPct: 0 };
export interface Inputs { years: number; start: Cents; contribution: Cents; freq: Freq; timing: "start" | "end"; escalation: number; inflation: number }
/** The personal details the tax steps need. Anything null is not known, and the tax step that needs it is skipped and reported. */
export interface Person { resident: boolean; income: Cents | null; age: number | null; tfsaLifetimeUsed: Cents }
export interface Hooks { cap?: (year: number, wanted: Cents) => Cents; yearTax?: (year: number, growth: Cents) => Cents; deduct?: (year: number, contributed: Cents) => Cents }
export interface Row { year: number; contributed: Cents; balance: Cents }
export interface Sim { rows: Row[]; end: Cents; contributed: Cents; fees: Cents; tax: Cents; taxSaved: Cents; capped: Cents }

/**
 * Month-by-month projection. Rates are effective yearly rates, so 10% a year compounds to exactly 10% over 12 months.
 * Order inside a month: contribution (if paid at the start), growth, ongoing fees, contribution (if paid at the end).
 * Weekly contributions are spread as 52/12 per month. Annual contributions are paid in the first or last month of each year.
 */
export function simulate(inp: Inputs, rate: number, fees: Fees, hooks: Hooks = {}): Sim {
  const rm = Math.pow(1 + rate, 1 / 12) - 1, rows: Row[] = [];
  let bal = inp.start, paid = 0, feeSum = 0, taxSum = 0, saved = 0, capped = 0;
  for (let y = 1; y <= inp.years; y++) {
    const per = inp.contribution * Math.pow(1 + inp.escalation, y - 1), dep: number[] = Array(12).fill(0);
    if (inp.freq === "annual") dep[inp.timing === "start" ? 0 : 11] = per; else dep.fill(inp.freq === "weekly" ? (per * 52) / 12 : per);
    const wanted = Math.round(dep.reduce((a, b) => a + b, 0)), allowed = hooks.cap ? hooks.cap(y, wanted) : wanted, f = wanted > 0 ? allowed / wanted : 0;
    capped += wanted - allowed;
    let growth = 0;
    for (let m = 0; m < 12; m++) {
      const d = dep[m] * f, fee = d * fees.contribPct, net = d - fee; feeSum += fee; paid += d;
      if (inp.timing === "start") bal += net;
      const g = bal * rm; bal += g; growth += g;
      const ongoing = Math.min(bal, (bal * fees.annualPct) / 12 + fees.fixedAnnual / 12); bal -= ongoing; feeSum += ongoing;
      if (inp.timing === "end") bal += net;
    }
    if (hooks.yearTax) { const t = Math.min(bal, hooks.yearTax(y, Math.round(growth))); bal -= t; taxSum += t; }
    if (hooks.deduct) saved += hooks.deduct(y, Math.round(allowed));
    rows.push({ year: y, contributed: Math.round(paid), balance: Math.round(bal) });
  }
  return { rows, end: Math.round(bal), contributed: Math.round(paid), fees: Math.round(feeSum), tax: Math.round(taxSum), taxSaved: Math.round(saved), capped: Math.round(capped) };
}
/** Contributions are limited each year and over a lifetime. A fresh counter is needed for every run. */
export const tfsaCap = (annual: Cents, lifeLeft: Cents) => { let left = lifeLeft; return (_y: number, wanted: Cents): Cents => { const a = Math.max(0, Math.min(wanted, annual, left)); left -= a; return a; }; };
export const toToday = (v: Cents, inflation: number, years: number): Cents => Math.round(v / Math.pow(1 + inflation, years));

export interface AccountResult {
  type: AccountType; rows: Row[]; start: Cents; contributed: Cents; gross: Cents; afterFees: Cents; afterTax: Cents; feesPaid: Cents; taxDuring: Cents; taxAtEnd: Cents;
  taxSaved: Cents | null; capped: Cents; taxIncluded: boolean; missing: string[]; lump: { lumpSum: Cents; annuity: Cents; tax: Cents } | null;
}
export function projectAccount(type: AccountType, inp: Inputs, rate: number, fees: Fees, person: Person, rules: Rule[]): AccountResult {
  const missing: string[] = [];
  let mkCap: (() => Hooks["cap"]) | undefined;
  if (type === "tfsa") {
    const a = moneyOf(rules, "tfsa.annual_limit"), l = moneyOf(rules, "tfsa.lifetime_limit");
    if (a === null || l === null) missing.push("the TFSA limits (a rule is not verified)"); else { const left = Math.max(0, l - person.tfsaLifetimeUsed); mkCap = () => tfsaCap(a, left); }
  }
  const run = (f: Fees, hooks: Hooks = {}) => simulate(inp, rate, f, { ...hooks, cap: mkCap?.() });
  const gross = run(NO_FEES), after = run(fees), income = person.income, age = person.age;
  const base = income !== null && age !== null ? incomeTax(rules, income, age) : null, canTax = person.resident && base !== null;
  const tax = (taxable: Cents) => incomeTax(rules, taxable, age!)!.tax;
  const needPersonal = type !== "tfsa";
  if (needPersonal) {
    if (!person.resident) missing.push("confirmation that you are a South African tax resident");
    if (income === null) missing.push("your yearly taxable income");
    if (age === null) missing.push("your birth year and month");
    if (income !== null && age !== null && base === null) missing.push("verified income tax rules");
  }
  let afterTax = after.end, taxDuring = 0, taxAtEnd = 0, taxSaved: Cents | null = null, taxIncluded = true, rows = after.rows, lump: AccountResult["lump"] = null;
  if (type === "savings") {
    const ex = moneyOf(rules, age !== null && age >= 65 ? "savings.interest_65" : "savings.interest_u65");
    if (canTax && ex !== null) {
      const s = run(fees, { yearTax: (_y, g) => { const ti = Math.max(0, g - ex); return ti ? tax(income! + ti) - tax(income!) : 0; } });
      afterTax = s.end; taxDuring = s.tax; rows = s.rows;
    } else { taxIncluded = false; if (ex === null) missing.push("the interest exemption (a rule is not verified)"); }
  } else if (type === "investment") {
    const excl = moneyOf(rules, "savings.cgt_exclusion"), incl = percentOf(rules, "savings.cgt_inclusion");
    if (canTax && excl !== null && incl !== null) {
      const gain = Math.max(0, after.end - inp.start - after.contributed), ti = applyRate(Math.max(0, gain - excl), incl);
      taxAtEnd = ti ? tax(income! + ti) - tax(income!) : 0; afterTax = after.end - taxAtEnd;
    } else { taxIncluded = false; if (excl === null || incl === null) missing.push("the capital gains rules (a rule is not verified)"); }
  } else if (type === "ra" || type === "pension") {
    const share = percentOf(rules, "ret.lump_share"), table = tableOf(rules, "ret.lump_table");
    if (share !== null && table) {
      const lumpSum = applyRate(after.end, share), t = bracketTax(table, lumpSum);
      lump = { lumpSum, annuity: after.end - lumpSum, tax: t }; taxAtEnd = t; afterTax = after.end - t;
    } else { taxIncluded = false; missing.push("the retirement lump sum rules (a rule is not verified)"); }
    const lim = income !== null ? retirementLimit(rules, income) : null;
    if (canTax && lim !== null) taxSaved = run(fees, { deduct: (_y, c) => tax(income!) - tax(income! - Math.min(c, lim)) }).taxSaved;
  }
  if (needPersonal && type !== "ra" && type !== "pension" && missing.length) taxIncluded = false;
  return { type, rows, start: inp.start, contributed: after.contributed, gross: gross.end, afterFees: after.end, afterTax, feesPaid: after.fees, taxDuring, taxAtEnd, taxSaved, capped: after.capped, taxIncluded, missing: [...new Set(missing)], lump };
}
export type Rates = Record<Scenario, number>;
export interface Comparison { type: AccountType; by: Record<Scenario, AccountResult> }
export const compare = (types: AccountType[], inp: Inputs, rates: Rates, feesBy: Record<AccountType, Fees>, person: Person, rules: Rule[]): Comparison[] =>
  types.map(type => ({ type, by: Object.fromEntries(SCENARIOS.map(s => [s, projectAccount(type, inp, rates[s], feesBy[type] ?? NO_FEES, person, rules)])) as Record<Scenario, AccountResult> }));
