// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { Main } from "../src/ui/Main";
import { createProfile, listProfiles, profileStore } from "../src/core/profiles";
import { addItem, loadAll } from "../src/data";
import { addDays } from "../src/core/dates";
import { today, MONTHS } from "../src/ui/common";
import type { Tx } from "../src/core/transactions";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const strip = (s: string | null | undefined) => (s ?? "").replace(/\s/g, "");
const settle = () => act(async () => { await new Promise(r => setTimeout(r, 60)); });
const mount = async (pid: string) => {
  const box = document.createElement("div"); document.body.append(box); const root = createRoot(box);
  await act(async () => { root.render(<Main pid={pid} profiles={await listProfiles()} refresh={() => {}} onNew={() => {}} />); });
  await vi.waitFor(() => expect(box.querySelector("nav")).toBeTruthy());
  return { box, root };
};
const press = async (box: HTMLElement, text: string | RegExp) => {
  await act(async () => { ([...box.querySelectorAll("button")].find(b => (typeof text === "string" ? b.textContent === text : text.test(b.textContent ?? ""))) as HTMLButtonElement).click(); });
  await settle();
};
const type = async (el: HTMLInputElement | HTMLSelectElement, v: string) => act(async () => {
  const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, v); el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
});
const click = async (el: Element) => { await act(async () => { (el as HTMLElement).click(); }); await settle(); };

describe("statement reconciliation workflow", () => {
  it("reminds you about stale accounts and records the balance from a statement", async () => {
    const p = await createProfile("Reconcile");
    await addItem(p.id, { kind: "asset", type: "cheque", name: "Bank", isAccount: true }, addDays(today(), -40), 1000_00);
    const { box, root } = await mount(p.id);
    const reminder = box.querySelector("[data-reconcile]")!;
    expect(reminder).toBeTruthy();
    expect(reminder.textContent).toContain("Bank (40 days ago)");
    await press(box, "Confirm balances");
    expect(box.querySelector(".app")!.getAttribute("data-tab")).toBe("transactions");
    const list = () => box.querySelector("[data-confirm-list]")!;
    expect(list().textContent).toContain(`Confirm your balances for ${MONTHS[Number(today().slice(5, 7)) - 1]}`);
    expect(list().textContent).toContain("Bank");
    await click([...list().querySelectorAll("button")].find(b => b.textContent === "Compare statement")!);
    const statement = box.querySelector('input[aria-label="Statement balance for Bank"]') as HTMLInputElement;
    await type(statement, "1000");
    expect(list().textContent).toContain("R0,00");
    await click([...list().querySelectorAll("button")].find(b => b.textContent === "Record statement balance")!);
    await vi.waitFor(() => expect(list().textContent).toContain("All accounts are confirmed"));
    const data = await loadAll(p.id), item = data.items.find(i => i.name === "Bank")!;
    expect(data.vals.filter(v => v.itemId === item.id).map(v => v.date).sort().pop()).toBe(today());
    root.unmount(); box.remove();
  });
});

describe("net worth and spending trends", () => {
  it("shows 12-month charts and a month-by-month table including the savings rate", async () => {
    const p = await createProfile("Trends");
    await addItem(p.id, { kind: "asset", type: "cheque", name: "Bank", isAccount: true }, addDays(today(), -40), 1000_00);
    const bank = (await loadAll(p.id)).items[0];
    await (await profileStore<Tx>(p.id, "transactions")).put({ id: "t", date: today(), type: "income", accountId: bank.id, category: "", description: "Pay", amount: 500_00, createdAt: new Date().toISOString() });
    const { box, root } = await mount(p.id);
    const panel = box.querySelector("[data-trends]")!;
    expect(panel).toBeTruthy();
    expect(panel.querySelector('svg[aria-label="Net worth over the last 12 months"]')).toBeTruthy();
    expect(panel.querySelector('svg[aria-label="Income and expenses over the last 12 months"]')).toBeTruthy();
    const rows = [...panel.querySelectorAll("[data-trend]")];
    expect(rows).toHaveLength(12);
    const latest = strip(rows[rows.length - 1].textContent);
    expect(latest).toContain("1500,00");   // R1 000 + R500 income
    expect(latest).toContain("500,00");
    expect(latest).toContain("100%");       // all income left over
    root.unmount(); box.remove();
  });
});

describe("debt payoff planner", () => {
  it("rejects a zero minimum payment instead of saving a value the planner cannot use", async () => {
    const p = await createProfile("Debt zero");
    await addItem(p.id, { kind: "liability", type: "credit-card", name: "Card", isAccount: false }, today(), 1000_00);
    const { box, root } = await mount(p.id);
    await click(box.querySelector('[data-tab="liability"]')!);
    const planner = box.querySelector("[data-debt-planner]")!;
    await type(planner.querySelector('input[aria-label="Interest rate % per year for Card"]') as HTMLInputElement, "20");
    await type(planner.querySelector('input[aria-label="Minimum monthly payment in rand for Card"]') as HTMLInputElement, "0");
    await click(planner.querySelector('button[aria-label="Save rate and minimum for Card"]')!);
    expect(planner.textContent).toContain("Enter a minimum payment above 0");
    expect((await loadAll(p.id)).items.find(i => i.name === "Card")?.minPayment).toBeUndefined();
    root.unmount(); box.remove();
  });

  it("saves a liability's rate and minimum payment and shows avalanche vs snowball", async () => {
    const p = await createProfile("Debt");
    await addItem(p.id, { kind: "liability", type: "credit-card", name: "Card", isAccount: false }, today(), 1000_00);
    const { box, root } = await mount(p.id);
    await click(box.querySelector('[data-tab="liability"]')!);
    const planner = box.querySelector("[data-debt-planner]")!;
    expect(planner).toBeTruthy();
    expect(planner.textContent).toContain("Enter a yearly interest rate and a minimum payment above 0");
    await type(planner.querySelector('input[aria-label="Interest rate % per year for Card"]') as HTMLInputElement, "20");
    await type(planner.querySelector('input[aria-label="Minimum monthly payment in rand for Card"]') as HTMLInputElement, "300");
    await click(planner.querySelector('button[aria-label="Save rate and minimum for Card"]')!);
    await vi.waitFor(async () => { const item = (await loadAll(p.id)).items.find(i => i.name === "Card")!; expect(item.rate).toBe(20); expect(item.minPayment).toBe(300_00); });
    await vi.waitFor(() => expect(box.querySelector("[data-payoff]")).toBeTruthy());
    const avRow = () => [...box.querySelectorAll('[data-plan="avalanche"] td')].map(td => td.textContent ?? "");
    const monthsOf = (row: string[]) => Number(/\d+/.exec(row[1])![0]);
    const before = monthsOf(avRow());
    expect(before).toBeGreaterThan(0);
    expect(avRow()[0]).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(box.querySelector('[data-plan="snowball"]')!.textContent).toContain("Snowball");
    expect(box.querySelector('[data-order="avalanche"]')!.textContent).toContain("Avalanche order: Card");
    const extra = [...box.querySelectorAll("[data-debt-planner] label")].find(l => l.textContent!.startsWith("Extra monthly payment"))!.querySelector("input") as HTMLInputElement;
    await type(extra, "100");
    await vi.waitFor(() => expect(monthsOf(avRow())).toBeLessThan(before));
    root.unmount(); box.remove();
  });
});
