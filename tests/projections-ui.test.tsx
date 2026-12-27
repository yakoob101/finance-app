// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { act, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { Projections } from "../src/ui/Projections";
import { createProfile, profileStore } from "../src/core/profiles";
import { addItem, loadAll, type Data } from "../src/data";
import { compare, toToday, NO_FEES, type Fees } from "../src/core/projection";
import { effectiveRules } from "../src/core/rules";
import { formatRand } from "../src/core/money";
import type { TaxDetails } from "../src/core/model";
import { today } from "../src/ui/common";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const R = (n: number) => n * 100, rules = effectiveRules([]), strip = (s: string | null | undefined) => (s ?? "").replace(/\s/g, "");
function Wrap({ pid }: { pid: string }) { const [d, setD] = useState<Data | null>(null); const reload = () => { loadAll(pid).then(setD); }; useEffect(reload, []); return d ? <Projections pid={pid} data={d} reload={reload} /> : null; }
const mount = async (pid: string) => { const box = document.createElement("div"); document.body.append(box); const root = createRoot(box); await act(async () => { root.render(<Wrap pid={pid} />); }); await vi.waitFor(() => expect(box.querySelector("h2")).toBeTruthy()); return { box, root }; };
const type = async (el: HTMLInputElement | HTMLSelectElement, v: string) => act(async () => { const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, v); el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true })); });
const field = (box: HTMLElement, label: string | RegExp) => ([...box.querySelectorAll("label")].find(l => (typeof label === "string" ? l.textContent!.startsWith(label) : label.test(l.textContent!))) as HTMLElement).querySelector("input,select") as HTMLInputElement;
const press = async (box: HTMLElement, text: string | RegExp) => { await act(async () => { ([...box.querySelectorAll("button")].find(b => (typeof text === "string" ? b.textContent === text : text.test(b.textContent ?? ""))) as HTMLButtonElement).click(); }); await act(async () => { await new Promise(r => setTimeout(r, 40)); }); };
const row = (box: HTMLElement, label: string) => [...box.querySelectorAll("table.proj tbody tr")].find(r => r.querySelector("th")?.textContent === label) as HTMLElement;
const cells = (box: HTMLElement, label: string) => [...row(box, label).querySelectorAll("td")].map(c => strip(c.querySelector("b")?.textContent));
const fill = async (box: HTMLElement, o: { years?: string; start?: string; contribution?: string } = {}) => {
  await type(field(box, "Time (years)"), o.years ?? "10"); await type(field(box, "Starting balance"), o.start ?? "100000"); await type(field(box, "Contribution (R)"), o.contribution ?? "1000"); await press(box, /^Fill in example returns/);
};
const inputs = { years: 10, start: R(100_000), contribution: R(1000), freq: "monthly" as const, timing: "end" as const, escalation: 0, inflation: 0 };
const none = { resident: false, income: null, age: null, tfsaLifetimeUsed: 0 }, rates = { conservative: 0.05, middle: 0.08, optimistic: 0.11 };
const zero = { savings: NO_FEES, investment: NO_FEES, tfsa: NO_FEES, ra: NO_FEES, pension: NO_FEES } as Record<"savings" | "investment" | "tfsa" | "ra" | "pension", Fees>;

describe("projections screen", () => {
  it("asks for what is missing instead of showing numbers, and never calls it a forecast", async () => {
    const p = await createProfile("P1"); const { box, root } = await mount(p.id);
    expect(box.textContent).toContain("To see results"); expect(box.textContent).toContain("Enter all three yearly returns"); expect(box.textContent).toContain("Enter a starting balance, a contribution, or both"); expect(box.querySelector("table.proj")).toBeNull();
    expect(box.textContent).toContain("This is not a forecast"); expect(box.textContent).toContain("not forecasts or guarantees"); root.unmount();
  });
  it("shows conservative, middle and optimistic for each account, matching the engine", async () => {
    const p = await createProfile("P2"); const { box, root } = await mount(p.id); await fill(box);
    const want = compare(["savings", "tfsa", "ra"], inputs, rates, zero, none, rules);
    await vi.waitFor(() => expect(box.querySelector("table.proj")).toBeTruthy());
    expect([...box.querySelectorAll("table.proj thead th")].map(t => t.textContent).join(" ")).toMatch(/Conservative.*5%.*Middle.*8%.*Optimistic.*11%/);
    for (const r of want) expect(cells(box, { savings: "Savings account (interest)", tfsa: "Tax-free savings account (TFSA)", ra: "Retirement annuity (RA)" }[r.type as "savings" | "tfsa" | "ra"])).toEqual([r.by.conservative, r.by.middle, r.by.optimistic].map(x => strip(formatRand(x.afterTax))));
    const t = cells(box, "Tax-free savings account (TFSA)").map(x => Number(x.replace(/[^\d]/g, ""))); expect(t[0]).toBeLessThan(t[1]); expect(t[1]).toBeLessThan(t[2]);
    root.unmount();
  });
  it("says which tax is missing, and adds it once your details are known", async () => {
    const p = await createProfile("P3"); let { box, root } = await mount(p.id); await fill(box, { years: "10", start: "500000", contribution: "0" });
    expect(box.textContent).toContain("Some of this is not included because I need"); expect(box.textContent).toContain("tax resident"); expect(box.textContent).toContain("tax not included");
    root.unmount();
    const details: TaxDetails = { id: "taxdetails", resident: "yes", birthYear: 1990, birthMonth: 5, annualIncome: R(400_000), tfsaEarlier: 0, tfsaThisYearOutside: 0, interestOutside: 0 };
    await (await profileStore<TaxDetails>(p.id, "settings")).put(details);
    ({ box, root } = await mount(p.id)); await vi.waitFor(() => expect(box.querySelector("table.proj")).toBeTruthy());
    expect(box.textContent).not.toContain("Some of this is not included because I need");
    const age = (new Date().getMonth() >= 2 ? new Date().getFullYear() + 1 : new Date().getFullYear()) - 1991, want = compare(["savings"], { ...inputs, start: R(500_000), contribution: 0 }, rates, zero, { resident: true, income: R(400_000), age, tfsaLifetimeUsed: 0 }, rules)[0];
    expect(cells(box, "Savings account (interest)")[1]).toBe(strip(formatRand(want.by.middle.afterTax))); expect(want.by.middle.taxDuring).toBeGreaterThan(0); root.unmount();
  });
  it("switches between future rand and today's money", async () => {
    const p = await createProfile("P4"); const { box, root } = await mount(p.id); await fill(box); await type(field(box, "Inflation"), "5");
    const nominal = cells(box, "Tax-free savings account (TFSA)")[1];
    await press(box, "In today's money"); const real = cells(box, "Tax-free savings account (TFSA)")[1];
    const want = compare(["tfsa"], inputs, rates, zero, none, rules)[0].by.middle.afterTax;
    expect(nominal).toBe(strip(formatRand(want))); expect(real).toBe(strip(formatRand(toToday(want, 0.05, 10)))); expect(real).not.toBe(nominal);
    expect(box.textContent).toContain("adjusted for 5% a year inflation"); root.unmount();
  });
  it("fills the latest built-in South African CPI with the example returns", async () => {
    const p = await createProfile("P-inflation"); const { box, root } = await mount(p.id);
    await press(box, /^Fill in example returns/);
    expect(field(box, "Inflation").value).toBe("4.5");
    expect(box.textContent).toContain("latest built-in South African CPI: 4.5%");
    expect(box.textContent).toContain("September 2026, released 21 Oct 2026");
    root.unmount();
  });
  it("explains future rand and today's money on hover and keyboard focus", async () => {
    const p = await createProfile("P-hover"); const { box, root } = await mount(p.id); await fill(box);
    expect([...box.querySelectorAll(".tip")].find(el => el.textContent === "Future rand")?.getAttribute("data-tip")).toContain("without adjusting for rising prices");
    expect([...box.querySelectorAll(".tip")].find(el => el.textContent === "In today's money")?.getAttribute("data-tip")).toContain("after adjusting for inflation");
    root.unmount();
  });
  it("shows lower results when you enter fees, and lists every assumption", async () => {
    const p = await createProfile("P5"); const { box, root } = await mount(p.id); await fill(box);
    const before = cells(box, "Tax-free savings account (TFSA)")[1]; expect(box.textContent).toContain("No fees entered");
    await type(box.querySelector('input[aria-label="Tax-free savings account (TFSA) ongoing fee"]') as HTMLInputElement, "1.5");
    const after = cells(box, "Tax-free savings account (TFSA)")[1], want = compare(["tfsa"], inputs, rates, { ...zero, tfsa: { annualPct: 0.015, fixedAnnual: 0, contribPct: 0 } }, none, rules)[0].by.middle.afterTax;
    expect(Number(after.replace(/[^\d]/g, ""))).toBeLessThan(Number(before.replace(/[^\d]/g, ""))); expect(after).toBe(strip(formatRand(want)));
    const a = box.querySelector(".assump")!.textContent!; expect(a).toContain("Returns before fees: conservative 5%, middle 8%, optimistic 11%"); expect(a).toContain("1.5% of the balance a year"); expect(a).toContain("Rules used"); expect(a).toContain("TFSA yearly contribution limit"); expect(a).toContain("held the same for every year");
    root.unmount();
  });
  it("warns when contributions are more than a TFSA allows", async () => {
    const p = await createProfile("P6"); const { box, root } = await mount(p.id); await fill(box, { years: "10", start: "0", contribution: "5000" });
    await type(box.querySelector('select[aria-label], .toolbar select') as HTMLSelectElement, "tfsa");
    expect(row(box, "Tax-free savings account (TFSA)").textContent).toContain("fits this account's limits"); expect(box.textContent).toContain("cannot take everything you plan to pay in");
    await vi.waitFor(() => expect(box.querySelector(".breakdown .callout")!.textContent).toContain("A TFSA has limits")); expect(strip(box.querySelector(".breakdown .callout")!.textContent)).toContain(strip(formatRand(R(14_000) * 10)));
    root.unmount();
  });
  it("rejects bad numbers with a clear message and shows no results", async () => {
    const p = await createProfile("P7"); const { box, root } = await mount(p.id); await fill(box);
    await type(field(box, "Time (years)"), "0"); expect(box.querySelector(".callout")!.textContent).toContain("Time"); expect(box.querySelector("table.proj")).toBeNull();
    await type(field(box, "Time (years)"), "10"); await type(box.querySelector('input[aria-label="Middle return"]') as HTMLInputElement, "lots");
    expect(box.querySelector('[role="alert"]')!.textContent).toContain("Middle return"); expect(box.querySelector("table.proj")).toBeNull(); expect(box.textContent).not.toContain("NaN"); root.unmount();
  });
  it("lets you compare any accounts, and remembers what you typed", async () => {
    const p = await createProfile("P8"); let { box, root } = await mount(p.id); await fill(box);
    expect(row(box, "Investment account (unit trust or shares)")).toBeUndefined();
    await act(async () => { (box.querySelector('fieldset input[type="checkbox"]') as HTMLInputElement).click(); });                // switch the savings account off
    await act(async () => { ([...box.querySelectorAll("fieldset label")].find(l => l.textContent!.includes("Investment account"))!.querySelector("input") as HTMLInputElement).click(); });
    expect(row(box, "Savings account (interest)")).toBeUndefined(); expect(row(box, "Investment account (unit trust or shares)")).toBeTruthy();
    await vi.waitFor(async () => expect((await loadAll(p.id)).projection).toMatchObject({ years: "10", start: "100000", contribution: "1000", rates: { conservative: "5", middle: "8", optimistic: "11" } }));
    root.unmount(); ({ box, root } = await mount(p.id)); expect(field(box, "Starting balance").value).toBe("100000"); expect(row(box, "Investment account (unit trust or shares)")).toBeTruthy(); root.unmount();
  });
  it("warns that tax saved is missing when only an RA or pension is compared", async () => {
    const p = await createProfile("P10"); const { box, root } = await mount(p.id); await fill(box);
    for (const name of ["Savings account (interest)", "Tax-free savings account (TFSA)"])
      await act(async () => { ([...box.querySelectorAll("fieldset label")].find(l => l.textContent!.includes(name))!.querySelector("input") as HTMLInputElement).click(); });
    await vi.waitFor(() => expect(box.querySelector("table.proj")).toBeTruthy());
    expect(row(box, "Retirement annuity (RA)")).toBeTruthy();
    expect(box.textContent).toContain("Some of this is not included because I need"); expect(box.textContent).toContain("taxable income");
    expect(box.querySelector(".breakdown .callout")!.textContent).toContain("Some of this is not included because I need");
    expect(box.querySelector(".breakdown")!.textContent).not.toContain("Tax saved on your contributions");
    root.unmount();
  });
  it("copies a balance from one of your accounts", async () => {
    const p = await createProfile("P9"); await addItem(p.id, { kind: "asset", type: "savings", name: "My savings", isAccount: true }, today(), 42_500_00);
    const { box, root } = await mount(p.id); await type(box.querySelector('select[aria-label="Copy a balance from"]') as HTMLSelectElement, (await loadAll(p.id)).items[0].id);
    await press(box, "Use it"); expect(field(box, "Starting balance").value).toBe("42500.00"); root.unmount();
  });
});
