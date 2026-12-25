import { describe, it, expect } from "vitest";
import { BUILTIN_RULES, effectiveRules, validateRule, exportRules, parseRules, differsFromBuiltin, moneyOf, tableOf, isStale, daysSince, getRule, ACCOUNT_KINDS, type Rule } from "../src/core/rules";

describe("built-in rules", () => {
  it("every rule is valid and has a source, a method and a checked date", () => {
    const ids = new Set<string>();
    for (const x of BUILTIN_RULES) { expect(validateRule(x), x.id).toBeNull(); expect(x.method.length, x.id).toBeGreaterThan(10); expect(x.checked, x.id).toBe("2026-10-28"); expect(ids.has(x.id), `duplicate ${x.id}`).toBe(false); ids.add(x.id); }
  });
  it("verified rules link to an official source; unverified ones are flagged and have no link", () => {
    for (const x of BUILTIN_RULES) {
      if (x.status === "verified") expect(x.sourceUrl, x.id).toMatch(/^https:\/\/(www\.sars\.gov\.za|archive\.treasury\.gov\.za)\//);
      else { expect(x.status).toBe("unverified"); expect(x.sourceUrl).toBe(""); expect(x.note, x.id).toBeTruthy(); }
    }
  });
  it("covers RAs, pension funds, TFSAs, savings and income tax", () => { for (const k of ACCOUNT_KINDS) expect(BUILTIN_RULES.some(x => x.accounts.includes(k)), k).toBe(true); });
  it("holds the figures SARS publishes for 2026/27", () => {
    const rules = effectiveRules([]), money = (id: string) => moneyOf(rules, id);
    expect(money("tfsa.annual_limit")).toBe(46_000_00); expect(money("tfsa.lifetime_limit")).toBe(500_000_00); expect(money("ret.deduction_cap")).toBe(430_000_00);
    expect(money("savings.interest_u65")).toBe(23_800_00); expect(money("savings.interest_65")).toBe(34_500_00); expect(money("tax.rebate_primary")).toBe(17_820_00);
    expect(tableOf(rules, "tax.brackets")!.length).toBe(7);
  });
  it("brackets are continuous: each base equals the tax at the top of the bracket before", () => {
    for (const id of ["tax.brackets", "ret.lump_table", "ret.withdrawal_table"]) {
      const t = tableOf(effectiveRules([]), id)!;
      for (let i = 1; i < t.length; i++) expect(t[i].base, `${id} row ${i}`).toBe(t[i - 1].base + Math.round((t[i].min - t[i - 1].min) * t[i - 1].rate));
    }
  });
});
describe("editing rules", () => {
  const tfsa = BUILTIN_RULES.find(x => x.id === "tfsa.annual_limit")!;
  it("your edit replaces the built-in rule, and rules you add are included", () => {
    const mine: Rule = { ...tfsa, money: 50_000_00, status: "user", checked: "2026-11-01" }, extra: Rule = { id: "user-1", accounts: ["savings"], title: "My rule", kind: "text", text: "x", effective: "", source: "me", sourceUrl: "", checked: "2026-11-01", method: "m", status: "user" };
    const rules = effectiveRules([mine, extra]);
    expect(moneyOf(rules, "tfsa.annual_limit")).toBe(50_000_00); expect(getRule(rules, "user-1")).toBeTruthy(); expect(rules.length).toBe(BUILTIN_RULES.length + 1);
  });
  it("an unverified rule is not used as a number until you confirm it", () => {
    const unverified: Rule = { ...tfsa, status: "unverified" };
    expect(moneyOf(effectiveRules([unverified]), "tfsa.annual_limit")).toBeNull(); expect(moneyOf(effectiveRules([{ ...unverified, status: "user" }]), "tfsa.annual_limit")).toBe(46_000_00);
  });
  it("only stores rules that differ from the built-in ones", () => { expect(differsFromBuiltin(tfsa)).toBe(false); expect(differsFromBuiltin({ ...tfsa, money: 1 })).toBe(true); });
  it("flags rules that have not been checked for 90 days", () => { expect(isStale(tfsa, "2026-12-01")).toBe(false); expect(isStale(tfsa, "2027-02-01")).toBe(true); expect(daysSince("", "2026-12-01")).toBe(Infinity); });
});
describe("validation and sharing", () => {
  const ok = BUILTIN_RULES.find(x => x.id === "tfsa.annual_limit")!;
  it("rejects bad values", () => {
    expect(validateRule({ ...ok, money: -1 })).toBeTruthy(); expect(validateRule({ ...ok, money: 1.5 })).toBeTruthy(); expect(validateRule({ ...ok, accounts: [] })).toBeTruthy(); expect(validateRule({ ...ok, effective: "2026-13-40" })).toBeTruthy();
    expect(validateRule({ ...ok, status: "magic" })).toBeTruthy(); expect(validateRule({ ...BUILTIN_RULES[0], table: [{ min: 5, base: 0, rate: 0.1 }, { min: 3, base: 0, rate: 0.2 }] })).toBeTruthy(); expect(validateRule({ ...BUILTIN_RULES[0], table: [{ min: 0, base: 0, rate: 4 }] })).toBeTruthy();
  });
  it("only allows http(s) source links, so a file cannot plant a script link", () => {
    expect(validateRule({ ...ok, sourceUrl: "javascript:alert(1)" })).toBeTruthy(); expect(validateRule({ ...ok, sourceUrl: "data:text/html,hi" })).toBeTruthy(); expect(validateRule({ ...ok, sourceUrl: "https://www.sars.gov.za/x" })).toBeNull();
  });
  it("exports and re-imports the same rules", () => {
    const text = exportRules(effectiveRules([]), "2026-11-01"), back = parseRules(text); expect(back.error).toBeNull(); expect(back.rules).toEqual(effectiveRules([]));
  });
  it("refuses files that are not rules, or that contain one bad rule", () => {
    expect(parseRules("nope").error).toBeTruthy(); expect(parseRules('{"format":"other","rules":[]}').error).toBeTruthy();
    expect(parseRules(JSON.stringify({ format: "my-money-rules", rules: [ok, { ...ok, id: "x", money: -5 }] })).rules).toEqual([]);
    expect(parseRules(JSON.stringify({ format: "my-money-rules", rules: [ok, ok] })).error).toContain("twice");
  });
});
