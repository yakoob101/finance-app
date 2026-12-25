import { describe, it, expect } from "vitest";
import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";

// Windows and macOS ignore letter case in file names, so "photos.ts" and "Photos.tsx" can be mixed up there.
const walk = (dir: string): string[] => readdirSync(dir).flatMap(n => (statSync(join(dir, n)).isDirectory() ? walk(join(dir, n)) : [join(dir, n)]));
describe("file names", () => {
  it("no two files in a folder share a name apart from case or extension", () => {
    const seen = new Map<string, string>(), clashes: string[] = [];
    for (const f of [...walk("src"), ...walk("tests")]) {
      const key = f.replace(/\.[^./\\]+$/, "").toLowerCase();
      if (seen.has(key)) clashes.push(`${seen.get(key)} <-> ${f}`); else seen.set(key, f);
    }
    expect(clashes).toEqual([]);
  });
});
