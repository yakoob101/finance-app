// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { Main } from "../src/ui/Main";
import { createProfile, listProfiles, profileStore } from "../src/core/profiles";
import { addItem, loadAll, sellAsset } from "../src/data";
import { balanceOn, summarize, type Tx } from "../src/core/transactions";
import { today } from "../src/ui/common";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
describe("net worth on the overview", () => {
  it("includes transactions recorded after an account's value", async () => {
    const p = await createProfile("NW");
    await addItem(p.id, { kind: "asset", type: "cheque", name: "Cheque", isAccount: true }, today(), 1000_00);
    const acc = (await loadAll(p.id)).items[0];
    await new Promise(r => setTimeout(r, 5));
    const t: Tx = { id: "t1", date: today(), type: "expense", accountId: acc.id, category: "", amount: 250_00, description: "Lunch", createdAt: new Date().toISOString() };
    await (await profileStore<Tx>(p.id, "transactions")).put(t);
    const box = document.createElement("div"); document.body.append(box); const root = createRoot(box);
    await act(async () => { root.render(<Main pid={p.id} profiles={await listProfiles()} refresh={() => {}} onNew={() => {}} />); });
    await vi.waitFor(() => expect(box.querySelector(".big")).toBeTruthy());
    expect(box.querySelector(".big")!.textContent!.replace(/\s/g, "")).toContain("750,00");   // R1 000 - R250
    await act(async () => { ([...box.querySelectorAll("nav button")].find(b => b.textContent === "Assets") as HTMLButtonElement).click(); });
    expect(box.textContent).toContain(`Last change ${today()}`);                        // dates of changes are shown on each item
    await act(async () => { [...box.querySelectorAll("button")].find(b => b.textContent === "Update value / history")!.click(); });
    expect(box.textContent).toContain("Value recorded"); expect(box.textContent).toContain("expense: Lunch"); expect(box.textContent).toContain("Entered");
    root.unmount();
  });
  it("groups assets by liquidity and offers a liquid setting when adding an item", async () => {
    const p = await createProfile("Liquid");
    await addItem(p.id, { kind: "asset", type: "cheque", name: "Bank", isAccount: true }, today(), 1000_00);
    await addItem(p.id, { kind: "asset", type: "vehicle", name: "Car", isAccount: false }, today(), 20_000_00);
    const box = document.createElement("div"); document.body.append(box); const root = createRoot(box);
    await act(async () => { root.render(<Main pid={p.id} profiles={await listProfiles()} refresh={() => {}} onNew={() => {}} />); });
    await vi.waitFor(() => expect(box.querySelector(".big")).toBeTruthy());
    expect(box.querySelector("[data-expendable]")?.textContent?.replace(/\s/g, "")).toBe("R1000,00");
    await act(async () => { ([...box.querySelectorAll("nav button")].find(b => b.textContent === "Assets") as HTMLButtonElement).click(); });
    expect(box.textContent).toContain("Liquid assets"); expect(box.textContent).toContain("Non-liquid assets");
    const form = box.querySelector(".form")!;
    const select = [...form.querySelectorAll("label")].find(l => l.textContent?.startsWith("Type"))!.querySelector("select")!;
    const change = (el: HTMLInputElement | HTMLSelectElement, value: string) => {
      const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, value);
      el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
    };
    const check = [...form.querySelectorAll("label")].find(l => l.textContent?.includes("Liquid / available for transactions"))?.querySelector("input[type=checkbox]") as HTMLInputElement;
    expect(check).toBeTruthy();
    expect(check.checked).toBe(true);
    await act(async () => { change(select, "property"); });
    expect(check.checked).toBe(false);
    const name = [...form.querySelectorAll("label")].find(l => l.textContent?.startsWith("Name"))!.querySelector("input")!;
    const value = [...form.querySelectorAll("label")].find(l => l.textContent?.startsWith("Current value"))!.querySelector("input")!;
    await act(async () => { change(name, "House"); change(value, "500000"); });
    await act(async () => { ([...form.querySelectorAll("button")].find(b => b.textContent === "Add") as HTMLButtonElement).click(); await new Promise(resolve => setTimeout(resolve, 50)); });
    await vi.waitFor(async () => expect((await loadAll(p.id)).items.find(i => i.name === "House")?.liquid).toBe(false));
    const car = [...box.querySelectorAll("li.item")].find(li => li.textContent?.includes("Car"))!;
    expect(car.textContent).toContain("Vehicle");
    root.unmount();
  });
  it("changes an existing item's liquid setting from its detail panel", async () => {
    const p = await createProfile("Reliquid");
    await addItem(p.id, { kind: "asset", type: "cheque", name: "Bank", isAccount: true }, today(), 1000_00);
    const box = document.createElement("div"); document.body.append(box); const root = createRoot(box);
    await act(async () => { root.render(<Main pid={p.id} profiles={await listProfiles()} refresh={() => {}} onNew={() => {}} />); });
    await vi.waitFor(() => expect(box.querySelector(".big")).toBeTruthy());
    await act(async () => { ([...box.querySelectorAll("nav button")].find(b => b.textContent === "Assets") as HTMLButtonElement).click(); });
    const item = () => [...box.querySelectorAll("li.item")].find(li => li.textContent?.includes("Bank"))!;
    const openItem = async () => { const b = item().querySelector("button[aria-expanded]") as HTMLButtonElement; if (b.getAttribute("aria-expanded") !== "true") await act(async () => { b.click(); }); };
    const liquid = () => [...item().querySelectorAll("label")].find(l => l.textContent?.includes("Liquid / available for transactions"))!.querySelector("input[type=checkbox]") as HTMLInputElement;
    const rendered = (v: boolean) => vi.waitFor(() => {
      const b = item().querySelector("button[aria-expanded]")!;
      if (b.getAttribute("aria-expanded") === "true") expect(liquid().checked).toBe(v);
      else expect(b.textContent).toBe("Update value / history");
    });
    await openItem();
    expect(liquid().checked).toBe(true);
    await act(async () => { liquid().click(); });
    await vi.waitFor(async () => expect((await loadAll(p.id)).items.find(i => i.name === "Bank")?.liquid).toBe(false));
    await rendered(false);
    await openItem();
    expect(liquid().checked).toBe(false);
    await act(async () => { liquid().click(); });
    await vi.waitFor(async () => expect((await loadAll(p.id)).items.find(i => i.name === "Bank")?.liquid).toBe(true));
    await rendered(true);
    await openItem();
    expect(liquid().checked).toBe(true);
    root.unmount();
  });
  it("sells an asset into a selected liquid account without counting proceeds as income", async () => {
    const p = await createProfile("Sell");
    await addItem(p.id, { kind: "asset", type: "cheque", name: "Bank", isAccount: true }, today(), 1000_00);
    await addItem(p.id, { kind: "asset", type: "vehicle", name: "Car", isAccount: false }, today(), 20_000_00);
    const box = document.createElement("div"); document.body.append(box); const root = createRoot(box);
    await act(async () => { root.render(<Main pid={p.id} profiles={await listProfiles()} refresh={() => {}} onNew={() => {}} />); });
    await vi.waitFor(() => expect(box.querySelector(".big")).toBeTruthy());
    await act(async () => { ([...box.querySelectorAll("nav button")].find(b => b.textContent === "Assets") as HTMLButtonElement).click(); });
    const car = [...box.querySelectorAll("li.item")].find(li => li.textContent?.includes("Car"))!;
    await act(async () => { ([...car.querySelectorAll("button")].find(b => b.textContent === "Sell asset") as HTMLButtonElement).click(); });
    const saleInput = [...car.querySelectorAll("label")].find(l => l.textContent?.startsWith("Sold for"))!.querySelector("input")!;
    const accountSelect = [...car.querySelectorAll("label")].find(l => l.textContent?.startsWith("Put proceeds into"))!.querySelector("select")!;
    const bankId = (await loadAll(p.id)).items.find(i => i.name === "Bank")!.id;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(saleInput, "15000");
      saleInput.dispatchEvent(new Event("input", { bubbles: true }));
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(accountSelect, bankId);
      accountSelect.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await act(async () => { ([...car.querySelectorAll("button")].find(b => b.textContent === "Complete sale") as HTMLButtonElement).click(); });
    await vi.waitFor(async () => expect((await loadAll(p.id)).items.find(i => i.name === "Car")?.soldAt).toBe(today()));
    const data = await loadAll(p.id), bank = data.items.find(i => i.name === "Bank")!, carItem = data.items.find(i => i.name === "Car")!;
    expect(data.txs).toHaveLength(1);
    expect(data.txs[0]).toMatchObject({ type: "transfer", accountId: carItem.id, counterAccountId: bank.id, amount: 1500_000, description: "Sale of Car", assetSale: true });
    expect(data.vals.find(v => v.itemId === carItem.id && v.value === 0)).toBeTruthy();
    expect(balanceOn(bank, data.vals, data.txs, today()).expected).toBe(1600_000);
    expect(summarize(data.txs).income).toBe(0);
    expect(box.textContent).toContain("Sold assets (1)");
    await act(async () => { ([...box.querySelectorAll("nav button")].find(b => b.textContent === "Overview") as HTMLButtonElement).click(); });
    await vi.waitFor(() => expect(box.querySelector("[data-month=income]")?.textContent?.replace(/\s/g, "")).toBe("R0,00"));
    root.unmount();
  });
  it("can count asset sale proceeds as income", async () => {
    const p = await createProfile("Sell income");
    await addItem(p.id, { kind: "asset", type: "cheque", name: "Bank", isAccount: true }, today(), 1000_00);
    await addItem(p.id, { kind: "asset", type: "vehicle", name: "Car", isAccount: false }, today(), 20_000_00);
    const before = await loadAll(p.id), bank = before.items.find(i => i.name === "Bank")!, car = before.items.find(i => i.name === "Car")!;
    await new Promise(r => setTimeout(r, 2)); // sale must be entered after the account's opening value
    await sellAsset(p.id, car.id, bank.id, 1500_000, today(), true);
    const data = await loadAll(p.id);
    expect(data.txs[0]).toMatchObject({ type: "income", accountId: bank.id, amount: 1500_000, assetSale: true, assetSaleIncome: true });
    expect(data.txs[0].counterAccountId).toBeUndefined();
    expect(balanceOn(bank, data.vals, data.txs, today()).expected).toBe(1600_000);
    expect(summarize(data.txs).income).toBe(1500_000);
  });
});
