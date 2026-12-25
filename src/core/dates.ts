// Dates are plain "YYYY-MM-DD" strings (no time zone drift). SA tax year: 1 Mar – end Feb.
export type ISODate = string;

export function isValidDate(d: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d);
  if (!m) return false;
  const [y, mo, da] = [+m[1], +m[2], +m[3]];
  const dt = new Date(Date.UTC(y, mo - 1, da));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === da;
}
const parts = (d: ISODate) => { if (!isValidDate(d)) throw new Error(`Invalid date: ${d}`); return d.split("-").map(Number) as [number, number, number]; };
export const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const isLastDayOfMonth = (d: ISODate) => { const [y, m, da] = parts(d); return da === daysInMonth(y, m); };

/** Year of assessment: tax year ending Feb of the returned year. 2026-03-01 -> 2027. */
export function taxYear(d: ISODate): number { const [y, m] = parts(d); return m >= 3 ? y + 1 : y; }
export function taxYearRange(ye: number): { start: ISODate; end: ISODate } {
  return { start: `${ye - 1}-03-01`, end: `${ye}-02-${daysInMonth(ye, 2)}` };
}

/**
 * Age on a date from birth month (+ year). Day of birth is unknown, so if the birthday month is the
 * same month as `on` and `on` is not month-end, the result is flagged uncertain.
 */
export function ageOn(on: ISODate, birthYear: number, birthMonth: number): { years: number; uncertain: boolean } {
  const [y, m] = parts(on);
  let years = y - birthYear;
  if (birthMonth > m) years -= 1;
  return { years, uncertain: birthMonth === m && !isLastDayOfMonth(on) };
}

export function addDays(d: ISODate, n: number): ISODate { const [y, m, da] = parts(d); return new Date(Date.UTC(y, m - 1, da + n)).toISOString().slice(0, 10); }
/** Adds months, clamping the day (31 Jan + 1 month = 28/29 Feb). */
export function addMonths(d: ISODate, n: number): ISODate {
  const [y, m, da] = parts(d), t = y * 12 + (m - 1) + n, ny = Math.floor(t / 12), nm = (t % 12) + 1;
  return `${String(ny).padStart(4, "0")}-${String(nm).padStart(2, "0")}-${String(Math.min(da, daysInMonth(ny, nm))).padStart(2, "0")}`;
}
export const dayNumber = (d: ISODate): number => { const [y, m, da] = parts(d); return Date.UTC(y, m - 1, da) / 86400000; };
export const fromDayNumber = (n: number): ISODate => new Date(Math.round(n) * 86400000).toISOString().slice(0, 10);
