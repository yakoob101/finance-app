import { useMemo, useState, type ReactNode } from "react";
import { formatRand } from "../core/money";
import { actuals, descendants, kids, periodRange, plannedFor, resolveCategory, rollup, shiftPeriod, sideOf, type Period, type Side } from "../core/budget";
import type { Budget } from "../core/model";
import { profileStore } from "../core/profiles";
import type { Data } from "../data";
import { patchSettings } from "../data";
import type { Tx } from "../core/transactions";
import { Tip, Intro, today, tryRand } from "./common";

const TIPS = { planned: "Your budget for this category. With no budget, it is the income and expense plans in it and its subcategories.", spent: "Transactions in this period, including every subcategory. Planned items only count once you record them.", rest: "Planned minus spent." };

export function BudgetView({ pid, data, reload }: { pid: string; data: Data; reload: () => void }) {
  const { cats, budgets, planned: plans, txs } = data;
  const [period, setPeriod] = useState<Period>("monthly"), [anchor, setAnchor] = useState(today()), [open, setOpen] = useState<string[]>([]);
  const [edit, setEdit] = useState<string | null>(null), [showExpenses, setShowExpenses] = useState<string | null>(null), [amt, setAmt] = useState(""), [per, setPer] = useState<Period>("monthly"), [err, setErr] = useState("");
  const [totalEdit, setTotalEdit] = useState(false), [totalAmt, setTotalAmt] = useState(""), [totalErr, setTotalErr] = useState(""), [deleted, setDeleted] = useState<Tx | null>(null), [deletedBudget, setDeletedBudget] = useState<Budget | null>(null);
  const { start, end } = periodRange(period, anchor), t = today(), countedTo = end > t ? t : end;
  const { direct, none } = useMemo(() => actuals(txs, cats, start, countedTo), [txs, cats, start, countedTo]);
  const roll = useMemo(() => rollup(cats, direct), [cats, direct]);
  const store = () => profileStore<Budget>(pid, "budgets");
  const deleteExpense = async (tx: Tx) => {
    await (await profileStore<Tx>(pid, "transactions")).delete(tx.id);
    setDeleted(tx); reload();
  };
  const undoExpense = async () => { if (!deleted) return; await (await profileStore<Tx>(pid, "transactions")).put(deleted); setDeleted(null); reload(); };
  const removeBudget = async (categoryId: string) => {
    const b = budgets.find(x => x.categoryId === categoryId);
    if (!b) return;
    await (await store()).delete(b.id);
    setDeletedBudget(b); if (edit === categoryId) setEdit(null); reload();
  };
  const undoBudget = async () => { if (!deletedBudget) return; await (await store()).put(deletedBudget); setDeletedBudget(null); reload(); };
  const expensesFor = (ids: Set<string>) => txs.filter(t => t.date >= start && t.date <= countedTo && sideOf(t) === "expense" && ids.has(resolveCategory(t, cats, "expense") ?? ""));
  const expenseDetails = (key: string, label: string, txsToShow: Tx[]) => <tr key={`${key}expenses`}><td colSpan={5}>
    <div className="list"><b>Expenses for {label}</b>{txsToShow.length ? txsToShow.map(t => <div key={t.id} className="toolbar">
      <span>{t.date} · {t.description || (t.type === "fee" ? "Fee" : "Expense")}</span><b>{formatRand(t.amount)}</b>
      <button className="ghost" aria-label={`Delete expense ${t.description || t.date}`} onClick={() => deleteExpense(t)}>Remove</button>
    </div>) : <p className="hint">No recorded expenses in this period.</p>}</div>
  </td></tr>;
  const startEdit = (id: string) => { const b = budgets.find(x => x.categoryId === id); setEdit(id); setAmt(b ? (b.amount / 100).toFixed(2) : ""); setPer(b?.period ?? period); setErr(""); };
  const save = async (id: string) => { const n = tryRand(amt); if (n === null || n <= 0) return setErr("Enter an amount above 0."); await (await store()).put({ id, categoryId: id, period: per, amount: n }); setEdit(null); reload(); };
  const label = (kind: Side, rem: number) => rem >= 0 ? formatRand(rem) : `${kind === "expense" ? "Over by" : "Above plan by"} ${formatRand(-rem)}`;
  const totalBudget = data.settings?.totalBudgetPeriod === period ? data.settings.totalBudget ?? null : null;
  const expenseTop = kids(cats, null, "expense");
  const totalSpent = expenseTop.reduce((sum, c) => sum + (roll.get(c.id) ?? 0), 0) + none.expense;
  const saveTotal = async () => {
    const n = tryRand(totalAmt);
    if (n === null || n <= 0) return setTotalErr("Enter a total budget above 0.");
    await patchSettings(pid, { totalBudget: n, totalBudgetPeriod: period });
    setTotalEdit(false); setTotalErr(""); reload();
  };

  const rows = (kind: Side) => {
    const out: ReactNode[] = [];
    const walk = (parent: string | null, depth: number) => {
      for (const c of kids(cats, parent, parent === null ? kind : undefined)) {
        const subs = kids(cats, c.id).length, pl = plannedFor(c.id, cats, budgets, plans, period, { start, end }), sp = roll.get(c.id) ?? 0, own = budgets.find(b => b.categoryId === c.id), isOpen = open.includes(c.id), show = showExpenses === c.id;
        const categoryExpenses = kind === "expense" ? expensesFor(new Set([c.id, ...descendants(cats, c.id)])) : [];
        out.push(<tr key={c.id}><td style={{ paddingLeft: `${depth * 1.4 + 0.2}rem` }}>
            {subs ? <button className="ghost chev" aria-expanded={isOpen} aria-label={`${isOpen ? "Collapse" : "Expand"} ${c.name}`} onClick={() => setOpen(isOpen ? open.filter(x => x !== c.id) : [...open, c.id])}>{isOpen ? "▾" : "▸"}</button> : <span className="chev" />}{c.name}</td>
          <td>{pl === null ? "—" : formatRand(pl)}{pl !== null && <small className="muted"> {own ? (own.period !== period ? "budget, converted" : "budget") : "from plans & items"}</small>}</td>
          <td>{formatRand(sp)}</td><td>{pl === null ? "—" : label(kind, pl - sp)}{pl !== null && pl > 0 && <div className="bar" aria-hidden><div className={sp > pl ? "over" : ""} style={{ width: `${Math.min(100, (sp / pl) * 100)}%` }} /></div>}</td>
          <td className="budget-actions"><button className="ghost" onClick={() => (edit === c.id ? setEdit(null) : startEdit(c.id))}>{own ? "Edit budget" : "Set budget"}</button>
            {kind === "expense" && <button className="ghost" aria-expanded={show} onClick={() => setShowExpenses(show ? null : c.id)}>{show ? "Hide expenses" : "Show expenses"}</button>}
            {own && <button className="ghost budget-remove" onClick={() => removeBudget(c.id)}>Remove budget</button>}</td></tr>);
        if (show) out.push(expenseDetails(c.id, c.name, categoryExpenses));
        if (edit === c.id) out.push(<tr key={c.id + "e"}><td colSpan={5}><div className="form inline">
          <label>Budget for {c.name} (R)<input inputMode="decimal" value={amt} onChange={e => setAmt(e.target.value)} onKeyDown={e => e.key === "Enter" && save(c.id)} /></label>
          <label>Per<select value={per} onChange={e => setPer(e.target.value as Period)}><option value="weekly">week</option><option value="monthly">month</option></select></label>
          <span><button onClick={() => save(c.id)}>Save</button></span></div>
          <p className="hint">A budget on a category covers everything inside it, including subcategories.</p>{err && <p className="err" role="alert">{err}</p>}</td></tr>);
        if (isOpen) walk(c.id, depth + 1);
      }
    };
    walk(null, 0);
    return out;
  };
  const section = (kind: Side) => {
    const top = kids(cats, null, kind), planned = top.map(c => plannedFor(c.id, cats, budgets, plans, period, { start, end })), any = planned.some(p => p !== null);
    const categoryTotal = planned.reduce<number>((s, p) => s + (p ?? 0), 0), totalPlanned = kind === "expense" && totalBudget !== null ? totalBudget : categoryTotal, spent = top.reduce((s, c) => s + (roll.get(c.id) ?? 0), 0) + none[kind];
    const hasTotal = any || (kind === "expense" && totalBudget !== null);
    return <div className="wide" key={kind}><h3>{kind === "expense" ? "Expenses" : "Income"}</h3>
      {!top.length ? <p className="hint">No {kind} categories yet. Add some under Categories, or use a template.</p> :
      <table><thead><tr><th>Category</th><th><Tip t={TIPS.planned}>Planned</Tip></th><th><Tip t={TIPS.spent}>{kind === "expense" ? "Spent" : "Received"}</Tip></th><th><Tip t={TIPS.rest}>{kind === "expense" ? "Remaining" : "Still to come"}</Tip></th><th></th></tr></thead>
        <tbody>{rows(kind)}
          {none[kind] > 0 && <><tr><td>Uncategorised</td><td>—</td><td>{formatRand(none[kind])}</td><td>—</td><td className="budget-actions">{kind === "expense" && <button className="ghost" onClick={() => setShowExpenses(showExpenses === "none" ? null : "none")}>{showExpenses === "none" ? "Hide expenses" : "Show expenses"}</button>}</td></tr>
            {showExpenses === "none" && expenseDetails("none", "Uncategorised", expensesFor(new Set([""])) )}</>}
          <tr className="total"><td>Total</td><td>{hasTotal ? formatRand(totalPlanned) : "—"}</td><td data-total={kind}>{formatRand(spent)}</td><td>{hasTotal ? label(kind, totalPlanned - spent) : "—"}</td><td></td></tr></tbody></table>}</div>;
  };
  return <div>
    <Intro small>Compare what you planned with what you actually spent. Choose Set budget beside a category to plan a weekly or monthly amount. Show expenses to remove an individual recorded expense; Remove budget clears only the planned amount. Press the arrow beside a category to see what is inside it.</Intro>
    <div className="toolbar"><div className="budget-period" role="group" aria-label="Budget period">{(["weekly", "monthly"] as const).map(p => <button key={p} className={period === p ? "" : "ghost"} aria-pressed={period === p} onClick={() => setPeriod(p)}>{p === "weekly" ? "Weekly" : "Monthly"}</button>)}</div>
      <button className="ghost" aria-label="Previous period" onClick={() => setAnchor(shiftPeriod(period, anchor, -1))}>◀</button><b>{start} to {end}</b>
      <button className="ghost" aria-label="Next period" onClick={() => setAnchor(shiftPeriod(period, anchor, 1))}>▶</button><button className="ghost" onClick={() => setAnchor(today())}>{period === "weekly" ? "This week" : "This month"}</button>
      <button className="ghost" onClick={() => setOpen(open.length ? [] : cats.filter(c => kids(cats, c.id).length).map(c => c.id))}>{open.length ? "Collapse all" : "Expand all"}</button></div>
    <p className="hint">Weeks run Monday to Sunday. Amounts planned for the other period are converted using 52 weeks = 12 months. Transfers and debt payments are not spending.</p>
    {deleted && <p className="paid undo-note" role="status">Expense{deleted.description ? ` "${deleted.description}"` : ""} deleted. <button className="ghost" onClick={undoExpense}>Undo</button></p>}
    {deletedBudget && <p className="paid undo-note" role="status">Removed the budget for {cats.find(c => c.id === deletedBudget.categoryId)?.name ?? "this category"}. <button className="ghost" onClick={undoBudget}>Undo</button></p>}
    <div className="panel total-budget"><div className="top"><div><b>Total {period} budget</b><small>{totalBudget === null ? "Not set" : formatRand(totalBudget)}</small></div><button className="ghost" onClick={() => { setTotalAmt(totalBudget === null ? "" : (totalBudget / 100).toFixed(2)); setTotalErr(""); setTotalEdit(!totalEdit); }}>{totalEdit ? "Cancel" : totalBudget === null ? "Set total budget" : "Edit total budget"}</button></div>
      {totalBudget !== null && <p className="plain">{formatRand(totalSpent)} spent. {totalSpent > totalBudget ? <b className="bad">Over by {formatRand(totalSpent - totalBudget)}.</b> : <b className="good">{formatRand(totalBudget - totalSpent)} remaining.</b>}</p>}
      {totalEdit && <div className="form inline"><label>Total budget (R)<input inputMode="decimal" value={totalAmt} onChange={e => setTotalAmt(e.target.value)} onKeyDown={e => e.key === "Enter" && saveTotal()} /></label><button onClick={saveTotal}>Save</button>{totalErr && <p className="err" role="alert">{totalErr}</p>}</div>}</div>
    {section("expense")}{section("income")}
  </div>;
}
