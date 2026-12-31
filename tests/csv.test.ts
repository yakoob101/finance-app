import { describe, it, expect } from "vitest";
import { parseCsv, toCsv, exportRows, buildImport, guessMap, normalizeDate, ambiguousDateCount } from "../src/core/csv";
import type { Item } from "../src/core/model";
import type { Tx } from "../src/core/transactions";
const item = (id: string, name: string, kind: "asset" | "liability" = "asset"): Item => ({ id, kind, type: "x", name, isAccount: true, liquid: true, createdAt: "" });
const items = [item("b", "Cheque"), item("s", "Savings"), item("l", "Card", "liability")];

describe("csv parsing", () => {
  it("handles quotes, commas, newlines, BOM and CRLF", () => {
    expect(parseCsv('\uFEFFa,b\r\n"x, y","say ""hi"""\r\n"line1\nline2",z')).toEqual([["a", "b"], ["x, y", 'say "hi"'], ["line1\nline2", "z"]]);
  });
  it("detects semicolon files", () => expect(parseCsv("a;b\n1;2")).toEqual([["a", "b"], ["1", "2"]]));
  it("round-trips through toCsv", () => { const r = [["a", 'b,"c"'], ["1", "line\nbreak"]]; expect(parseCsv(toCsv(r))).toEqual(r); });
  it("reads South African dates day-first", () => {
    expect(normalizeDate("03/04/2026")).toBe("2026-04-03"); expect(normalizeDate("2026/4/3")).toBe("2026-04-03");
    expect(normalizeDate("31/02/2026")).toBeNull(); expect(normalizeDate("hello")).toBeNull();
    expect(normalizeDate("03/04/2026", "month-first")).toBe("2026-03-04");
  });
  it("identifies dates that are valid in either day-first or month-first order", () => {
    expect(ambiguousDateCount(parseCsv("date\n03/04/2026\n13/04/2026\n2026-04-03"), 0)).toBe(1);
    expect(ambiguousDateCount(parseCsv("date\n03/04/2026"), -1)).toBe(0);
  });
});
describe("export", () => {
  it("writes amounts as plain decimals and neutralises formula text", () => {
    const t: Tx = { id: "1", date: "2026-05-01", type: "expense", accountId: "b", category: "", amount: 123456, description: "=HYPERLINK(1)", createdAt: "" };
    expect(exportRows([t], items)[1]).toEqual(["2026-05-01", "expense", "Cheque", "", "", "1234.56", "'=HYPERLINK(1)", "", "x", ""]);   // the last two are account types
  });
});
describe("import", () => {
  const rows = parseCsv("Date,Amount,Description\n03/04/2026,-250.50,Groceries\n04/04/2026,\"15 000,00\",Salary\nbad,1,x\n05/04/2026,abc,y\n06/04/2026,-10,Coffee");
  it("maps columns, uses signs for type, and reports bad rows", () => {
    const r = buildImport(rows, guessMap(rows[0]), items, [], "b");
    expect(r.ok.map(x => [x.date, x.type, x.amount])).toEqual([["2026-04-03", "expense", 25050], ["2026-04-04", "income", 1500000], ["2026-04-06", "expense", 1000]]);
    expect(r.errors.map(e => e.row)).toEqual([4, 5]);
  });
  it("skips rows that are already saved, so re-importing is safe", () => {
    const first = buildImport(rows, guessMap(rows[0]), items, [], "b");
    const saved: Tx[] = first.ok.map((d, i) => ({ ...d, id: String(i), createdAt: "" }));
    const again = buildImport(rows, guessMap(rows[0]), items, saved, "b");
    expect(again.ok).toHaveLength(0); expect(again.duplicates).toBe(3);
  });
  it("keeps genuine repeats inside one file", () => {
    const two = parseCsv("date,amount,description\n2026-05-01,-20,Coffee\n2026-05-01,-20,Coffee");
    expect(buildImport(two, guessMap(two[0]), items, [], "b").ok).toHaveLength(2);
  });
  it("rejects unknown accounts and supports type + account columns", () => {
    const r = parseCsv("date,type,account,to_account,amount,description\n2026-05-01,transfer,Cheque,Savings,100,Move\n2026-05-01,expense,Nowhere,,5,x");
    const out = buildImport(r, guessMap(r[0]), items, [], "b");
    expect(out.ok).toHaveLength(1); expect(out.ok[0].counterAccountId).toBe("s"); expect(out.errors[0].msg).toContain("Nowhere");
  });
  it("rejects a transaction assigned to a non-liquid item", () => {
    const house: Item = { id: "h", kind: "asset", type: "property", name: "House", isAccount: false, liquid: false, createdAt: "" };
    const r = parseCsv("date,account,amount,description\n2026-05-01,House,-100,Repairs");
    const out = buildImport(r, guessMap(r[0]), [...items, house], [], "b");
    expect(out.ok).toHaveLength(0);
    expect(out.errors[0].msg).toContain("not marked liquid");
  });
});

describe("from / to in csv files", () => {
  it("exports income with the receiving account under to_account", () => {
    const t: Tx = { id: "1", date: "2026-05-01", type: "income", accountId: "b", category: "", amount: 1000, description: "Pay", createdAt: "" };
    expect(exportRows([t], items)[0].slice(2, 4)).toEqual(["from_account", "to_account"]);
    expect(exportRows([t], items)[1].slice(2, 4)).toEqual(["", "Cheque"]);
  });
  it("reads a single account column as the account that receives income and pays expenses", () => {
    const r = parseCsv("date,account,amount,description\n2026-05-01,Savings,100,Interest\n2026-05-02,Savings,-30,Fee");
    const out = buildImport(r, guessMap(r[0]), items, [], "b");
    expect(out.ok.map(x => [x.type, x.accountId])).toEqual([["income", "s"], ["expense", "s"]]);
  });
  it("round-trips formula-like descriptions, notes and categories without keeping the protective apostrophe", () => {
    const t: Tx = { id: "1", date: "2026-05-01", type: "expense", accountId: "b", category: "- fees", amount: 100, description: "- lunch", notes: "=1+1", createdAt: "" };
    const rows = parseCsv(toCsv(exportRows([t], items))), out = buildImport(rows, guessMap(rows[0]), items, [], "b");
    expect(out.errors).toEqual([]); expect(out.ok[0]).toMatchObject({ description: "- lunch", notes: "=1+1", category: "- fees" });
  });
  it("round-trips a contribution through export and import", () => {
    const t: Tx = { id: "1", date: "2026-05-01", type: "contribution", accountId: "s", counterAccountId: "b", category: "", amount: 5000, description: "Top up", createdAt: "" };
    const rows = parseCsv(toCsv(exportRows([t], items))), out = buildImport(rows, guessMap(rows[0]), items, [], "b");
    expect(out.errors).toEqual([]); expect(out.ok[0]).toMatchObject({ type: "contribution", accountId: "s", counterAccountId: "b" });
  });
});
