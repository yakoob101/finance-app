// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { Main } from "../src/ui/Main";
import { createProfile, listProfiles, profileStore } from "../src/core/profiles";
import { addDays } from "../src/core/dates";
import { addItem, loadAll } from "../src/data";
import { today } from "../src/ui/common";
import type { Planned } from "../src/core/model";
import type { Tx } from "../src/core/transactions";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const settle = () => act(async () => { await new Promise(r => setTimeout(r, 60)); });
const mount = async (pid: string) => {
  const box = document.createElement("div"); document.body.append(box); const root = createRoot(box);
  await act(async () => { root.render(<Main pid={pid} profiles={await listProfiles()} refresh={() => {}} onNew={() => {}} />); });
  await vi.waitFor(() => expect(box.querySelector("nav")).toBeTruthy());
  return { box, root };
};
const press = async (box: HTMLElement, text: string) => {
  await act(async () => { ([...box.querySelectorAll("button")].find(b => b.textContent === text) as HTMLButtonElement).click(); });
  await settle();
};
const type = async (el: HTMLInputElement, value: string) => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, value);
  el.dispatchEvent(new Event("input", { bubbles: true }));
});

describe("new planning and learning screens", () => {
  it("creates a savings goal and persists the target without changing account values", async () => {
    const profile = await createProfile("Goal UI");
    await addItem(profile.id, { kind: "asset", type: "cheque", name: "Bank", isAccount: true }, today(), 1_000_00);
    const { box, root } = await mount(profile.id);
    await press(box, "Budgets");
    await press(box, "Savings goals");
    const labels = [...box.querySelectorAll("[data-goals] label")];
    await type(labels.find(x => x.textContent!.includes("What are you saving for?"))!.querySelector("input")!, "Emergency fund");
    await type(labels.find(x => x.textContent!.includes("Target amount"))!.querySelector("input")!, "10000");
    await type(labels.find(x => x.textContent!.includes("Already saved"))!.querySelector("input")!, "2500");
    await press(box, "Add savings goal");
    await vi.waitFor(async () => expect((await loadAll(profile.id)).goals?.[0]).toMatchObject({ name: "Emergency fund", target: 1_000_000, saved: 250_000 }));
    expect((await loadAll(profile.id)).vals[0].value).toBe(1_000_00);
    expect(box.querySelector("[data-goal] progress")?.getAttribute("value")).toBe("25");
    expect(box.querySelector("[data-goals]")?.textContent).toContain("does not move money or change your account balances or net worth");
    root.unmount(); box.remove();
  });

  it("shows a beginner glossary and direct next-step links", async () => {
    const profile = await createProfile("Learn UI"), { box, root } = await mount(profile.id);
    ([...box.querySelectorAll("nav button")].find(b => b.getAttribute("data-tab") === "learn") as HTMLButtonElement).click();
    await settle();
    expect(box.querySelector("[data-learn]")?.textContent).toContain("Money words, in plain language");
    expect(box.querySelector("[data-learn]")?.textContent).toContain("Net worth");
    expect(box.querySelector("[data-learn]")?.textContent).toContain("See how compound growth works");
    expect(box.querySelector("[data-learn]")?.textContent).toContain("R1 102,50 after two");
    expect(box.querySelector("[data-learn]")?.textContent).toContain("Plan for irregular expenses");
    expect(box.querySelector("[data-learn]")?.textContent).toContain("Protect your accounts");
    expect(box.querySelector("[data-learn]")?.textContent).toContain("Compare the total amount repaid");
    expect([...box.querySelectorAll("[data-learn] button")].some(b => b.textContent === "Create a savings goal")).toBe(true);
    await press(box, "Open the debt planner"); expect(box.querySelector("nav button.on")?.textContent).toBe("Liabilities");
    root.unmount(); box.remove();
  });

  it("shows tax-year totals from recorded transactions", async () => {
    const profile = await createProfile("Tax report UI");
    await addItem(profile.id, { kind: "asset", type: "cheque", name: "Bank", isAccount: true }, today(), 0);
    const bank = (await loadAll(profile.id)).items[0];
    await (await profileStore<Tx>(profile.id, "transactions")).putMany([
      { id: "salary", date: today(), type: "income", accountId: bank.id, category: "", amount: 500_00, description: "Pay", createdAt: new Date().toISOString() },
      { id: "asset-sale", date: today(), type: "transfer", accountId: bank.id, category: "", amount: 25_000_00, description: "Sale of car", assetSale: true, createdAt: new Date().toISOString() },
    ]);
    const { box, root } = await mount(profile.id);
    await press(box, "Transactions");
    const report = box.querySelector("[data-tax-report]")!;
    expect(report.textContent).toContain("South African tax-year summary and export");
    expect(report.textContent).toContain("Download tax-year CSV");
    expect(report.textContent).toContain("Uncategorised");
    expect(report.textContent).toContain("Income");
    expect(report.textContent).toContain("Asset sale proceeds (reference)");
    expect(report.textContent).toContain("Sale of car");
    root.unmount(); box.remove();
  });

  it("shows an upcoming cash estimate from dated plans", async () => {
    const profile = await createProfile("Forecast UI");
    await addItem(profile.id, { kind: "asset", type: "cheque", name: "Bank", isAccount: true }, today(), 1_000_00);
    const bill: Planned = { id: "rent", kind: "expense", name: "Rent", amount: 200_00, frequency: "once-off", startDate: addDays(today(), 1) };
    await (await profileStore<Planned>(profile.id, "recurring")).put(bill);
    const { box, root } = await mount(profile.id);
    await press(box, "Budgets");
    await press(box, "Add income/expense");
    const forecast = box.querySelector("[data-cash-forecast]")!;
    expect(forecast.textContent).toContain("Next 30 days: cash-flow estimate");
    expect(forecast.textContent).toContain("Rent");
    root.unmount(); box.remove();
  });
});
