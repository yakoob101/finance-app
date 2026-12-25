import { dayNumber, isValidDate, type ISODate } from "./dates";

/** value: a fraction for rates (0.0725 = 7.25%), or rand per 1 unit of the foreign currency for exchange rates. */
export interface Quote { value: number; asOf: ISODate; source: string; sourceUrl: string }
export type RateKey = "repo" | "prime" | "cpi";
export const RATE_KEYS: RateKey[] = ["repo", "prime", "cpi"];
export type FxKey = "usd" | "eur" | "gbp";
export const FX_KEYS: FxKey[] = ["usd", "eur", "gbp"];
export const FX_BASE: Record<FxKey, string> = { usd: "USD", eur: "EUR", gbp: "GBP" };
export const FX_LABEL: Record<FxKey, string> = { usd: "US dollar", eur: "Euro", gbp: "British pound" };
export interface BuiltinRate extends Quote { label: string; period?: string; explain: string; staleDays: number }

/** Figures checked on this date. They go out of date, so the screen warns and lets you replace them. */
export const MARKET_CHECKED: ISODate = "2026-10-30";
export const BUILTIN_RATES: Record<RateKey, BuiltinRate> = {
  repo: { label: "Repo rate", value: 0.0725, asOf: "2026-09-25", source: "SAnews: MPC raises repo rate to 7.25% (Reserve Bank announcement, 23 Sep 2026)", sourceUrl: "https://www.sanews.gov.za/south-africa/mpc-raises-repo-rate-725", staleDays: 75,
    explain: "The rate the Reserve Bank charges banks. It moves prime and many loan and savings rates. The committee meets about every two months." },
  prime: { label: "Prime lending rate", value: 0.1075, asOf: "2026-09-25", source: "Moneyweb: Sarb ups repo rate to 7.25% (23 Sep 2026)", sourceUrl: "https://www.moneyweb.co.za/news/economy/sarb-ups-repo-rate-to-7-25/", staleDays: 75,
    explain: "The rate banks base variable loans on, such as home loans and vehicle finance. It sits 3.5 percentage points above the repo rate." },
  cpi: { label: "Inflation (CPI)", value: 0.045, asOf: "2026-10-21", period: "September 2026, released 21 Oct 2026", source: "SAnews: CPI rises in September (Statistics South Africa)", sourceUrl: "https://www.sanews.gov.za/south-africa/cpi-rises-september", staleDays: 45,
    explain: "How fast consumer prices rose over the last 12 months. Statistics South Africa publishes it monthly." },
};
export interface MarketSettings { id: "market"; rates: Partial<Record<RateKey, Quote>>; fx: Partial<Record<FxKey, Quote>> }
export const EMPTY_MARKET: MarketSettings = { id: "market", rates: {}, fx: {} };

/** Your own figure if you entered one, otherwise the built-in one. */
export function effectiveRate(m: MarketSettings | undefined, k: RateKey): Quote & { mine: boolean } {
  const o = m?.rates[k], b = BUILTIN_RATES[k];
  return o ? { ...o, mine: true } : { value: b.value, asOf: b.asOf, source: b.source, sourceUrl: b.sourceUrl, mine: false };
}
export const isStaleQuote = (asOf: ISODate, today: ISODate, days: number) => dayNumber(today) - dayNumber(asOf) > days;

export function validateQuote(q: unknown, kind: "rate" | "fx"): string | null {
  const v = q as Partial<Quote> | null;
  if (!v || typeof v !== "object") return "Not a value.";
  if (typeof v.value !== "number" || !Number.isFinite(v.value)) return "Enter a number.";
  if (kind === "rate" && (v.value < 0 || v.value > 1)) return "A rate must be between 0% and 100%.";
  if (kind === "fx" && !(v.value > 0 && v.value < 1000)) return "An exchange rate must be above 0.";
  if (typeof v.asOf !== "string" || !isValidDate(v.asOf)) return "Enter the date this figure is from.";
  if (typeof v.source !== "string" || v.source.length > 300) return "The source is too long.";
  if (typeof v.sourceUrl !== "string" || (v.sourceUrl !== "" && !/^https?:\/\/\S+$/i.test(v.sourceUrl))) return "The link must start with http:// or https://.";
  return null;
}

// ---------- optional exchange rate refresh: only runs when you press the button ----------
export const FX_URL = (base: string) => `https://api.frankfurter.dev/v1/latest?base=${base}&symbols=ZAR`;
export const FX_SOURCE = { source: "European Central Bank reference rate, via frankfurter.dev", sourceUrl: "https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html" };
/** Reads {"date":"2026-10-29","rates":{"ZAR":17.9}}. Anything else is rejected rather than trusted. */
export function parseFxResponse(json: unknown): { value: number; asOf: ISODate } | null {
  const j = json as { date?: unknown; rates?: { ZAR?: unknown } } | null, v = j?.rates?.ZAR;
  if (typeof v !== "number" || !Number.isFinite(v) || v <= 0 || v > 1000) return null;
  if (typeof j?.date !== "string" || !isValidDate(j.date)) return null;
  return { value: v, asOf: j.date };
}
/** Asks for today's rates. Sends no personal data: no cookies, no referrer, only the currency codes. */
export async function fetchFx(fetchFn: typeof fetch = (...a) => fetch(...a)): Promise<{ fx: Partial<Record<FxKey, Quote>>; errors: string[] }> {
  const fx: Partial<Record<FxKey, Quote>> = {}, errors: string[] = [];
  await Promise.all(FX_KEYS.map(async k => {
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 10_000);
    try {
      const res = await fetchFn(FX_URL(FX_BASE[k]), { signal: ctl.signal, credentials: "omit", referrerPolicy: "no-referrer" });
      if (!res.ok) throw new Error(`the service answered ${res.status}`);
      const p = parseFxResponse(await res.json()); if (!p) throw new Error("the answer was not in the expected format");
      fx[k] = { value: p.value, asOf: p.asOf, ...FX_SOURCE };
    } catch (e) { errors.push(`${FX_LABEL[k]}: ${(e as Error).name === "AbortError" ? "no answer in 10 seconds" : (e as Error).message}`); }
    finally { clearTimeout(timer); }
  }));
  return { fx, errors };
}
