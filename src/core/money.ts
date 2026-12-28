// Money = integer cents (ZAR). Never floats. Rounding: half away from zero.
export type Cents = number;

/** Parse "1234.56", "1 234,56", "R1,234.50", "-12" into cents. Throws on bad input or >2 decimals. */
export function parseRand(input: string): Cents {
  let s = input.replace(/[R\s\u00a0]/g, "").trim();
  if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, "");   // 1,234.50
  else s = s.replace(",", ".");                                           // 1234,50
  const m = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(s);
  if (!m) throw new Error(`Invalid amount: "${input}"`);
  const cents = Number(m[2]) * 100 + Number((m[3] ?? "").padEnd(2, "0") || 0);
  if (!Number.isSafeInteger(cents)) throw new Error("Amount too large");
  return m[1] ? -cents : cents;
}

// All currency formatting lives here, so another currency or locale only has to change this file.
export const LOCALE = "en-ZA", CURRENCY = "ZAR";
const fmt = new Intl.NumberFormat(LOCALE, { style: "currency", currency: CURRENCY });
const compact = new Intl.NumberFormat(LOCALE, { style: "currency", currency: CURRENCY, notation: "compact", maximumFractionDigits: 1 });
const fmtUsd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
export const formatRand = (c: Cents): string => fmt.format(c / 100);
export const formatCompactRand = (c: Cents): string => compact.format(c / 100);
export const formatUsd = (dollars: number): string => fmtUsd.format(dollars);

export const sum = (xs: Cents[]): Cents => xs.reduce((a, b) => a + b, 0);

/** Multiply cents by a rate (e.g. 0.275) and round half away from zero. */
export function applyRate(c: Cents, rate: number): Cents {
  const v = c * rate;
  return v < 0 ? -Math.round(-v) : Math.round(v);
}

/** Plain decimal text for CSV files: 123456 -> "1234.56". */
export const toPlain = (c: Cents): string => `${c < 0 ? "-" : ""}${Math.trunc(Math.abs(c) / 100)}.${String(Math.abs(c) % 100).padStart(2, "0")}`;
