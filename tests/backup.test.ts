import { describe, it, expect } from "vitest";
import { createProfile, listProfiles, profileStore } from "../src/core/profiles";
import { PROFILE_STORES } from "../src/core/storage";
import { backupJson, createBackup, readBackup, restoreBackup, freeProfileName, BACKUP_FORMAT } from "../src/core/backup";
import { loadAll, loadPhotos, addItem, addValuation, deleteItem, restoreItem } from "../src/data";
import type { Photo, Settings, TaxDetails, ProjectionSettings } from "../src/core/model";
import type { MarketSettings } from "../src/core/market";
import { BUILTIN_RULES, type Rule } from "../src/core/rules";

describe("full backup and restore", () => {
  it("writes every store of every profile and restores them as new profiles", async () => {
    const a = await createProfile("Main");
    await addItem(a.id, { kind: "asset", type: "cheque", name: "Bank", isAccount: true }, "2026-01-02", 1000_00);
    const item = (await loadAll(a.id)).items[0];
    await addValuation(a.id, item.id, "2026-01-03", 1200_00);
    await (await profileStore<Photo>(a.id, "photos")).put({ id: "ph1", itemId: item.id, name: "pic.jpg", dataUrl: "data:image/jpeg;base64,AA==", createdAt: "1" });
    await (await profileStore<Settings>(a.id, "settings")).put({ id: "settings", name: "Main person", age: 30, birthMonth: 5, incomeAmount: 100, incomePeriod: "monthly", tutorialDone: true });
    await (await profileStore<TaxDetails>(a.id, "settings")).put({ id: "taxdetails", resident: "yes", tfsaEarlier: 0, tfsaThisYearOutside: 0, interestOutside: 0 });
    await (await profileStore<ProjectionSettings>(a.id, "settings")).put({ id: "projection", years: "20", start: "", contribution: "", freq: "monthly", timing: "end", escalation: "", inflation: "", rates: { conservative: "", middle: "", optimistic: "" }, accounts: ["savings", "tfsa", "ra"], fees: {} });
    await (await profileStore<MarketSettings>(a.id, "settings")).put({ id: "market", rates: {}, fx: {} });
    await (await profileStore<Rule>(a.id, "rules")).putMany(BUILTIN_RULES);
    await createProfile("Second");

    const text = await backupJson(), parsed = JSON.parse(text);
    expect(parsed.format).toBe(BACKUP_FORMAT);
    expect(parsed.profiles.map((p: { name: string }) => p.name)).toEqual(["Main", "Second"]);
    for (const s of PROFILE_STORES) expect(Array.isArray(parsed.profiles[0].stores[s])).toBe(true);
    expect(readBackup(text).profiles[0].stores.photos).toHaveLength(1);

    const made = await restoreBackup(text);
    expect(made.map(p => p.name)).toEqual(["Main (restored)", "Second (restored)"]);
    expect((await listProfiles()).map(p => p.name)).toEqual(["Main", "Second", "Main (restored)", "Second (restored)"]);

    const restored = await loadAll(made[0].id), original = await loadAll(a.id);
    expect(restored.items.map(i => i.name)).toEqual(["Bank"]);
    expect(restored.vals).toEqual(original.vals);
    expect(restored.settings).toEqual(original.settings);
    expect(restored.rules).toEqual(original.rules);
    expect(await loadPhotos(made[0].id)).toHaveLength(1);
  });

  it("never overwrites existing profiles and avoids duplicate names", async () => {
    await createProfile("Home");
    const made = await restoreBackup(await backupJson());
    expect(made.map(p => p.name)).toContain("Home (restored)");
    const again = await restoreBackup(await backupJson());
    expect(again.map(p => p.name)).toContain("Home (restored 2)");
    expect(new Set(again.map(p => p.name.toLowerCase())).size).toBe(again.length);

    const taken = new Set(["home"]);
    expect(freeProfileName("Home", taken)).toBe("Home (restored)");
    expect(freeProfileName("Home", taken)).toBe("Home (restored 2)");
    expect(freeProfileName("  ", taken)).toBe("Restored profile");

    for (const len of [80, 70]) {
      const long = "x".repeat(len), names = new Set([long]), got = freeProfileName(long, names);
      expect(got).not.toBe(long); expect(got.length).toBeLessThanOrEqual(80); expect(got.endsWith(" (restored)")).toBe(true); expect(names.has(got)).toBe(true);
      const again = freeProfileName(long, names);
      expect(again).not.toBe(got); expect(again.length).toBeLessThanOrEqual(80); expect(again.endsWith(" (restored 2)")).toBe(true); expect(names.has(again)).toBe(true);
    }
  });

  it("refuses files that are not complete backups before writing anything", async () => {
    const before = (await listProfiles()).length;
    expect(() => readBackup("not json")).toThrow(/not valid JSON/);
    expect(() => readBackup(JSON.stringify({ format: "something-else" }))).toThrow(/not a My Money backup/);
    expect(() => readBackup(JSON.stringify({ format: BACKUP_FORMAT, version: 99, profiles: [] }))).toThrow(/different version/);
    const one = await createBackup();
    expect(() => readBackup(JSON.stringify({ ...one, profiles: [] }))).toThrow(/no profiles/);
    const damaged = JSON.parse(JSON.stringify(one));
    damaged.profiles[0].stores.photos = "oops";
    expect(() => readBackup(JSON.stringify(damaged))).toThrow(/damaged photos data/);
    damaged.profiles[0].stores.photos = [{ name: "no id" }];
    expect(() => readBackup(JSON.stringify(damaged))).toThrow(/damaged photos data/);
    const badAccount = JSON.parse(JSON.stringify(one)); badAccount.profiles[0].stores.accounts = [{ id: "a" }];
    expect(() => readBackup(JSON.stringify(badAccount))).toThrow(/damaged accounts data/);
    const loop = JSON.parse(JSON.stringify(one)); loop.profiles[0].stores.categories = [{ id: "a", name: "A", parentId: "a", kind: "expense", order: 0, createdAt: "" }];
    expect(() => readBackup(JSON.stringify(loop))).toThrow(/damaged categories data/);
    const orphan = JSON.parse(JSON.stringify(one)); orphan.profiles[0].stores.categories = [{ id: "a", name: "A", parentId: "missing", kind: "expense", order: 0, createdAt: "" }];
    expect(() => readBackup(JSON.stringify(orphan))).toThrow(/damaged categories data/);
    const goodCats = JSON.parse(JSON.stringify(one)); goodCats.profiles[0].stores.categories = [{ id: "p", name: "P", parentId: null, kind: "expense", order: 0, createdAt: "" }, { id: "c", name: "C", parentId: "p", kind: "expense", order: 0, createdAt: "" }];
    expect(() => readBackup(JSON.stringify(goodCats))).not.toThrow();
    const badSettings = JSON.parse(JSON.stringify(one)); badSettings.profiles[0].stores.settings = [{ id: "settings", name: "X" }, { id: "projection", years: "20" }];
    expect(() => readBackup(JSON.stringify(badSettings))).toThrow(/damaged settings data/);
    const badMarket = JSON.parse(JSON.stringify(one)); badMarket.profiles[0].stores.settings = [{ id: "market", rates: { repo: { value: 99 } }, fx: {} }];
    expect(() => readBackup(JSON.stringify(badMarket))).toThrow(/damaged settings data/);
    const badRule = JSON.parse(JSON.stringify(one)); badRule.profiles[0].stores.rules = [{ id: "r", accounts: ["tax"], title: "X", kind: "money" }];
    expect(() => readBackup(JSON.stringify(badRule))).toThrow(/damaged rules data/);
    await expect(restoreBackup("{}")).rejects.toThrow();
    expect((await listProfiles()).length).toBe(before);
  });

  it("can undo deleting an item with all its history", async () => {
    const p = await createProfile("Undo");
    await addItem(p.id, { kind: "asset", type: "cheque", name: "Bank", isAccount: true }, "2026-01-02", 500_00);
    const item = (await loadAll(p.id)).items[0];
    await addValuation(p.id, item.id, "2026-01-03", 600_00);
    await (await profileStore<Photo>(p.id, "photos")).put({ id: "ph1", itemId: item.id, name: "pic.jpg", dataUrl: "data:image/jpeg;base64,AA==", createdAt: "1" });
    const before = await loadAll(p.id);
    const snap = (await deleteItem(p.id, item.id))!;
    expect(snap.vals).toHaveLength(2);
    expect((await loadAll(p.id)).items).toHaveLength(0);
    expect((await loadAll(p.id)).vals).toHaveLength(0);
    await restoreItem(p.id, snap);
    expect((await loadAll(p.id)).items).toHaveLength(1);
    expect((await loadAll(p.id)).vals).toHaveLength(2);
    expect(await loadPhotos(p.id)).toHaveLength(1);
    expect((await loadAll(p.id)).vals).toEqual(before.vals);
  });
});
