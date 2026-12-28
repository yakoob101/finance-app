import type { Cents } from "./money";
import { addDays, addMonths, dayNumber, daysInMonth, fromDayNumber, type ISODate } from "./dates";
import type { Budget, Category, Freq, Planned } from "./model";
import { sideOfType, type Tx } from "./transactions";

export type Period = "weekly" | "monthly";
export type Side = "expense" | "income";
const pad = (n: number) => String(n).padStart(2, "0");

/** Weeks run Monday to Sunday. Months are calendar months. */
export function periodRange(p: Period, anchor: ISODate): { start: ISODate; end: ISODate } {
  if (p === "weekly") { const n = dayNumber(anchor), s = n - ((n + 3) % 7); return { start: fromDayNumber(s), end: fromDayNumber(s + 6) }; }
  const [y, m] = anchor.split("-").map(Number);
  return { start: `${y}-${pad(m)}-01`, end: `${y}-${pad(m)}-${pad(daysInMonth(y, m))}` };
}
export const shiftPeriod = (p: Period, anchor: ISODate, dir: 1 | -1): ISODate => (p === "weekly" ? addDays(anchor, 7 * dir) : addMonths(anchor, dir));

/** Converts between periods using 52 weeks = 12 months. This is an approximation for display. */
const PER_MONTH: Record<Freq, number> = { "once-off": 1, weekly: 52 / 12, monthly: 1, annual: 1 / 12 };
export const convert = (amount: Cents, from: Freq, to: Period): Cents => Math.round((amount * PER_MONTH[from]) / PER_MONTH[to]);

// ---------- category tree ----------
export const kids = (cats: Category[], parent: string | null, kind?: Side) =>
  cats.filter(c => c.parentId === parent && (!kind || c.kind === kind)).sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
export function descendants(cats: Category[], id: string): string[] {
  const out: string[] = [], walk = (i: string) => { for (const c of cats) if (c.parentId === i) { out.push(c.id); walk(c.id); } };
  walk(id); return out;
}
export function pathOf(cats: Category[], id: string): string {
  const parts: string[] = []; let cur = cats.find(c => c.id === id), guard = 0;
  while (cur && guard++ < 50) { parts.unshift(cur.name); cur = cats.find(c => c.id === cur!.parentId); }
  return parts.join(" › ");
}
const norm = (s: string) => s.trim().toLowerCase().replace(/\s*[>›]\s*/g, " › ");
/** A transaction's category: its linked category, else a category whose full path or (unique) name matches its text. Only categories of the transaction's side (income or expense) match. */
export function resolveCategory(t: { categoryId?: string; category: string }, cats: Category[], side?: Side): string | null {
  const pool = side ? cats.filter(c => c.kind === side) : cats;
  if (t.categoryId && pool.some(c => c.id === t.categoryId)) return t.categoryId;
  const w = norm(t.category); if (!w) return null;
  const byPath = pool.filter(c => norm(pathOf(cats, c.id)) === w); if (byPath.length === 1) return byPath[0].id;
  const byName = pool.filter(c => norm(c.name) === w); return byName.length === 1 ? byName[0].id : null;
}
export const nextOrder = (cats: Category[], parent: string | null, kind?: Side) => Math.max(-1, ...kids(cats, parent, kind).map(c => c.order)) + 1;
/** Moves a category up or down among its siblings. Returns the categories whose order changed. */
export function swapOrder(cats: Category[], id: string, dir: -1 | 1): Category[] {
  const me = cats.find(c => c.id === id); if (!me) return [];
  const sib = kids(cats, me.parentId, me.parentId === null ? me.kind : undefined), i = sib.findIndex(c => c.id === id), j = i + dir;
  if (j < 0 || j >= sib.length) return [];
  const order = sib.map(c => c.id); [order[i], order[j]] = [order[j], order[i]];
  return order.map((cid, k) => ({ ...sib.find(c => c.id === cid)!, order: k })).filter(c => c.order !== cats.find(x => x.id === c.id)!.order);
}
/** Can this category be placed under `parent` (null = top level)? Not under itself or its own subcategories, and the kind must match. */
export function canNest(cats: Category[], id: string, parent: string | null): boolean {
  const me = cats.find(c => c.id === id); if (!me || parent === id) return false;
  if (parent === null) return true;
  const p = cats.find(c => c.id === parent);
  return !!p && p.kind === me.kind && !descendants(cats, id).includes(parent);
}
export const nameTaken = (cats: Category[], parent: string | null, name: string, kind: Side, exceptId?: string) =>
  kids(cats, parent, parent === null ? kind : undefined).some(c => c.id !== exceptId && c.name.trim().toLowerCase() === name.trim().toLowerCase());

/** The categories to create for a template: reuses a top-level category with the same name, and only adds missing subcategories. */
export function templateAdditions(cats: Category[], t: { name: string; kind: Side; children: string[] }, newId: () => string, now: string): Category[] {
  const out: Category[] = []; let parent = kids(cats, null, t.kind).find(c => c.name.toLowerCase() === t.name.toLowerCase());
  if (!parent) { parent = { id: newId(), name: t.name, parentId: null, kind: t.kind, order: nextOrder(cats, null, t.kind), createdAt: now }; out.push(parent); }
  let order = nextOrder(cats, parent.id);
  for (const n of t.children) if (!kids(cats, parent.id).some(c => c.name.toLowerCase() === n.toLowerCase())) out.push({ id: newId(), name: n, parentId: parent.id, kind: t.kind, order: order++, createdAt: now });
  return out;
}

// ---------- spending and income, rolled up ----------
/** Transfers, contributions, withdrawals and debt payments are neither income nor expenses. */
export const sideOf = (t: Tx): Side | null => sideOfType(t.type);
/** Each transaction is counted once, in exactly one category (or in "none" when it has no known category). */
export function actuals(txs: Tx[], cats: Category[], start: ISODate, end: ISODate) {
  const direct = new Map<string, Cents>(), none: Record<Side, Cents> = { expense: 0, income: 0 };
  for (const t of txs) {
    if (t.date < start || t.date > end) continue;
    const side = sideOf(t); if (!side) continue;
    const id = resolveCategory(t, cats, side);
    if (id) direct.set(id, (direct.get(id) ?? 0) + t.amount); else none[side] += t.amount;
  }
  return { direct, none };
}
/** A parent's total = its own transactions + all its subcategories' totals. Nothing is counted twice. */
export function rollup(cats: Category[], direct: Map<string, Cents>): Map<string, Cents> {
  const out = new Map<string, Cents>(), total = (id: string): Cents => { const hit = out.get(id); if (hit !== undefined) return hit; const v = (direct.get(id) ?? 0) + cats.filter(c => c.parentId === id).reduce((s, c) => s + total(c.id), 0); out.set(id, v); return v; };
  for (const c of cats) total(c.id); return out;
}
/** The planned amount for a period: the category's own budget if it has one; otherwise its recurring plans plus its subcategories' planned amounts; otherwise null. A once-off plan counts in full only in the period containing its date. */
export function plannedFor(id: string, cats: Category[], budgets: Budget[], plans: Planned[], period: Period, range?: { start: ISODate; end: ISODate }): Cents | null {
  const b = budgets.find(x => x.categoryId === id); if (b) return convert(b.amount, b.period, period);
  let sum = 0, any = false;
  for (const p of plans) if (p.categoryId === id) {
    if (p.frequency === "once-off") { if (!range || !p.startDate || p.startDate < range.start || p.startDate > range.end) continue; sum += p.amount; }
    else sum += convert(p.amount, p.frequency, period);
    any = true;
  }
  for (const c of kids(cats, id)) { const v = plannedFor(c.id, cats, budgets, plans, period, range); if (v !== null) { sum += v; any = true; } }
  return any ? sum : null;
}

// ---------- recurring plans ----------
/** The date of the k-th occurrence, counted from the start date (so a monthly plan on the 31st does not drift). */
export function occurrence(p: Planned, k: number): ISODate | null {
  if (!p.startDate) return null;
  if (p.frequency === "once-off") return k === 0 ? p.startDate as ISODate : null;
  return p.frequency === "weekly" ? addDays(p.startDate, 7 * k) : addMonths(p.startDate, p.frequency === "monthly" ? k : 12 * k);
}
/** Occurrences that have come due (oldest first) and have not been recorded or skipped yet. */
export function dueNow(p: Planned, today: ISODate, cap = 24): ISODate[] {
  if (!p.startDate || !p.accountId) return [];
  const out: ISODate[] = [], done = p.done ?? 0;
  if (p.frequency === "once-off") return done === 0 && p.startDate <= today ? [p.startDate as ISODate] : [];
  for (let k = done; k < done + cap; k++) { const d = occurrence(p, k)!; if (d > today) break; out.push(d); }
  return out;
}
