// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { Onboarding } from "../src/ui/Onboarding";
import { listProfiles, createProfile } from "../src/core/profiles";
import { backupJson } from "../src/core/backup";
import { loadAll } from "../src/data";

const mock = vi.hoisted(() => ({ failAdd: false }));
vi.mock("../src/data", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/data")>();
  return { ...actual, addItem: async (...args: Parameters<typeof actual.addItem>) => { if (mock.failAdd) throw new Error("disk full"); return actual.addItem(...args); } };
});

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const setField = (el: HTMLInputElement | HTMLSelectElement, v: string) => {
  const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, v);
  el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
};

describe("onboarding flow", () => {
  it("completes every step, including after choosing a TFSA account, and saves the profile", async () => {
    const box = document.createElement("div"); document.body.append(box);
    const onDone = vi.fn(); const root = createRoot(box);
    await act(async () => { root.render(<Onboarding first onDone={onDone} />); });
    const click = async (label: string) => { const b = [...box.querySelectorAll("button")].find(x => x.textContent === label); expect(b, `button ${label}`).toBeTruthy(); await act(async () => { b!.click(); }); };
    const h1 = () => box.querySelector("h1")?.textContent;
    const inputs = () => [...box.querySelectorAll("input")] as HTMLInputElement[];
    const selects = () => [...box.querySelectorAll("select")] as HTMLSelectElement[];

    await click("Get started"); expect(h1()).toBe("About you");
    await act(async () => { const [n, y, i] = inputs(); setField(n, "Test"); setField(selects()[0], "5"); setField(y, "1990"); setField(i, "15000"); });
    await click("Next"); expect(h1()).toBe("Your accounts");
    await act(async () => { setField(selects()[0], "tfsa"); });
    await act(async () => { setField(inputs()[1], "2500"); });
    await click("Add"); expect(box.textContent!.replace(/\s/g, "")).toContain("2500,00");
    await click("Next"); expect(h1()).toBe("Other assets");          // crashed before the fix
    await click("Next"); expect(h1()).toBe("What you owe");
    await click("Next"); expect(h1()).toBe("Regular income and expenses");
    await click("Finish");
    await vi.waitFor(() => expect(onDone).toHaveBeenCalled());
    const p = (await listProfiles())[0];
    const d = await loadAll(p.id);
    expect(p.name).toBe("Test"); expect(d.items.length).toBe(1); expect(d.items[0].type).toBe("tfsa");
    expect(d.settings?.birthMonth).toBe(5); expect(d.settings?.birthYear).toBe(1990);
    root.unmount();
  });
  it("makes birth year required, because the tax checks use it", async () => {
    const box = document.createElement("div"); document.body.append(box);
    const root = createRoot(box);
    await act(async () => { root.render(<Onboarding first onDone={() => {}} />); });
    const click = async (label: string) => { const b = [...box.querySelectorAll("button")].find(x => x.textContent === label); await act(async () => { b!.click(); }); };
    const inputs = () => [...box.querySelectorAll("input")] as HTMLInputElement[];
    await click("Get started");
    await act(async () => { const [n, , i] = inputs(); setField(n, "NoYear"); setField(box.querySelector("select")!, "5"); setField(i, "0"); });
    await click("Next");
    expect(box.querySelector('[role="alert"]')?.textContent).toContain("birth year");
    expect(box.querySelector("h1")?.textContent).toBe("About you");
    root.unmount();
  });
  it("allows an unknown birth month and treats blank income as zero", async () => {
    const box = document.createElement("div"); document.body.append(box);
    const onDone = vi.fn(); const root = createRoot(box);
    await act(async () => { root.render(<Onboarding first onDone={onDone} />); });
    const click = async (label: string) => { const b = [...box.querySelectorAll("button")].find(x => x.textContent === label); expect(b, `button ${label}`).toBeTruthy(); await act(async () => { b!.click(); }); };
    await click("Get started");
    await act(async () => { const [n, y] = [...box.querySelectorAll("input")] as HTMLInputElement[]; setField(n, "Optional details"); setField(y, "1990"); });
    await click("Next"); expect(box.querySelector("h1")?.textContent).toBe("Your accounts");
    await click("Next"); await click("Next"); await click("Next"); await click("Finish");
    await vi.waitFor(() => expect(onDone).toHaveBeenCalled());
    const settings = (await loadAll((await listProfiles()).find(p => p.name === "Optional details")!.id)).settings;
    expect(settings?.birthMonth).toBeUndefined(); expect(settings?.incomeAmount).toBe(0);
    root.unmount();
  });
  it("does not create two profiles if Finish is pressed twice quickly", async () => {
    const box = document.createElement("div"); document.body.append(box);
    const onDone = vi.fn(); const root = createRoot(box);
    await act(async () => { root.render(<Onboarding first onDone={onDone} />); });
    const click = async (label: string) => { const b = [...box.querySelectorAll("button")].find(x => x.textContent === label); expect(b, `button ${label}`).toBeTruthy(); await act(async () => { b!.click(); }); };
    await click("Get started");
    await act(async () => { const [n, y, i] = [...box.querySelectorAll("input")] as HTMLInputElement[]; setField(n, "Twice"); setField(box.querySelector("select")!, "5"); setField(y, "1990"); setField(i, "0"); });
    await click("Next"); await click("Next"); await click("Next"); await click("Next");
    const fin = [...box.querySelectorAll("button")].find(x => x.textContent === "Finish") as HTMLButtonElement;
    await act(async () => { fin.click(); fin.click(); });
    await vi.waitFor(() => expect(onDone).toHaveBeenCalled());
    expect((await listProfiles()).filter(p => p.name === "Twice")).toHaveLength(1);
    root.unmount();
  });
  it("removes the half-made profile if saving fails, so you can retry", async () => {
    const box = document.createElement("div"); document.body.append(box);
    const onDone = vi.fn(); const root = createRoot(box);
    await act(async () => { root.render(<Onboarding first onDone={onDone} />); });
    const click = async (label: string) => { const b = [...box.querySelectorAll("button")].find(x => x.textContent === label); expect(b, `button ${label}`).toBeTruthy(); await act(async () => { b!.click(); }); };
    const h1 = () => box.querySelector("h1")?.textContent, inputs = () => [...box.querySelectorAll("input")] as HTMLInputElement[], selects = () => [...box.querySelectorAll("select")] as HTMLSelectElement[];
    await click("Get started");
    await act(async () => { const [n, y, i] = inputs(); setField(n, "Half"); setField(selects()[0], "5"); setField(y, "1990"); setField(i, "15000"); });
    await click("Next");
    await act(async () => { setField(selects()[0], "tfsa"); }); await act(async () => { setField(inputs()[1], "2500"); }); await click("Add");
    await click("Next"); await click("Next"); await click("Next");
    mock.failAdd = true;
    try { await click("Finish"); await vi.waitFor(() => expect(box.querySelector('[role="alert"]')?.textContent).toContain("disk full")); } finally { mock.failAdd = false; }
    expect(h1()).toBe("About you"); expect(onDone).not.toHaveBeenCalled();
    expect((await listProfiles()).some(p => p.name === "Half")).toBe(false);
    root.unmount();
  });
  it("shows which damaged entries were skipped before leaving a restored backup", async () => {
    await createProfile("Source");
    const data = JSON.parse(await backupJson());
    data.profiles[0].stores.categories = [{ id: "bad" }];
    const file = new File([JSON.stringify(data)], "backup.json", { type: "application/json" });
    const box = document.createElement("div"); document.body.append(box);
    const onDone = vi.fn(); const root = createRoot(box);
    await act(async () => { root.render(<Onboarding first onDone={onDone} />); });
    const input = box.querySelector('input[type="file"]') as HTMLInputElement;
    Object.defineProperty(input, "files", { value: [file], configurable: true });
    await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
    await vi.waitFor(() => expect(box.querySelector('[role="status"]')?.textContent).toContain("Skipped damaged entries: categories (1)."));
    expect(onDone).not.toHaveBeenCalled();
    await act(async () => { ([...box.querySelectorAll("button")].find(b => b.textContent === "Continue") as HTMLButtonElement).click(); });
    expect(onDone).toHaveBeenCalled();
    expect((await listProfiles()).some(p => p.name === "Source (restored)")).toBe(true);
    root.unmount();
  });
});
