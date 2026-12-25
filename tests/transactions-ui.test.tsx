// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { Transactions } from "../src/ui/Transactions";
import { createProfile } from "../src/core/profiles";
import { loadAll, type Data } from "../src/data";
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
    const items: Item[] = [{ id: "b", kind: "asset", type: "cheque", name: "Cheque", isAccount: true, createdAt: "" }, { id: "s", kind: "asset", type: "savings", name: "Savings", isAccount: true, createdAt: "" }];
    const box = document.createElement("div"); document.body.append(box); const root = createRoot(box);
    await act(async () => { const Wrap = () => { const [d, setD] = useState<Data>({ items, vals: [], planned: [], txs: [], cats: [], budgets: [], rules: [] });
        return <Transactions pid={p.id} data={d} reload={async () => setD({ ...d, txs: (await loadAll(p.id)).txs })} />; };
      root.render(<Wrap />); });
    const ctl = (label: string, tag = "input") => [...box.querySelectorAll("label")].find(l => l.textContent?.startsWith(label))!.querySelector(tag) as HTMLInputElement & HTMLSelectElement;
    const click = async (text: string) => { await act(async () => { [...box.querySelectorAll("button")].find(b => b.textContent === text)!.click(); }); await act(async () => { await new Promise(r => setTimeout(r, 50)); }); };
    const sum = (k: string) => box.querySelector(`[data-sum="${k}"]`)!.textContent!.replace(/\s/g, "");

    await act(async () => { setField(ctl("Amount"), "250"); setField(ctl("Description"), "Groceries"); });
    await click("Save transaction");
    expect(box.querySelector(".err")?.textContent ?? "").toBe("");
    await vi.waitFor(() => expect(box.textContent).toContain("Groceries"));
    expect(sum("Expenses")).toContain("250,00");

    await act(async () => { setField(ctl("Type", "select"), "transfer"); });
    await act(async () => { setField(ctl("Account to"), "savings"); setField(ctl("Amount"), "100"); setField(ctl("Description"), "Save up"); });
    await click("Save transaction");
    expect(box.querySelector(".err")?.textContent ?? "").toBe("");
    await vi.waitFor(() => expect(box.textContent).toContain("Cheque → Savings"));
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
    const ctl = (label: string) => [...box.querySelectorAll("label")].find(l => l.textContent?.startsWith(label))!.querySelector("input") as HTMLInputElement;
    await act(async () => { setField(ctl("Amount"), "40"); setField(ctl("Category"), "Groceries > Eggs"); });
    expect(box.textContent).not.toContain("Not one of your categories");
    await act(async () => { setField(ctl("Category"), "Snacks"); }); expect(box.textContent).toContain("Not one of your categories");
    await act(async () => { setField(ctl("Category"), "groceries › eggs"); });
    await act(async () => { [...box.querySelectorAll("button")].find(b => b.textContent === "Save transaction")!.click(); await new Promise(r => setTimeout(r, 60)); });
    const saved = (await loadAll(p.id)).txs[0]; expect(saved.categoryId).toBe("e"); expect(saved.category).toBe("Groceries › Eggs");
    root.unmount();
  });
});
