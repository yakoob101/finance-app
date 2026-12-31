import { parseRand, toPlain } from "./money";
import { isValidDate } from "./dates";
import { isLiquidItem, type Category, type Item } from "./model";
import { pathOf, resolveCategory } from "./budget";
import { TX_TYPES, INCOME_LIKE, validateTx, flow, fromFlow, sideOfType, type Tx, type TxDraft, type TxType } from "./transactions";

export function parseCsv(text: string): string[][] {
  const t = text.replace(/^\uFEFF/, ""), first = t.split(/\r?\n/, 1)[0] ?? "";
  const delim = (first.match(/;/g)?.length ?? 0) > (first.match(/,/g)?.length ?? 0) ? ";" : ",";
  const rows: string[][] = []; let row: string[] = [], cell = "", q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true;
    else if (c === delim) { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && t[i + 1] === "\n") i++; row.push(cell); rows.push(row); row = []; cell = ""; }
    else cell += c;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(x => x.trim() !== ""));
}
export const toCsv = (rows: string[][]) => rows.map(r => r.map(c => /[",\r\n;]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c).join(",")).join("\r\n");
/** Stops spreadsheets running text like =SUM(...) as a formula. */
const safe = (s: string) => /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
/** Reverses safe() when a file we exported is read back. */
const unsafed = (s: string) => s.replace(/^'(?=[=+\-@\t\r])/, "");

export function exportRows(txs: Tx[], items: Item[]): string[][] {
  const name = (id?: string) => items.find(i => i.id === id)?.name ?? "", kind = (id?: string) => items.find(i => i.id === id)?.type ?? "";
  // from_type and to_type let a new profile be rebuilt with the right kind of account
  return [["date", "type", "from_account", "to_account", "category", "amount", "description", "notes", "from_type", "to_type"],
    ...[...txs].sort((a, b) => a.date.localeCompare(b.date)).map(t => { const f = flow(t); return [t.date, t.type, safe(name(f.from)), safe(name(f.to)), safe(t.category), toPlain(t.amount), safe(t.description), safe(t.notes ?? ""), kind(f.from), kind(f.to)]; })];
}

export type CsvDateOrder = "day-first" | "month-first";
/** Accepts ISO dates and compact dates, plus slash/hyphen dates interpreted in the selected order. */
export function normalizeDate(s: string, order: CsvDateOrder = "day-first"): string | null {
  const t = s.trim(); let y = "", mo = "", d = "", m: RegExpExecArray | null;
  if ((m = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/.exec(t))) [, y, mo, d] = m;
  else if ((m = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/.exec(t))) {
    const [, first, second, year] = m;
    [y, mo, d] = [year, order === "day-first" ? second : first, order === "day-first" ? first : second];
  }
  else if ((m = /^(\d{4})(\d{2})(\d{2})$/.exec(t))) [, y, mo, d] = m;
  else return null;
  const iso = `${y}-${mo.padStart(2, "0")}-${d.padStart(2, "0")}`;
  return isValidDate(iso) ? iso : null;
}
/** Counts slash/hyphen dates whose month and day could be reversed without looking invalid. */
export function ambiguousDateCount(rows: string[][], dateColumn: number): number {
  if (dateColumn < 0) return 0;
  return rows.slice(1).filter(row => {
    const match = /^(\d{1,2})[-/](\d{1,2})[-/]\d{4}$/.exec((row[dateColumn] ?? "").trim());
    return !!match && Number(match[1]) >= 1 && Number(match[1]) <= 12 && Number(match[2]) >= 1 && Number(match[2]) <= 12 && match[1] !== match[2];
  }).length;
}

export interface ColMap { date: number; amount: number; description: number; type: number; account: number; counter: number; category: number; notes: number }
export function guessMap(h: string[]): ColMap {
  const f = (re: RegExp) => h.findIndex(x => re.test(x.trim()));
  return { date: f(/date/i), amount: f(/amount|value/i), description: f(/desc|narrat|detail|reference/i), type: f(/^type$/i), account: f(/^(from_?)?account$|^from$/i), counter: f(/to.?account|^to$|counter/i), category: f(/categor/i), notes: f(/note/i) };
}
const catFields = (text: string, cats: Category[], clean = (s: string) => s, side?: "income" | "expense") => { const name = clean(text), id = resolveCategory({ category: name }, cats, side); return id ? { category: pathOf(cats, id), categoryId: id } : { category: name }; };
const dupKey = (t: TxDraft) => [t.date, t.type, t.accountId, t.counterAccountId ?? "", t.amount, t.description.trim().toLowerCase()].join("|");

/** Without a type column, a negative amount is an expense and a positive one is income. Rows already saved are skipped as duplicates. */
export function buildImport(rows: string[][], map: ColMap, items: Item[], existing: Tx[], defaultAccountId: string, cats: Category[] = [], dateOrder: CsvDateOrder = "day-first") {
  const byName = new Map(items.map(i => [i.name.trim().toLowerCase(), i]));
  const seen = new Map<string, number>(); for (const t of existing) seen.set(dupKey(t), (seen.get(dupKey(t)) ?? 0) + 1);
  const ok: TxDraft[] = [], errors: { row: number; msg: string }[] = []; let duplicates = 0;
  rows.slice(1).forEach((r, idx) => {
    const n = idx + 2, cell = (c: number) => (c >= 0 ? (r[c] ?? "").trim() : ""), fail = (msg: string) => { errors.push({ row: n, msg }); };
    const date = normalizeDate(cell(map.date), dateOrder); if (!date) return fail("Date not recognised (use YYYY-MM-DD or a date matching the selected date order).");
    let amt: number; try { amt = parseRand(cell(map.amount)); } catch { return fail("Amount not recognised."); }
    if (amt === 0) return fail("Amount is 0.");
    let type: TxType = amt < 0 ? "expense" : "income";
    if (map.type >= 0) { const t = cell(map.type).toLowerCase().replace(/[\s_]+/g, "-") as TxType; if (!TX_TYPES.includes(t)) return fail(`Unknown type "${cell(map.type)}".`); type = t; }
    const look = (c: number, fallback?: string) => {
      const v = unsafed(cell(c));
      const it = v ? byName.get(v.toLowerCase()) : items.find(i => i.id === fallback);
      if (v && !it) return { err: `Unknown account "${v}".` };
      if (!it) return { id: fallback };
      return isLiquidItem(it) ? { id: it.id } : { err: `Account "${it.name}" is not marked liquid.` };
    };
    const a = look(map.account, defaultAccountId); if (a.err) return fail(a.err);
    const c = look(map.counter); if (c.err) return fail(c.err);
    let from = a.id, to = c.id;
    if (!to && (INCOME_LIKE.includes(type) || type === "contribution")) { to = from; from = undefined; }   // one account column: it is the account that receives the money
    const draft: TxDraft = { date, type, ...fromFlow(type, from, to), ...catFields(cell(map.category), cats, unsafed, sideOfType(type) ?? undefined), amount: Math.abs(amt), description: unsafed(cell(map.description)), notes: unsafed(cell(map.notes)) || undefined };
    const err = validateTx(draft, items); if (err) return fail(err);
    const k = dupKey(draft), left = seen.get(k) ?? 0;
    if (left > 0) { seen.set(k, left - 1); duplicates++; return; }
    ok.push(draft);
  });
  return { ok, errors, duplicates };
}
