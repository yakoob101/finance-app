import { describe, it, expect } from "vitest";
import { createProfile, profileStore } from "../src/core/profiles";
import { loadAll } from "../src/data";
import type { Item } from "../src/core/model";

describe("the order of your accounts", () => {
  it("follows the order you created them, then the name, every time", async () => {
    const p = await createProfile("Order"), s = await profileStore<Item>(p.id, "accounts"), mk = (id: string, name: string, createdAt: string): Item => ({ id, kind: "asset", type: "cheque", name, isAccount: true, createdAt });
    for (const i of [mk("z", "Third", "2026-01-03T10:00:00.000Z"), mk("a", "First", "2026-01-01T10:00:00.000Z"), mk("m", "Beta", "2026-01-02T10:00:00.000Z"), mk("k", "Alpha", "2026-01-02T10:00:00.000Z")]) await s.put(i);
    expect((await loadAll(p.id)).items.map(i => i.name)).toEqual(["First", "Alpha", "Beta", "Third"]);
  });
});
