import { useState } from "react";
import { formatRand } from "../core/money";
import { isValidDate } from "../core/dates";
import { convert, dueNow, occurrence, pathOf, resolveCategory } from "../core/budget";
import { fromFlow, type Tx } from "../core/transactions";
import { PLAN_TEMPLATES } from "../core/templates";
import type { Freq, Planned } from "../core/model";
import { isLiquidItem } from "../core/model";
import { profileStore } from "../core/profiles";
import { nowISO, uid, payPlan, undoPay, type Data } from "../data";
import { Tip, G, Intro, today, tryRand } from "./common";
import { cashForecast } from "../core/cashForecast";

const FREQS: Freq[] = ["once-off", "weekly", "monthly", "annual"];
const blank = { id: "", kind: "expense" as "expense" | "income", name: "", amount: "", frequency: "monthly" as Freq, startDate: "", account: "", category: "" };

export function Recurring({ pid, data, reload }: { pid: string; data: Data; reload: () => void }) {
  const { items, cats, planned: plans } = data, [f, setF] = useState(blank), [err, setErr] = useState("");
  const set = (k: keyof typeof blank, v: string) => setF({ ...f, [k]: v });
  const store = () => profileStore<Planned>(pid, "recurring");
  const acc = (id?: string) => items.find(i => i.id === id), catName = (id?: string, kind?: Planned["kind"]) => (id && cats.some(c => c.id === id && (!kind || c.kind === kind)) ? pathOf(cats, id) : "");
  const changeAccount = async (p: Planned, accountId: string) => {
    await (await store()).put({ ...p, accountId: accountId || undefined });
    reload();
  };
  const save = async () => {
    const amount = tryRand(f.amount), hits = f.account.trim() ? items.filter(i => isLiquidItem(i) && i.name.trim().toLowerCase() === f.account.trim().toLowerCase()) : [];
    if (!f.name.trim()) return setErr("Enter a name."); if (amount === null || amount <= 0) return setErr("Enter an amount above 0.");
    if (f.startDate && !isValidDate(f.startDate)) return setErr("Enter a valid first due date.");
    if (f.account.trim() && hits.length !== 1) return setErr(hits.length ? "Two accounts share that name." : `No account is named "${f.account.trim()}".`);
    const cid = f.category.trim() ? resolveCategory({ category: f.category }, cats, f.kind) : null;
    if (f.category.trim() && !cid) return setErr(`No category named "${f.category.trim()}". Add it under Categories first.`);
    const old = plans.find(p => p.id === f.id);
    await (await store()).put({ id: old?.id ?? uid(), kind: f.kind, name: f.name.trim(), amount, frequency: f.frequency, startDate: f.startDate || undefined, accountId: hits[0]?.id, categoryId: cid ?? undefined, done: old && old.startDate === (f.startDate || undefined) && old.frequency === f.frequency ? old.done ?? 0 : 0 });
    setF(blank); setErr(""); reload();
  };
  const edit = (p: Planned) => { setF({ id: p.id, kind: p.kind, name: p.name, amount: (p.amount / 100).toFixed(2), frequency: p.frequency, startDate: p.startDate ?? "", account: acc(p.accountId)?.name ?? "", category: catName(p.categoryId, p.kind) }); window.scrollTo?.({ top: 0 }); };
  const advance = async (p: Planned, n = 1) => (await store()).put({ ...p, done: (p.done ?? 0) + n });
  const [paid, setPaid] = useState<{ plan: Planned; txId: string }[]>([]), [payErr, setPayErr] = useState(""), [deleted, setDeleted] = useState<Planned | null>(null);
  const pay = async (p: Planned) => { try { const r = await payPlan(pid, p, cats, today()); setPaid([{ plan: p, txId: r.txId }]); setPayErr(""); reload(); } catch (e) { setPayErr((e as Error).message); } };
  const undo = async () => { for (const x of paid) await undoPay(pid, x.plan, x.txId); setPaid([]); reload(); };
  const remove = async (p: Planned) => { await (await store()).delete(p.id); setDeleted(p); reload(); };
  const undoRemove = async () => { if (!deleted) return; await (await store()).put(deleted); setDeleted(null); reload(); };
  const due = plans.filter(p => isLiquidItem(acc(p.accountId) ?? { kind: "asset", type: "", liquid: false })).map(p => ({ p, d: dueNow(p, today()) })).filter(x => x.d.length);
  const payAll = async () => {
    const done: { plan: Planned; txId: string }[] = [], errs: string[] = [];
    for (const { p } of due) { try { const r = await payPlan(pid, p, cats, today()); done.push({ plan: p, txId: r.txId }); } catch (e) { errs.push(`${p.name}: ${(e as Error).message}`); } }
    setPaid(done); setPayErr(errs.join(" ")); reload();
  };
  const monthly = (kind: Planned["kind"]) => plans.filter(p => p.kind === kind && p.frequency !== "once-off").reduce((s, p) => s + convert(p.amount, p.frequency, "monthly"), 0);
  const monthlyIn = monthly("income"), monthlyOut = monthly("expense"), paidTotal = paid.reduce((s, x) => s + x.plan.amount, 0);
  const forecast = cashForecast(plans, items, data.vals, data.txs, today());
  const planTable = (kind: Planned["kind"]) => {
    const filtered = plans.filter(p => p.kind === kind);
    if (!filtered.length) return <p className="hint">No {kind} added yet.</p>;
    return <div className="wide"><table><thead><tr><th>Name</th><th>Amount</th><th>How often</th><th>Next due</th><th>{kind === "expense" ? "Paid from account" : "Paid into account"}</th><th>Category</th><th></th></tr></thead><tbody>
      {filtered.map(p => <tr key={p.id}><td>{p.name}</td><td>{formatRand(p.amount)}</td><td>{p.frequency}</td><td>{occurrence(p, p.done ?? 0) ?? "—"}</td><td><select aria-label={`${p.name} account`} value={p.accountId ?? ""} onChange={e => changeAccount(p, e.target.value)}><option value="">Choose a liquid account</option>{items.filter(isLiquidItem).map(i => <option key={i.id} value={i.id}>{i.name}</option>)}</select></td><td>{catName(p.categoryId, p.kind) || "—"}</td>
        <td className="nw"><button onClick={() => pay(p)} disabled={!isLiquidItem(acc(p.accountId) ?? { kind: "asset", type: "", liquid: false })} title={isLiquidItem(acc(p.accountId) ?? { kind: "asset", type: "", liquid: false }) ? undefined : "Edit this plan and choose a liquid account first"}>{p.kind === "expense" ? "Pay now" : "Mark received"}</button><button className="ghost" onClick={() => edit(p)}>Edit</button><button className="ghost" onClick={() => remove(p)}>Delete</button></td></tr>)}</tbody></table></div>;
  };
  return <div>
    <Intro small><Tip t={G.planned}>Income and expense plans</Tip> are reminders for money coming in or going out. Choose once-off for something that happens one time, or choose a repeating frequency like rent or salary. Nothing counts as earned or spent until you press Pay now, which records it as a real transaction dated today. Pay now only records the payment in this app. It does not move money in your bank.</Intro>
    {(monthlyIn > 0 || monthlyOut > 0) && <p className="plain" data-monthly-plans>Repeating plans each month: <b>{formatRand(monthlyOut)}</b> expenses and <b>{formatRand(monthlyIn)}</b> income. Once-off plans are not included.</p>}
    {forecast.days.length > 0 && <section className="panel" data-cash-forecast>
      <h3>Next 30 days: cash-flow estimate</h3>
      <p className="hint">Starts with the current total across liquid assets and liabilities, then adds the income and subtracts the expenses in your dated plans. It assumes every plan happens as entered and does not include unplanned or variable spending.</p>
      <div className="sum">
        <div><p className="label">Liquid balance now</p><p className="num">{formatRand(forecast.starting)}</p></div>
        <div><p className="label">Planned income</p><p className="num">{formatRand(forecast.income)}</p></div>
        <div><p className="label">Planned expenses</p><p className="num">{formatRand(forecast.expenses)}</p></div>
        <div><p className="label">Estimate after 30 days</p><p className={`num${forecast.ending < 0 ? " neg" : ""}`}>{formatRand(forecast.ending)}</p></div>
      </div>
      <h4>Upcoming bills and income</h4>
      <ul className="list">{forecast.days.map(day => <li key={day.date} data-forecast-day={day.date}>
        <span><b>{day.date}</b><small className="muted">{day.events.map(e => `${e.plan.name}${e.overdue ? " (overdue)" : ""}`).join(", ")}</small></span>
        <span>Income {formatRand(day.income)} · expenses {formatRand(day.expenses)}</span>
        <b>After plans: {formatRand(day.balance)}</b>
      </li>)}</ul>
    </section>}
    {paid.length > 0 && <p className="paid" role="status">{paid.length === 1 ? `Recorded ${formatRand(paid[0].plan.amount)} for ${paid[0].plan.name} on ${today()}.` : `Recorded ${paid.length} payments totalling ${formatRand(paidTotal)}.`} <button className="ghost" onClick={undo}>Undo</button></p>}
    {deleted && <p className="paid undo-note" role="status">Deleted the plan "{deleted.name}". Transactions already recorded stay. <button className="ghost" onClick={undoRemove}>Undo</button></p>}{payErr && <p className="err" role="alert">{payErr}</p>}
    {due.length > 0 && <div className="sub"><div className="toolbar"><h3>Due now</h3><button onClick={payAll}>Pay all due</button></div><ul className="list">{due.map(({ p, d }) => <li key={p.id}><span>{p.name} <small className="muted">due {d[0]}{d.length > 1 ? `, ${d.length - 1} more after that` : ""}</small></span><b>{formatRand(p.amount)}</b>
      <button onClick={() => pay(p)}>{p.kind === "expense" ? "Pay now" : "Mark received"}</button><button className="ghost" onClick={async () => { await advance(p); reload(); }}>Skip</button></li>)}</ul></div>}
    <div className="sub"><h3>{f.id ? "Edit income/expense" : "Add income/expense"}</h3>
      <details><summary>Start from a template</summary><div className="toolbar">{PLAN_TEMPLATES.map(t => <button key={t.name} className="ghost" onClick={() => setF({ ...blank, kind: t.kind, name: t.name, frequency: t.frequency, category: cats.some(c => c.name.toLowerCase() === t.category.toLowerCase()) ? t.category : "" })}>{t.name} ({t.frequency})</button>)}</div></details>
      <div className="form">
        <label>Type<select value={f.kind} onChange={e => set("kind", e.target.value)}><option value="expense">expense</option><option value="income">income</option></select></label>
        <label>Name<input value={f.name} onChange={e => set("name", e.target.value)} /></label>
        <label>Amount (R)<input inputMode="decimal" value={f.amount} onChange={e => set("amount", e.target.value)} /></label>
        <label>How often<select value={f.frequency} onChange={e => set("frequency", e.target.value)}>{FREQS.map(x => <option key={x}>{x === "once-off" ? "once-off" : x}</option>)}</select></label>
        <label>First due date<input type="date" value={f.startDate} onChange={e => set("startDate", e.target.value)} /></label>
        <label>{f.kind === "expense" ? "Paid from account" : "Paid into account"}<select value={f.account} onChange={e => set("account", e.target.value)}><option value="">Choose a liquid account (optional)</option>{items.filter(isLiquidItem).map(i => <option key={i.id} value={i.name}>{i.name}</option>)}</select></label>
        <label>Category<input list="plan-cats" value={f.category} onChange={e => set("category", e.target.value)} /><datalist id="plan-cats">{cats.filter(c => c.kind === f.kind).map(c => <option key={c.id} value={pathOf(cats, c.id)} />)}</datalist></label>
        <button onClick={save}>{f.id ? "Save changes" : "Add income/expense"}</button>{f.id && <button className="ghost" onClick={() => { setF(blank); setErr(""); }}>Cancel</button>}
        <p className="hint">Add a first due date and an account to get reminders. Without them it is only a planned amount.</p>{err && <p className="err" role="alert">{err}</p>}</div></div>
    <h3>Income</h3>
    {planTable("income")}
    <h3>Expenses</h3>
    {planTable("expense")}
  </div>;
}
