// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { act, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { Budgets } from "../src/ui/Budgets";
import { createProfile, profileStore } from "../src/core/profiles";
import { addItem, loadAll, type Data } from "../src/data";
import { addDays } from "../src/core/dates";
import { today } from "../src/ui/common";
import type { Budget, Category, Planned } from "../src/core/model";
import type { Tx } from "../src/core/transactions";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const strip = (s: string | null | undefined) => (s ?? "").replace(/\s/g, "");
function Wrap({ pid }: { pid: string }) { const [d, setD] = useState<Data | null>(null); const reload = () => { loadAll(pid).then(setD); }; useEffect(reload, []); return d ? <Budgets pid={pid} data={d} reload={reload} /> : null; }
const mount = async (pid: string) => { const box = document.createElement("div"); document.body.append(box); const root = createRoot(box); await act(async () => { root.render(<Wrap pid={pid} />); }); await vi.waitFor(() => expect(box.querySelector("h2")).toBeTruthy()); return { box, root }; };
const btn = (box: HTMLElement, text: string | RegExp) => [...box.querySelectorAll("button")].find(b => (typeof text === "string" ? b.textContent === text : text.test(b.textContent ?? ""))) as HTMLButtonElement;
const press = async (box: HTMLElement, text: string | RegExp) => { await act(async () => { btn(box, text).click(); }); await act(async () => { await new Promise(r => setTimeout(r, 40)); }); };
const type = async (el: HTMLInputElement | HTMLSelectElement, v: string) => act(async () => { const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, v); el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true })); });
const aria = async (box: HTMLElement, label: string) => { await act(async () => { (box.querySelector(`button[aria-label="${label}"]`) as HTMLButtonElement).click(); }); await act(async () => { await new Promise(r => setTimeout(r, 40)); }); };
const row = (box: HTMLElement, name: string) => [...box.querySelectorAll("tbody tr")].find(r => r.querySelector("td")?.textContent?.includes(name)) as HTMLElement;
const cat = (id: string, name: string, parentId: string | null = null, order = 0): Category => ({ id, name, parentId, kind: "expense", order, createdAt: "" });
window.confirm = () => true;

describe("budget vs actual", () => {
  it("shows planned, spent and remaining, with parents including their children", async () => {
    const p = await createProfile("BV"); await addItem(p.id, { kind: "asset", type: "cheque", name: "Bank", isAccount: true }, today(), 5000_00);
    const cs = await profileStore<Category>(p.id, "categories"); for (const c of [cat("g", "Groceries"), cat("e", "Eggs", "g")]) await cs.put(c);
    const ts = await profileStore<Tx>(p.id, "transactions");
    for (const t of [{ id: "1", categoryId: "e", amount: 50_00 }, { id: "2", category: "Groceries", amount: 100_00 }, { id: "3", type: "transfer", amount: 999_00 }]) await ts.put({ date: today(), type: "expense", accountId: "x", category: "", description: "", createdAt: "1", ...t } as Tx);
    await (await profileStore<Budget>(p.id, "budgets")).put({ id: "g", categoryId: "g", period: "monthly", amount: 1000_00 });
    const { box, root } = await mount(p.id);
    await vi.waitFor(() => expect(row(box, "Groceries")).toBeTruthy());
    const g = strip(row(box, "Groceries").textContent); expect(g).toContain("1000,00"); expect(g).toContain("150,00"); expect(g).toContain("850,00");   // R50 + R100, once
    expect(row(box, "Eggs")).toBeUndefined();                                      // subcategories start collapsed
    await act(async () => { (box.querySelector('button[aria-label="Expand Groceries"]') as HTMLButtonElement).click(); });
    expect(strip(row(box, "Eggs").textContent)).toContain("50,00");
    expect(strip(box.querySelector('[data-total="expense"]')!.textContent)).toContain("150,00");   // the transfer is not spending
    await press(box, "Weekly"); expect(strip(row(box, "Groceries").textContent)).toContain("230,77");   // R1 000 a month shown per week
    root.unmount();
  });
  it("does not count future-dated transactions until their date", async () => {
    const p = await createProfile("BV3"); await (await profileStore<Category>(p.id, "categories")).put(cat("g", "Groceries"));
    await (await profileStore<Budget>(p.id, "budgets")).put({ id: "g", categoryId: "g", period: "monthly", amount: 3000_00 });
    const ts = await profileStore<Tx>(p.id, "transactions");
    await ts.put({ id: "1", date: today(), type: "expense", accountId: "x", category: "Groceries", description: "Today lunch", amount: 300_00, createdAt: "1" });
    await ts.put({ id: "2", date: addDays(today(), 1), type: "expense", accountId: "x", category: "Groceries", description: "Tomorrow lunch", amount: 450_00, createdAt: "1" });
    const { box, root } = await mount(p.id);
    await vi.waitFor(() => expect(row(box, "Groceries")).toBeTruthy());
    expect(strip(row(box, "Groceries").textContent)).toContain("300,00");
    expect(strip(row(box, "Groceries").textContent)).not.toContain("750,00");
    expect(strip(box.querySelector('[data-total="expense"]')!.textContent)).toContain("300,00");
    await press(box, "Show expenses");
    expect(box.textContent).toContain("Today lunch"); expect(box.textContent).not.toContain("Tomorrow lunch");
    root.unmount();
  });
  it("sets a budget for a subcategory and shows when it is exceeded", async () => {
    const p = await createProfile("BV2"); const cs = await profileStore<Category>(p.id, "categories"); await cs.put(cat("m", "Meat"));
    await (await profileStore<Tx>(p.id, "transactions")).put({ id: "1", date: today(), type: "expense", accountId: "x", category: "Meat", description: "Butcher", amount: 300_00, createdAt: "1" });
    const { box, root } = await mount(p.id);
    await vi.waitFor(() => expect(row(box, "Meat")).toBeTruthy());
    await act(async () => { ([...row(box, "Meat").querySelectorAll("button")].find(b => b.textContent === "Set budget") as HTMLButtonElement).click(); });
    await type(box.querySelector('label input[inputmode="decimal"]') as HTMLInputElement, "200"); await press(box, "Save");
    await vi.waitFor(() => expect(strip(row(box, "Meat").textContent)).toContain("OverbyR100,00"));
    expect(row(box, "Meat").querySelector(".over")).toBeTruthy();
    await press(box, "Show expenses");
    expect(box.textContent).toContain("Butcher");
    await press(box, "Remove");
    await vi.waitFor(async () => expect((await loadAll(p.id)).txs).toHaveLength(0));
    await press(box, "Remove budget");
    await vi.waitFor(async () => expect((await loadAll(p.id)).budgets).toHaveLength(0));
    const budgetNote = [...box.querySelectorAll('[role="status"]')].find(n => n.textContent!.includes("Removed the budget"))!;
    await act(async () => { (budgetNote.querySelector("button") as HTMLButtonElement).click(); });
    await vi.waitFor(async () => expect((await loadAll(p.id)).budgets).toHaveLength(1));
    root.unmount();
  });
});

describe("categories", () => {
  it("adds from a template, adds your own, reorders, nests and deletes", async () => {
    const p = await createProfile("Cat"); const { box, root } = await mount(p.id);
    await press(box, "Categories");
    await press(box, /^Groceries \(Eggs/);
    await vi.waitFor(() => expect(box.textContent).toContain("Other groceries"));
    for (const n of ["Eggs", "Meat", "Milk"]) expect(box.textContent).toContain(n);
    await type(box.querySelector('.form input') as HTMLInputElement, "Rent"); await press(box, "Add category");
    await vi.waitFor(async () => expect((await loadAll(p.id)).cats.map(c => c.name)).toContain("Rent"));
    await press(box, "Add category"); expect(box.querySelector(".err")!.textContent).toContain("Enter a name");
    await type(box.querySelector('.form input') as HTMLInputElement, "rent"); await press(box, "Add category"); expect(box.querySelector(".err")!.textContent).toContain("already exists");
    expect((box.querySelector(".form input") as HTMLInputElement).value).toBe("rent");   // keep what was typed so it can be fixed
    let d = await loadAll(p.id); const order = (n: string) => d.cats.find(c => c.name === n)!.order; expect(order("Eggs")).toBeLessThan(order("Meat"));
    await aria(box, "Move Meat up"); d = await loadAll(p.id); expect(order("Meat")).toBeLessThan(order("Eggs"));
    const rent = d.cats.find(c => c.name === "Rent")!, groc = d.cats.find(c => c.name === "Groceries")!;
    await type(box.querySelector(`select[aria-label="Move Rent under"]`) as HTMLSelectElement, groc.id);
    await vi.waitFor(async () => expect((await loadAll(p.id)).cats.find(c => c.id === rent.id)!.parentId).toBe(groc.id));
    const before = (await loadAll(p.id)).cats.length;
    const grocRow = [...box.querySelectorAll(".catrow")].find(r => r.textContent!.startsWith("Groceries"))!;
    await act(async () => { ([...grocRow.querySelectorAll("button")].find(b => b.textContent === "Delete") as HTMLButtonElement).click(); });
    await vi.waitFor(async () => expect((await loadAll(p.id)).cats.map(c => c.name)).toEqual([]));   // the parent, its subcategories and the nested Rent are all gone
    expect(before).toBe(6);
    root.unmount();
  });
  it("refuses to undo deleting a category when a new category has taken its name", async () => {
    const p = await createProfile("CatUndo"); const { box, root } = await mount(p.id);
    await press(box, "Categories");
    await type(box.querySelector(".form input") as HTMLInputElement, "Rent"); await press(box, "Add category");
    await vi.waitFor(() => expect(box.querySelector(".catrow")).toBeTruthy());
    const catRow = box.querySelector(".catrow") as HTMLElement;
    await act(async () => { ([...catRow.querySelectorAll("button")].find(b => b.textContent === "Delete") as HTMLButtonElement).click(); });
    await vi.waitFor(async () => expect((await loadAll(p.id)).cats).toHaveLength(0));
    await type(box.querySelector(".form input") as HTMLInputElement, "Rent"); await press(box, "Add category");
    await vi.waitFor(() => expect(box.querySelector(".catrow")).toBeTruthy());
    const note = [...box.querySelectorAll("[role=status]")].find(n => n.textContent!.includes('Deleted "Rent"')) as HTMLElement;
    await press(note, "Undo");
    expect([...box.querySelectorAll("[role=status]")].find(n => n.textContent!.includes("Cannot undo"))).toBeTruthy();
    expect((await loadAll(p.id)).cats).toHaveLength(1);
    root.unmount();
  });
});

describe("recurring plans", () => {
  const setup = async (name: string, plans: Partial<Planned>[]) => {
    const p = await createProfile(name); await addItem(p.id, { kind: "asset", type: "cheque", name: "Bank", isAccount: true }, addDays(today(), -40), 10_000_00);
    const acc = (await loadAll(p.id)).items[0].id; await (await profileStore<Category>(p.id, "categories")).put(cat("r", "Rent"));
    for (const x of plans) await (await profileStore<Planned>(p.id, "recurring")).put({ id: "p", kind: "expense", name: "Rent", amount: 5000_00, frequency: "monthly", accountId: acc, categoryId: "r", ...x } as Planned);
    return p;
  };
  it("is not spending until you press Pay now", async () => {
    const p = await setup("Rec", [{ startDate: addDays(today(), -1) }]); const { box, root } = await mount(p.id);
    await vi.waitFor(() => expect(btn(box, /^Add income\/expense \(1 due\)/)).toBeTruthy());
    expect((await loadAll(p.id)).txs).toHaveLength(0);
    await press(box, /^Add income\/expense/); await vi.waitFor(() => expect(box.textContent).toContain("Due now"));
    expect((await loadAll(p.id)).txs).toHaveLength(0);                                   // still nothing spent
    await press(box, "Pay now");
    await vi.waitFor(async () => expect((await loadAll(p.id)).txs).toHaveLength(1));
    const d = await loadAll(p.id); expect(d.txs[0]).toMatchObject({ type: "expense", amount: 5000_00, categoryId: "r", date: today(), description: "Rent" });                // paid today, not on the due date
    expect(d.planned[0].done).toBe(1); await vi.waitFor(() => expect(box.textContent).not.toContain("Due now"));
    root.unmount();
  });
  it("can skip a due payment without recording anything", async () => {
    const p = await setup("Rec2", [{ startDate: addDays(today(), -2) }]); const { box, root } = await mount(p.id);
    await press(box, /^Add income\/expense/); await press(box, "Skip");
    const d = await loadAll(p.id); expect(d.txs).toHaveLength(0); expect(d.planned[0].done).toBe(1);
    root.unmount();
  });
  it("a plan without a start date or account is only a planned amount", async () => {
    const p = await setup("Rec3", [{ startDate: undefined, accountId: undefined }]); const { box, root } = await mount(p.id);
    await press(box, /^Add income\/expense/); expect(box.textContent).not.toContain("Due now"); expect(box.textContent).toContain("Rent");
    root.unmount();
  });
  it("pays any expense plan instantly, even before it is due, and can undo it", async () => {
    const p = await setup("Rec4", [{ startDate: addDays(today(), 10) }]); const { box, root } = await mount(p.id);
    await press(box, /^Add income\/expense/); expect(box.textContent).not.toContain("Due now");
    await press(box, "Pay now");
    await vi.waitFor(async () => expect((await loadAll(p.id)).txs).toHaveLength(1));
    let d = await loadAll(p.id); expect(d.txs[0]).toMatchObject({ type: "expense", amount: 5000_00, date: today(), categoryId: "r" }); expect(d.planned[0].done).toBe(1);
    await vi.waitFor(() => expect(box.querySelector('[role="status"]')!.textContent).toContain("Recorded"));
    await press(box, "Undo");
    await vi.waitFor(async () => expect((await loadAll(p.id)).txs).toHaveLength(0));
    d = await loadAll(p.id); expect(d.planned[0].done ?? 0).toBe(0); expect(box.querySelector('[role="status"]')).toBeNull();
    root.unmount();
  });
  it("resets the paid count when the frequency changes, so no due date is skipped", async () => {
    const p = await setup("Rec6", [{ startDate: addDays(today(), -1), frequency: "monthly", done: 1 }]); const { box, root } = await mount(p.id);
    await press(box, /^Add income\/expense/); expect(box.textContent).not.toContain("Due now");
    await press(box, "Edit");
    const how = [...box.querySelectorAll("label")].find(l => l.textContent!.startsWith("How often"))!.querySelector("select") as HTMLSelectElement;
    await type(how, "weekly"); await press(box, "Save changes");
    await vi.waitFor(async () => expect((await loadAll(p.id)).planned[0]).toMatchObject({ frequency: "weekly", done: 0 }));
    expect(btn(box, /^Add income\/expense \(1 due\)/)).toBeTruthy(); expect(box.textContent).toContain("Due now");
    root.unmount();
  });
  it("cannot pay a plan that has no account yet", async () => {
    const p = await setup("Rec5", [{ startDate: undefined, accountId: undefined }]); const { box, root } = await mount(p.id);
    await press(box, /^Add income\/expense/); expect(btn(box, "Pay now").disabled).toBe(true); expect((await loadAll(p.id)).txs).toHaveLength(0); root.unmount();
  });
  it("shows the monthly total of repeating plans, not once-off ones", async () => {
    const p = await setup("Rec7", [{ amount: 5000_00, frequency: "monthly" }]);
    const acc = (await loadAll(p.id)).items[0].id;
    await (await profileStore<Planned>(p.id, "recurring")).putMany([
      { id: "i", kind: "income", name: "Allowance", amount: 100_00, frequency: "weekly", accountId: acc },
      { id: "o", kind: "expense", name: "Car repair", amount: 9999_00, frequency: "once-off", startDate: addDays(today(), 10), accountId: acc },
    ]);
    const { box, root } = await mount(p.id);
    await press(box, /^Add income\/expense/);
    const summary = strip(box.querySelector("[data-monthly-plans]")!.textContent);
    expect(summary).toContain("5000,00"); expect(summary).toContain("433,33"); expect(summary).not.toContain("9999,00");
    root.unmount();
  });
  it("pays every plan due at once, and can undo them all", async () => {
    const p = await setup("Rec8", [{ amount: 5000_00, frequency: "monthly", startDate: addDays(today(), -1) }]);
    const acc = (await loadAll(p.id)).items[0].id;
    await (await profileStore<Planned>(p.id, "recurring")).put({ id: "q", kind: "expense", name: "Water", amount: 100_00, frequency: "weekly", accountId: acc, startDate: addDays(today(), -10) });
    const { box, root } = await mount(p.id);
    await press(box, /^Add income\/expense/);
    await press(box, "Pay all due");
    await vi.waitFor(async () => expect((await loadAll(p.id)).txs).toHaveLength(2));
    const d = await loadAll(p.id);
    expect(d.planned.map(x => x.done)).toEqual([1, 1]);
    expect(strip(box.querySelector('[role="status"]')!.textContent)).toContain(strip("Recorded 2 payments totalling R5 100,00."));
    await press(box, "Undo");
    await vi.waitFor(async () => expect((await loadAll(p.id)).txs).toHaveLength(0));
    expect((await loadAll(p.id)).planned.map(x => x.done ?? 0)).toEqual([0, 0]);
    root.unmount();
  });
});
