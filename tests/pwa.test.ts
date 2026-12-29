import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(p, "utf8");

describe("service worker updates and cache limits", () => {
  it("versions the cache, caps its size, and only activates an update when the user asks", () => {
    const sw = read("public/sw.js");
    expect(sw).toMatch(/CACHE_VERSION\s*=\s*"my-money-v\d+"/);
    expect(sw).toMatch(/MAX_CACHE_ENTRIES\s*=\s*\d+/);
    expect(sw).toContain("caches.keys()");
    expect(sw).toContain("caches.delete(");
    // The only skipWaiting() call is inside the message handler, after the user clicks Reload to update.
    expect(sw.indexOf("skipWaiting()")).toBeGreaterThan(sw.indexOf('addEventListener("message"'));
    expect(sw.slice(sw.indexOf('addEventListener("message"'), sw.indexOf("skipWaiting()"))).toContain("SKIP_WAITING");
  });
  it("asks the user before reloading into the new version", () => {
    const main = read("src/main.tsx");
    expect(main).toContain("A new version of My Money is ready.");
    expect(main).toContain("Reload to update");
    expect(main).toContain("SKIP_WAITING");
    expect(main).toContain("controllerchange");
  });
});
