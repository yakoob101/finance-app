import { useEffect, useId, useRef, useState } from "react";
import { fromDayNumber } from "../core/dates";
export interface ChartPoint { x: number; label: string; y: number; est?: boolean }
export interface Line { name: string; color: string; dashed?: boolean; points: ChartPoint[] }
const L = 74, R = 16, T = 14, B = 32, MAXZ = 30;
const compact = new Intl.NumberFormat("en-ZA", { style: "currency", currency: "ZAR", notation: "compact", maximumFractionDigits: 1 });
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export function niceTicks(min: number, max: number, n = 4): number[] {
  if (max === min) { max += 100; min -= 100; }
  const raw = (max - min) / n, mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map(m => m * mag).find(s => s >= raw) ?? raw;
  const lo = Math.floor(min / step) * step, hi = Math.ceil(max / step) * step, out: number[] = [];
  for (let v = lo; v <= hi + step / 2; v += step) out.push(v);
  return out;
}
const lastAtOrBefore = (l: Line, x: number) => l.points.reduce<ChartPoint | null>((b, p) => (p.x <= x && (!b || p.x >= b.x) ? p : b), null);

/** zoom: 1 = the whole range, 4 = a quarter of it. px/py: where the visible window sits (0 = start/bottom, 1 = end/top). */
type View = { zx: number; zy: number; px: number; py: number };
const FULL: View = { zx: 1, zy: 1, px: 0, py: 0 };
/** Changes a zoom level but keeps the middle of the visible window where it was. */
function rezoom(z: number, nz: number, p: number) { const f = 1 / z, nf = 1 / nz, c = p * (1 - f) + f / 2; return nf >= 1 ? 0 : clamp((c - nf / 2) / (1 - nf), 0, 1); }

export function LineChart({ lines, format, label, xMin, xMax }: { lines: Line[]; format: (c: number) => string; label: string; xMin?: number; xMax?: number }) {
  const clipId = "clip" + useId().replace(/\W/g, "");
  const box = useRef<HTMLDivElement>(null), svgRef = useRef<SVGSVGElement>(null), drag = useRef<{ x: number; y: number; px: number; py: number } | null>(null);
  const [size, setSize] = useState({ w: 680, h: 300 }), [view, setView] = useState<View>(FULL), [hover, setHover] = useState<number | null>(null);
  const viewRef = useRef(view); viewRef.current = view;
  const pts = lines.flatMap(l => l.points), hasData = pts.length > 0;

  useEffect(() => {   // the box can be resized by dragging its bottom-right corner
    const el = box.current; if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(es => { const r = es[0].contentRect; if (r.width > 0 && r.height > 0) setSize({ w: Math.round(r.width), h: Math.round(r.height) }); });
    ro.observe(el); return () => ro.disconnect();
  }, [hasData]);
  useEffect(() => {   // Ctrl + wheel (or pinch) zooms; Shift + wheel scrolls sideways. Plain wheel still scrolls the page.
    const el = svgRef.current; if (!el) return;
    const h = (e: WheelEvent) => {
      if (e.ctrlKey) { e.preventDefault(); const f = e.deltaY < 0 ? 1.25 : 0.8; setView(v => ({ zx: clamp(v.zx * f, 1, MAXZ), zy: clamp(v.zy * f, 1, MAXZ), px: rezoom(v.zx, clamp(v.zx * f, 1, MAXZ), v.px), py: rezoom(v.zy, clamp(v.zy * f, 1, MAXZ), v.py) })); }
      else if (e.shiftKey && viewRef.current.zx > 1) { e.preventDefault(); const d = Math.sign(e.deltaY || e.deltaX) * 0.05; setView(v => ({ ...v, px: clamp(v.px + d, 0, 1) })); }
    };
    el.addEventListener("wheel", h, { passive: false }); return () => el.removeEventListener("wheel", h);
  }, [hasData]);
  if (!hasData) return <p className="hint">No data in this period.</p>;

  const { w: W, h: H } = size, pw = Math.max(40, W - L - R), ph = Math.max(40, H - T - B);
  let x0 = xMin ?? Math.min(...pts.map(p => p.x)), x1 = xMax ?? Math.max(...pts.map(p => p.x));
  if (x0 === x1) { x0 -= 1; x1 += 1; }
  const tk = niceTicks(Math.min(...pts.map(p => p.y)), Math.max(...pts.map(p => p.y))), y0 = tk[0], y1 = tk[tk.length - 1];
  const fx = 1 / view.zx, fy = 1 / view.zy;
  const vx0 = x0 + view.px * (1 - fx) * (x1 - x0), vx1 = vx0 + fx * (x1 - x0), vy0 = y0 + view.py * (1 - fy) * (y1 - y0), vy1 = vy0 + fy * (y1 - y0);
  const sx = (x: number) => L + ((x - vx0) / (vx1 - vx0)) * pw, sy = (y: number) => T + (1 - (y - vy0) / (vy1 - vy0)) * ph;
  const yTicks = view.zy === 1 ? tk : niceTicks(vy0, vy1).filter(v => v >= vy0 && v <= vy1);
  const nx = Math.max(2, Math.min(4, Math.floor(vx1 - vx0) + 1));
  const xs = [...new Set(pts.map(p => p.x))].sort((a, b) => a - b), zoomed = view.zx > 1 || view.zy > 1;
  const near = (px: number) => { const x = vx0 + ((px - L) / pw) * (vx1 - vx0); return xs.reduce((b, v) => (Math.abs(v - x) < Math.abs(b - x) ? v : b), xs[0]); };
  const setZx = (z: number) => setView(v => { const nz = clamp(z, 1, MAXZ); return { ...v, zx: nz, px: rezoom(v.zx, nz, v.px) }; });
  const setZy = (z: number) => setView(v => { const nz = clamp(z, 1, MAXZ); return { ...v, zy: nz, py: rezoom(v.zy, nz, v.py) }; });
  const key = (e: React.KeyboardEvent) => {
    const i = xs.indexOf(hover ?? xs[xs.length - 1]);
    if (e.key === "ArrowLeft") setHover(xs[Math.max(0, i - 1)]); else if (e.key === "ArrowRight") setHover(xs[Math.min(xs.length - 1, i + 1)]); else if (e.key === "Escape") setHover(null);
  };
  const down = (e: React.PointerEvent<SVGSVGElement>) => { if (!zoomed) return; e.currentTarget.setPointerCapture?.(e.pointerId); drag.current = { x: e.clientX, y: e.clientY, px: view.px, py: view.py }; setHover(null); };
  const move = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect(), d = drag.current, k = r.width ? W / r.width : 1;
    if (d) {   // dragging moves the graph with the pointer
      const dx = (e.clientX - d.x) * k, dy = (e.clientY - d.y) * k;
      setView(v => ({ ...v, px: v.zx > 1 ? clamp(d.px - ((dx / pw) * fx) / (1 - fx), 0, 1) : v.px, py: v.zy > 1 ? clamp(d.py + ((dy / ph) * fy) / (1 - fy), 0, 1) : v.py }));
      return;
    }
    setHover(near((e.clientX - r.left) * k));
  };
  const dots = pts.length <= 120, inView = hover !== null && hover >= vx0 && hover <= vx1;
  return <div>
    <div className="chartbox" ref={box}>
      <svg ref={svgRef} width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} tabIndex={0} onKeyDown={key} style={{ cursor: zoomed ? "grab" : "default" }}
        onPointerDown={down} onPointerMove={move} onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }} onPointerLeave={() => { drag.current = null; setHover(null); }}>
        <defs><clipPath id={clipId}><rect x={L} y={T} width={pw} height={ph} /></clipPath></defs>
        {yTicks.map(v => <g key={v}><line x1={L} x2={W - R} y1={sy(v)} y2={sy(v)} className="grid" /><text x={L - 8} y={sy(v) + 4} textAnchor="end" className="axis">{compact.format(v / 100)}</text></g>)}
        {Array.from({ length: nx }, (_, i) => { const x = vx0 + (i * (vx1 - vx0)) / (nx - 1); return <text key={i} x={sx(x)} y={H - 8} textAnchor={i === 0 ? "start" : i === nx - 1 ? "end" : "middle"} className="axis">{fromDayNumber(x)}</text>; })}
        <g clipPath={`url(#${clipId})`}>
          {lines.map(l => { const p = [...l.points].sort((a, b) => a.x - b.x); return <g key={l.name}>
            {p.length > 1 && <polyline fill="none" stroke={l.color} strokeWidth={2.5} strokeDasharray={l.dashed ? "7 5" : undefined} strokeLinejoin="round" points={p.map(q => `${sx(q.x)},${sy(q.y)}`).join(" ")} />}
            {(dots || p.length === 1) && p.map(q => <circle key={q.x} cx={sx(q.x)} cy={sy(q.y)} r={3.5} stroke={l.color} strokeWidth={2} fill={q.est ? "var(--card)" : l.color} />)}</g>; })}
        </g>
        {inView && <line x1={sx(hover!)} x2={sx(hover!)} y1={T} y2={H - B} className="cursor" />}
      </svg>
      {inView && <div className="tipbox" style={{ left: `${(sx(hover!) / W) * 100}%`, transform: sx(hover!) > W * 0.6 ? "translateX(calc(-100% - 10px))" : "translateX(10px)" }}>
        <b>{fromDayNumber(hover!)}</b>{lines.map(l => { const p = lastAtOrBefore(l, hover!); return <div key={l.name}><span className="sw" style={{ background: l.color }} />{l.name}: {p ? format(p.y) : "—"}</div>; })}</div>}
    </div>
    <div className="zoombar">
      <label>Stretch across<input type="range" min={1} max={MAXZ} step={0.5} value={view.zx} onChange={e => setZx(Number(e.target.value))} /></label>
      <label>Stretch up/down<input type="range" min={1} max={MAXZ} step={0.5} value={view.zy} onChange={e => setZy(Number(e.target.value))} /></label>
      {view.zx > 1 && <label>Scroll across<input type="range" min={0} max={1} step={0.01} value={view.px} onChange={e => setView({ ...view, px: Number(e.target.value) })} /></label>}
      {view.zy > 1 && <label>Scroll up/down (left = lower values)<input type="range" min={0} max={1} step={0.01} value={view.py} onChange={e => setView({ ...view, py: Number(e.target.value) })} /></label>}
      <button className="ghost" onClick={() => setView(FULL)} disabled={!zoomed}>Reset view</button>
    </div>
    <p className="hint">Stretch the graph with the sliders, then scroll with the scroll sliders or by dragging the graph. Ctrl + mouse wheel zooms, and Shift + wheel scrolls sideways. Drag the bottom-right corner of the graph to resize it.</p>
    <p className="legend">{lines.map(l => <span key={l.name}><span className="sw" style={{ background: l.color }} />{l.name}</span>)}</p>
    <details><summary>View as table</summary><div className="wide"><table><thead><tr><th>Date</th>{lines.map(l => <th key={l.name}>{l.name}</th>)}</tr></thead><tbody>
      {xs.map(x => <tr key={x}><td>{fromDayNumber(x)}</td>{lines.map(l => { const p = lastAtOrBefore(l, x); return <td key={l.name}>{p ? format(p.y) : "—"}</td>; })}</tr>)}</tbody></table></div></details>
  </div>;
}
