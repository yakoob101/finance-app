// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { Main } from "../src/ui/Main";
import { Onboarding } from "../src/ui/Onboarding";
import { createProfile, listProfiles, profileStore } from "../src/core/profiles";
import { addItem, loadAll, patchSettings } from "../src/data";
import { today } from "../src/ui/common";
import type { Category, Budget, Planned, Settings } from "../src/core/model";
import type { Tx } from "../src/core/transactions";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

/** A small, dependency-free accessibility check: every control needs a name, images need alt text, dialogs need a label, and nothing steals tab order. */
function audit(root: ParentNode): string[] {
  const text = (el: Element) => (el.textContent ?? "").replace(/\s+/g, " ").trim();
  const labelledBy = (el: Element) => (el.getAttribute("aria-labelledby") ?? "").split(/\s+/).filter(Boolean).map(id => text(root.querySelector(`#${CSS.escape(id)}`) ?? document.createElement("span"))).join(" ").trim();
  const name = (el: Element) => (el.getAttribute("aria-label") ?? "").trim() || labelledBy(el) || text(el) || (el.getAttribute("title") ?? "").trim();
  const label = (el: Element) => name(el) || (el.closest("label") ? text(el.closest("label")!) : "");
  const out: string[] = [];
  for (const el of root.querySelectorAll("*")) {
    const tag = el.tagName.toLowerCase(), role = el.getAttribute("role");
    if (el.hasAttribute("tabindex") && Number(el.getAttribute("tabindex")) > 0) out.push(`positive tabindex on <${tag}>`);
    if (tag === "button" || role === "button") {
      const visible = (el as HTMLElement).hidden || el.getAttribute("aria-hidden") === "true";
      if (!visible && !name(el) && !el.querySelector("img[alt]")) out.push(`button without a name: ${el.outerHTML.slice(0, 120)}`);
    }
    if (tag === "a" && el.hasAttribute("href") && !name(el)) out.push(`link without a name: ${el.outerHTML.slice(0, 120)}`);
    if (tag === "img" && !el.hasAttribute("alt")) out.push(`image without alt: ${el.outerHTML.slice(0, 80)}`);
    if ((tag === "input" && (el as HTMLInputElement).type !== "hidden") || tag === "select" || tag === "textarea") {
      if (!label(el)) out.push(`form field without a label: ${el.outerHTML.slice(0, 140)}`);
    }
    if (role === "dialog" && !name(el)) out.push("dialog without a label");
  }
  return out;
}

const click = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); };

describe("accessibility checks", () => {
  it("every onboarding screen gives its controls accessible names", async () => {
    const box = document.createElement("div"); document.body.append(box); const root = createRoot(box);
    await act(async () => { root.render(<Onboarding first onDone={() => {}} />); });
    expect(audit(box)).toEqual([]);
    await click([...box.querySelectorAll("button")].find(b => b.textContent === "Get started"));
    expect(box.querySelector("h1")!.textContent).toBe("About you"); expect(audit(box)).toEqual([]);
    const setField = async (el: HTMLInputElement | HTMLSelectElement, v: string) => { await act(async () => { const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, v); el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true })); }); };
    const inputs = () => [...box.querySelectorAll("input")] as HTMLInputElement[];
    await setField(inputs()[0], "A11y"); await setField(box.querySelector("select")!, "5"); await setField(inputs()[1], "1990"); await setField(inputs()[2], "1000");
    await click([...box.querySelectorAll("button")].find(b => b.textContent === "Next"));
    for (const heading of ["Your accounts", "Other assets", "What you owe", "Regular income and expenses"]) {
      expect(box.querySelector("h1")!.textContent).toBe(heading); expect(audit(box)).toEqual([]);
      await click([...box.querySelectorAll("button")].find(b => b.textContent === "Next" || b.textContent === "Skip"));
    }
    root.unmount(); box.remove();
  });

  it("every main screen gives its controls accessible names", async () => {
    const p = await createProfile("A11y");
    await patchSettings(p.id, { tutorialDone: true, hideChecklist: true } as Partial<Settings>);
    await addItem(p.id, { kind: "asset", type: "cheque", name: "Bank", isAccount: true }, today(), 5000_00);
    await addItem(p.id, { kind: "liability", type: "credit", name: "Card", isAccount: false }, today(), 500_00);
    await addItem(p.id, { kind: "asset", type: "vehicle", name: "Car", isAccount: false }, today(), 20_000_00);
    const acc = (await loadAll(p.id)).items.find(i => i.name === "Bank")!;
    await (await profileStore<Category>(p.id, "categories")).put({ id: "g", name: "Groceries", parentId: null, kind: "expense", order: 0, createdAt: "" });
    await (await profileStore<Budget>(p.id, "budgets")).put({ id: "b", categoryId: "g", period: "monthly", amount: 1000_00 });
    await (await profileStore<Planned>(p.id, "recurring")).put({ id: "r", kind: "expense", name: "Rent", amount: 500_00, frequency: "monthly", accountId: acc.id, startDate: today() });
    await (await profileStore<Tx>(p.id, "transactions")).put({ id: "t", date: today(), type: "expense", accountId: acc.id, categoryId: "g", category: "Groceries", amount: 50_00, description: "Food", createdAt: new Date().toISOString() });
    const box = document.createElement("div"); document.body.append(box); const root = createRoot(box);
    await act(async () => { root.render(<Main pid={p.id} profiles={await listProfiles()} refresh={() => {}} onNew={() => {}} />); });
    await vi.waitFor(() => expect(box.querySelector("nav")).toBeTruthy());
    const errors: string[] = [];
    const check = (where: string) => audit(box).forEach(e => errors.push(`${where}: ${e}`));
    for (const tab of ["overview", "asset", "liability", "transactions", "projections", "rules", "budgets", "learn"]) {
      await click(box.querySelector(`[data-tab="${tab}"]`));
      await act(async () => { await new Promise(r => setTimeout(r, 40)); });
      check(tab);
      if (tab === "budgets") {
        for (const sub of ["Budget vs actual", "Categories", "Add income/expense"]) {
          const b = [...box.querySelectorAll("button")].find(x => x.textContent?.startsWith(sub));
          expect(b, `budgets tab ${sub}`).toBeTruthy();
          await click(b); await act(async () => { await new Promise(r => setTimeout(r, 40)); }); check(`budgets/${sub}`);
        }
      }
    }
    expect(errors).toEqual([]);
    root.unmount(); box.remove();
  });
});
