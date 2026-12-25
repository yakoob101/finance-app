// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { Main } from "../src/ui/Main";
import { createProfile, listProfiles, getActiveProfileId, setActiveProfile } from "../src/core/profiles";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
describe("profile switcher", () => {
  it("shows a visible dropdown listing every profile and switches between them", async () => {
    const a = await createProfile("Alpha"), b = await createProfile("Beta");
    const box = document.createElement("div"); document.body.append(box);
    const refresh = vi.fn(); const root = createRoot(box);
    await act(async () => { root.render(<Main pid={a.id} profiles={await listProfiles()} refresh={refresh} onNew={() => {}} />); });
    await vi.waitFor(() => expect(box.querySelector("select")).toBeTruthy());
    const sel = box.querySelector("select") as HTMLSelectElement;
    expect(sel.closest(".sr")).toBeNull();                       // must not be inside the hidden class
    expect([...sel.options].map(o => o.text)).toEqual(["Alpha", "Beta"]);
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(sel, b.id); sel.dispatchEvent(new Event("change", { bubbles: true })); });
    await vi.waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(await getActiveProfileId()).toBe(b.id);
    await setActiveProfile(a.id); root.unmount();
  });
});
