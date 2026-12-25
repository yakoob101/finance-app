import type { Cents } from "./money";
export type Method = "reducing" | "straight";
/** Estimated value after `years` (can be fractional). The rate is YOUR assumption, not a prediction or a rule. */
export function valueAfter(price: Cents, annualRate: number, years: number, method: Method, residual: Cents = 0): Cents {
  if (years <= 0) return price;
  const raw = method === "reducing" ? price * Math.pow(1 - annualRate, years) : price * (1 - annualRate * years);
  return Math.max(residual, Math.round(raw));
}
export const schedule = (price: Cents, rate: number, years: number, method: Method, residual: Cents = 0) =>
  Array.from({ length: years + 1 }, (_, y) => ({ year: y, value: valueAfter(price, rate, y, method, residual) }));
