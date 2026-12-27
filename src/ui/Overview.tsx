import { useMemo, useState } from "react";
import { formatRand } from "../core/money";
import { actuals, dueNow, kids, periodRange, plannedFor, rollup } from "../core/budget";
import { addMonths } from "../core/dates";
import { effectiveRules } from "../core/rules";
import { netWorthTx, summarize } from "../core/transactions";
import { changeSince, groupBalances } from "../core/overview";
import type { Planned } from "../core/model";
import { payPlan, undoPay, type Data } from "../data";
import { G, MONTHS, Tip, today, type BudgetSub, type Tab } from "./common";
import { RatesPanel } from "./RatesPanel";

export function Overview({ pid, data, go, reload, onHideChecklist }: { pid?: string; data: Data; go: (t: Tab, sub?: BudgetSub) => void; reload?: () => void; onHideChecklist: () => void }) {
  const [paid, setPaid] = useState<{ plan: Planned; txId: string } | null>(null), [payErr, setPayErr] = useState("");
  const t = today(), rules = useMemo(() => effectiveRules(data.rules), [data.rules]);
  const nw = netWorthTx(data.items, data.vals, data.txs, t), { start, end } = periodRange("monthly", t);
  const monthTxs = data.txs.filter(x => x.date >= start && x.date <= end && x.date <= t), s = summarize(monthTxs), moneyIn = s.income + s.investmentIncome, left = moneyIn - s.expenses - s.debtPayments;
  const total = Math.max(0, nw.assets) + Math.max(0, nw.liabilities), ownPct = total ? (Math.max(0, nw.assets) / total) * 100 : 0, [y, m] = start.split("-").map(Number);
  const where = groupBalances(data.items, data.vals, data.txs, t), change = changeSince(data.items, data.vals, data.txs, addMonths(t, -1), t);
  // this month's budget, using the same maths as the Budgets tab
  const { direct, none } = actuals(monthTxs, data.cats, start, end), roll = rollup(data.cats, direct), top = kids(data.cats, null, "expense");
  const planned = top.map(c => plannedFor(c.id, data.cats, data.budgets, data.planned, "monthly")), hasBudget = planned.some(p => p !== null);
  const budget = planned.reduce<number>((a, p) => a + (p ?? 0), 0), spent = top.reduce((a, c) => a + (roll.get(c.id) ?? 0), 0) + none.expense;
  const steps: { text: string; done: boolean; optional?: boolean; to: [Tab, BudgetSub?] }[] = [
    { text: "Add an account or something you own", done: data.items.some(i => i.kind === "asset"), to: ["asset"] },
    { text: "Add anything you owe, such as a loan or card. Skip this if you owe nothing.", done: data.items.some(i => i.kind === "liability"), optional: true, to: ["liability"] },
    { text: "Record your first transaction", done: data.txs.length > 0, to: ["transactions"] },
    { text: "Set up spending categories", done: data.cats.length > 0, to: ["budgets", "categories"] },
    { text: "Set a budget for a category", done: data.budgets.length > 0, to: ["budgets", "view"] },
    { text: "Add a repeating payment, such as rent", done: data.planned.some(p => p.startDate && p.accountId), to: ["budgets", "recurring"] },
  ];
  const needed = steps.filter(x => !x.optional), doneN = needed.filter(x => x.done).length, show = doneN < needed.length && !data.settings?.hideChecklist;
  const due = data.planned.filter(p => data.items.some(i => i.id === p.accountId)).map(p => ({ p, d: dueNow(p, t) })).filter(x => x.d.length);
  const pay = async (p: Planned) => { if (!pid) return; try { const r = await payPlan(pid, p, data.cats, t); setPaid({ plan: p, txId: r.txId }); setPayErr(""); reload?.(); } catch (e) { setPayErr((e as Error).message); } };
  const undo = async () => { if (!pid || !paid) return; await undoPay(pid, paid.plan, paid.txId); setPaid(null); reload?.(); };

  return <div>
    {(due.length > 0 || paid) && <section className="panel due"><h3>Payments due</h3>
      <ul className="list">{due.slice(0, 5).map(({ p, d }) => <li key={p.id}><span>{p.name} <small className="muted">due {d[0]}</small></span><b>{formatRand(p.amount)}</b><button onClick={() => pay(p)}>{p.kind === "expense" ? "Pay now" : "Mark received"}</button></li>)}</ul>
      {paid && <p className="paid" role="status">Recorded {formatRand(paid.plan.amount)} for {paid.plan.name}. <button className="ghost" onClick={undo}>Undo</button></p>}{payErr && <p className="err" role="alert">{payErr}</p>}
      <p className="hint">Pay now records the payment in this app, dated today. It does not move money in your bank.</p>
      <button className="ghost" onClick={() => go("budgets", "recurring")}>See all repeating payments</button></section>}

    <section className="panel networth">
      <p className="label"><Tip t={G.netWorth}>Net worth</Tip> today</p>
      <p className={"big" + (nw.net < 0 ? " neg" : "")}>{formatRand(nw.net)}</p>
      {total ? <><p className="plain">You own {formatRand(nw.assets)} and owe {formatRand(nw.liabilities)}.</p>
        <div className="ownbar" role="img" aria-label={`You own ${formatRand(nw.assets)} and owe ${formatRand(nw.liabilities)}`}><div className="own" style={{ width: `${ownPct}%` }} /><div className="owe" style={{ width: `${100 - ownPct}%` }} /></div></>
        : <p className="plain">Add what you own and what you owe to see your net worth here.</p>}
      {change && change.change !== 0 && <p className="changeline" data-change>{change.change > 0 ? <b className="good">Up {formatRand(change.change)}</b> : <b className="bad">Down {formatRand(-change.change)}</b>} in the last month{change.skipped ? `, not counting ${change.skipped} ${change.skipped === 1 ? "item" : "items"} added since` : ""}.</p>}
      <div className="pair"><button className="linkcard own" onClick={() => go("asset")}><span><Tip t={G.assets}>What you own</Tip></span><b>{formatRand(nw.assets)}</b><small>See and update your assets</small></button>
        <button className="linkcard owe" onClick={() => go("liability")}><span><Tip t={G.liabilities}>What you owe</Tip></span><b>{formatRand(nw.liabilities)}</b><small>See and update your liabilities</small></button></div>
      <div className="toolbar"><button onClick={() => go("transactions")}>Add a transaction</button><button className="ghost" onClick={() => go("asset")}>Update a balance</button></div>
    </section>

    {where.rows.length > 0 && <section className="panel"><h3>Where your money is</h3>
      <div className="wide"><table className="where"><thead><tr><th>Group</th><th>Amount</th><th>Share of what you own</th></tr></thead><tbody>
        {where.rows.map(r => <tr key={r.key} data-group={r.key}><th scope="row"><Tip t={r.hint}>{r.label}</Tip></th><td>{formatRand(r.total)}</td><td><div className="bar" aria-hidden><div style={{ width: `${where.total > 0 ? Math.max(0, (r.total / where.total) * 100) : 0}%` }} /></div><small>{where.total > 0 ? `${Math.round((r.total / where.total) * 100)}%` : "—"}</small></td></tr>)}</tbody></table></div></section>}

    <section className="panel"><h3>This month, {MONTHS[m - 1]} {y}</h3>
      <div className="stats">
        <div className="stat in"><span><Tip t={G.income}>Income</Tip></span><b data-month="income">{formatRand(moneyIn)}</b><small>Pay, interest and returns</small></div>
        <div className="stat out"><span>Expenses</span><b data-month="expenses">{formatRand(s.expenses)}</b><small>Spending and fees</small></div>
        <div className="stat debt"><span>Debt payments</span><b data-month="debt">{formatRand(s.debtPayments)}</b><small>Not counted as spending</small></div>
        <div className="stat left"><span>Left over</span><b data-month="left" className={left < 0 ? "neg" : ""}>{formatRand(left)}</b><small>Income minus expenses and debt payments</small></div></div>
      {hasBudget && <div className="glance" data-budget><p><b>Budget this month:</b> {formatRand(spent)} spent of {formatRand(budget)} planned. {spent > budget ? <b className="bad">Over by {formatRand(spent - budget)}.</b> : <b className="good">{formatRand(budget - spent)} left.</b>}</p>
        <div className="bar" aria-hidden><div className={spent > budget ? "over" : ""} style={{ width: `${budget > 0 ? Math.min(100, (spent / budget) * 100) : 0}%` }} /></div><button className="ghost" onClick={() => go("budgets", "view")}>See the budget</button></div>}
      <p className="hint">Money you move between your own accounts is not counted. {data.txs.length === 0 && "Record a transaction to see this fill in."}</p></section>

    {pid && reload && <RatesPanel pid={pid} data={data} rules={rules} go={go} reload={reload} />}

    {show && <section className="panel checklist"><h3>Getting started: {doneN} of {needed.length} done</h3>
      <div className="progress" role="progressbar" aria-label="Setup progress" aria-valuemin={0} aria-valuemax={needed.length} aria-valuenow={doneN}><i style={{ width: `${(doneN / needed.length) * 100}%` }} /></div>
      <ul className="steps">{steps.map(x => <li key={x.text} className={x.done ? "done" : ""}><span className="tick" aria-hidden>{x.done ? "✓" : ""}</span><span>{x.text}{x.optional && " (optional)"}{x.done && <span className="sr"> Done.</span>}</span>
        {!x.done && <button className="ghost" onClick={() => go(x.to[0], x.to[1])}>Go there</button>}</li>)}</ul>
      <button className="ghost" onClick={onHideChecklist}>Hide checklist</button></section>}
    <details className="how"><summary>How are these numbers worked out?</summary>
      <p>Each account or item has a recorded value with a date. Its balance now is that value plus the transactions you entered after it. Net worth adds up everything you own and subtracts everything you owe, and each item is counted once.</p>
      <p>Transactions dated in the future are not counted until their date. These are your own figures, not tax or financial advice.</p></details>
  </div>;
}
