// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import App from "../src/App";
import { exportRows, toCsv } from "../src/core/csv";
import type { Tx } from "../src/core/transactions";
import type { Item } from "../src/core/model";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const settle = () => act(async () => { await new Promise(r => setTimeout(r, 80)); });
describe("starting the app with nothing saved", () => {
  it("imports a file from the first screen and opens the dashboard with your data", async () => {
    const items: Item[] = [{ id: "a", kind: "asset", type: "cheque", name: "FNB cheque", isAccount: true, createdAt: "" }];
    const tx: Tx = { id: "1", date: "2026-05-10", type: "income", accountId: "a", category: "Salary", amount: 12_345_00, description: "Pay", createdAt: "1" };
    const box = document.createElement("div"); document.body.append(box); const root = createRoot(box);
    await act(async () => { root.render(<App />); }); await vi.waitFor(() => expect(box.querySelector("h1")?.textContent).toBe("Welcome to My Money"));
    await act(async () => { ([...box.querySelectorAll("button")].find(b => b.textContent === "Import a CSV file") as HTMLButtonElement).click(); }); await settle();
    const input = box.querySelector('input[type="file"]') as HTMLInputElement; Object.defineProperty(input, "files", { value: [new File([toCsv(exportRows([tx], items))], "tx.csv")], configurable: true });
    await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); }); await settle();
    await act(async () => { const el = box.querySelector(".form input") as HTMLInputElement; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, "Back again"); el.dispatchEvent(new Event("input", { bubbles: true })); });
    await act(async () => { ([...box.querySelectorAll("button")].find(b => /^Create profile/.test(b.textContent!)) as HTMLButtonElement).click(); });
    await vi.waitFor(() => expect(box.querySelector("nav")).toBeTruthy());                                       // the dashboard, not the setup screens
    await vi.waitFor(() => expect(box.querySelector(".big")!.textContent!.replace(/\s/g, "")).toContain("12345"));
    expect(box.querySelector('[role="dialog"]')).toBeNull();                                                      // no tutorial for someone who has used the app
    expect(box.textContent).toContain("Back again"); root.unmount();
  });
});
