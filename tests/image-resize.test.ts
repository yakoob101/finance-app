// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { dataUrlBytes, fileToDataUrl, MAX_PHOTO_BYTES } from "../src/ui/imageResize";

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const fakeCanvas = (bytes: (w: number, h: number, quality: number) => number) => {
  const sizes: [number, number][] = [];
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ drawImage: vi.fn() } as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockImplementation(function (this: HTMLCanvasElement, _type?: string, quality?: number) {
    sizes.push([this.width, this.height]);
    const n = bytes(this.width, this.height, quality ?? 0.8);
    return "data:image/jpeg;base64," + "A".repeat(Math.ceil(n * 4 / 3));
  });
  return sizes;
};

describe("photo compression and limits", () => {
  it("measures the binary bytes behind a data URL", () => {
    expect(dataUrlBytes("data:image/jpeg;base64,AAAA")).toBe(3);
    expect(dataUrlBytes("data:image/jpeg;base64,AA==")).toBe(1);
    expect(dataUrlBytes("data:image/jpeg;base64,AAA=")).toBe(2);
    expect(dataUrlBytes("nonsense")).toBe(8);
  });

  it("resizes and re-compresses a large photo until it fits the size limit", async () => {
    const close = vi.fn();
    vi.stubGlobal("createImageBitmap", vi.fn(async () => ({ width: 4000, height: 3000, close })));
    const sizes = fakeCanvas((w, h, q) => Math.floor(w * h * q * 0.5));
    const url = await fileToDataUrl(new File(["x"], "big.jpg", { type: "image/jpeg" }));
    expect(url.startsWith("data:image/jpeg;base64,")).toBe(true);
    expect(dataUrlBytes(url)).toBeLessThanOrEqual(MAX_PHOTO_BYTES);
    expect(sizes[0]).toEqual([1280, 960]);                         // no upscaling, stays within 1280 px
    expect(sizes.length).toBeGreaterThan(2);                       // needed at least one shrink after resizing
    expect(sizes[sizes.length - 1][0]).toBeLessThan(1280);
    expect(close).toHaveBeenCalled();
  });

  it("keeps small photos as they are and rejects photos that cannot be made small enough", async () => {
    vi.stubGlobal("createImageBitmap", vi.fn(async () => ({ width: 300, height: 200, close: vi.fn() })));
    let sizes = fakeCanvas(() => 1000);
    expect(dataUrlBytes(await fileToDataUrl(new File(["x"], "small.jpg", { type: "image/jpeg" })))).toBe(1000);
    expect(sizes).toEqual([[300, 200]]);

    vi.restoreAllMocks();
    fakeCanvas(() => 10_000_000);
    await expect(fileToDataUrl(new File(["x"], "huge.jpg", { type: "image/jpeg" }))).rejects.toThrow(/too big after resizing/);
  });
});
