// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { Main } from "../src/ui/Main";
import { createProfile, listProfiles, profileStore } from "../src/core/profiles";
import { addItem, loadAll } from "../src/data";
import { STEPS } from "../src/ui/Tutorial";
import { today } from "../src/ui/common";
import type { Planned, Settings } from "../src/core/model";
import type { Tx } from "../src/core/transactions";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const settings = (name: string, extra: Partial<Settings> = {}): Settings => ({ id: "settings", name, age: 30, birthMonth: 5, incomeAmount: 0, incomePeriod: "monthly", ...extra });
const mount = async (pid: string) => { const box = document.createElement("div"); document.body.append(box); const root = createRoot(box); await act(async () => { root.render(<Main pid={pid} profiles={await listProfiles()} refresh={() => {}} onNew={() => {}} />); }); await vi.waitFor(() => expect(box.querySelector("nav")).toBeTruthy()); return { box, root }; };
const press = async (box: HTMLElement, text: string) => { await act(async () => { ([...box.querySelectorAll("button")].find(b => b.textContent === text) as HTMLButtonElement).click(); }); await act(async () => { await new Promise(r => setTimeout(r, 40)); }); };
const on = (box: HTMLElement) => box.querySelector("nav button.on")?.textContent;

describe("tutorial", () => {
  it("starts for a new profile, walks through the sections, and is not shown again once finished", async () => {
    const p = await createProfile("Tut"); await (await profileStore<Settings>(p.id, "settings")).put(settings("Tut"));
    const { box, root } = await mount(p.id);
    await vi.waitFor(() => expect(box.querySelector('[role="dialog"]')).toBeTruthy());
    expect(box.textContent).toContain(`Step 1 of ${STEPS.length}`); expect(on(box)).toBe("Overview");
    await press(box, "Next"); expect(on(box)).toBe("Assets"); expect(box.textContent).toContain("Start with what you own");
    await press(box, "Next"); expect(on(box)).toBe("Liabilities");
    await press(box, "Next"); expect(on(box)).toBe("Transactions"); expect(box.textContent).toContain("Account from is where the money leaves");
    await press(box, "Next"); expect(on(box)).toBe("Budgets"); expect(box.querySelector('button[aria-pressed="true"]')!.textContent).toBe("Categories");
    await press(box, "Next"); expect(box.querySelector('button[aria-pressed="true"]')!.textContent).toBe("Budget vs actual");
    await press(box, "Next"); expect(box.querySelector('button[aria-pressed="true"]')!.textContent).toMatch(/^Add income\/expense/); expect(box.textContent).toContain("Record");
    await press(box, "Back"); expect(box.textContent).toContain("Compare plan and actual");
    await press(box, "Next"); await press(box, "Next"); expect(box.querySelector('button[aria-pressed="true"]')!.textContent).toBe("Savings goals");
    await press(box, "Next"); expect(on(box)).toBe("Projections");
    await press(box, "Next"); expect(on(box)).toBe("Tax rules");
    await press(box, "Next"); expect(on(box)).toBe("Learn");
    await press(box, "Next"); expect(on(box)).toBe("Overview");
    await press(box, "Next"); expect(box.textContent).toContain("Before you go"); expect(box.textContent).toContain("Export CSV"); expect(box.textContent).toContain("saves only your transactions");
    await press(box, "Finish"); expect(box.querySelector('[role="dialog"]')).toBeNull();
    await vi.waitFor(async () => expect((await loadAll(p.id)).settings?.tutorialDone).toBe(true));
    root.unmount();
    const again = await mount(p.id); await act(async () => { await new Promise(r => setTimeout(r, 50)); });
    expect(again.box.querySelector('[role="dialog"]')).toBeNull();                      // already seen
    await press(again.box, "Tutorial"); expect(again.box.querySelector('[role="dialog"]')).toBeTruthy();   // but can be reopened
    again.root.unmount();
  });
  it("shows the tour for another profile that has not seen it, and closes an open tour when switching", async () => {
    const a = await createProfile("TutA"), b = await createProfile("TutB"), c = await createProfile("TutC");
    await (await profileStore<Settings>(a.id, "settings")).put(settings("TutA"));
    await (await profileStore<Settings>(b.id, "settings")).put(settings("TutB"));
    await (await profileStore<Settings>(c.id, "settings")).put(settings("TutC", { tutorialDone: true }));
    const { box, root } = await mount(a.id); await vi.waitFor(() => expect(box.querySelector('[role="dialog"]')).toBeTruthy());
    await press(box, "Skip tutorial"); await vi.waitFor(async () => expect((await loadAll(a.id)).settings?.tutorialDone).toBe(true));
    const switchTo = async (pid: string) => { await act(async () => { root.render(<Main pid={pid} profiles={await listProfiles()} refresh={() => {}} onNew={() => {}} />); }); };
    await switchTo(b.id);
    await vi.waitFor(() => expect(box.querySelector('[role="dialog"]')).toBeTruthy());
    expect(box.textContent).toContain(`Step 1 of ${STEPS.length}`);
    await switchTo(c.id);
    await vi.waitFor(() => expect(box.querySelector('[role="dialog"]')).toBeNull());
    await act(async () => { await new Promise(r => setTimeout(r, 60)); });
    expect((await loadAll(c.id)).settings?.tutorialDone).toBe(true);
    root.unmount();
  });
  it("can be skipped, and remembers that", async () => {
    const p = await createProfile("Skip"); await (await profileStore<Settings>(p.id, "settings")).put(settings("Skip"));
    const { box, root } = await mount(p.id); await vi.waitFor(() => expect(box.querySelector('[role="dialog"]')).toBeTruthy());
    await press(box, "Skip tutorial"); expect(box.querySelector('[role="dialog"]')).toBeNull();
    await vi.waitFor(async () => expect((await loadAll(p.id)).settings?.tutorialDone).toBe(true)); root.unmount();
  });
});

describe("overview", () => {
  it("explains this month's money and tracks setup progress", async () => {
    const p = await createProfile("Ov"); await (await profileStore<Settings>(p.id, "settings")).put(settings("Ov", { tutorialDone: true }));
    await addItem(p.id, { kind: "asset", type: "cheque", name: "Bank", isAccount: true }, today(), 1000_00);
    await addItem(p.id, { kind: "liability", type: "credit-card", name: "Card", isAccount: false }, today(), 400_00);
    const acc = (await loadAll(p.id)).items.find(i => i.name === "Bank")!.id, ts = await profileStore<Tx>(p.id, "transactions");
    for (const t of [{ id: "1", type: "income", amount: 500_00 }, { id: "2", type: "expense", amount: 120_00 }, { id: "3", type: "debt-payment", counterAccountId: "x", amount: 50_00 }, { id: "4", type: "transfer", counterAccountId: "x", amount: 700_00 }])
      await ts.put({ date: today(), accountId: acc, category: "", description: "", createdAt: new Date(Date.now() + 5000).toISOString(), ...t } as Tx);
    const { box, root } = await mount(p.id); await vi.waitFor(() => expect(box.querySelector('[data-month="left"]')).toBeTruthy());
    const v = (k: string) => box.querySelector(`[data-month="${k}"]`)!.textContent!.replace(/\s/g, "");
    expect(v("income")).toContain("500,00"); expect(v("expenses")).toContain("120,00"); expect(v("debt")).toContain("50,00"); expect(v("left")).toContain("330,00");   // the transfer is ignored
    expect(box.textContent).toContain("You own"); expect(box.textContent).toContain("and owe");
    expect(box.textContent).toContain("Getting started: 2 of 5 done");                       // account + first transaction
    await press(box, "Go there"); expect(on(box)).toBe("Budgets");          // the first unfinished step is categories, and Go there takes you to it
    await press(box, "Overview"); await press(box, "Hide checklist"); expect(box.textContent).not.toContain("Getting started");
    await vi.waitFor(async () => expect((await loadAll(p.id)).settings?.hideChecklist).toBe(true)); root.unmount();
  });
  it("invites you to add things when the profile is empty", async () => {
    const p = await createProfile("Empty"); await (await profileStore<Settings>(p.id, "settings")).put(settings("Empty", { tutorialDone: true }));
    const { box, root } = await mount(p.id);
    expect(box.textContent).toContain("Add what you own and what you owe"); expect(box.textContent).toContain("Record a transaction to see this fill in"); root.unmount();
  });
});

describe("payments due on the overview", () => {
  it("shows what is due and pays it with one press", async () => {
    const p = await createProfile("Due"); await (await profileStore<Settings>(p.id, "settings")).put(settings("Due", { tutorialDone: true }));
    await addItem(p.id, { kind: "asset", type: "cheque", name: "Bank", isAccount: true }, "2026-01-01", 9000_00);
    const acc = (await loadAll(p.id)).items[0].id;
    await (await profileStore<Planned>(p.id, "recurring")).put({ id: "p", kind: "expense", name: "Gym", amount: 450_00, frequency: "monthly", accountId: acc, startDate: "2026-01-05" });
    const { box, root } = await mount(p.id); await vi.waitFor(() => expect(box.textContent).toContain("Payments due"));
    expect(box.textContent).toContain("does not move money in your bank");
    await press(box, "Pay now"); await vi.waitFor(async () => expect((await loadAll(p.id)).txs).toHaveLength(1));
    expect((await loadAll(p.id)).txs[0]).toMatchObject({ description: "Gym", amount: 450_00, type: "expense", date: today() });
    await vi.waitFor(() => expect(box.querySelector(".paid")!.textContent).toContain("Recorded"));
    await press(box, "Undo"); await vi.waitFor(async () => expect((await loadAll(p.id)).txs).toHaveLength(0)); root.unmount();
  });
});
