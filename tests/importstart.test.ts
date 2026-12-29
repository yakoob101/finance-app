import { describe, it, expect } from "vitest";
import { guessAccountType, readStartFile, categoriesFromPaths, typeInfo, sideKind } from "../src/core/importstart";
import { exportRows, parseCsv, toCsv } from "../src/core/csv";
import { previewStart, runStart } from "../src/startImport";
import { listProfiles } from "../src/core/profiles";
import { loadAll } from "../src/data";
import { netWorthTx, type Tx } from "../src/core/transactions";
import { TEMPLATES } from "../src/core/templates";
import type { Item, Valuation } from "../src/core/model";

describe("guessing an account's type from its name", () => {
  it("recognises common South African account names", () => {
    const cases: [string, string][] = [["FNB Cheque", "cheque"], ["Capitec Savings", "savings"], ["My TFSA", "tfsa"], ["Tax-free savings", "tfsa"], ["Allan Gray RA", "ra"], ["Retirement annuity", "ra"], ["Provident fund", "pension"], ["Discovery Credit Card", "credit-card"], ["Woolworths store card", "store-account"],
      ["Home loan", "home-loan"], ["Standard Bank bond", "home-loan"], ["Vehicle finance", "vehicle-finance"], ["Student loan", "student-loan"], ["Overdraft", "overdraft"], ["Personal loan", "personal-loan"], ["Easy Equities shares", "shares"], ["Satrix unit trust", "unit-trust"], ["Cash", "cash"], ["Debit card", "cheque"], ["Something else", "cheque"]];
    for (const [name, type] of cases) expect(guessAccountType(name), name).toBe(type);
  });
  it("only ever answers with a known template type", () => { const known = new Set(TEMPLATES.map(t => t.type)); for (const n of ["x", "Credit", "Bond", "RA", "tfsa", "Savings"]) expect(known.has(guessAccountType(n))).toBe(true); });
  it("knows which types are debts", () => { expect(typeInfo("credit-card").kind).toBe("liability"); expect(typeInfo("tfsa")).toEqual({ kind: "asset", isAccount: true }); expect(typeInfo("custom").kind).toBe("asset"); });
});
describe("reading a transactions file", () => {
  const item = (id: string, name: string, type: string): Item => ({ id, kind: typeInfo(type).kind, type, name, isAccount: true, createdAt: "" });
  const items = [item("a", "FNB cheque", "cheque"), item("b", "My TFSA", "tfsa"), item("c", "Card", "credit-card")];
  const tx = (id: string, o: Partial<Tx>): Tx => ({ id, date: "2026-05-01", type: "expense", accountId: "a", category: "", amount: 100, description: "", createdAt: "1", ...o });
  const csv = toCsv(exportRows([tx("1", {}), tx("2", { type: "contribution", accountId: "b", counterAccountId: "a" }), tx("3", { type: "debt-payment", counterAccountId: "c" })], items));
  it("finds each account once, with the type the export recorded", () => {
    const r = readStartFile(parseCsv(csv)); expect(r.problem).toBeNull(); expect(r.accounts).toEqual([{ name: "FNB cheque", type: "cheque" }, { name: "My TFSA", type: "tfsa" }, { name: "Card", type: "credit-card" }]);
  });
  it("guesses from the names when the file has no type columns", () => {
    const r = readStartFile(parseCsv("date,type,from_account,to_account,amount\n2026-05-01,transfer,FNB cheque,My TFSA,50\n2026-05-02,expense,Discovery Credit Card,,20\n2026-05-03,expense,fnb CHEQUE,,5"));
    expect(r.accounts).toEqual([{ name: "FNB cheque", type: "cheque" }, { name: "My TFSA", type: "tfsa" }, { name: "Discovery Credit Card", type: "credit-card" }]);       // the same account in different capitals counts once
  });
  it("replaces a type it does not recognise instead of trusting it", () => { expect(readStartFile(parseCsv("date,type,from_account,amount,from_type\n2026-05-01,expense,Bank,5,<script>")).accounts[0].type).toBe("cheque"); });
  it("is fine with a file that has no account columns (such as a bank statement)", () => { const r = readStartFile(parseCsv("Date,Amount,Description\n2026-05-01,-5,Coffee")); expect(r.problem).toBeNull(); expect(r.accounts).toEqual([]); });
  it("explains the problem when it cannot find the key columns or any rows", () => {
    expect(readStartFile(parseCsv("foo,bar\n1,2")).problem).toContain("Date column"); expect(readStartFile(parseCsv("date,amount")).problem).toContain("no data rows");
  });
  it("undoes the spreadsheet-safety apostrophe on names", () => { expect(readStartFile(parseCsv("date,from_account,amount\n2026-05-01,'=Odd,5")).accounts[0].name).toBe("=Odd"); });
});
describe("building categories", () => {
  let n = 0; const id = () => "c" + n++;
  it("makes a tree from paths, once per name", () => {
    const c = categoriesFromPaths([{ path: "Groceries › Eggs", kind: "expense" }, { path: "Groceries › Meat", kind: "expense" }, { path: "groceries", kind: "expense" }, { path: "Salary", kind: "income" }], id, "t");
    expect(c.map(x => [x.name, x.parentId ? "child" : "top", x.kind])).toEqual([["Groceries", "top", "expense"], ["Eggs", "child", "expense"], ["Meat", "child", "expense"], ["Salary", "top", "income"]]); expect(c[2].order).toBe(1);
  });
  it("ignores empty or absurdly deep paths", () => expect(categoriesFromPaths([{ path: "", kind: "expense" }, { path: "a › b › c › d › e", kind: "expense" }, { path: " › ", kind: "expense" }], id, "t")).toEqual([]));
  it("sorts transaction types into income and expense sides", () => { expect(sideKind("income")).toBe("income"); expect(sideKind("interest")).toBe("income"); expect(sideKind("expense")).toBe("expense"); expect(sideKind("transfer")).toBe("expense"); });
});
describe("creating a profile from a file", () => {
  const items: Item[] = [{ id: "a", kind: "asset", type: "cheque", name: "FNB cheque", isAccount: true, createdAt: "" }, { id: "b", kind: "asset", type: "tfsa", name: "My TFSA", isAccount: true, createdAt: "" }, { id: "c", kind: "liability", type: "credit-card", name: "Card", isAccount: false, createdAt: "" }];
  const t = (id: string, o: Partial<Tx>): Tx => ({ id, date: "2026-05-10", type: "expense", accountId: "a", category: "", amount: 0, description: "", createdAt: "1", ...o });
  const original: Tx[] = [t("1", { type: "income", amount: 20_000_00, category: "Salary", description: "Pay" }), t("2", { amount: 850_00, category: "Groceries › Meat", date: "2026-05-12" }), t("3", { type: "contribution", accountId: "b", counterAccountId: "a", amount: 3_000_00, date: "2026-05-15" }),
    t("4", { accountId: "c", amount: 400_00, category: "Eating out", date: "2026-05-16" }), t("5", { type: "debt-payment", counterAccountId: "c", amount: 400_00, date: "2026-05-20" })];
  const file = parseCsv(toCsv(exportRows(original, items))), read = readStartFile(file), openings = { "FNB cheque": 5_000_00, "My TFSA": 10_000_00, Card: 0 } as Record<string, number>;
  const plan = (name: string) => ({ profileName: name, accounts: read.accounts.map(a => ({ ...a, opening: openings[a.name] })) });
  it("previews what will happen without saving anything", async () => {
    const before = (await listProfiles()).length, pv = previewStart(file, read.map, plan("X")); expect(pv).toMatchObject({ ok: 5, categories: 4, earliest: "2026-05-10" }); expect(pv.errors).toEqual([]); expect((await listProfiles()).length).toBe(before);
  });
  it("rebuilds accounts, categories, transactions and balances", async () => {
    const r = await runStart(file, read.map, plan("Restored"), "2026-11-01"); expect(r).toMatchObject({ imported: 5, skipped: 0, categories: 4 });
    const d = await loadAll(r.profileId); expect(d.items.map(i => [i.name, i.type, i.kind]).sort()).toEqual([["Card", "credit-card", "liability"], ["FNB cheque", "cheque", "asset"], ["My TFSA", "tfsa", "asset"]]);
    expect(d.txs).toHaveLength(5); expect(d.settings).toMatchObject({ name: "Restored", tutorialDone: true });
    expect(d.cats.map(c => c.name).sort()).toEqual(["Eating out", "Groceries", "Meat", "Salary"]); expect(d.txs.find(x => x.description === "Pay")!.categoryId).toBe(d.cats.find(c => c.name === "Salary")!.id);
    // same balances as the original, once the opening balances are the same
    const vals: Valuation[] = items.map(i => ({ id: i.id, itemId: i.id, date: "2026-05-09", value: openings[i.name], createdAt: "0" }));
    const want = netWorthTx(items, vals, original, "2026-11-01"), got = netWorthTx(d.items, d.vals, d.txs, "2026-11-01"); expect(got).toEqual(want);
  });
  it("opens the new profile and leaves it ready to use", async () => {
    const r = await runStart(file, read.map, plan("Second"), "2026-11-01"); const { getActiveProfileId } = await import("../src/core/profiles"); expect(await getActiveProfileId()).toBe(r.profileId);
    const { listSnapshots } = await import("../src/core/backup");
    expect((await listSnapshots()).some(s => s.reason === "Before CSV import")).toBe(true);
  });
  it("refuses a profile name that already exists, and creates nothing", async () => {
    await expect(runStart(file, read.map, plan("restored"), "2026-11-01")).rejects.toThrow(/already exists/); expect((await listProfiles()).filter(p => p.name.toLowerCase() === "restored")).toHaveLength(1);
  });
  it("imports a file with no account column into one account you name", async () => {
    const rows = parseCsv("Date,Amount,Description\n03/04/2026,-250.50,Groceries\n04/04/2026,15000,Salary\nbad,1,x");
    const r = readStartFile(rows), p2 = { profileName: "Statement", accounts: [{ name: "My account", type: "cheque", opening: 1_000_00 }] };
    expect(previewStart(rows, r.map, p2)).toMatchObject({ ok: 2 }); const done = await runStart(rows, r.map, p2, "2026-11-01"); expect(done).toMatchObject({ imported: 2, skipped: 1 });
    const d = await loadAll(done.profileId); expect(netWorthTx(d.items, d.vals, d.txs, "2026-11-01").net).toBe(1_000_00 - 250_50 + 15_000_00);
  });
});
