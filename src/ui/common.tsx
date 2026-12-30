import { useEffect, useState, type ReactNode } from "react";
import { parseRand } from "../core/money";
import { isLiquidItem, type Kind, type Photo } from "../core/model";
import { TEMPLATES } from "../core/templates";
import { loadPhotos } from "../data";
export type Tab = "overview" | "asset" | "liability" | "transactions" | "budgets" | "projections" | "rules" | "learn";
export type BudgetSub = "view" | "categories" | "recurring" | "goals";
/** A short plain-language explanation at the top of a page. */
export const Intro = ({ children, small }: { children: ReactNode; small?: boolean }) => <p className={"intro-box" + (small ? " small" : "")}>{children}</p>;
export const MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];
export const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
export const G = {
  netWorth: "Everything you own (assets) minus everything you owe (liabilities).",
  assets: "Things you own that have value: cash, savings, investments, property, a car.",
  liabilities: "Money you owe: loans, credit cards, a home loan.",
  accounts: "Bank, savings and investment accounts. Each balance counts once, as an asset.",
  tfsa: "Tax-free savings account. Growth is tax-free, but there are yearly and lifetime contribution limits.",
  ra: "Retirement annuity. A retirement fund you pay into yourself; contributions can reduce your tax.",
  gross: "Income before tax and other deductions.",
  birthMonth: "Some tax estimates depend on your age at the end of the tax year. Add your birth month for a more precise estimate, or leave it blank if you prefer.",
  valuation: "A dated value for an item. Add new ones over time to track growth or loss.",
  income: "Money you earn, such as pay, and interest or returns paid into your accounts.",
  transfer: "Moving money between your own accounts. It is not income or spending.",
  planned: "A planned amount that repeats. It only counts as earned or spent once you record a transaction.",
} as const;
export const Tip = ({ t, children }: { t: string; children: ReactNode }) => <span className="tip" tabIndex={0} data-tip={t}>{children}</span>;
export const tryRand = (s: string): number | null => { try { return parseRand(s); } catch { return null; } };

export interface NewItem { type: string; name: string; isAccount: boolean; liquid: boolean; value: number }
export function ItemForm({ kind, only, onAdd, taken = [] }: { kind: Kind; only?: "accounts" | "other"; onAdd: (i: NewItem) => void; taken?: string[] }) {
  const opts = [...TEMPLATES.filter(t => t.kind === kind && (only === undefined || (only === "accounts") === t.isAccount)),
    { type: "custom", label: "Custom…", kind, isAccount: only === "accounts", tip: "Name it yourself." }];
  const [type, setType] = useState(opts[0].type), [name, setName] = useState(opts[0].label), [val, setVal] = useState(""), [liquid, setLiquid] = useState(isLiquidItem({ kind, type: opts[0].type })), [err, setErr] = useState("");
  const tpl = opts.find(o => o.type === type) ?? opts[0];
  const submit = () => {
    const v = tryRand(val);
    if (!name.trim()) return setErr("Enter a name.");
    if (taken.some(n => n.trim().toLowerCase() === name.trim().toLowerCase())) return setErr(`You already have something called "${name.trim()}". Choose a different name, so transactions can tell them apart.`);
    if (v === null || v < 0) return setErr("Enter an amount like 1500 or 1 500,50.");
    onAdd({ type, name: name.trim(), isAccount: tpl.isAccount, liquid, value: v }); setVal(""); setErr("");
  };
  return <div className="form">
    <label>Type<select value={tpl.type} onChange={e => { setType(e.target.value); const o = opts.find(x => x.type === e.target.value)!; setName(o.type === "custom" ? "" : o.label); setLiquid(isLiquidItem({ kind, type: o.type })); }}>
      {opts.map(o => <option key={o.type} value={o.type}>{o.label}</option>)}</select></label>
    <label>Name<input value={name} onChange={e => setName(e.target.value)} /></label>
    <label>{kind === "asset" ? "Current value (R)" : "Amount owed (R)"}<input inputMode="decimal" value={val} onChange={e => setVal(e.target.value)} onKeyDown={e => e.key === "Enter" && submit()} /></label>
    <label className="toggle-field"><input type="checkbox" checked={liquid} onChange={e => setLiquid(e.target.checked)} />Liquid / available for transactions</label>
    <button type="button" onClick={submit}>Add</button>
    <p className="hint">{tpl.tip}</p>{err && <p className="err" role="alert">{err}</p>}
  </div>;
}

/** The local calendar day of an ISO timestamp (when something was entered). */
export const localDay = (iso: string): string => { const d = new Date(iso); return isNaN(d.getTime()) ? "" : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
/** Photos for the profile, loaded only on screens that show them; `version` reloads them whenever the data reloads. */
export function usePhotos(pid: string | undefined, version: unknown): Photo[] {
  const [photos, setPhotos] = useState<Photo[]>([]);
  useEffect(() => {
    if (!pid) { setPhotos([]); return; }
    let live = true;
    loadPhotos(pid).then(p => { if (live) setPhotos(p); }).catch(() => { if (live) setPhotos([]); });
    return () => { live = false; };
  }, [pid, version]);
  return photos;
}
