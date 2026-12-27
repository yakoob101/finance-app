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
});
