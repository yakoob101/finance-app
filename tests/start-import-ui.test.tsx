// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { Onboarding } from "../src/ui/Onboarding";
import { listProfiles } from "../src/core/profiles";
import { loadAll } from "../src/data";
import { exportRows, toCsv } from "../src/core/csv";
import { netWorthTx, type Tx } from "../src/core/transactions";
import type { Item } from "../src/core/model";
import { today } from "../src/ui/common";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const settle = () => act(async () => { await new Promise(r => setTimeout(r, 60)); });
const type = async (el: HTMLInputElement | HTMLSelectElement, v: string) => act(async () => { const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, v); el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true })); });
const press = async (box: HTMLElement, text: string | RegExp) => { await act(async () => { ([...box.querySelectorAll("button")].find(b => (typeof text === "string" ? b.textContent === text : text.test(b.textContent ?? ""))) as HTMLButtonElement).click(); }); await settle(); };
const send = async (box: HTMLElement, text: string, name = "my.csv") => { const input = box.querySelector('input[type="file"]') as HTMLInputElement; Object.defineProperty(input, "files", { value: [new File([text], name)], configurable: true }); await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); }); await settle(); };
const field = (box: HTMLElement, aria: string) => box.querySelector(`[aria-label="${aria}"]`) as HTMLInputElement & HTMLSelectElement;
const mount = async (first = true, onDone = vi.fn()) => { const box = document.createElement("div"); document.body.append(box); const root = createRoot(box); await act(async () => { root.render(<Onboarding first={first} onDone={onDone} onCancel={first ? undefined : () => {}} />); }); return { box, root, onDone }; };
const items: Item[] = [{ id: "a", kind: "asset", type: "cheque", name: "FNB cheque", isAccount: true, createdAt: "" }, { id: "b", kind: "asset", type: "tfsa", name: "My TFSA", isAccount: true, createdAt: "" }, { id: "c", kind: "liability", type: "credit-card", name: "Card", isAccount: false, createdAt: "" }];
const t = (id: string, o: Partial<Tx>): Tx => ({ id, date: "2026-05-10", type: "expense", accountId: "a", category: "", amount: 0, description: "", createdAt: "1", ...o });
const csv = toCsv(exportRows([t("1", { type: "income", amount: 20_000_00, category: "Salary", description: "Pay" }), t("2", { amount: 850_00, category: "Groceries › Meat", date: "2026-05-12" }), t("3", { type: "contribution", accountId: "b", counterAccountId: "a", amount: 3_000_00, date: "2026-05-15" }),
  t("4", { accountId: "c", amount: 400_00, category: "Eating out", date: "2026-05-16" }), t("5", { type: "debt-payment", counterAccountId: "c", amount: 400_00, date: "2026-05-20" })], items));

describe("importing on the first screen", () => {
  it("offers the import straight away, next to Get started", async () => {
    const { box, root } = await mount(); const buttons = [...box.querySelectorAll("button")].map(b => b.textContent);
    expect(buttons).toContain("Import a CSV file"); expect(buttons).toContain("Get started"); expect(box.textContent).toContain("Used My Money before?"); root.unmount();
  });
  it("is also offered when you add another profile", async () => {
    const { box, root } = await mount(false); expect([...box.querySelectorAll("button")].map(b => b.textContent)).toEqual(expect.arrayContaining(["Import a CSV file", "Cancel", "Set up profile"])); root.unmount();
  });
  it("reads the file, shows the accounts it found with their kind, and rebuilds the profile", async () => {
    const { box, root, onDone } = await mount(); await press(box, "Import a CSV file"); expect(box.querySelector("h1")!.textContent).toBe("Import from a CSV file");
    expect((box.querySelector("button:last-child") as HTMLButtonElement).disabled).toBe(true);                       // nothing to import yet
    await send(box, csv);
    expect(box.textContent).toContain("5 rows and 3 accounts"); expect(field(box, "Kind of FNB cheque").value).toBe("cheque"); expect(field(box, "Kind of My TFSA").value).toBe("tfsa"); expect(field(box, "Kind of Card").value).toBe("credit-card");
    expect(box.textContent).toContain("5 transactions will be imported, with 4 categories"); expect([...box.querySelectorAll("button")].find(b => /^Create profile/.test(b.textContent!))!.hasAttribute("disabled")).toBe(true);   // still needs a name
    await type(box.querySelector(".form input") as HTMLInputElement, "Restored"); await type(field(box, "Balance before the first transaction for FNB cheque"), "5000"); await type(field(box, "Balance before the first transaction for My TFSA"), "10000");
    await press(box, "Create profile and import 5 transactions"); await vi.waitFor(() => expect(onDone).toHaveBeenCalled());
    const [p] = await listProfiles(), d = await loadAll(p.id); expect(p.name).toBe("Restored"); expect(d.items).toHaveLength(3); expect(d.txs).toHaveLength(5); expect(d.cats.length).toBe(4);
    expect(netWorthTx(d.items, d.vals, d.txs, today()).net).toBe(5_000_00 + 10_000_00 + 20_000_00 - 850_00 - 400_00);          // cheque and TFSA after the transactions: the R400 card payment came out of the cheque, so the card is back to nothing
    root.unmount();
  });
  it("lets you correct a guessed kind before importing", async () => {
    const { box, root, onDone } = await mount(false); await press(box, "Import a CSV file"); await send(box, "date,type,from_account,amount\n2026-05-01,expense,Mystery,10");
    expect(field(box, "Kind of Mystery").value).toBe("cheque"); await type(field(box, "Kind of Mystery"), "credit-card"); await type(box.querySelector(".form input") as HTMLInputElement, "Kinds");
    await press(box, /^Create profile/); await vi.waitFor(() => expect(onDone).toHaveBeenCalled());
    const p = (await listProfiles()).find(x => x.name === "Kinds")!, d = await loadAll(p.id); expect(d.items[0]).toMatchObject({ type: "credit-card", kind: "liability" }); root.unmount();
  });
  it("puts a bank statement with no account column into one account that you name", async () => {
    const { box, root, onDone } = await mount(false); await press(box, "Import a CSV file"); await send(box, "Date,Amount,Description\n03/04/2026,-250.50,Groceries\n04/04/2026,15000,Salary\nbad,1,x");
    expect(box.textContent).toContain("does not name accounts"); expect(box.textContent).toContain("2 transactions will be imported"); expect(box.textContent).toContain("1 row has a problem and will be skipped"); expect(box.querySelector(".err")!.textContent).toContain("Row 4");
    await type(field(box, "Account name"), "Capitec"); await type(box.querySelector(".form input") as HTMLInputElement, "Statement"); await press(box, /^Create profile/); await vi.waitFor(() => expect(onDone).toHaveBeenCalled());
    const p = (await listProfiles()).find(x => x.name === "Statement")!, d = await loadAll(p.id); expect(d.items[0].name).toBe("Capitec"); expect(d.txs).toHaveLength(2); root.unmount();
  });
  it("explains a file it cannot use, and a profile name already taken", async () => {
    const { box, root, onDone } = await mount(false); await press(box, "Import a CSV file"); await send(box, "foo,bar\n1,2"); expect(box.querySelector('[role="alert"]')!.textContent).toContain("Date column"); expect(box.textContent).not.toContain("Profile name");
    await send(box, csv); await type(box.querySelector(".form input") as HTMLInputElement, "restored"); await press(box, /^Create profile/);
    expect(box.querySelector('[role="alert"]')!.textContent).toContain("already exists"); expect(onDone).not.toHaveBeenCalled(); expect((await listProfiles()).filter(p => p.name.toLowerCase() === "restored")).toHaveLength(1); root.unmount();
  });
  it("checks the balances you type and the account names", async () => {
    const { box, root } = await mount(false); await press(box, "Import a CSV file"); await send(box, csv); await type(box.querySelector(".form input") as HTMLInputElement, "Checks");
    await type(field(box, "Balance before the first transaction for Card"), "lots"); expect(box.textContent).toContain("A balance is not a number"); expect([...box.querySelectorAll("button")].find(b => /^Create profile/.test(b.textContent!))!.hasAttribute("disabled")).toBe(true);
    await type(field(box, "Balance before the first transaction for Card"), ""); expect(box.textContent).not.toContain("A balance is not a number"); root.unmount();
  });
  it("goes back to the welcome screen", async () => { const { box, root } = await mount(); await press(box, "Import a CSV file"); await press(box, "Back"); expect(box.querySelector("h1")!.textContent).toBe("Welcome to My Money"); root.unmount(); });
});
