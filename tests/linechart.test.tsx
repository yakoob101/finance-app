// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { LineChart, type Line } from "../src/ui/LineChart";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const line: Line = { name: "Value", color: "#0a6e8a", points: Array.from({ length: 11 }, (_, i) => ({ x: 20000 + i * 10, label: "", y: (i + 1) * 100_00 })) };   // 100 days, R100 -> R1 100
const mount = async (el: JSX.Element) => { const box = document.createElement("div"); document.body.append(box); const root = createRoot(box); await act(async () => { root.render(el); }); return { box, root }; };
const setRange = async (el: HTMLInputElement, v: string) => act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v); el.dispatchEvent(new Event("input", { bubbles: true })); });
const slider = (box: HTMLElement, label: string) => [...box.querySelectorAll("label")].find(l => l.textContent!.startsWith(label))?.querySelector("input") as HTMLInputElement | undefined;
const dates = (box: HTMLElement) => [...box.querySelectorAll("svg text.axis")].map(t => t.textContent!).filter(t => /^\d{4}-\d{2}-\d{2}$/.test(t));
const yLabels = (box: HTMLElement) => [...box.querySelectorAll("svg text.axis")].map(t => t.textContent!).filter(t => !/^\d{4}-/.test(t));

describe("graph stretching and scrolling", () => {
  it("stretching across narrows the visible dates, and scrolling moves them", async () => {
    const { box, root } = await mount(<LineChart lines={[line]} format={String} label="t" />);
    const full = dates(box); expect(slider(box, "Scroll across")).toBeUndefined();               // nothing to scroll yet
    await setRange(slider(box, "Stretch across")!, "4");
    const zoomed = dates(box); expect(zoomed[0] > full[0]).toBe(true); expect(zoomed[zoomed.length - 1] < full[full.length - 1]).toBe(true);   // zooms in on the middle
    await setRange(slider(box, "Scroll across")!, "1");
    const end = dates(box); expect(end[0] > full[0]).toBe(true); expect(end[end.length - 1]).toBe(full[full.length - 1]);
    await setRange(slider(box, "Scroll across")!, "0");
    const start = dates(box); expect(start[0]).toBe(full[0]); expect(start[start.length - 1] < full[full.length - 1]).toBe(true);
    root.unmount();
  });
  it("stretching up/down changes the value scale, and scrolling moves along it", async () => {
    const { box, root } = await mount(<LineChart lines={[line]} format={String} label="t" />);
    const full = yLabels(box);
    await setRange(slider(box, "Stretch up/down")!, "5");
    const low = yLabels(box); expect(low).not.toEqual(full);
    await setRange(slider(box, "Scroll up/down")!, "1");
    expect(yLabels(box)).not.toEqual(low);
    root.unmount();
  });
  it("only draws what is in view, and Reset view restores everything", async () => {
    const { box, root } = await mount(<LineChart lines={[line]} format={String} label="t" />);
    const full = dates(box), clip = box.querySelector("clipPath")!.id;
    expect(box.querySelector(`g[clip-path="url(#${clip})"] polyline`)).toBeTruthy();            // lines are clipped to the plot area
    await setRange(slider(box, "Stretch across")!, "10"); await setRange(slider(box, "Stretch up/down")!, "10");
    await act(async () => { [...box.querySelectorAll("button")].find(b => b.textContent === "Reset view")!.click(); });
    expect(dates(box)).toEqual(full); expect(slider(box, "Scroll across")).toBeUndefined();
    root.unmount();
  });
  it("follows the size of the box when it is resized", async () => {
    let cb: ((e: any) => void) | null = null;
    (globalThis as any).ResizeObserver = class { constructor(c: any) { cb = c; } observe() {} disconnect() {} };
    const { box, root } = await mount(<LineChart lines={[line]} format={String} label="t" />);
    await act(async () => { cb!([{ contentRect: { width: 420, height: 210 } }]); });
    const svg = box.querySelector("svg")!; expect(svg.getAttribute("width")).toBe("420"); expect(svg.getAttribute("height")).toBe("210");
    delete (globalThis as any).ResizeObserver; root.unmount();
  });
});
