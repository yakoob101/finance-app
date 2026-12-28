// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { Main } from "../src/ui/Main";
import { createProfile, listProfiles, profileStore } from "../src/core/profiles";
import { addItem, loadAll } from "../src/data";
import { today } from "../src/ui/common";
import type { Settings } from "../src/core/model";
import type { Tx } from "../src/core/transactions";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const settle = () => act(async () => { await new Promise(r => setTimeout(r, 60)); });
const setup = async (name: string) => { const p = await createProfile(name); await (await profileStore<Settings>(p.id, "settings")).put({ id: "settings", name, incomeAmount: 0, incomePeriod: "monthly", tutorialDone: true }); return p; };
const mount = async (pid: string) => { const box = document.createElement("div"); document.body.append(box); const root = createRoot(box); await act(async () => { root.render(<Main pid={pid} profiles={await listProfiles()} refresh={() => {}} onNew={() => {}} />); }); await vi.waitFor(() => expect(box.querySelector("nav")).toBeTruthy()); return { box, root }; };
const press = async (box: HTMLElement, text: string | RegExp) => { await act(async () => { ([...box.querySelectorAll("button")].find(b => (typeof text === "string" ? b.textContent === text : text.test(b.textContent ?? ""))) as HTMLButtonElement).click(); }); await settle(); };
const type = async (el: HTMLInputElement | HTMLSelectElement, v: string) => act(async () => { const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, v); el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true })); });
const nav = (box: HTMLElement, label: string) => press(box, label);
const itemRow = (box: HTMLElement, name: string) => [...box.querySelectorAll("li.item")].find(li => li.querySelector(".top b")?.textContent === name) as HTMLElement;
const open = async (box: HTMLElement, name: string) => { await act(async () => { ([...itemRow(box, name).querySelectorAll("button")].find(b => b.textContent === "Update value / history") as HTMLButtonElement).click(); }); };
const rename = async (box: HTMLElement, from: string, to: string) => { await open(box, from); await press(itemRow(box, from), "Rename"); await type(itemRow(box, from).querySelector(".renameform input") as HTMLInputElement, to); await press(itemRow(box, from), "Save name"); };

describe("renaming assets and liabilities", () => {
  it("renames an asset, and the new name shows everywhere", async () => {
    const p = await setup("Rn1"); await addItem(p.id, { kind: "asset", type: "cheque", name: "Bank", isAccount: true }, today(), 1000_00); await addItem(p.id, { kind: "asset", type: "vehicle", name: "Car", isAccount: false }, today(), 5000_00);
    const { box, root } = await mount(p.id); await nav(box, "Assets"); await rename(box, "Bank", "FNB cheque");
    await vi.waitFor(() => expect(itemRow(box, "FNB cheque")).toBeTruthy()); expect(itemRow(box, "Bank")).toBeUndefined(); expect((await loadAll(p.id)).items.map(i => i.name).sort()).toEqual(["Car", "FNB cheque"]);
    root.unmount();
  });
  it("renames a liability too", async () => {
    const p = await setup("Rn2"); await addItem(p.id, { kind: "liability", type: "credit-card", name: "Card", isAccount: false }, today(), 900_00);
    const { box, root } = await mount(p.id); await nav(box, "Liabilities"); await rename(box, "Card", "Discovery card"); await vi.waitFor(() => expect(itemRow(box, "Discovery card")).toBeTruthy()); expect((await loadAll(p.id)).items[0]).toMatchObject({ name: "Discovery card", kind: "liability" }); root.unmount();
  });
  it("keeps the balance, history and transactions, because they follow the account and not its name", async () => {
    const p = await setup("Rn3"); await addItem(p.id, { kind: "asset", type: "cheque", name: "Bank", isAccount: true }, "2026-01-01", 1000_00); await addItem(p.id, { kind: "asset", type: "savings", name: "Savings", isAccount: true }, "2026-01-01", 0);
    const items = (await loadAll(p.id)).items, bank = items.find(i => i.name === "Bank")!.id, sav = items.find(i => i.name === "Savings")!.id;
    await (await profileStore<Tx>(p.id, "transactions")).put({ id: "t", date: "2026-02-01", type: "transfer", accountId: bank, counterAccountId: sav, category: "", amount: 300_00, description: "Save", createdAt: "5" });
    const { box, root } = await mount(p.id); await nav(box, "Assets"); await rename(box, "Bank", "Main account");
    await vi.waitFor(() => expect(itemRow(box, "Main account")).toBeTruthy()); expect(itemRow(box, "Main account").textContent!.replace(/\s/g, "")).toContain("700,00");
    await nav(box, "Transactions"); expect(box.querySelector("table.tx")!.textContent).toContain("Main account → Savings"); root.unmount();
  });
  it("will not use a name another account already has, in any capitals", async () => {
    const p = await setup("Rn4"); await addItem(p.id, { kind: "asset", type: "cheque", name: "Bank", isAccount: true }, today(), 1); await addItem(p.id, { kind: "liability", type: "credit-card", name: "Card", isAccount: false }, today(), 1);
    const { box, root } = await mount(p.id); await nav(box, "Assets"); await rename(box, "Bank", "card");
    expect(itemRow(box, "Bank").querySelector(".err")!.textContent).toContain('You already have something called "card"'); expect((await loadAll(p.id)).items.find(i => i.type === "cheque")!.name).toBe("Bank"); root.unmount();
  });
  it("rejects an empty or very long name", async () => {
    const p = await setup("Rn5"); await addItem(p.id, { kind: "asset", type: "cheque", name: "Bank", isAccount: true }, today(), 1);
    const { box, root } = await mount(p.id); await nav(box, "Assets"); await rename(box, "Bank", "   "); expect(itemRow(box, "Bank").querySelector(".err")!.textContent).toContain("Enter a name");
    await type(itemRow(box, "Bank").querySelector(".renameform input") as HTMLInputElement, "x".repeat(81)); await press(itemRow(box, "Bank"), "Save name"); expect(itemRow(box, "Bank").querySelector(".err")!.textContent).toContain("under 80 characters"); expect((await loadAll(p.id)).items[0].name).toBe("Bank");
    root.unmount();
  });
  it("lets you change the capitals of a name, and cancel", async () => {
    const p = await setup("Rn6"); await addItem(p.id, { kind: "asset", type: "cheque", name: "bank", isAccount: true }, today(), 1);
    const { box, root } = await mount(p.id); await nav(box, "Assets"); await rename(box, "bank", "Bank"); await vi.waitFor(() => expect(itemRow(box, "Bank")).toBeTruthy());
    await press(itemRow(box, "Bank"), "Rename"); await type(itemRow(box, "Bank").querySelector(".renameform input") as HTMLInputElement, "Other"); await press(itemRow(box, "Bank"), "Cancel");   // the row stays open after a rename
    expect(itemRow(box, "Bank").querySelector(".renameform")).toBeNull(); expect((await loadAll(p.id)).items[0].name).toBe("Bank"); root.unmount();
  });
  it("deleting an item removes its linked transactions and offers Undo", async () => {
    const p = await setup("Del1"); await addItem(p.id, { kind: "asset", type: "cheque", name: "Bank", isAccount: true }, today(), 1000_00);
    const acc = (await loadAll(p.id)).items[0].id;
    await (await profileStore<Tx>(p.id, "transactions")).put({ id: "t", date: today(), type: "expense", accountId: acc, category: "", amount: 250_00, description: "Lunch", createdAt: "1" });
    const { box, root } = await mount(p.id); await nav(box, "Assets"); await open(box, "Bank");
    await press(itemRow(box, "Bank"), "Delete asset");
    await vi.waitFor(async () => expect((await loadAll(p.id)).items).toHaveLength(0));
    expect((await loadAll(p.id)).txs).toHaveLength(0);
    const note = [...box.querySelectorAll("[role=status]")].find(n => n.textContent!.includes("Deleted \"Bank\""))!;
    expect(note.textContent).toContain("1 linked transaction");
    await press(note as HTMLElement, "Undo");
    await vi.waitFor(async () => expect((await loadAll(p.id)).items).toHaveLength(1));
    expect((await loadAll(p.id)).txs).toHaveLength(1); root.unmount();
  });
  it("refuses to undo deleting an item when a new item has taken its name", async () => {
    const p = await setup("UndoDup"); await addItem(p.id, { kind: "asset", type: "cheque", name: "Bank", isAccount: true }, today(), 1000_00);
    const { box, root } = await mount(p.id); await nav(box, "Assets"); await open(box, "Bank");
    await press(itemRow(box, "Bank"), "Delete asset");
    await vi.waitFor(async () => expect((await loadAll(p.id)).items).toHaveLength(0));
    expect(box.querySelector('[role=status]')!.textContent).toContain('Deleted "Bank"');
    const form = box.querySelector(".form") as HTMLElement;
    const name = [...form.querySelectorAll("label")].find(l => l.textContent!.startsWith("Name"))!.querySelector("input") as HTMLInputElement;
    const val = [...form.querySelectorAll("label")].find(l => l.textContent!.startsWith("Current value"))!.querySelector("input") as HTMLInputElement;
    await type(name, "Bank"); await type(val, "50"); await press(form, "Add");
    await vi.waitFor(async () => expect((await loadAll(p.id)).items).toHaveLength(1));
    const note = box.querySelector('[role=status]') as HTMLElement;
    await press(note, "Undo");
    expect(note.textContent).toContain("Cannot undo"); expect([...note.querySelectorAll("button")].some(b => b.textContent === "Undo")).toBe(false);
    expect((await loadAll(p.id)).items).toHaveLength(1);
    root.unmount();
  });
  it("will not add a second item with a name you already use", async () => {
    const p = await setup("Rn7"); await addItem(p.id, { kind: "asset", type: "cheque", name: "Bank", isAccount: true }, today(), 1);
    const { box, root } = await mount(p.id); await nav(box, "Assets"); const form = box.querySelector(".form") as HTMLElement;
    const name = [...form.querySelectorAll("label")].find(l => l.textContent!.startsWith("Name"))!.querySelector("input") as HTMLInputElement, val = [...form.querySelectorAll("label")].find(l => l.textContent!.startsWith("Current value"))!.querySelector("input") as HTMLInputElement;
    await type(name, "BANK"); await type(val, "100"); await press(form, "Add"); expect(form.querySelector(".err")!.textContent).toContain("You already have something called"); expect((await loadAll(p.id)).items).toHaveLength(1);
    await type(name, "Bank 2"); await press(form, "Add"); await vi.waitFor(async () => expect((await loadAll(p.id)).items).toHaveLength(2)); root.unmount();
  });
});
