/** Target size of one stored photo (binary bytes, before base64), so backups stay a sensible size. */
export const MAX_PHOTO_BYTES = 300 * 1024;
export function dataUrlBytes(url: string): number {
  const comma = url.indexOf(",");
  if (comma < 0) return url.length;
  const body = url.slice(comma + 1), pad = body.endsWith("==") ? 2 : body.endsWith("=") ? 1 : 0;
  return Math.max(0, Math.floor((body.length * 3) / 4) - pad);
}
/** Resizes an image to at most `max` pixels on its longest side and returns a JPEG data URL, shrinking further until it fits `maxBytes`. */
export async function fileToDataUrl(file: File, max = 1280, maxBytes = MAX_PHOTO_BYTES): Promise<string> {
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const natural = Math.max(bmp.width, bmp.height, 1);
    let longest = Math.min(max, natural);
    for (let attempt = 0; attempt < 6; attempt++) {
      const k = Math.min(1, longest / natural), c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
      c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
      for (const quality of [0.8, 0.65]) {
        const url = c.toDataURL("image/jpeg", quality);
        if (dataUrlBytes(url) <= maxBytes) return url;
      }
      longest = Math.round(longest * 0.75);
      if (longest < 240) break;
    }
    throw new Error("This photo is still too big after resizing. Try a smaller or simpler image.");
  } finally { bmp.close?.(); }
}
