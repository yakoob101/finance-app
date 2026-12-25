import { useState } from "react";
import { today, Tip } from "./common";
import { marginalRate } from "../core/taxcheck";
import { tableOf, type Rule } from "../core/rules";
import { BUILTIN_RATES, EMPTY_MARKET, FX_KEYS, FX_LABEL, MARKET_CHECKED, RATE_KEYS, effectiveRate, fetchFx, isStaleQuote, validateQuote, type FxKey, type MarketSettings, type Quote, type RateKey } from "../core/market";
import { saveMarket, type Data } from "../data";
import { formatRand } from "../core/money";
import type { BudgetSub, Tab } from "./common";
import { pct } from "./RuleList";

const Tile = ({ label, tip, value, meta, link, stale, mine }: { label: string; tip?: string; value: string; meta: string; link?: string; stale?: boolean; mine?: boolean }) =>
  <div className="rate"><span>{tip ? <Tip t={tip}>{label}</Tip> : label}</span><b>{value}</b>
    <small>{meta}{mine ? " (entered by you)" : ""}{link && <> <a href={link} target="_blank" rel="noopener noreferrer">source</a></>}</small>{stale && <small className="stale">May be out of date. Check for a newer figure.</small>}</div>;

export function RatesPanel({ pid, data, rules, go, reload }: { pid: string; data: Data; rules: Rule[]; go: (t: Tab, sub?: BudgetSub) => void; reload: () => void }) {
  const t = today(), m: MarketSettings = data.market ?? EMPTY_MARKET;
  const [edit, setEdit] = useState<RateKey | FxKey | "">(""), [val, setVal] = useState(""), [asOf, setAsOf] = useState(t), [src, setSrc] = useState(""), [err, setErr] = useState("");
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState("");
  const save = async (next: MarketSettings) => { await saveMarket(pid, next); reload(); };
  const isRate = (k: string): k is RateKey => (RATE_KEYS as string[]).includes(k);
  const open = (k: RateKey | FxKey) => {
    const q: Quote | undefined = isRate(k) ? effectiveRate(m, k) : m.fx[k];
    setEdit(k); setErr(""); setVal(q ? (isRate(k) ? String(Number((q.value * 100).toFixed(3))) : String(q.value)) : ""); setAsOf(q?.asOf ?? t); setSrc(q ? (isRate(k) && !m.rates[k] ? "" : q.source) : "");
  };
  const submit = async () => {
    if (!edit) return; const n = Number(val.replace(",", ".")); if (!val.trim() || !Number.isFinite(n)) return setErr("Enter a number.");
    const q: Quote = { value: isRate(edit) ? n / 100 : n, asOf, source: src.trim() || "Entered by you", sourceUrl: "" }, e = validateQuote(q, isRate(edit) ? "rate" : "fx"); if (e) return setErr(e);
    await save(isRate(edit) ? { ...m, rates: { ...m.rates, [edit]: q } } : { ...m, fx: { ...m.fx, [edit]: q } }); setEdit("");
  };
  const refresh = async () => {
    setBusy(true); setMsg(""); const { fx, errors } = await fetchFx(); setBusy(false);
    if (Object.keys(fx).length) await save({ ...m, fx: { ...m.fx, ...fx } });
    setMsg(Object.keys(fx).length ? `Updated ${Object.keys(fx).map(k => FX_LABEL[k as FxKey]).join(", ")}.${errors.length ? ` Could not update: ${errors.join("; ")}.` : ""}` : `Could not get exchange rates (${errors.join("; ") || "no answer"}). You can enter them by hand instead.`);
  };
  const income = data.tax?.annualIncome, table = tableOf(rules, "tax.brackets"), top = income !== undefined && table ? marginalRate(table, income) : null;
  const fxSet = FX_KEYS.filter(k => m.fx[k]);

  return <section className="panel rates"><h3>Rates</h3>
    <p className="hint">The figures that most affect your money. Each shows where it comes from and the date it is from. Press Edit to replace any of them.</p>
    <div className="ratebar">
      {fxSet.length ? fxSet.map(k => { const q = m.fx[k]!; return <Tile key={k} label={`${FX_LABEL[k]} in rand`} tip="How many rand one unit of the foreign currency costs." value={`R ${q.value.toFixed(2)}`} meta={`As of ${q.asOf}.`} link={q.sourceUrl || undefined} stale={isStaleQuote(q.asOf, t, 7)} mine={q.source === "Entered by you"} />; })
        : <Tile label="Exchange rate" tip="How many rand one dollar, euro or pound costs." value="Not set" meta="Enter one or press Refresh." />}
      {RATE_KEYS.map(k => { const q = effectiveRate(m, k), b = BUILTIN_RATES[k]; return <Tile key={k} label={b.label} tip={b.explain} value={pct(q.value)} meta={`${k === "cpi" && !q.mine ? b.period : `As of ${q.asOf}`}.`} link={q.sourceUrl || undefined} stale={isStaleQuote(q.asOf, t, b.staleDays)} mine={q.mine} />; })}
      <div className="rate"><span><Tip t="The tax rate on your next rand of income. It comes from the income tax brackets and the income you entered under Tax rules.">Your income tax rate</Tip></span>
        {top !== null ? <><b>{pct(top)}</b><small>Rate on your next rand, for yearly taxable income of {formatRand(income!)}.</small></> : <><b>Not set</b><small>Needs your yearly income.</small><button className="ghost" onClick={() => go("rules")}>Add it under Tax rules</button></>}</div>
    </div>
    <div className="toolbar"><button className="ghost" onClick={refresh} disabled={busy}>{busy ? "Getting rates…" : "Refresh exchange rates"}</button>
      <label>Edit a figure<select value={edit} onChange={e => e.target.value ? open(e.target.value as RateKey | FxKey) : setEdit("")}><option value="">Choose…</option>{FX_KEYS.map(k => <option key={k} value={k}>{FX_LABEL[k]} in rand</option>)}{RATE_KEYS.map(k => <option key={k} value={k}>{BUILTIN_RATES[k].label}</option>)}</select></label></div>
    <p className="hint">Refresh asks frankfurter.dev (European Central Bank rates) for today's rates. It sends no personal data and never runs by itself. The repo rate, prime rate and inflation figures were checked on {MARKET_CHECKED} and are not updated automatically.</p>
    {msg && <p className="hint" role="status">{msg}</p>}
    {edit && <div className="form editor"><label>{isRate(edit) ? `${BUILTIN_RATES[edit].label} (%)` : `Rand per 1 ${FX_LABEL[edit as FxKey]}`}<input inputMode="decimal" value={val} onChange={e => setVal(e.target.value)} /></label>
      <label>Figure is from (date)<input type="date" value={asOf} onChange={e => setAsOf(e.target.value)} /></label><label>Where you got it<input value={src} onChange={e => setSrc(e.target.value)} placeholder="For example, your bank or SARB" /></label>
      {err && <p className="err" role="alert">{err}</p>}
      <div className="toolbar"><button onClick={submit}>Save</button><button className="ghost" onClick={() => setEdit("")}>Cancel</button>
        {isRate(edit) && m.rates[edit] && <button className="ghost" onClick={async () => { const { [edit]: _x, ...rest } = m.rates; await save({ ...m, rates: rest }); setEdit(""); }}>Back to the built-in figure</button>}
        {!isRate(edit) && m.fx[edit as FxKey] && <button className="ghost" onClick={async () => { const { [edit as FxKey]: _x, ...rest } = m.fx; await save({ ...m, fx: rest }); setEdit(""); }}>Remove</button>}</div></div>}
  </section>;
}
