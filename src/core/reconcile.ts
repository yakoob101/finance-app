// Balance confirmation: when each account's balance was last checked against reality by recording a value.
import { dayNumber, type ISODate } from "./dates";
import type { Item, Valuation } from "./model";

export const STALE_AFTER_DAYS = 31;
export interface ConfirmRow { item: Item; last: ISODate | ""; days: number | null; stale: boolean; dueThisMonth: boolean }

/** The latest date on or before today for which the item has a recorded value. */
export function lastConfirmed(item: Item, vals: Valuation[], today: ISODate): ISODate {
  let last = "";
  for (const v of vals) if (v.itemId === item.id && v.date <= today && v.date > last) last = v.date;
  return last;
}

/** Active accounts, least recently confirmed first, with whether they are stale and not yet confirmed this calendar month. */
export function confirmRows(items: Item[], vals: Valuation[], today: ISODate): ConfirmRow[] {
  const monthStart = `${today.slice(0, 7)}-01`;
  return items.filter(i => !i.soldAt).map(item => {
    const last = lastConfirmed(item, vals, today), days = last ? dayNumber(today) - dayNumber(last) : null;
    return { item, last, days, stale: days === null || days > STALE_AFTER_DAYS, dueThisMonth: last < monthStart };
  }).sort((a, b) => (b.days ?? Number.POSITIVE_INFINITY) - (a.days ?? Number.POSITIVE_INFINITY) || a.item.name.localeCompare(b.item.name));
}
