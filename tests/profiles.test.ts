import { describe, it, expect } from "vitest";
import { createProfile, listProfiles, renameProfile, setActiveProfile, getActiveProfileId, deleteProfile, profileStore } from "../src/core/profiles";

describe("profiles", () => {
  it("creates, activates first profile, rejects duplicates and blanks", async () => {
    const a = await createProfile("Me");
    expect(await getActiveProfileId()).toBe(a.id);
    await expect(createProfile("me")).rejects.toThrow();
    await expect(createProfile("  ")).rejects.toThrow();
  });
  it("keeps each profile's data isolated", async () => {
    const [a, b] = [(await listProfiles())[0], await createProfile("Partner")];
    await (await profileStore<{ id: string; v: number }>(a.id, "accounts")).put({ id: "acc1", v: 1 });
    expect(await (await profileStore(b.id, "accounts")).all()).toEqual([]);
    expect((await (await profileStore(a.id, "accounts")).all()).length).toBe(1);
  });
  it("switches and renames", async () => {
    const [a, b] = await listProfiles();
    await setActiveProfile(b.id);
    expect(await getActiveProfileId()).toBe(b.id);
    await renameProfile(a.id, "Me (main)");
    expect((await listProfiles())[0].name).toBe("Me (main)");
    await expect(renameProfile(a.id, "partner")).rejects.toThrow(/already exists/);
    await expect(renameProfile(a.id, "  ")).rejects.toThrow();
    expect((await listProfiles())[0].name).toBe("Me (main)");
  });
  it("deleting a profile erases its data and moves active to another", async () => {
    const [a, b] = await listProfiles();
    await deleteProfile(b.id);
    expect((await listProfiles()).map(p => p.id)).toEqual([a.id]);
    expect(await getActiveProfileId()).toBe(a.id);
    expect(await (await profileStore(b.id, "accounts")).all()).toEqual([]);
  });
  it("puts the profile back if its database cannot be deleted", async () => {
    const p = await createProfile("Blocked");
    await (await profileStore<{ id: string }>(p.id, "accounts")).put({ id: "a" });
    await setActiveProfile(p.id);
    const raw = await new Promise<IDBDatabase>((res, rej) => {
      const r = indexedDB.open(`fin-profile-${p.id}`);
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    });
    await expect(deleteProfile(p.id)).rejects.toThrow(/Another tab/);
    expect((await listProfiles()).some(x => x.id === p.id)).toBe(true);
    expect(await getActiveProfileId()).toBe(p.id);
    // The other tab's open connection still sees the data untouched.
    const rows = await new Promise<unknown[]>((res, rej) => { const r = raw.transaction("accounts").objectStore("accounts").getAll(); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    expect(rows).toEqual([{ id: "a" }]);
    raw.close();
    await new Promise(r => setTimeout(r, 0));
    await deleteProfile(p.id);
    expect((await listProfiles()).some(x => x.id === p.id)).toBe(false);
    expect(await getActiveProfileId()).not.toBe(p.id);
  });
});
