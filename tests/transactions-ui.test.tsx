// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { Transactions } from "../src/ui/Transactions";
import { createProfile } from "../src/core/profiles";
import { loadAll, type Data } from "../src/data";
import { listSnapshots } from "../src/core/backup";
import type { Item } from "../src/core/model";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const setField = (el: HTMLInputElement | HTMLSelectElement, v: string) => {
  const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, v);
  el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
};
describe("transactions screen", () => {
  it("records an expense and a transfer; the transfer is not counted as an expense", async () => {
    const p = await createProfile("T");
    const items: Item[] = [
      { id: "b", kind: "asset", type: "cheque", name: "Cheque", isAccount: true, createdAt: "" },
      { id: "s", kind: "asset", type: "savings", name: "Savings", isAccount: true, createdAt: "" },
      { id: "car", kind: "asset", type: "vehicle", name: "Car", isAccount: false, createdAt: "" },
      { id: "cc", kind: "liability", type: "credit-card", name: "Credit card", isAccount: false, createdAt: "" },
    ];
    const box = document.createElement("div"); document.body.append(box); const root = createRoot(box);
    await act(async () => { const Wrap = () => { const [d, setD] = useState<Data>({ items, vals: [], planned: [], txs: [], cats: [], budgets: [], rules: [] });
        return <Transactions pid={p.id} data={d} reload={async () => setD({ ...d, txs: (await loadAll(p.id)).txs })} />; };
      root.render(<Wrap />); });
    const ctl = (label: string, tag = "input") => [...box.querySelectorAll("label")].find(l => l.textContent?.startsWith(label))!.querySelector(tag) as HTMLInputElement & HTMLSelectElement;
    const click = async (text: string) => { await act(async () => { [...box.querySelectorAll("button")].find(b => b.textContent === text)!.click(); }); await act(async () => { await new Promise(r => setTimeout(r, 50)); }); };
    const sum = (k: string) => box.querySelector(`[data-sum="${k}"]`)!.textContent!.replace(/\s/g, "");

    expect(ctl("Account from", "select").value).toBe("");
    expect([...ctl("Account from", "select").options].map(o => o.text)).toEqual(["Choose a liquid account", "Cheque", "Savings", "Credit card"]);
    await act(async () => { setField(ctl("Account from", "select"), "Cheque"); setField(ctl("Amount"), "250"); setField(ctl("Description"), "Groceries"); });
    await click("Save transaction");
    expect(box.querySelector(".err")?.textContent ?? "").toBe("");
    await vi.waitFor(() => expect(box.textContent).toContain("Description"));
    await act(async () => { [...box.querySelectorAll("button")].find(b => b.textContent === "Description")!.click(); });
    expect(box.textContent).toContain("Groceries");
    expect(box.textContent).toContain("Balance after");
    expect(box.textContent?.replace(/\s/g, "")).toContain("Cheque:-R250,00");
    expect(sum("Expenses")).toContain("250,00");

    await act(async () => { setField(ctl("Type", "select"), "transfer"); });
    expect(ctl("Account from", "select").value).toBe("");
    await act(async () => { setField(ctl("Account from", "select"), "Cheque"); setField(ctl("Account to", "select"), "Savings"); setField(ctl("Amount"), "100"); setField(ctl("Description"), "Save up"); });
    await click("Save transaction");
    expect(box.querySelector(".err")?.textContent ?? "").toBe("");
    await vi.waitFor(() => expect(box.textContent).toContain("Cheque → Savings"));
    const transferRow = [...box.querySelectorAll("table.tx tbody tr")].find(row => row.textContent?.includes("Cheque → Savings"));
    expect(transferRow?.querySelectorAll("td")[5]?.textContent).toBe("Cheque: -R 350,00");
    expect(sum("Expenses")).toContain("250,00"); expect(sum("Moved between accounts")).toContain("100,00");
    root.unmount();
  });
  it("links a transaction to a category, and flags text that is not a category yet", async () => {
    const p = await createProfile("C");
    const items: Item[] = [{ id: "b", kind: "asset", type: "cheque", name: "Cheque", isAccount: true, createdAt: "" }];
    const cats = [{ id: "g", name: "Groceries", parentId: null, kind: "expense" as const, order: 0, createdAt: "" }, { id: "e", name: "Eggs", parentId: "g", kind: "expense" as const, order: 0, createdAt: "" }];
    const box = document.createElement("div"); document.body.append(box); const root = createRoot(box);
    await act(async () => { const Wrap = () => { const [d, setD] = useState<Data>({ items, vals: [], planned: [], txs: [], cats, budgets: [], rules: [] });
      return <Transactions pid={p.id} data={d} reload={async () => setD({ ...d, txs: (await loadAll(p.id)).txs })} />; }; root.render(<Wrap />); });
    const ctl = (label: string, tag = "input") => [...box.querySelectorAll("label")].find(l => l.textContent?.startsWith(label))!.querySelector(tag) as HTMLInputElement & HTMLSelectElement;
    await act(async () => { setField(ctl("Account from", "select"), "Cheque"); setField(ctl("Amount"), "40"); setField(ctl("Category"), "Groceries > Eggs"); });
    expect(box.textContent).not.toContain("Not one of your categories");
    await act(async () => { setField(ctl("Category"), "Snacks"); }); expect(box.textContent).toContain("Not one of your categories");
    await act(async () => { setField(ctl("Category"), "groceries › eggs"); });
    await act(async () => { [...box.querySelectorAll("button")].find(b => b.textContent === "Save transaction")!.click(); await new Promise(r => setTimeout(r, 60)); });
    const saved = (await loadAll(p.id)).txs[0]; expect(saved.categoryId).toBe("e"); expect(saved.category).toBe("Groceries › Eggs");
    root.unmount();
  });
  it("shows an asset value update in the transaction activity", async () => {
    const p = await createProfile("U");
    const items: Item[] = [
      { id: "bank", kind: "asset", type: "cheque", name: "Bank", isAccount: true, createdAt: "" },
      { id: "car", kind: "asset", type: "vehicle", name: "Car", isAccount: false, createdAt: "" },
    ];
    const box = document.createElement("div"); document.body.append(box); const root = createRoot(box);
    await act(async () => { root.render(<Transactions pid={p.id} data={{ items, vals: [
      { id: "bank-initial", itemId: "bank", date: "2026-05-01", value: 50_000_00, createdAt: "2026-05-01T09:00:00.000Z" },
      { id: "bank-update", itemId: "bank", date: "2026-05-10", value: 55_000_00, update: true, createdAt: "2026-05-10T09:00:00.000Z" },
      { id: "initial", itemId: "car", date: "2026-05-01", value: 100_000_00, createdAt: "2026-05-01T10:00:00.000Z" },
      { id: "v", itemId: "car", date: "2026-05-10", value: 125_000_00, update: true, createdAt: "2026-05-10T10:00:00.000Z" },
    ], planned: [], txs: [], cats: [], budgets: [], rules: [] }} reload={() => {}} />); });
    expect(box.textContent).toContain("update");
    await act(async () => { [...box.querySelectorAll("table.tx tbody tr")].find(row => row.textContent?.includes("Car"))?.querySelector("button")?.click(); });
    expect(box.textContent).toContain("New value for Car");
    await act(async () => { [...box.querySelectorAll("table.tx tbody tr")].find(row => row.textContent?.includes("Bank"))?.querySelector("button")?.click(); });
    expect(box.textContent).toContain("New value for Bank");
    expect(box.querySelectorAll(".badge.b-update")).toHaveLength(2);
    expect(box.querySelector(".amt.update")?.textContent?.replace(/\s/g, "")).toContain("125000,00");
    root.unmount();
  });
  it("does not show initial cash or savings balances as updates", async () => {
    const p = await createProfile("A");
    const items: Item[] = [
      { id: "cash", kind: "asset", type: "cash", name: "Cash on hand", isAccount: true, createdAt: "" },
      { id: "savings", kind: "asset", type: "savings", name: "Savings account", isAccount: true, createdAt: "" },
    ];
    const box = document.createElement("div"); document.body.append(box); const root = createRoot(box);
    await act(async () => { root.render(<Transactions pid={p.id} data={{ items, vals: [
      { id: "savings-update", itemId: "savings", date: "2026-05-10", value: 11_000_00, update: true, createdAt: "2026-05-10T10:00:00.000Z" },
      { id: "cash-initial", itemId: "cash", date: "2026-05-01", value: 1_000_00, createdAt: "2026-05-01T10:00:00.000Z" },
      { id: "savings-initial", itemId: "savings", date: "2026-05-01", value: 10_000_00, createdAt: "2026-05-01T10:00:00.000Z" },
    ], planned: [], txs: [], cats: [], budgets: [], rules: [] }} reload={() => {}} />); });
    await act(async () => { [...box.querySelectorAll("table.tx tbody tr")].find(row => row.textContent?.includes("Savings account"))?.querySelector("button")?.click(); });
    expect(box.textContent).toContain("New value for Savings account");
    expect(box.textContent).not.toContain("New value for Cash on hand");
    expect(box.querySelectorAll(".badge.b-update")).toHaveLength(1);
    root.unmount();
  });
  it("reverts an account balance when deleting a transaction", async () => {
    const p = await createProfile("R");
    const items: Item[] = [{ id: "bank", kind: "asset", type: "cheque", name: "Bank", isAccount: true, createdAt: "" }];
    const box = document.createElement("div"); document.body.append(box); const root = createRoot(box);
    await act(async () => { const Wrap = () => { const [d, setD] = useState<Data>({ items, vals: [], planned: [], txs: [], cats: [], budgets: [], rules: [] });
      return <Transactions pid={p.id} data={d} reload={async () => setD({ ...d, txs: (await loadAll(p.id)).txs })} />; }; root.render(<Wrap />); });
    const ctl = (label: string, tag = "input") => [...box.querySelectorAll("label")].find(l => l.textContent?.startsWith(label))!.querySelector(tag) as HTMLInputElement & HTMLSelectElement;
    await act(async () => { setField(ctl("Account from", "select"), "Bank"); setField(ctl("Amount"), "75"); setField(ctl("Description"), "Reversible expense"); });
    await act(async () => { [...box.querySelectorAll("button")].find(b => b.textContent === "Save transaction")!.click(); await new Promise(r => setTimeout(r, 60)); });
    await act(async () => { ([...box.querySelectorAll("table.tx button")].find(b => b.textContent === "Description") as HTMLButtonElement).click(); });
    expect(box.textContent).toContain("Reversible expense");
    expect(box.textContent).toContain("−R 75,00");
    await act(async () => { [...box.querySelectorAll("button")].find(b => b.textContent === "Revert")!.click(); await new Promise(r => setTimeout(r, 60)); });
    expect(box.textContent).not.toContain("Reversible expense");
    expect(box.textContent!.replace(/\s/g, "")).toContain("BankNeverR0,00R0,00R0,00");
    expect(box.textContent).toContain("Transaction reverted and affected account balance(s) recorded.");
    expect((await loadAll(p.id)).vals).toHaveLength(1);
    await act(async () => { [...box.querySelectorAll("button")].find(b => b.textContent === "Undo")!.click(); await new Promise(r => setTimeout(r, 60)); });
    expect(box.textContent).toContain("Reversible expense");
    expect(box.textContent).toContain("Transaction restored.");
    expect((await loadAll(p.id)).vals).toHaveLength(0);
    root.unmount();
  });
  it("keeps history, totals and CSV export visible when no account is marked liquid", async () => {
    const p = await createProfile("NoLiquid");
    const items: Item[] = [{ id: "car", kind: "asset", type: "vehicle", name: "Car", isAccount: false, liquid: false, createdAt: "" }];
    const txs = [{ id: "t1", date: "2026-05-01", type: "expense" as const, accountId: "car", category: "", amount: 100_00, description: "Old expense", createdAt: "1" }];
    const box = document.createElement("div"); document.body.append(box); const root = createRoot(box);
    await act(async () => { root.render(<Transactions pid={p.id} data={{ items, vals: [], planned: [], txs, cats: [], budgets: [], rules: [] }} reload={() => {}} />); });
    expect(box.textContent).toContain("before recording transactions");
    expect(box.querySelectorAll("table.tx tbody tr")).toHaveLength(1);
    expect([...box.querySelectorAll("button")].some(b => b.textContent === "Export CSV")).toBe(true);
    expect([...box.querySelectorAll("button")].some(b => b.textContent === "Save transaction")).toBe(false);
    await act(async () => { ([...box.querySelectorAll("table.tx button")].find(b => b.textContent === "Description") as HTMLButtonElement).click(); });
    expect(box.textContent).toContain("Old expense");
    expect(box.querySelector('[data-sum="Expenses"]')!.textContent).toContain("100,00");
    root.unmount();
  });
  it("shows the latest 200 rows at first and lets you show more", async () => {
    const p = await createProfile("Many");
    const items: Item[] = [{ id: "bank", kind: "asset", type: "cheque", name: "Bank", isAccount: true, createdAt: "" }];
    const txs = Array.from({ length: 205 }, (_, i) => ({ id: `t${i}`, date: "2026-05-01", type: "expense" as const, accountId: "bank", category: "", amount: 100 + i, description: `Row ${i}`, createdAt: "1" }));
    const box = document.createElement("div"); document.body.append(box); const root = createRoot(box);
    await act(async () => { root.render(<Transactions pid={p.id} data={{ items, vals: [], planned: [], txs, cats: [], budgets: [], rules: [] }} reload={() => {}} />); });
    expect(box.querySelectorAll("table.tx tbody tr")).toHaveLength(200);
    expect(box.textContent).toContain("Showing the latest 200 of 205.");
    await act(async () => { [...box.querySelectorAll("button")].find(b => b.textContent === "Show more")!.click(); });
    expect(box.querySelectorAll("table.tx tbody tr")).toHaveLength(205);
    expect(box.textContent).not.toContain("Show more");
    root.unmount();
  });
  it("keeps an automatic snapshot before importing a CSV file", async () => {
    const p = await createProfile("ImpSnap");
    const items: Item[] = [{ id: "bank", kind: "asset", type: "cheque", name: "Bank", isAccount: true, createdAt: "" }];
    const box = document.createElement("div"); document.body.append(box); const root = createRoot(box);
    await act(async () => { root.render(<Transactions pid={p.id} data={{ items, vals: [], planned: [], txs: [], cats: [], budgets: [], rules: [] }} reload={() => {}} />); });
    const input = [...box.querySelectorAll("label")].find(l => l.textContent?.startsWith("Import CSV"))!.querySelector("input") as HTMLInputElement;
    const file = new File(["Date,Amount,Description\n2026-05-02,-10,Snack\n"], "tx.csv", { type: "text/csv" });
    Object.defineProperty(input, "files", { value: [file], configurable: true });
    await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
    await vi.waitFor(() => expect([...box.querySelectorAll("button")].some(b => b.textContent === "Import 1 transactions")).toBe(true));
    await act(async () => { ([...box.querySelectorAll("button")].find(b => b.textContent === "Import 1 transactions") as HTMLButtonElement).click(); });
    await vi.waitFor(async () => expect((await loadAll(p.id)).txs).toHaveLength(1));
    expect((await listSnapshots()).some(s => s.reason === "Before CSV import")).toBe(true);
    root.unmount();
  });
  it("previews imported transactions and lets the user choose ambiguous date order", async () => {
    const p = await createProfile("DateOrder");
    const items: Item[] = [{ id: "bank", kind: "asset", type: "cheque", name: "Bank", isAccount: true, createdAt: "" }];
    const box = document.createElement("div"); document.body.append(box); const root = createRoot(box);
    await act(async () => { root.render(<Transactions pid={p.id} data={{ items, vals: [], planned: [], txs: [], cats: [], budgets: [], rules: [] }} reload={() => {}} />); });
    const input = [...box.querySelectorAll("label")].find(l => l.textContent?.startsWith("Import CSV"))!.querySelector("input") as HTMLInputElement;
    const file = new File(["Date,Amount,Description\n03/04/2026,-10,Snack\n"], "tx.csv", { type: "text/csv" });
    Object.defineProperty(input, "files", { value: [file], configurable: true });
    await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
    await vi.waitFor(() => expect(box.querySelector(".import-sample tbody tr")?.textContent).toContain("2026-04-03"));
    expect(box.textContent).toContain("1 date could mean either day/month or month/day");
    const dateOrder = [...box.querySelectorAll("label")].find(l => l.textContent?.startsWith("Date order"))!.querySelector("select")!;
    await act(async () => { setField(dateOrder, "month-first"); });
    expect(box.querySelector(".import-sample tbody tr")?.textContent).toContain("2026-03-04");
    root.unmount();
  });
});
