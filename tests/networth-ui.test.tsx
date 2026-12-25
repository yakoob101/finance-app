// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { Main } from "../src/ui/Main";
import { createProfile, listProfiles, profileStore } from "../src/core/profiles";
import { addItem, loadAll } from "../src/data";
import type { Tx } from "../src/core/transactions";
import { today } from "../src/ui/common";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
describe("net worth on the overview", () => {
  it("includes transactions recorded after an account's value", async () => {
    const p = await createProfile("NW");
    await addItem(p.id, { kind: "asset", type: "cheque", name: "Cheque", isAccount: true }, today(), 1000_00);
    const acc = (await loadAll(p.id)).items[0];
    await new Promise(r => setTimeout(r, 5));
    const t: Tx = { id: "t1", date: today(), type: "expense", accountId: acc.id, category: "", amount: 250_00, description: "Lunch", createdAt: new Date().toISOString() };
    await (await profileStore<Tx>(p.id, "transactions")).put(t);
    const box = document.createElement("div"); document.body.append(box); const root = createRoot(box);
    await act(async () => { root.render(<Main pid={p.id} profiles={await listProfiles()} refresh={() => {}} onNew={() => {}} />); });
    await vi.waitFor(() => expect(box.querySelector(".big")).toBeTruthy());
    expect(box.querySelector(".big")!.textContent!.replace(/\s/g, "")).toContain("750,00");   // R1 000 - R250
    await act(async () => { ([...box.querySelectorAll("nav button")].find(b => b.textContent === "Assets") as HTMLButtonElement).click(); });
    expect(box.textContent).toContain(`Last change ${today()}`);                        // dates of changes are shown on each item
    await act(async () => { [...box.querySelectorAll("button")].find(b => b.textContent === "Update value / history")!.click(); });
    expect(box.textContent).toContain("Value recorded"); expect(box.textContent).toContain("expense: Lunch"); expect(box.textContent).toContain("Entered");
    root.unmount();
  });
});
