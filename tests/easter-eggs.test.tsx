// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import App from "../src/App";
import { createProfile, listProfiles, setActiveProfile, profileStore } from "../src/core/profiles";
import { addItem } from "../src/data";
import type { Settings } from "../src/core/model";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | null = null, box: HTMLElement | null = null;
afterEach(() => { act(() => root?.unmount()); root = null; box?.remove(); box = null; document.body.innerHTML = ""; delete document.body.dataset.theme; localStorage.clear(); vi.restoreAllMocks(); });

const settings = (name: string): Settings => ({ id: "settings", name, incomeAmount: 0, incomePeriod: "monthly", tutorialDone: true });
const setup = async (name: string) => { const p = await createProfile(name); await (await profileStore<Settings>(p.id, "settings")).put(settings(name)); await setActiveProfile(p.id); return p; };
const render = async () => { box = document.createElement("div"); document.body.append(box); root = createRoot(box); await act(async () => { root!.render(<App />); }); await vi.waitFor(() => expect(box!.querySelector(".big")).toBeTruthy()); return box; };
const click = async (el: Element) => { await act(async () => { (el as HTMLElement).click(); }); };

describe("easter eggs", () => {
  it("highlights 6 then 7 in visible text and the egg toggle turns it off and back on", async () => {
    await setup("Egg67"); const b = await render();
    const p = document.createElement("p"); p.textContent = "R1 267,00 and 6 7";
    await act(async () => { document.body.append(p); });
    await vi.waitFor(() => expect(document.querySelectorAll(".easter-egg-1").length).toBe(4));
    expect([...document.querySelectorAll(".easter-egg-1")].map(e => e.textContent)).toEqual(["6", "7", "6", "7"]);
    await click(b.querySelector(".egg-toggle")!);
    await vi.waitFor(() => expect(document.querySelectorAll(".easter-egg-1").length).toBe(0));
    expect(localStorage.getItem("easter-eggs-enabled")).toBe("false");
    expect(p.textContent).toBe("R1 267,00 and 6 7");
    await click(b.querySelector(".egg-toggle")!);
    await vi.waitFor(() => expect(document.querySelectorAll(".easter-egg-1").length).toBe(4));
    expect(localStorage.getItem("easter-eggs-enabled")).toBe("true");
  });

  it("shows a celebrity net worth in dollars, drops 18 bills, and asks for a new name when turned off", async () => {
    const p = await setup("Elon Musk"); const b = await render();
    const big = b.querySelector(".big")!;
    expect(big.textContent).toBe("$500,000,000,000"); expect(big.classList.contains("celebrity-networth")).toBe(true);
    await click(big);
    expect(b.querySelectorAll(".money-bill.money").length).toBe(18);
    const prompt = vi.spyOn(window, "prompt").mockReturnValue("Elon");
    await click(b.querySelector(".egg-toggle")!);
    await vi.waitFor(() => expect(localStorage.getItem("easter-eggs-enabled")).toBe("false"));
    expect(prompt).toHaveBeenCalledTimes(1);
    await vi.waitFor(async () => expect((await listProfiles()).find(x => x.id === p.id)!.name).toBe("Elon"));
    await vi.waitFor(() => expect(b.querySelector(".big")!.textContent!.replace(/\s/g, "")).toBe("R0,00"));
    expect(b.querySelector(".big")!.classList.contains("celebrity-networth")).toBe(false);
  });

  it("remembers the old name when renaming to a celebrity and restores it when eggs are turned off", async () => {
    const p = await setup("Regular"); const b = await render();
    const prompt = vi.spyOn(window, "prompt").mockReturnValue("Elon Musk");
    (b.querySelector("details.menu") as HTMLDetailsElement).open = true;
    await click([...b.querySelectorAll(".menu-body button")].find(x => x.textContent === "Rename profile")!);
    await vi.waitFor(() => expect(b.querySelector(".big")!.textContent).toBe("$500,000,000,000"));
    expect(prompt).toHaveBeenCalledTimes(1);
    await click(b.querySelector(".egg-toggle")!);
    await vi.waitFor(async () => expect((await listProfiles()).find(x => x.id === p.id)!.name).toBe("Regular"));
    await vi.waitFor(() => expect(b.querySelector(".big")!.textContent!.replace(/\s/g, "")).toBe("R0,00"));
    expect(prompt).toHaveBeenCalledTimes(1);
  });

  it("turns the app dark for Batman and drops batarangs instead of money", async () => {
    await setup("Batman"); const b = await render();
    expect(document.body.dataset.theme).toBe("dark-knight");
    expect(b.querySelector(".app")!.getAttribute("data-theme")).toBe("dark-knight");
    await click(b.querySelector(".big")!);
    expect(b.querySelectorAll(".money-bill.batarang").length).toBe(18);
    expect(b.querySelectorAll(".money-bill.money").length).toBe(0);
  });

  it("shows the empty-dashboard messages, rocks at zero, bills when positive and flames when negative", async () => {
    await setup("Nothing"); let b = await render();
    expect(b.querySelector(".biggest-empty-message")!.textContent).toBe("DID u just enter nothing during setup? :(");
    await click(b.querySelector(".big")!);
    expect(b.querySelectorAll(".money-bill.rock").length).toBe(18);
    act(() => root?.unmount()); b.remove(); root = null; box = null; document.body.innerHTML = "";

    const rich = await setup("OnlyAsset"); await addItem(rich.id, { kind: "asset", type: "cheque", name: "Bank", isAccount: true }, "2026-01-01", 100_00);
    b = await render();
    expect(b.querySelector(".biggest-asset-name")!.textContent).toBe("Bank");
    expect(b.querySelector(".biggest-liability-empty")!.textContent).toBe("DEBT FREEE");
    expect(b.querySelector(".biggest-empty-message")).toBeNull();
    await click(b.querySelector(".big")!);
    expect(b.querySelectorAll(".money-bill.money").length).toBe(18);
    act(() => root?.unmount()); b.remove(); root = null; box = null; document.body.innerHTML = "";

    const loan = await setup("OnlyLoan"); await addItem(loan.id, { kind: "liability", type: "loan", name: "Car loan", isAccount: false }, "2026-01-01", 500_00);
    b = await render();
    expect(b.querySelector(".biggest-asset-empty")!.textContent).toBe("BROKE MF");
    expect(b.querySelector(".biggest-liability-name")!.textContent).toBe("Car loan");
    expect(b.querySelector(".biggest-empty-message")).toBeNull();
    await click(b.querySelector(".big")!);
    expect(b.querySelectorAll(".money-bill.flame").length).toBe(18);
  });
});
