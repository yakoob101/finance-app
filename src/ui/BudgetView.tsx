import { useMemo, useState, type ReactNode } from "react";
import { formatRand } from "../core/money";
import { actuals, kids, periodRange, plannedFor, rollup, shiftPeriod, type Period, type Side } from "../core/budget";
import type { Budget } from "../core/model";
import { profileStore } from "../core/profiles";
import type { Data } from "../data";
import { Tip, Intro, today, tryRand } from "./common";

const TIPS = { planned: "Your budget for this category. With no budget, it is the recurring plans in it and its subcategories.", spent: "Transactions in this period, including every subcategory. Planned recurring items only count once you record them.", rest: "Planned minus spent." };

export function BudgetView({ pid, data, reload }: { pid: string; data: Data; reload: () => void }) {
  const { cats, budgets, planned: plans, txs } = data;
  const [period, setPeriod] = useState<Period>("monthly"), [anchor, setAnchor] = useState(today()), [open, setOpen] = useState<string[]>([]);
  const [edit, setEdit] = useState<string | null>(null), [amt, setAmt] = useState(""), [per, setPer] = useState<Period>("monthly"), [err, setErr] = useState("");
  const { start, end } = periodRange(period, anchor), t = today(), countedTo = end > t ? t : end;
  const { direct, none } = useMemo(() => actuals(txs, cats, start, countedTo), [txs, cats, start, countedTo]);
  const roll = useMemo(() => rollup(cats, direct), [cats, direct]);
  const store = () => profileStore<Budget>(pid, "budgets");
  const startEdit = (id: string) => { const b = budgets.find(x => x.categoryId === id); setEdit(id); setAmt(b ? (b.amount / 100).toFixed(2) : ""); setPer(b?.period ?? period); setErr(""); };
  const save = async (id: string) => { const n = tryRand(amt); if (n === null || n <= 0) return setErr("Enter an amount above 0."); await (await store()).put({ id, categoryId: id, period: per, amount: n }); setEdit(null); reload(); };
  const label = (kind: Side, rem: number) => rem >= 0 ? formatRand(rem) : `${kind === "expense" ? "Over by" : "Above plan by"} ${formatRand(-rem)}`;

  const rows = (kind: Side) => {
    const out: ReactNode[] = [];
    const walk = (parent: string | null, depth: number) => {
      for (const c of kids(cats, parent, parent === null ? kind : undefined)) {
        const subs = kids(cats, c.id).length, pl = plannedFor(c.id, cats, budgets, plans, period), sp = roll.get(c.id) ?? 0, own = budgets.find(b => b.categoryId === c.id), isOpen = open.includes(c.id);
        out.push(<tr key={c.id}><td style={{ paddingLeft: `${depth * 1.4 + 0.2}rem` }}>
            {subs ? <button className="ghost chev" aria-expanded={isOpen} aria-label={`${isOpen ? "Collapse" : "Expand"} ${c.name}`} onClick={() => setOpen(isOpen ? open.filter(x => x !== c.id) : [...open, c.id])}>{isOpen ? "▾" : "▸"}</button> : <span className="chev" />}{c.name}</td>
          <td>{pl === null ? "—" : formatRand(pl)}{pl !== null && <small className="muted"> {own ? (own.period !== period ? "budget, converted" : "budget") : "from plans & items"}</small>}</td>
          <td>{formatRand(sp)}</td><td>{pl === null ? "—" : label(kind, pl - sp)}{pl !== null && pl > 0 && <div className="bar" aria-hidden><div className={sp > pl ? "over" : ""} style={{ width: `${Math.min(100, (sp / pl) * 100)}%` }} /></div>}</td>
          <td><button className="ghost" onClick={() => (edit === c.id ? setEdit(null) : startEdit(c.id))}>{own ? "Edit budget" : "Set budget"}</button></td></tr>);
        if (edit === c.id) out.push(<tr key={c.id + "e"}><td colSpan={5}><div className="form inline">
          <label>Budget for {c.name} (R)<input inputMode="decimal" value={amt} onChange={e => setAmt(e.target.value)} onKeyDown={e => e.key === "Enter" && save(c.id)} /></label>
          <label>Per<select value={per} onChange={e => setPer(e.target.value as Period)}><option value="weekly">week</option><option value="monthly">month</option></select></label>
          <span><button onClick={() => save(c.id)}>Save</button> {own && <button className="ghost" onClick={async () => { await (await store()).delete(c.id); setEdit(null); reload(); }}>Remove budget</button>}</span></div>
          <p className="hint">A budget on a category covers everything inside it, including subcategories.</p>{err && <p className="err" role="alert">{err}</p>}</td></tr>);
        if (isOpen) walk(c.id, depth + 1);
      }
    };
    walk(null, 0);
    return out;
  };
  const section = (kind: Side) => {
    const top = kids(cats, null, kind), planned = top.map(c => plannedFor(c.id, cats, budgets, plans, period)), any = planned.some(p => p !== null);
    const totalPlanned = planned.reduce<number>((s, p) => s + (p ?? 0), 0), spent = top.reduce((s, c) => s + (roll.get(c.id) ?? 0), 0) + none[kind];
    return <div className="wide" key={kind}><h3>{kind === "expense" ? "Expenses" : "Income"}</h3>
      {!top.length ? <p className="hint">No {kind} categories yet. Add some under Categories, or use a template.</p> :
      <table><thead><tr><th>Category</th><th><Tip t={TIPS.planned}>Planned</Tip></th><th><Tip t={TIPS.spent}>{kind === "expense" ? "Spent" : "Received"}</Tip></th><th><Tip t={TIPS.rest}>{kind === "expense" ? "Remaining" : "Still to come"}</Tip></th><th></th></tr></thead>
        <tbody>{rows(kind)}
          {none[kind] > 0 && <tr><td>Uncategorised</td><td>—</td><td>{formatRand(none[kind])}</td><td>—</td><td></td></tr>}
          <tr className="total"><td>Total</td><td>{any ? formatRand(totalPlanned) : "—"}</td><td data-total={kind}>{formatRand(spent)}</td><td>{any ? label(kind, totalPlanned - spent) : "—"}</td><td></td></tr></tbody></table>}</div>;
  };
  return <div>
    <Intro small>Compare what you planned with what you actually spent. Choose Set budget beside a category to plan a weekly or monthly amount. Press the arrow beside a category to see what is inside it.</Intro>
    <div className="toolbar"><div role="group" aria-label="Budget period">{(["weekly", "monthly"] as const).map(p => <button key={p} className={period === p ? "" : "ghost"} aria-pressed={period === p} onClick={() => setPeriod(p)}>{p === "weekly" ? "Weekly" : "Monthly"}</button>)}</div>
      <button className="ghost" aria-label="Previous period" onClick={() => setAnchor(shiftPeriod(period, anchor, -1))}>◀</button><b>{start} to {end}</b>
      <button className="ghost" aria-label="Next period" onClick={() => setAnchor(shiftPeriod(period, anchor, 1))}>▶</button><button className="ghost" onClick={() => setAnchor(today())}>{period === "weekly" ? "This week" : "This month"}</button>
      <button className="ghost" onClick={() => setOpen(open.length ? [] : cats.filter(c => kids(cats, c.id).length).map(c => c.id))}>{open.length ? "Collapse all" : "Expand all"}</button></div>
    <p className="hint">Weeks run Monday to Sunday. Amounts planned for the other period are converted using 52 weeks = 12 months. Transfers and debt payments are not spending.</p>
    {section("expense")}{section("income")}
  </div>;
}
