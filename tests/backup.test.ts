import { describe, it, expect, vi, afterEach } from "vitest";
import { createProfile, listProfiles, profileStore } from "../src/core/profiles";
import { PROFILE_STORES, openMeta, Store } from "../src/core/storage";
import { backupJson, createBackup, readBackup, restoreBackup, freeProfileName, restoreSummary, listSnapshots, restoreSnapshot, saveSnapshot, backupNotice, markBackupExported, lastBackupAt, MAX_SNAPSHOTS, BACKUP_FORMAT } from "../src/core/backup";
import { loadAll, loadPhotos, addItem, addValuation, deleteItem, restoreItem } from "../src/data";
import type { Item, Photo, Settings, TaxDetails, ProjectionSettings, Goal } from "../src/core/model";
import type { MarketSettings } from "../src/core/market";
import { BUILTIN_RULES, type Rule } from "../src/core/rules";

afterEach(() => { vi.unstubAllGlobals(); });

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
    const savingsGoal: Goal = { id: "goal:emergency", name: "Emergency fund", target: 100_000, saved: 25_000, targetDate: "2027-03-01", createdAt: "2026-01-01" };
    await (await profileStore<Goal>(a.id, "settings")).put(savingsGoal);
    await (await profileStore<Rule>(a.id, "rules")).putMany(BUILTIN_RULES);
    await createProfile("Second");

    const text = await backupJson(), parsed = JSON.parse(text);
    expect(parsed.format).toBe(BACKUP_FORMAT);
    expect(parsed.profiles.map((p: { name: string }) => p.name)).toEqual(["Main", "Second"]);
    for (const s of PROFILE_STORES) expect(Array.isArray(parsed.profiles[0].stores[s])).toBe(true);
    expect(readBackup(text).profiles[0].stores.photos).toHaveLength(1);

    const made = await restoreBackup(text);
    expect(made.profiles.map(p => p.name)).toEqual(["Main (restored)", "Second (restored)"]);
    expect((await listProfiles()).map(p => p.name)).toEqual(["Main", "Second", "Main (restored)", "Second (restored)"]);

    const restored = await loadAll(made.profiles[0].id), original = await loadAll(a.id);
    expect(restored.items.map(i => i.name)).toEqual(["Bank"]);
    expect(restored.vals).toEqual(original.vals);
    expect(restored.settings).toEqual(original.settings);
    expect(restored.goals).toEqual([savingsGoal]);
    expect(restored.rules).toEqual(original.rules);
    expect(await loadPhotos(made.profiles[0].id)).toHaveLength(1);
  });

  it("never overwrites existing profiles and avoids duplicate names", async () => {
    await createProfile("Home");
    const made = await restoreBackup(await backupJson());
    expect(made.profiles.map(p => p.name)).toContain("Home (restored)");
    const again = await restoreBackup(await backupJson());
    expect(again.profiles.map(p => p.name)).toContain("Home (restored 2)");
    expect(new Set(again.profiles.map(p => p.name.toLowerCase())).size).toBe(again.profiles.length);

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

  it("skips damaged rows and reports them, but refuses files it cannot read at all", async () => {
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
    expect(readBackup(JSON.stringify(damaged)).profiles[0].stores.photos).toEqual([]);
    const badAccount = JSON.parse(JSON.stringify(one)); badAccount.profiles[0].stores.accounts = [{ id: "a" }];
    expect(readBackup(JSON.stringify(badAccount)).profiles[0].stores.accounts).toEqual([]);
    const loop = JSON.parse(JSON.stringify(one)); loop.profiles[0].stores.categories = [{ id: "a", name: "A", parentId: "a", kind: "expense", order: 0, createdAt: "" }, { id: "c", name: "C", parentId: "a", kind: "expense", order: 0, createdAt: "" }];
    expect(readBackup(JSON.stringify(loop)).profiles[0].stores.categories).toEqual([]);   // the loop and its child both go
    const orphan = JSON.parse(JSON.stringify(one)); orphan.profiles[0].stores.categories = [{ id: "a", name: "A", parentId: "missing", kind: "expense", order: 0, createdAt: "" }];
    expect(readBackup(JSON.stringify(orphan)).profiles[0].stores.categories).toEqual([]);
    const goodCats = JSON.parse(JSON.stringify(one)); goodCats.profiles[0].stores.categories = [{ id: "p", name: "P", parentId: null, kind: "expense", order: 0, createdAt: "" }, { id: "c", name: "C", parentId: "p", kind: "expense", order: 0, createdAt: "" }, { id: "bad", name: "Bad", parentId: "nope", kind: "expense", order: 0, createdAt: "" }];
    expect(readBackup(JSON.stringify(goodCats)).profiles[0].stores.categories.map(c => c.id)).toEqual(["p", "c"]);
    const badSettings = JSON.parse(JSON.stringify(one)); badSettings.profiles[0].stores.settings = [{ id: "settings", name: "X" }, { id: "projection", years: "20" }];
    expect(readBackup(JSON.stringify(badSettings)).profiles[0].stores.settings).toEqual([]);
    const badMarket = JSON.parse(JSON.stringify(one)); badMarket.profiles[0].stores.settings = [{ id: "market", rates: { repo: { value: 99 } }, fx: {} }];
    expect(readBackup(JSON.stringify(badMarket)).profiles[0].stores.settings).toEqual([]);
    const badRule = JSON.parse(JSON.stringify(one)); badRule.profiles[0].stores.rules = [{ id: "r", accounts: ["tax"], title: "X", kind: "money" }];
    expect(readBackup(JSON.stringify(badRule)).profiles[0].stores.rules).toEqual([]);

    const made = await restoreBackup(JSON.stringify(goodCats));
    expect(made.skipped).toEqual([{ store: "categories", count: 1 }]);
    expect(restoreSummary(made)).toContain("Skipped damaged entries: categories (1).");
    expect(restoreSummary({ profiles: [{ id: "x", name: "A" }], skipped: [] })).toBe("Restored 1 profile: A.");
    const countAfter = (await listProfiles()).length;
    await expect(restoreBackup("{}")).rejects.toThrow();
    expect((await listProfiles()).length).toBe(countAfter);
    expect(before).toBeGreaterThan(0);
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

describe("automatic snapshots and backup reminders", () => {
  it("keeps a snapshot before restoring, keeps only the last few, and can restore one", async () => {
    await (await new Store<{ id: string }>(await openMeta(), "snapshots")).deleteMany((await listSnapshots()).map(s => s.id));
    const p = await createProfile("SnapBase");
    await addItem(p.id, { kind: "asset", type: "cheque", name: "Bank", isAccount: true }, "2026-01-02", 100_00);
    const text = await backupJson();
    await restoreBackup(text);
    let snaps = await listSnapshots();
    expect(snaps).toHaveLength(1);
    expect(snaps[0].reason).toBe("Before restoring a backup");
    for (const reason of ["Test 1", "Test 2", "Test 3"]) {
      await new Promise(r => setTimeout(r, 2));
      await saveSnapshot(reason);
    }
    snaps = await listSnapshots();
    expect(snaps).toHaveLength(MAX_SNAPSHOTS);
    expect(snaps.map(s => s.reason)).toEqual(["Test 3", "Test 2", "Test 1"]);
    const test1 = snaps.find(s => s.reason === "Test 1")!;
    const made = await restoreSnapshot(test1.id);
    expect(made.profiles.length).toBeGreaterThan(0);
    expect(made.profiles[0].name).toMatch(/\(restored/);
    const restored = await loadAll(made.profiles.find(x => x.name.startsWith("SnapBase"))?.id ?? made.profiles[0].id);
    expect(restored.items.map(i => i.name)).toContain("Bank");
    await expect(restoreSnapshot("missing")).rejects.toThrow(/no longer available/);
    expect(await listSnapshots()).toHaveLength(MAX_SNAPSHOTS);
  });

  it("reminds you when the last backup was made, and nudges when it is old or missing", () => {
    const now = new Date("2026-12-29T12:00:00");
    expect(backupNotice(now, null)).toEqual({ text: "No backup has been exported on this device yet.", nudge: true });
    expect(backupNotice(now, "not a date")).toEqual({ text: "No backup has been exported on this device yet.", nudge: true });
    expect(backupNotice(now, "2026-12-29T06:00:00")).toEqual({ text: "Last backup was today.", nudge: false });
    expect(backupNotice(now, "2026-12-28T23:00:00")).toEqual({ text: "Last backup was yesterday.", nudge: false });
    expect(backupNotice(now, "2026-12-20T10:00:00")).toEqual({ text: "Last backup was 9 days ago.", nudge: true });

    const saved = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => { saved.set(k, String(v)); } });
    expect(lastBackupAt()).toBeNull();
    markBackupExported("2026-12-01T08:00:00.000Z");
    expect(lastBackupAt()).toBe("2026-12-01T08:00:00.000Z");
  });
});

describe("debt planner fields in backups", () => {
  it("keeps a liability's interest rate and minimum payment through backup and restore", async () => {
    const p = await createProfile("DebtBackup");
    await (await profileStore<Item>(p.id, "accounts")).put({ id: "c", kind: "liability", type: "credit-card", name: "Card", isAccount: false, rate: 21.5, minPayment: 500_00, createdAt: "2026-01-01" });
    const made = await restoreBackup(await backupJson()), restored = made.profiles.find(x => x.name.startsWith("DebtBackup"))!;
    expect(restored).toBeTruthy();
    const item = (await loadAll(restored.id)).items.find(i => i.name === "Card")!;
    expect(item).toMatchObject({ rate: 21.5, minPayment: 500_00 });
    expect(made.skipped).toEqual([]);
  });
});
