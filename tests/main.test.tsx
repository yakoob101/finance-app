// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { Main } from "../src/ui/Main";
import { createProfile, deleteProfile, listProfiles, getActiveProfileId, setActiveProfile, profileStore } from "../src/core/profiles";
import { addItem, deleteItem, loadAll } from "../src/data";
import type { Planned, ProjectionSettings, Settings } from "../src/core/model";
import type { Tx } from "../src/core/transactions";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
describe("profile switcher", () => {
  it("offers a direct export action when a backup is missing", async () => {
    localStorage.removeItem("my-money-last-backup");
    for (const old of (await listProfiles()).filter(profile => profile.name === "Backup nudge")) await deleteProfile(old.id);
    const p = await createProfile("Backup nudge");
    await (await profileStore<Settings>(p.id, "settings")).put({ id: "settings", name: p.name, incomeAmount: 0, incomePeriod: "monthly", tutorialDone: true });
    const box = document.createElement("div"); document.body.append(box); const root = createRoot(box);
    await act(async () => { root.render(<Main pid={p.id} profiles={await listProfiles()} refresh={() => {}} onNew={() => {}} />); });
    await vi.waitFor(() => expect(box.querySelector(".backup-nudge")).toBeTruthy());
    expect(box.querySelector(".backup-nudge")?.textContent).toContain("No backup has been exported");
    expect(box.querySelector(".backup-nudge button")?.textContent).toBe("Export a backup");
    root.unmount(); box.remove(); await deleteProfile(p.id); localStorage.removeItem("my-money-last-backup");
  });
  it("shows a visible dropdown listing every profile and switches between them", async () => {
    const a = await createProfile("Alpha"), b = await createProfile("Beta");
    const box = document.createElement("div"); document.body.append(box);
    const refresh = vi.fn(); const root = createRoot(box);
    await act(async () => { root.render(<Main pid={a.id} profiles={await listProfiles()} refresh={refresh} onNew={() => {}} />); });
    await vi.waitFor(() => expect(box.querySelector("select")).toBeTruthy());
    const sel = box.querySelector("select") as HTMLSelectElement;
    expect(sel.closest(".sr")).toBeNull();                       // must not be inside the hidden class
    expect([...sel.options].map(o => o.text).sort()).toEqual(["Alpha", "Beta"]);
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(sel, b.id); sel.dispatchEvent(new Event("change", { bubbles: true })); });
    await vi.waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(await getActiveProfileId()).toBe(b.id);
    await setActiveProfile(a.id); root.unmount();
  });
  it("does not carry one profile's projection inputs into another when switching", async () => {
    const a = await createProfile("ProjA"), b = await createProfile("ProjB");
    const settings = (name: string): Settings => ({ id: "settings", name, incomeAmount: 0, incomePeriod: "monthly", tutorialDone: true });
    await (await profileStore<Settings>(a.id, "settings")).put(settings("ProjA")); await (await profileStore<Settings>(b.id, "settings")).put(settings("ProjB"));
    await (await profileStore<ProjectionSettings>(a.id, "settings")).put({ id: "projection", years: "10", start: "111111", contribution: "", freq: "monthly", timing: "end", escalation: "", inflation: "", rates: { conservative: "", middle: "", optimistic: "" }, accounts: ["savings"], fees: {} });
    const profiles = await listProfiles(), box = document.createElement("div"); document.body.append(box); const root = createRoot(box);
    const start = () => [...box.querySelectorAll("label")].find(l => l.textContent!.startsWith("Starting balance"))?.querySelector("input") as HTMLInputElement | null;
    await act(async () => { root.render(<Main pid={a.id} profiles={profiles} refresh={() => {}} onNew={() => {}} />); });
    await vi.waitFor(() => expect(box.querySelector("nav")).toBeTruthy());
    await act(async () => { ([...box.querySelectorAll("nav button")].find(x => x.textContent === "Projections") as HTMLButtonElement).click(); });
    await vi.waitFor(() => expect(start()?.value).toBe("111111"));
    await act(async () => { root.render(<Main pid={b.id} profiles={profiles} refresh={() => {}} onNew={() => {}} />); });
    await vi.waitFor(() => expect(start()?.value).toBe(""));
    await act(async () => { const el = start()!; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, "222"); el.dispatchEvent(new Event("input", { bubbles: true })); });
    await vi.waitFor(async () => expect((await loadAll(b.id)).projection?.start).toBe("222"));
    expect((await loadAll(a.id)).projection?.start).toBe("111111"); root.unmount();
  });
  it("unlinks repeating plans when their account is deleted, so they can be paid again", async () => {
    const p = await createProfile("DelAcc"); await addItem(p.id, { kind: "asset", type: "cheque", name: "Bank", isAccount: true }, "2026-01-01", 1000_00);
    const acc = (await loadAll(p.id)).items[0].id;
    await (await profileStore<Tx>(p.id, "transactions")).put({ id: "t", date: "2026-01-02", type: "expense", accountId: acc, category: "", amount: 10_00, description: "", createdAt: "1" });
    await (await profileStore<Planned>(p.id, "recurring")).put({ id: "r", kind: "expense", name: "Rent", amount: 5000_00, frequency: "monthly", accountId: acc, startDate: "2026-01-05" });
    await deleteItem(p.id, acc);
    const d = await loadAll(p.id);
    expect(d.items).toEqual([]); expect(d.txs).toEqual([]);
    expect(d.planned[0]).toMatchObject({ id: "r", name: "Rent", amount: 5000_00 });
    expect(d.planned[0].accountId).toBeUndefined(); expect(d.planned[0].startDate).toBeUndefined();
  });
});
