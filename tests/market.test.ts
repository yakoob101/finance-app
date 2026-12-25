import { describe, it, expect, vi, afterEach } from "vitest";
import { BUILTIN_RATES, RATE_KEYS, effectiveRate, isStaleQuote, validateQuote, parseFxResponse, fetchFx, FX_URL, FX_KEYS, EMPTY_MARKET, type Quote } from "../src/core/market";
import { GROUPS, changeSince, groupBalances } from "../src/core/overview";
import { netWorthTx, type Tx } from "../src/core/transactions";
import type { Item, Valuation } from "../src/core/model";

afterEach(() => vi.useRealTimers());
describe("built-in rates", () => {
  it("hold the figures checked from official reporting, with a source and a date", () => {
    expect(BUILTIN_RATES.repo.value).toBe(0.0725); expect(BUILTIN_RATES.prime.value).toBe(0.1075); expect(BUILTIN_RATES.cpi.value).toBe(0.045);
    for (const k of RATE_KEYS) { const b = BUILTIN_RATES[k]; expect(validateQuote(b, "rate"), k).toBeNull(); expect(b.sourceUrl, k).toMatch(/^https:\/\/(www\.sanews\.gov\.za|www\.moneyweb\.co\.za)\//); expect(b.explain.length).toBeGreaterThan(20); }
  });
  it("prime is 3.5 percentage points above repo", () => expect(Math.round((BUILTIN_RATES.prime.value - BUILTIN_RATES.repo.value) * 10000)).toBe(350));
  it("your own figure replaces the built-in one", () => {
    const mine: Quote = { value: 0.07, asOf: "2026-11-20", source: "SARB", sourceUrl: "" };
    expect(effectiveRate(undefined, "repo")).toMatchObject({ value: 0.0725, mine: false }); expect(effectiveRate({ ...EMPTY_MARKET, rates: { repo: mine } }, "repo")).toMatchObject({ value: 0.07, mine: true });
  });
  it("warns when a figure is older than it should be", () => { expect(isStaleQuote("2026-09-25", "2026-11-30", 75)).toBe(false); expect(isStaleQuote("2026-09-25", "2027-01-15", 75)).toBe(true); expect(isStaleQuote("2026-10-21", "2026-12-10", 45)).toBe(true); });
});
describe("checking a quote", () => {
  const ok: Quote = { value: 0.05, asOf: "2026-10-01", source: "x", sourceUrl: "https://a.b/c" };
  it("accepts good values and rejects bad ones", () => {
    expect(validateQuote(ok, "rate")).toBeNull(); expect(validateQuote({ ...ok, value: 17.9 }, "fx")).toBeNull();
    for (const bad of [{ ...ok, value: NaN }, { ...ok, value: 2 }, { ...ok, value: -0.1 }, { ...ok, asOf: "2026-13-01" }, { ...ok, sourceUrl: "javascript:alert(1)" }, { ...ok, source: "x".repeat(301) }]) expect(validateQuote(bad, "rate")).toBeTruthy();
    expect(validateQuote({ ...ok, value: 0 }, "fx")).toBeTruthy(); expect(validateQuote({ ...ok, value: 5000 }, "fx")).toBeTruthy();
  });
});
describe("exchange rate refresh", () => {
  const reply = (rate: unknown, date: unknown = "2026-10-29") => ({ ok: true, status: 200, json: async () => ({ amount: 1, base: "USD", date, rates: { ZAR: rate } }) }) as unknown as Response;
  it("reads only the expected shape", () => {
    expect(parseFxResponse({ date: "2026-10-29", rates: { ZAR: 17.9 } })).toEqual({ value: 17.9, asOf: "2026-10-29" });
    for (const bad of [null, {}, { date: "2026-10-29" }, { date: "2026-10-29", rates: {} }, { date: "2026-10-29", rates: { ZAR: "17.9" } }, { date: "2026-10-29", rates: { ZAR: -1 } }, { date: "2026-10-29", rates: { ZAR: 1e9 } }, { date: "nope", rates: { ZAR: 17.9 } }, { date: "2026-10-29", rates: { ZAR: NaN } }]) expect(parseFxResponse(bad)).toBeNull();
  });
  it("asks once per currency, sends nothing personal, and returns dated, sourced quotes", async () => {
    const calls: [string, RequestInit][] = [], f = (async (u: string, i: RequestInit) => { calls.push([u, i]); return reply(u.includes("base=USD") ? 17.9 : u.includes("base=EUR") ? 20.9 : 24.1); }) as unknown as typeof fetch;
    const { fx, errors } = await fetchFx(f);
    expect(errors).toEqual([]); expect(fx.usd).toMatchObject({ value: 17.9, asOf: "2026-10-29" }); expect(fx.eur!.value).toBe(20.9); expect(fx.gbp!.value).toBe(24.1); expect(fx.usd!.source).toContain("European Central Bank");
    expect(calls.map(c => c[0]).sort()).toEqual(FX_KEYS.map(k => FX_URL(k.toUpperCase())).sort());
    for (const [url, init] of calls) { expect(url).toMatch(/^https:\/\/api\.frankfurter\.dev\/v1\/latest\?base=[A-Z]{3}&symbols=ZAR$/); expect(init.credentials).toBe("omit"); expect(init.referrerPolicy).toBe("no-referrer"); expect(init.body).toBeUndefined(); expect(init.method ?? "GET").toBe("GET"); }
  });
  it("keeps what worked and says what did not", async () => {
    const f = (async (u: string) => { if (u.includes("base=EUR")) throw new Error("offline"); if (u.includes("base=GBP")) return { ok: false, status: 503 } as Response; return reply(17.9); }) as unknown as typeof fetch;
    const { fx, errors } = await fetchFx(f); expect(Object.keys(fx)).toEqual(["usd"]); expect(errors.join(" ")).toContain("Euro: offline"); expect(errors.join(" ")).toContain("British pound: the service answered 503");
  });
  it("rejects an answer that is not in the expected format instead of trusting it", async () => {
    const { fx, errors } = await fetchFx((async () => reply("lots")) as unknown as typeof fetch); expect(fx).toEqual({}); expect(errors).toHaveLength(3); expect(errors[0]).toContain("expected format");
  });
  it("gives up after 10 seconds", async () => {
    vi.useFakeTimers(); const f = ((_u: string, i: RequestInit) => new Promise((_r, rej) => i.signal!.addEventListener("abort", () => rej(Object.assign(new Error("aborted"), { name: "AbortError" }))))) as unknown as typeof fetch;
    const p = fetchFx(f); await vi.advanceTimersByTimeAsync(10_000); const { fx, errors } = await p; expect(fx).toEqual({}); expect(errors[0]).toContain("no answer in 10 seconds");
  });
});
describe("where your money is", () => {
  const item = (id: string, type: string, kind: "asset" | "liability" = "asset"): Item => ({ id, kind, type, name: id, isAccount: true, createdAt: "" });
  const v = (itemId: string, value: number, date = "2026-01-01"): Valuation => ({ id: itemId + date, itemId, date, value, createdAt: "1" });
  const items = [item("c", "cheque"), item("s", "savings"), item("t", "tfsa"), item("u", "unit-trust"), item("r", "ra"), item("car", "vehicle"), item("x", "custom"), item("l", "credit-card", "liability")];
  const vals = [v("c", 1000), v("s", 2000), v("t", 3000), v("u", 4000), v("r", 5000), v("car", 6000), v("x", 700), v("l", 999)];
  it("puts every asset in exactly one group, so the groups add up to total assets", () => {
    const g = groupBalances(items, vals, [], "2026-06-01"), by = Object.fromEntries(g.rows.map(r => [r.key, r.total]));
    expect(by).toEqual({ cash: 1000, savings: 5000, investments: 9000, other: 6700 }); expect(g.total).toBe(netWorthTx(items, vals, [], "2026-06-01").assets); expect(GROUPS.map(x => x.key)).toEqual(["cash", "savings", "investments"]);
  });
  it("hides groups with nothing in them, and leaves liabilities out", () => { const g = groupBalances([item("c", "cheque"), item("l", "credit-card", "liability")], [v("c", 50), v("l", 500)], [], "2026-06-01"); expect(g.rows.map(r => r.key)).toEqual(["cash"]); expect(g.total).toBe(50); });
  it("counts transactions in the balances", () => {
    const t: Tx = { id: "1", date: "2026-02-01", type: "expense", accountId: "c", category: "", amount: 250, description: "", createdAt: "2" };
    expect(groupBalances(items, vals, [t], "2026-06-01").rows.find(r => r.key === "cash")!.total).toBe(750);
  });
});
describe("net worth change", () => {
  const item = (id: string, kind: "asset" | "liability" = "asset"): Item => ({ id, kind, type: "cheque", name: id, isAccount: true, createdAt: "" });
  const v = (itemId: string, value: number, date: string): Valuation => ({ id: itemId + date, itemId, date, value, createdAt: "1" });
  it("compares like with like, so a new account does not look like growth", () => {
    const items = [item("a"), item("loan", "liability"), item("new")], vals = [v("a", 1000, "2026-01-01"), v("a", 1300, "2026-10-15"), v("loan", 500, "2026-01-01"), v("loan", 400, "2026-10-15"), v("new", 9000, "2026-10-20")];
    const c = changeSince(items, vals, [], "2026-10-01", "2026-10-30")!; expect(c).toMatchObject({ before: 500, after: 900, change: 400, skipped: 1 });
  });
  it("is null when nothing existed yet", () => expect(changeSince([item("a")], [v("a", 100, "2026-10-20")], [], "2026-10-01", "2026-10-30")).toBeNull());
  it("includes transactions", () => { const t: Tx = { id: "1", date: "2026-10-10", type: "expense", accountId: "a", category: "", amount: 200, description: "", createdAt: "9" }; expect(changeSince([item("a")], [v("a", 1000, "2026-01-01")], [t], "2026-10-01", "2026-10-30")!.change).toBe(-200); });
});
