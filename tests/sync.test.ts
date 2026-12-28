// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { announceChange, subscribeChanges } from "../src/core/sync";

describe("multi-tab change notice", () => {
  it("writes a marker other tabs can hear, and only reacts to that marker", () => {
    let seen = 0;
    const off = subscribeChanges(() => { seen++; });
    announceChange();
    expect(localStorage.getItem("my-money-sync")).toBeTruthy();
    window.dispatchEvent(new StorageEvent("storage", { key: "my-money-sync" }));
    window.dispatchEvent(new StorageEvent("storage", { key: "unrelated-key" }));
    expect(seen).toBe(1);
    off();
    window.dispatchEvent(new StorageEvent("storage", { key: "my-money-sync" }));
    expect(seen).toBe(1);
  });
});
