// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { Photos } from "../src/ui/Photos";
import { Depreciation } from "../src/ui/Depreciation";
import { createProfile, profileStore } from "../src/core/profiles";
import { PROFILE_STORES } from "../src/core/storage";
import type { Item, Photo } from "../src/core/model";

vi.mock("../src/ui/imageResize", () => ({ fileToDataUrl: async (f: File) => `data:image/jpeg;base64,${btoa(f.name)}` }));
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const mount = async (el: JSX.Element) => { const box = document.createElement("div"); document.body.append(box); const root = createRoot(box); await act(async () => { root.render(el); }); return { box, root }; };
const click = async (box: HTMLElement, text: string) => act(async () => { [...box.querySelectorAll("button")].find(b => b.textContent === text)!.click(); });

describe("Depreciation calculator", () => {
  it("estimates the value and passes it on when recorded", async () => {
    let got = -1; const { box, root } = await mount(<Depreciation currentValue={100_000_00} onRecord={v => { got = v; }} />);
    expect(box.textContent).toContain("Estimated value today"); const tables = box.querySelectorAll("table"); expect(tables[tables.length - 1].querySelectorAll("tbody tr").length).toBe(6);   // the chart has its own table too
    await click(box, "Record this as today's value"); expect(got).toBe(100_000_00);     // bought today = no loss yet
    root.unmount();
  });
});
describe("Asset photos", () => {
  it("adds, shows and removes a photo", async () => {
    const p = await createProfile("Ph"), item: Item = { id: "car", kind: "asset", type: "vehicle", name: "Car", isAccount: false, createdAt: "" };
    const { box, root } = await mount(<Photos pid={p.id} item={item} />);
    const input = box.querySelector('input[type="file"]') as HTMLInputElement;
    const f = new File(["x"], "front.jpg", { type: "image/jpeg" }), bad = new File(["x"], "notes.txt", { type: "text/plain" });
    Object.defineProperty(input, "files", { value: [f, bad], configurable: true });
    await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
    await vi.waitFor(() => expect(box.querySelector(".thumbs img")).toBeTruthy());
    expect(box.querySelectorAll(".thumbs img").length).toBe(1); expect(box.querySelector(".err")!.textContent).toContain("not an image");
    await act(async () => { (box.querySelector('button[aria-label="Remove front.jpg"]') as HTMLButtonElement).click(); });
    await vi.waitFor(() => expect(box.querySelector(".thumbs img")).toBeNull());
    root.unmount();
  });
  it("loads only this item's photos after upgrading an older database", async () => {
    const p = await createProfile("PhOld"), item: Item = { id: "car", kind: "asset", type: "vehicle", name: "Car", isAccount: false, createdAt: "" };
    await new Promise<void>((res, rej) => {
      const r = indexedDB.open(`fin-profile-${p.id}`, 1);
      r.onupgradeneeded = () => PROFILE_STORES.forEach(s => r.result.createObjectStore(s, { keyPath: "id" }));
      r.onsuccess = () => {
        const db = r.result, tx = db.transaction("photos", "readwrite"), ps = tx.objectStore("photos");
        ps.put({ id: "p1", itemId: "car", name: "mine.jpg", dataUrl: "data:image/jpeg;base64,AA==", createdAt: "1" });
        ps.put({ id: "p2", itemId: "other", name: "other.jpg", dataUrl: "data:image/jpeg;base64,AA==", createdAt: "1" });
        tx.oncomplete = () => { db.close(); res(); }; tx.onerror = () => rej(tx.error);
      };
      r.onerror = () => rej(r.error);
    });
    const { box, root } = await mount(<Photos pid={p.id} item={item} />);
    await vi.waitFor(() => expect(box.querySelector(".thumbs img")).toBeTruthy());
    expect(box.querySelectorAll(".thumbs img").length).toBe(1); expect(box.querySelector(".thumbs img")!.getAttribute("alt")).toBe("mine.jpg");
    root.unmount();
  });
  it("opens the enlarged photo as a labelled dialog, keeps focus inside it, and returns focus on Escape", async () => {
    const p = await createProfile("PhKeys"), item: Item = { id: "car", kind: "asset", type: "vehicle", name: "Car", isAccount: false, createdAt: "" };
    await (await profileStore<Photo>(p.id, "photos")).put({ id: "p1", itemId: "car", name: "front.jpg", dataUrl: "data:image/jpeg;base64,AA==", createdAt: "1" });
    const { box, root } = await mount(<Photos pid={p.id} item={item} />);
    await vi.waitFor(() => expect(box.querySelector(".thumbs img")).toBeTruthy());
    const enlarge = box.querySelector('button[aria-label="Enlarge front.jpg"]') as HTMLButtonElement;
    enlarge.focus();
    await act(async () => { enlarge.click(); });
    const dialog = box.querySelector('[role="dialog"]') as HTMLElement;
    expect(dialog.getAttribute("aria-modal")).toBe("true"); expect(dialog.getAttribute("aria-label")).toBe("front.jpg");
    expect(document.activeElement).toBe(dialog.querySelector("button"));
    await act(async () => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab" })); });
    expect(document.activeElement).toBe(dialog.querySelector("button"));
    await act(async () => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); });
    expect(box.querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(enlarge);
    root.unmount();
  });
});
