import { describe, it, expect } from "vitest";
import { simulate, tfsaCap, toToday, projectAccount, compare, NO_FEES, ACCOUNT_TYPES, SCENARIOS, type Inputs, type Person, type Fees } from "../src/core/projection";
import { effectiveRules, tableOf, type Rule } from "../src/core/rules";
import { bracketTax, incomeTax } from "../src/core/taxcheck";

const R = (n: number) => n * 100, rules = effectiveRules([]);
const inp = (o: Partial<Inputs> = {}): Inputs => ({ years: 10, start: 0, contribution: 0, freq: "monthly", timing: "end", escalation: 0, inflation: 0, ...o });
const near = (a: number, b: number, tol = 1) => expect(Math.abs(a - b), `${a} vs ${b}`).toBeLessThanOrEqual(tol);
const me: Person = { resident: true, income: R(400_000), age: 30, tfsaLifetimeUsed: 0 };
const tax = (x: number, age = 30) => incomeTax(rules, x, age)!.tax;

describe("growth and contributions", () => {
  it("compounds a starting balance: R100 000 at 10% for 10 years", () => near(simulate(inp({ start: R(100_000) }), 0.1, NO_FEES).end, 25_937_425, 2));
  it("with no growth, contributions simply add up", () => { expect(simulate(inp({ contribution: R(1000) }), 0, NO_FEES).end).toBe(R(120_000)); expect(simulate(inp({ contribution: R(1000) }), 0, NO_FEES).contributed).toBe(R(120_000)); });
  it("annual contributions: paid at the start of each year grow longer than at the end", () => {
    const one = (timing: "start" | "end") => simulate(inp({ years: 5, contribution: R(10_000), freq: "annual", timing }), 0.1, NO_FEES).end;
    near(one("start"), R(67_156.1), 2); near(one("end"), R(61_051), 2);
  });
  it("monthly contributions paid at the start of the month end up with more than at the end", () => { const e = simulate(inp({ contribution: R(1000), timing: "end" }), 0.08, NO_FEES).end, s = simulate(inp({ contribution: R(1000), timing: "start" }), 0.08, NO_FEES).end; expect(s).toBeGreaterThan(e); });
  it("weekly contributions are 52 a year", () => expect(simulate(inp({ years: 1, contribution: R(100), freq: "weekly" }), 0, NO_FEES).end).toBe(R(5200)));
  it("contributions can rise each year: 10% more than the year before", () => expect(simulate(inp({ years: 3, contribution: R(1000), escalation: 0.1 }), 0, NO_FEES).end).toBe(R(12_000) + R(13_200) + R(14_520)));
  it("a higher return gives a higher result", () => { const f = (r: number) => simulate(inp({ start: R(50_000), contribution: R(2000) }), r, NO_FEES).end; expect(f(0.05)).toBeLessThan(f(0.08)); expect(f(0.08)).toBeLessThan(f(0.11)); });
  it("a negative return is allowed and shrinks the balance", () => expect(simulate(inp({ years: 1, start: R(100_000) }), -0.1, NO_FEES).end).toBeLessThan(R(91_000)));
});
describe("fees", () => {
  const fee = (o: Partial<Fees>): Fees => ({ ...NO_FEES, ...o });
  it("an ongoing 1% a year fee costs about 1% a year", () => { const s = simulate(inp({ years: 1, start: R(100_000) }), 0, fee({ annualPct: 0.01 })); near(s.end, R(99_004.5), 100); near(s.fees, R(995.5), 100); });
  it("a fixed yearly fee is taken in full", () => expect(simulate(inp({ years: 1, start: R(100_000) }), 0, fee({ fixedAnnual: R(1200) })).end).toBe(R(98_800)));
  it("a fee on each contribution is taken before the money is invested", () => { const s = simulate(inp({ years: 1, contribution: R(1000) }), 0, fee({ contribPct: 0.05 })); expect(s.end).toBe(R(11_400)); expect(s.fees).toBe(R(600)); expect(s.contributed).toBe(R(12_000)); });
  it("fees never push the balance below zero", () => expect(simulate(inp({ years: 3, start: R(1000) }), 0, fee({ fixedAnnual: R(5000) })).end).toBe(0));
  it("more fees always mean less money", () => { const f = (a: number) => simulate(inp({ start: R(10_000), contribution: R(500) }), 0.08, fee({ annualPct: a })).end; expect(f(0.02)).toBeLessThan(f(0.01)); expect(f(0.01)).toBeLessThan(f(0)); });
});
describe("TFSA limits are applied to what goes in", () => {
  it("limits the yearly amount", () => { const s = simulate(inp({ years: 2, contribution: R(5000) }), 0, NO_FEES, { cap: tfsaCap(R(46_000), R(500_000)) }); expect(s.contributed).toBe(R(92_000)); expect(s.capped).toBe(R(28_000)); expect(s.end).toBe(R(92_000)); });
  it("limits the lifetime total", () => { const s = simulate(inp({ years: 5, contribution: R(5000) }), 0, NO_FEES, { cap: tfsaCap(R(46_000), R(100_000)) }); expect(s.contributed).toBe(R(100_000)); expect(s.capped).toBe(R(300_000) - R(100_000)); });
  it("pays in nothing once the lifetime limit is used up", () => expect(simulate(inp({ years: 2, contribution: R(1000) }), 0, NO_FEES, { cap: tfsaCap(R(46_000), 0) }).contributed).toBe(0));
});
describe("inflation", () => { it("expresses future money in today's money", () => { expect(toToday(R(110), 0.1, 1)).toBe(R(100)); expect(toToday(R(500), 0.1, 0)).toBe(R(500)); expect(toToday(R(100), 0, 20)).toBe(R(100)); }); });

describe("each account type", () => {
  const go = (type: (typeof ACCOUNT_TYPES)[number], o: Partial<Inputs> = {}, person = me, fees = NO_FEES, rate = 0.08) => projectAccount(type, inp(o), rate, fees, person, rules);
  it("a TFSA has no tax, and tells you how much of your contributions it could not take", () => {
    const x = go("tfsa", { contribution: R(5000) }); expect(x.afterTax).toBe(x.afterFees); expect(x.taxIncluded).toBe(true); expect(x.capped).toBe(R(14_000) * 10); expect(x.contributed).toBe(R(46_000) * 10);
  });
  it("a TFSA stops taking money when your lifetime room is used", () => { const x = go("tfsa", { contribution: R(5000) }, { ...me, tfsaLifetimeUsed: R(480_000) }); expect(x.contributed).toBe(R(20_000)); });
  it("a savings account is taxed on interest above the exemption, every year", () => {
    const x = go("savings", { years: 1, start: R(500_000) }, me, NO_FEES, 0.06);
    near(x.taxDuring, tax(R(406_200)) - tax(R(400_000)), R(1)); near(x.taxDuring, R(1922), R(1)); expect(x.afterTax).toBe(x.afterFees - x.taxDuring); expect(x.taxIncluded).toBe(true);
  });
  it("a savings account uses the bigger exemption from age 65", () => { const young = go("savings", { years: 1, start: R(500_000) }, me, NO_FEES, 0.06).taxDuring, old = go("savings", { years: 1, start: R(500_000) }, { ...me, age: 66 }, NO_FEES, 0.06).taxDuring; expect(old).toBeLessThan(young); });
  it("no tax at all when interest is inside the exemption", () => expect(go("savings", { years: 1, start: R(100_000) }, me, NO_FEES, 0.06).taxDuring).toBe(0));
  it("an investment account is taxed on the gain when sold, after the yearly exclusion", () => {
    const x = go("investment", { contribution: R(5000) }), gain = x.afterFees - x.contributed, ti = Math.round(Math.max(0, gain - R(50_000)) * 0.4);
    near(x.taxAtEnd, tax(R(400_000) + ti) - tax(R(400_000)), 2); expect(x.taxAtEnd).toBeGreaterThan(0); expect(x.afterTax).toBe(x.afterFees - x.taxAtEnd);
  });
  it("no capital gains tax on a gain inside the exclusion", () => expect(go("investment", { years: 1, contribution: R(1000) }).taxAtEnd).toBe(0));
  it("a retirement annuity saves tax on contributions and taxes only the lump sum at the end", () => {
    const x = go("ra", { years: 20, contribution: R(5000) }, { ...me, income: R(600_000) });
    expect(x.taxSaved).toBe(20 * Math.round(R(60_000) * 0.36));                        // R21 600 a year in the 36% bracket
    near(x.lump!.lumpSum, x.afterFees / 3, 2); expect(x.lump!.tax).toBe(bracketTax(tableOf(rules, "ret.lump_table")!, x.lump!.lumpSum)); expect(x.afterTax).toBe(x.afterFees - x.lump!.tax);
    near(x.lump!.lumpSum + x.lump!.annuity, x.afterFees, 1);
  });
  it("retirement contributions above the deduction limit save no extra tax", () => {
    const x = go("ra", { years: 1, contribution: R(5000) }, { ...me, income: R(100_000) });   // limit is 27.5% of R100 000 = R27 500
    expect(x.taxSaved).toBe(tax(R(100_000)) - tax(R(72_500)));
  });
  it("a pension fund works like an RA", () => { const a = go("ra", { contribution: R(3000) }), b = go("pension", { contribution: R(3000) }); expect(b.afterTax).toBe(a.afterTax); expect(b.taxSaved).toBe(a.taxSaved); });
  it("tax is reported as missing, not guessed, when your details are not known", () => {
    const x = go("savings", { start: R(500_000) }, { resident: false, income: null, age: null, tfsaLifetimeUsed: 0 });
    expect(x.taxIncluded).toBe(false); expect(x.afterTax).toBe(x.afterFees); expect(x.missing.join(" ")).toContain("tax resident"); expect(x.missing.join(" ")).toContain("taxable income"); expect(x.missing.join(" ")).toContain("birth year");
    const ra = go("ra", { contribution: R(1000) }, { resident: false, income: null, age: null, tfsaLifetimeUsed: 0 }); expect(ra.taxSaved).toBeNull(); expect(ra.lump).not.toBeNull(); expect(ra.missing.join(" ")).toContain("taxable income");
  });
  it("does not use a rule that has not been verified", () => {
    const bad: Rule[] = rules.map(x => (x.id === "savings.cgt_inclusion" ? { ...x, status: "unverified" as const } : x));
    const x = projectAccount("investment", inp({ contribution: R(5000) }), 0.08, NO_FEES, me, bad); expect(x.taxIncluded).toBe(false); expect(x.afterTax).toBe(x.afterFees); expect(x.missing.join(" ")).toContain("capital gains");
  });
});
describe("comparing scenarios and accounts", () => {
  const rates = { conservative: 0.05, middle: 0.08, optimistic: 0.11 }, feesBy = Object.fromEntries(ACCOUNT_TYPES.map(t => [t, { annualPct: 0.01, fixedAnnual: 0, contribPct: 0 }])) as Record<(typeof ACCOUNT_TYPES)[number], Fees>;
  const res = compare([...ACCOUNT_TYPES], inp({ years: 25, start: R(20_000), contribution: R(2500) }), rates, feesBy, me, rules);
  it("gives conservative, middle and optimistic for every account", () => { expect(res).toHaveLength(5); for (const r of res) expect(Object.keys(r.by)).toEqual([...SCENARIOS]); });
  it("results rise from conservative to optimistic", () => { for (const r of res) { expect(r.by.conservative.afterTax, r.type).toBeLessThan(r.by.middle.afterTax); expect(r.by.middle.afterTax, r.type).toBeLessThan(r.by.optimistic.afterTax); } });
  it("before fees is never less than after fees, and after fees is never less than after tax", () => {
    for (const r of res) for (const s of SCENARIOS) { const x = r.by[s]; expect(x.gross, `${r.type} ${s}`).toBeGreaterThanOrEqual(x.afterFees); expect(x.afterFees, `${r.type} ${s}`).toBeGreaterThanOrEqual(x.afterTax); }
  });
  it("never produces a number that is not a number", () => { for (const r of res) for (const s of SCENARIOS) { const x = r.by[s]; for (const v of [x.gross, x.afterFees, x.afterTax, x.feesPaid, x.contributed]) expect(Number.isFinite(v)).toBe(true); } });
  it("holds up across many random inputs", () => {
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 60; i++) {
      const i2 = inp({ years: 1 + Math.floor(rnd() * 40), start: Math.round(rnd() * R(1_000_000)), contribution: Math.round(rnd() * R(20_000)), freq: (["weekly", "monthly", "annual"] as const)[Math.floor(rnd() * 3)], timing: rnd() > 0.5 ? "start" : "end", escalation: rnd() * 0.1 });
      const f: Fees = { annualPct: rnd() * 0.03, fixedAnnual: Math.round(rnd() * R(2000)), contribPct: rnd() * 0.05 }, who: Person = { resident: true, income: Math.round(rnd() * R(1_500_000)), age: 20 + Math.floor(rnd() * 60), tfsaLifetimeUsed: 0 };
      for (const t of ACCOUNT_TYPES) { const x = projectAccount(t, i2, 0.02 + rnd() * 0.1, f, who, rules); expect(x.afterFees).toBeLessThanOrEqual(x.gross + 1); expect(x.afterTax).toBeLessThanOrEqual(x.afterFees + 1); expect(x.afterTax).toBeGreaterThanOrEqual(0); expect(Number.isFinite(x.afterTax)).toBe(true); }
    }
  });
});
