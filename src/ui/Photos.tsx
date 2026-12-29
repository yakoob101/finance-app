import { useEffect, useRef, useState } from "react";
import type { Item, Photo } from "../core/model";
import { profileStore } from "../core/profiles";
import { uid, nowISO } from "../data";
import { fileToDataUrl } from "./imageResize";
export const MAX_PHOTOS = 8, MAX_BYTES = 15 * 1024 * 1024;

export function Photos({ pid, item, onChange }: { pid: string; item: Item; onChange?: () => void }) {
  const [list, setList] = useState<Photo[]>([]), [err, setErr] = useState(""), [big, setBig] = useState<Photo | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null), opener = useRef<HTMLElement | null>(null);
  const store = () => profileStore<Photo>(pid, "photos");
  const load = async () => setList((await (await store()).allBy("itemId", item.id)).sort((a, b) => a.createdAt.localeCompare(b.createdAt)));
  useEffect(() => { load(); }, [item.id]);
  useEffect(() => {
    if (!big) { const el = opener.current; opener.current = null; el?.focus(); return; }
    closeRef.current?.focus();
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") setBig(null); else if (e.key === "Tab") { e.preventDefault(); closeRef.current?.focus(); } };
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  }, [big]);
  const add = async (files: FileList | null) => {
    if (!files) return; let n = list.length, msg = "";
    for (const f of Array.from(files)) {
      if (!f.type.startsWith("image/")) { msg = `"${f.name}" is not an image.`; continue; }
      if (f.size > MAX_BYTES) { msg = `"${f.name}" is over 15 MB.`; continue; }
      if (n >= MAX_PHOTOS) { msg = `Up to ${MAX_PHOTOS} photos per asset.`; break; }
      try { await (await store()).put({ id: uid(), itemId: item.id, name: f.name, dataUrl: await fileToDataUrl(f), createdAt: nowISO() }); n++; } catch (e) { msg = `Could not add "${f.name}": ${(e as Error).message || "could not read it"}`; }
    }
    setErr(msg); await load(); onChange?.();
  };
  return <div className="photos"><h3>Photos</h3>
    <p className="hint">Photos stay on this device. They are resized to save space. Up to {MAX_PHOTOS} per asset.</p>
    <label className="filebtn">Add photos<input type="file" accept="image/*" multiple onChange={e => { add(e.target.files); e.target.value = ""; }} /></label>
    {err && <p className="err" role="alert">{err}</p>}
    <ul className="thumbs">{list.map(p => <li key={p.id}><button className="ghost" onClick={() => { opener.current = document.activeElement as HTMLElement | null; setBig(p); }} aria-label={`Enlarge ${p.name}`}><img src={p.dataUrl} alt={p.name} /></button>
      <button className="ghost" onClick={async () => { await (await store()).delete(p.id); await load(); onChange?.(); }} aria-label={`Remove ${p.name}`}>Remove</button></li>)}</ul>
    {big && <div className="overlay" role="dialog" aria-modal="true" aria-label={big.name} onClick={() => setBig(null)}><img src={big.dataUrl} alt={big.name} /><button ref={closeRef} onClick={e => { e.stopPropagation(); setBig(null); }}>Close</button></div>}
  </div>;
}
