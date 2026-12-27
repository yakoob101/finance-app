// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { act, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { Rules } from "../src/ui/Rules";
import { createProfile, profileStore } from "../src/core/profiles";
import { addItem, loadAll, type Data } from "../src/data";
import { BUILTIN_RULES, effectiveRules, exportRules, type Rule } from "../src/core/rules";
import { incomeTax } from "../src/core/taxcheck";
import { formatRand } from "../src/core/money";
import { today } from "../src/ui/common";
import type { Tx } from "../src/core/transactions";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
window.confirm = () => true;
const strip = (s: string | null | undefined) => (s ?? "").replace(/\s/g, "");
function Wrap({ pid }: { pid: string }) { const [d, setD] = useState<Data | null>(null); const reload = () => { loadAll(pid).then(setD); }; useEffect(reload, []); return d ? <Rules pid={pid} data={d} reload={reload} /> : null; }
const mount = async (pid: string) => { const box = document.createElement("div"); document.body.append(box); const root = createRoot(box); await act(async () => { root.render(<Wrap pid={pid} />); }); await vi.waitFor(() => expect(box.querySelector(".rule")).toBeTruthy()); return { box, root }; };
const settle = () => act(async () => { await new Promise(r => setTimeout(r, 60)); });
const rule = (box: HTMLElement, id: string) => box.querySelector(`[data-rule="${id}"]`) as HTMLElement;
const clickIn = async (el: Element, text: string | RegExp) => { await act(async () => { ([...el.querySelectorAll("button")].find(b => (typeof text === "string" ? b.textContent === text : text.test(b.textContent ?? ""))) as HTMLButtonElement).click(); }); await settle(); };
const type = async (el: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement, v: string) => act(async () => { const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, v); el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true })); });
const field = (root: Element, label: string | RegExp) => ([...root.querySelectorAll("label")].find(l => (typeof label === "string" ? l.textContent!.startsWith(label) : label.test(l.textContent!))) as HTMLElement).querySelector("input,select,textarea") as HTMLInputElement;

describe("the rules list", () => {
  it("shows every rule with its status, dates and an official source link", async () => {
    const p = await createProfile("R1"); const { box, root } = await mount(p.id);
    expect(box.querySelectorAll(".rule").length).toBe(BUILTIN_RULES.length);
    const tfsa = rule(box, "tfsa.annual_limit"); expect(strip(tfsa.textContent)).toContain("46000,00"); expect(tfsa.textContent).toContain("Verified from an official source"); expect(tfsa.textContent).toContain("Last checked"); expect(tfsa.textContent).toContain("2026-10-28");
    const tip = tfsa.querySelector(".rt .tip")?.getAttribute("data-tip")!;
    expect(tip).toContain("Who it applies to: Tax-free savings (TFSA)");
    expect(tip).toContain("What it does: Add up everything");
    const link = tfsa.querySelector("a")!; expect(link.getAttribute("href")).toMatch(/^https:\/\/www\.sars\.gov\.za\//); expect(link.getAttribute("target")).toBe("_blank"); expect(link.getAttribute("rel")).toContain("noopener");
    const fees = rule(box, "tfsa.fees"); expect(fees.textContent).toContain("Not verified"); expect(fees.textContent).toContain("could not verify"); expect(fees.querySelector("a")).toBeNull();
    expect(box.querySelector(".rules-summary")!.textContent).toMatch(/\d+ verified/); expect(box.textContent).toContain("not tax or financial advice");
    root.unmount();
  });
  it("filters by account type", async () => {
    const p = await createProfile("R2"); const { box, root } = await mount(p.id);
    await clickIn(box.querySelector('[aria-label="Filter rules"]')!, "Tax-free savings (TFSA)");
    expect(rule(box, "tfsa.annual_limit")).toBeTruthy(); expect(rule(box, "tax.brackets")).toBeNull(); expect(rule(box, "ret.deduction_cap")).toBeNull();
    await clickIn(box.querySelector('[aria-label="Filter rules"]')!, "Retirement annuity (RA)"); expect(rule(box, "ret.deduction_cap")).toBeTruthy(); expect(rule(box, "tfsa.annual_limit")).toBeNull(); root.unmount();
  });
  it("lets you change a rule, marks it as yours, and lets you go back", async () => {
    const p = await createProfile("R3"); const { box, root } = await mount(p.id);
    await clickIn(rule(box, "tfsa.annual_limit"), "Edit");
    await type(field(rule(box, "tfsa.annual_limit"), "Amount (R)"), "50000"); await clickIn(rule(box, "tfsa.annual_limit"), "Save rule");
    await vi.waitFor(() => expect(rule(box, "tfsa.annual_limit").textContent).toContain("Your value"));
    expect(strip(rule(box, "tfsa.annual_limit").textContent)).toContain("50000,00"); expect(rule(box, "tfsa.annual_limit").textContent).toContain(today());
    expect((await loadAll(p.id)).rules.map(r => r.id)).toEqual(["tfsa.annual_limit"]);
    await clickIn(rule(box, "tfsa.annual_limit"), "Back to the checked value");
    await vi.waitFor(() => expect(rule(box, "tfsa.annual_limit").textContent).toContain("Verified from an official source")); expect((await loadAll(p.id)).rules).toEqual([]); root.unmount();
  });
  it("rejects bad numbers and unsafe links", async () => {
    const p = await createProfile("R4"); const { box, root } = await mount(p.id); const r = () => rule(box, "tfsa.annual_limit");
    await clickIn(r(), "Edit"); await type(field(r(), "Amount (R)"), "lots"); await clickIn(r(), "Save rule"); expect(r().querySelector(".err")!.textContent).toContain("Enter an amount");
    await type(field(r(), "Amount (R)"), "46000"); await type(field(r(), "Link to the source"), "javascript:alert(1)"); await clickIn(r(), "Save rule"); expect(r().querySelector(".err")!.textContent).toContain("http");
    expect((await loadAll(p.id)).rules).toEqual([]); root.unmount();
  });
  it("asks you to enter or confirm a rule that could not be verified", async () => {
    const p = await createProfile("R5"); const { box, root } = await mount(p.id); const r = () => rule(box, "ret.age");
    await clickIn(r(), "Enter or confirm"); await clickIn(r(), "Save rule");
    await vi.waitFor(() => expect(r().textContent).toContain("Your value")); expect(r().textContent).not.toContain("could not verify"); root.unmount();
  });
  it("lets you add and delete your own rule", async () => {
    const p = await createProfile("R6"); const { box, root } = await mount(p.id);
    await clickIn(box, "Add your own rule"); const ed = box.querySelector(".editor") as HTMLElement;
    await type(field(ed, "Rule name"), "My fund fee"); await type(field(ed, "Kind of value"), "percent"); await type(field(ed, "Percentage"), "1.25"); await type(field(ed, "Where you got it"), "Fund factsheet"); await clickIn(ed, "Save rule");
    await vi.waitFor(() => expect(box.textContent).toContain("My fund fee")); const mine = (await loadAll(p.id)).rules[0]; expect(mine).toMatchObject({ title: "My fund fee", percent: 0.0125, status: "user" }); expect(mine.id).toMatch(/^user-/);
    await clickIn(rule(box, mine.id), "Delete"); await vi.waitFor(async () => expect((await loadAll(p.id)).rules).toEqual([])); root.unmount();
  });
  it("imports a rules file, marks changes as yours, and refuses a bad file", async () => {
    const p = await createProfile("R7"); const { box, root } = await mount(p.id);
    const changed = effectiveRules([]).map((x): Rule => (x.id === "tfsa.annual_limit" ? { ...x, money: 40_000_00, status: "verified", source: "Somewhere else" } : x));
    const input = box.querySelector('input[type="file"]') as HTMLInputElement, send = async (text: string) => { Object.defineProperty(input, "files", { value: [new File([text], "r.json")], configurable: true }); await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); }); await settle(); };
    await send("not json"); expect(box.textContent).toContain("not valid JSON");
    await send(exportRules(changed, "2026-11-01"));
    await vi.waitFor(() => expect(rule(box, "tfsa.annual_limit").textContent).toContain("Your value"));
    expect(strip(rule(box, "tfsa.annual_limit").textContent)).toContain("40000,00"); expect(box.textContent).toContain("1 differ");   // a file cannot mark a rule as verified
    root.unmount();
  });
});

describe("your details and the checks", () => {
  it("asks for details instead of assuming them, then estimates income tax from the verified rules", async () => {
    const p = await createProfile("C1"); const { box, root } = await mount(p.id);
    expect(box.textContent).toContain('Choose "Yes" above to see the checks');
    await type(field(box, "Are you a South African tax resident?"), "yes");
    expect(box.textContent).toContain("To work this out I need: your yearly taxable income");        // nothing guessed
    await type(field(box, "Birth year"), "1990"); await type(field(box, "Birth month"), "5");
    await type(box.querySelector('input[aria-label="Yearly taxable income"]') as HTMLInputElement, "600000");
    const year = new Date().getMonth() >= 2 ? new Date().getFullYear() + 1 : new Date().getFullYear(), age = year - 1990 - 1, expected = incomeTax(effectiveRules([]), 600_000_00, age)!;
    await vi.waitFor(() => expect(strip(box.textContent)).toContain(strip(`Estimated income tax: ${formatRand(expected.tax)}`)));
    expect(box.textContent).toContain("estimates, not tax filing results"); expect(box.textContent).toContain("Rebates for age");
    await vi.waitFor(async () => expect((await loadAll(p.id)).tax).toMatchObject({ resident: "yes", birthYear: 1990, birthMonth: 5, annualIncome: 600_000_00 })); root.unmount();
  });
  it("counts your own TFSA payments and warns when you go over", async () => {
    const p = await createProfile("C2"); await addItem(p.id, { kind: "asset", type: "tfsa", name: "My TFSA", isAccount: true }, "2026-01-01", 1000_00);
    const acc = (await loadAll(p.id)).items[0].id; await (await profileStore<Tx>(p.id, "transactions")).put({ id: "t", date: today(), type: "contribution", accountId: acc, category: "", description: "", amount: 50_000_00, createdAt: new Date().toISOString() });
    const { box, root } = await mount(p.id); await type(field(box, "Are you a South African tax resident?"), "yes");
    await vi.waitFor(() => expect(box.textContent).toContain("Paid in this tax year"));
    const t = strip(box.textContent); expect(t).toContain("50000,00of"); expect(t).toContain("Overalimitby"); expect(t).toContain("R1600,00");   // the SARS example: R4 000 over x 40%
    root.unmount();
  });
  it("will not run a check when a rule it needs is not confirmed", async () => {
    const p = await createProfile("C3"); const bad = { ...BUILTIN_RULES.find(x => x.id === "tfsa.annual_limit")!, status: "unverified" as const };
    await (await profileStore<Rule>(p.id, "rules")).put(bad);
    const { box, root } = await mount(p.id); await type(field(box, "Are you a South African tax resident?"), "yes");
    expect(box.textContent).toContain("A rule this check needs is not verified"); root.unmount();
  });
});
