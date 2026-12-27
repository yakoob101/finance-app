// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { Onboarding } from "../src/ui/Onboarding";
import { listProfiles } from "../src/core/profiles";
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
    await act(async () => { const [n, a, , i] = inputs(); setField(n, "Test"); setField(a, "30"); setField(selects()[0], "5"); setField(i, "15000"); });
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
    expect(d.settings?.birthMonth).toBe(5);
    root.unmount();
  });
  it("removes the half-made profile if saving fails, so you can retry", async () => {
    const box = document.createElement("div"); document.body.append(box);
    const onDone = vi.fn(); const root = createRoot(box);
    await act(async () => { root.render(<Onboarding first onDone={onDone} />); });
    const click = async (label: string) => { const b = [...box.querySelectorAll("button")].find(x => x.textContent === label); expect(b, `button ${label}`).toBeTruthy(); await act(async () => { b!.click(); }); };
    const h1 = () => box.querySelector("h1")?.textContent, inputs = () => [...box.querySelectorAll("input")] as HTMLInputElement[], selects = () => [...box.querySelectorAll("select")] as HTMLSelectElement[];
    await click("Get started");
    await act(async () => { const [n, a, , i] = inputs(); setField(n, "Half"); setField(a, "30"); setField(selects()[0], "5"); setField(i, "15000"); });
    await click("Next");
    await act(async () => { setField(selects()[0], "tfsa"); }); await act(async () => { setField(inputs()[1], "2500"); }); await click("Add");
    await click("Next"); await click("Next"); await click("Next");
    mock.failAdd = true;
    try { await click("Finish"); await vi.waitFor(() => expect(box.querySelector('[role="alert"]')?.textContent).toContain("disk full")); } finally { mock.failAdd = false; }
    expect(h1()).toBe("About you"); expect(onDone).not.toHaveBeenCalled();
    expect((await listProfiles()).some(p => p.name === "Half")).toBe(false);
    root.unmount();
  });
});
