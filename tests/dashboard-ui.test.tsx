// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { Main } from "../src/ui/Main";
import { createProfile, listProfiles, profileStore } from "../src/core/profiles";
import { addItem, loadAll } from "../src/data";
import { addDays } from "../src/core/dates";
import { today } from "../src/ui/common";
import type { Budget, Category, Settings, TaxDetails } from "../src/core/model";
import type { Tx } from "../src/core/transactions";
import type { MarketSettings } from "../src/core/market";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const strip = (s: string | null | undefined) => (s ?? "").replace(/\s/g, "");
const settings = (name: string): Settings => ({ id: "settings", name, age: 30, birthMonth: 5, incomeAmount: 0, incomePeriod: "monthly", tutorialDone: true });
const mount = async (pid: string) => { const box = document.createElement("div"); document.body.append(box); const root = createRoot(box); await act(async () => { root.render(<Main pid={pid} profiles={await listProfiles()} refresh={() => {}} onNew={() => {}} />); }); await vi.waitFor(() => expect(box.querySelector(".big")).toBeTruthy()); return { box, root }; };
const settle = () => act(async () => { await new Promise(r => setTimeout(r, 60)); });
const press = async (box: HTMLElement, text: string | RegExp) => { await act(async () => { ([...box.querySelectorAll("button")].find(b => (typeof text === "string" ? b.textContent === text : text.test(b.textContent ?? ""))) as HTMLButtonElement).click(); }); await settle(); };
const type = async (el: HTMLInputElement | HTMLSelectElement, v: string) => act(async () => { const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, v); el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true })); });
const tile = (box: HTMLElement, label: string) => [...box.querySelectorAll(".rate")].find(r => r.querySelector("span")?.textContent?.startsWith(label)) as HTMLElement;
const setup = async (name: string) => { const p = await createProfile(name); await (await profileStore<Settings>(p.id, "settings")).put(settings(name)); return p; };
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe("dashboard: where your money is", () => {
  it("shows fallback messages when there are no assets or liabilities", async () => {
    const p = await setup("D0"), { box, root } = await mount(p.id);
    expect(box.querySelector(".biggest-empty-message")?.textContent).toBe("DID u just enter nothing during setup? :(");
    expect(box.querySelector(".biggest-asset")).toBeNull();
    expect(box.querySelector(".biggest-liability")).toBeNull();
    root.unmount();
  });
  it("splits what you own into savings, investments and the rest, and shows the change this month", async () => {
    const p = await setup("D1"), long = addDays(today(), -60);
    await addItem(p.id, { kind: "asset", type: "cheque", name: "Bank", isAccount: true }, long, 1000_00); await addItem(p.id, { kind: "asset", type: "tfsa", name: "My TFSA", isAccount: true }, long, 3000_00);
    await addItem(p.id, { kind: "asset", type: "ra", name: "My RA", isAccount: true }, long, 6000_00); await addItem(p.id, { kind: "asset", type: "vehicle", name: "Car", isAccount: false }, long, 10_000_00);
    await addItem(p.id, { kind: "liability", type: "bond", name: "Home loan", isAccount: false }, long, 250_000_00);
    const bank = (await loadAll(p.id)).items.find(i => i.name === "Bank")!.id; await (await profileStore<Tx>(p.id, "transactions")).put({ id: "t", date: addDays(today(), -3), type: "income", accountId: bank, category: "", description: "", amount: 500_00, createdAt: new Date().toISOString() });
    const { box, root } = await mount(p.id); const g = (k: string) => strip(box.querySelector(`[data-group="${k}"]`)!.textContent);
    expect(g("cash")).toContain("1500,00"); expect(g("savings")).toContain("3000,00"); expect(g("investments")).toContain("6000,00"); expect(g("other")).toContain("10000,00"); expect(g("investments")).toContain("29%");
    expect(strip(box.querySelector("[data-expendable]")?.textContent)).toBe("R4500,00");
    const biggest = box.querySelector(".biggest-asset")!;
    expect(biggest.querySelector(".biggest-asset-name")?.textContent).toBe("Car");
    expect(strip(biggest.querySelector(".biggest-asset-value")?.textContent)).toContain("10000,00currentvalue");
    const biggestLiability = box.querySelector(".biggest-liability")!;
    expect(biggestLiability.querySelector(".biggest-liability-name")?.textContent).toBe("Home loan");
    expect(strip(biggestLiability.querySelector(".biggest-liability-value")?.textContent)).toContain("250000,00currentamountowed");
    expect(box.querySelector("[data-change]")!.textContent).toContain("Up"); expect(strip(box.querySelector("[data-change]")!.textContent)).toContain("500,00"); root.unmount();
  });
  it("shows this month's budget with what is left", async () => {
    const p = await setup("D2"); await (await profileStore<Category>(p.id, "categories")).put({ id: "g", name: "Groceries", parentId: null, kind: "expense", order: 0, createdAt: "" });
    await (await profileStore<Budget>(p.id, "budgets")).put({ id: "g", categoryId: "g", period: "monthly", amount: 2000_00 });
    await (await profileStore<Tx>(p.id, "transactions")).put({ id: "t", date: today(), type: "expense", accountId: "x", category: "Groceries", description: "", amount: 750_00, createdAt: "1" });
    const { box, root } = await mount(p.id); const t = strip(box.querySelector("[data-budget]")!.textContent); expect(t).toContain("750,00spentof"); expect(t).toContain("2000,00planned"); expect(t).toContain("1250,00left"); root.unmount();
  });
  it("leaves future-dated transactions out of this month's budget too", async () => {
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-12-05T10:00:00"));
    const p = await setup("D2b"); await (await profileStore<Category>(p.id, "categories")).put({ id: "g", name: "Groceries", parentId: null, kind: "expense", order: 0, createdAt: "" });
    await (await profileStore<Budget>(p.id, "budgets")).put({ id: "g", categoryId: "g", period: "monthly", amount: 2000_00 });
    const ts = await profileStore<Tx>(p.id, "transactions");
    await ts.put({ id: "t1", date: "2026-12-05", type: "expense", accountId: "x", category: "Groceries", description: "", amount: 750_00, createdAt: "1" });
    await ts.put({ id: "t2", date: "2026-12-20", type: "expense", accountId: "x", category: "Groceries", description: "", amount: 500_00, createdAt: "2" });
    const { box, root } = await mount(p.id), t = strip(box.querySelector("[data-budget]")!.textContent);
    expect(t).toContain("750,00spentof"); expect(t).not.toContain("1250,00spentof");
    expect(strip(box.querySelector('[data-month="expenses"]')!.textContent)).toContain("750,00"); root.unmount();
  });
  it("offers a monthly check-in and a grounded same-period spending insight", async () => {
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-12-15T10:00:00"));
    const p = await setup("Monthly review");
    await addItem(p.id, { kind: "asset", type: "cheque", name: "Bank", isAccount: true }, "2026-10-01", 10_000_00);
    const bank = (await loadAll(p.id)).items.find(item => item.name === "Bank")!;
    const category = { id: "food", name: "Food", parentId: null, kind: "expense" as const, order: 0, createdAt: "" };
    await (await profileStore<Category>(p.id, "categories")).put(category);
    await (await profileStore<Budget>(p.id, "budgets")).put({ id: "food-budget", categoryId: category.id, period: "monthly", amount: 4_000_00 });
    await (await profileStore<Tx>(p.id, "transactions")).putMany([
      { id: "past-food", date: "2026-11-10", type: "expense", accountId: bank.id, categoryId: category.id, category: "Food", amount: 2_000_00, description: "Groceries", createdAt: "1" },
      { id: "current-food", date: "2026-12-10", type: "expense", accountId: bank.id, categoryId: category.id, category: "Food", amount: 3_000_00, description: "Groceries", createdAt: "2" },
    ]);
    const { box, root } = await mount(p.id);
    await vi.waitFor(() => expect(box.querySelector("[data-spending-insight]")).toBeTruthy());
    expect(box.querySelector("[data-monthly-review]")?.textContent).toContain("Monthly check-in");
    await act(async () => { (box.querySelector("[data-monthly-review] summary") as HTMLElement).click(); });
    expect(box.querySelector("[data-monthly-review]")?.textContent).toContain("Check balances");
    expect(box.querySelector("[data-monthly-review]")?.textContent).toContain("Review spending");
    expect(box.querySelector("[data-monthly-review]")?.textContent).toContain("Look ahead");
    const insight = box.querySelector("[data-spending-insight]");
    expect(insight?.textContent).toContain("Food");
    expect(insight?.textContent).toContain("same dates last month");
    expect(insight?.querySelector("button")?.textContent).toBe("Explore category spending");
    await press(box, "Explore category spending");
    expect(box.querySelector("nav button.on")?.textContent).toBe("Budgets");
    await settle();
    root.unmount();
  });
});
describe("dashboard: rates", () => {
  it("shows the repo rate, prime rate and inflation with their sources and dates", async () => {
    const p = await setup("D3"); const { box, root } = await mount(p.id);
    expect(tile(box, "Repo rate").textContent).toContain("7.25%"); expect(tile(box, "Prime lending rate").textContent).toContain("10.75%"); expect(tile(box, "Inflation (CPI)").textContent).toContain("4.5%");
    expect(tile(box, "Repo rate").textContent).toContain("2026-09-25"); expect(tile(box, "Inflation (CPI)").textContent).toContain("September 2026");
    const a = tile(box, "Repo rate").querySelector("a")!; expect(a.getAttribute("href")).toContain("sanews.gov.za"); expect(a.getAttribute("rel")).toContain("noopener");
    expect(tile(box, "Exchange rate").textContent).toContain("Not set"); expect(tile(box, "Your income tax rate").textContent).toContain("Not set"); root.unmount();
  });
  it("warns when a built-in figure is old", async () => {
    const p = await setup("D4"); vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2027-03-15T10:00:00"));
    const { box, root } = await mount(p.id); expect(tile(box, "Repo rate").textContent).toContain("May be out of date"); expect(tile(box, "Inflation (CPI)").textContent).toContain("May be out of date"); root.unmount();
  });
  it("lets you replace a figure and go back to the built-in one", async () => {
    const p = await setup("D5"); const { box, root } = await mount(p.id), pick = () => [...box.querySelectorAll("label")].find(l => l.textContent!.startsWith("Edit a figure"))!.querySelector("select") as HTMLSelectElement;
    await type(pick(), "repo"); const form = box.querySelector(".editor") as HTMLElement; await type(form.querySelector("input") as HTMLInputElement, "7"); await press(form as HTMLElement, "Save");
    await vi.waitFor(() => expect(tile(box, "Repo rate").textContent).toContain("entered by you")); expect(tile(box, "Repo rate").textContent).toContain("7%");
    expect((await loadAll(p.id)).market!.rates.repo!.value).toBe(0.07);
    await type(pick(), "repo"); await press(box.querySelector(".editor") as HTMLElement, "Back to the built-in figure"); await vi.waitFor(() => expect(tile(box, "Repo rate").textContent).toContain("7.25%")); root.unmount();
  });
  it("rejects a bad figure", async () => {
    const p = await setup("D6"); const { box, root } = await mount(p.id); await type([...box.querySelectorAll("label")].find(l => l.textContent!.startsWith("Edit a figure"))!.querySelector("select") as HTMLSelectElement, "cpi");
    const form = box.querySelector(".editor") as HTMLElement; await type(form.querySelector("input") as HTMLInputElement, "250"); await press(form, "Save"); expect(form.querySelector(".err")!.textContent).toContain("between 0% and 100%"); expect((await loadAll(p.id)).market).toBeUndefined(); root.unmount();
  });
  it("takes an exchange rate you type in", async () => {
    const p = await setup("D7"); const { box, root } = await mount(p.id); await type([...box.querySelectorAll("label")].find(l => l.textContent!.startsWith("Edit a figure"))!.querySelector("select") as HTMLSelectElement, "usd");
    const form = box.querySelector(".editor") as HTMLElement; await type(form.querySelector("input") as HTMLInputElement, "18.25"); await press(form, "Save");
    await vi.waitFor(() => expect(tile(box, "US dollar in rand").textContent).toContain("R 18.25")); expect(tile(box, "US dollar in rand").textContent).toContain("entered by you"); root.unmount();
  });
  it("gets exchange rates only when you press Refresh, and says what it did", async () => {
    const p = await setup("D8"), calls: string[] = [];
    vi.stubGlobal("fetch", async (u: string) => { calls.push(u); return { ok: true, status: 200, json: async () => ({ date: "2026-10-29", rates: { ZAR: u.includes("base=USD") ? 17.91 : u.includes("base=EUR") ? 20.88 : 24.05 } }) }; });
    const { box, root } = await mount(p.id); await settle(); expect(calls).toEqual([]);                                           // nothing is requested by itself
    await press(box, "Refresh exchange rates"); await vi.waitFor(() => expect(tile(box, "US dollar in rand")).toBeTruthy());
    expect(calls).toHaveLength(3); expect(calls.every(u => /^https:\/\/api\.frankfurter\.dev\/v1\/latest\?base=[A-Z]{3}&symbols=ZAR$/.test(u))).toBe(true);
    expect(tile(box, "US dollar in rand").textContent).toContain("R 17.91"); expect(tile(box, "Euro in rand").textContent).toContain("R 20.88"); expect(tile(box, "British pound in rand").textContent).toContain("R 24.05"); expect(tile(box, "Euro in rand").textContent).toContain("As of 2026-10-29");
    expect(box.textContent).toContain("Updated US dollar, Euro, British pound"); expect((await loadAll(p.id)).market!.fx.usd!.value).toBe(17.91); root.unmount();
  });
  it("keeps working when the rates service cannot be reached", async () => {
    const p = await setup("D9"); vi.stubGlobal("fetch", async () => { throw new Error("offline"); });
    const { box, root } = await mount(p.id); await press(box, "Refresh exchange rates"); await vi.waitFor(() => expect(box.textContent).toContain("Could not get exchange rates")); expect(box.textContent).toContain("enter them by hand"); expect((await loadAll(p.id)).market).toBeUndefined(); root.unmount();
  });
  it("shows your tax rate once your income is known", async () => {
    const p = await setup("D10"); await (await profileStore<TaxDetails>(p.id, "settings")).put({ id: "taxdetails", resident: "yes", annualIncome: 420_000_00, tfsaEarlier: 0, tfsaThisYearOutside: 0, interestOutside: 0 });
    const { box, root } = await mount(p.id); expect(tile(box, "Your income tax rate").textContent).toContain("31%"); root.unmount();
  });
  it("describes where the numbers come from, and the refresh in plain words", async () => {
    const p = await setup("D11"); const { box, root } = await mount(p.id); expect(box.textContent).toContain("sends no personal data and never runs by itself"); expect(box.textContent).toContain("checked on 2026-10-30"); root.unmount();
  });
});
