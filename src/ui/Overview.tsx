import { useMemo, useState } from "react";
import { formatRand, formatUsd } from "../core/money";
import { actuals, dueNow, kids, periodRange, plannedFor, rollup } from "../core/budget";
import { addDays, addMonths, dayNumber, daysInMonth } from "../core/dates";
import { effectiveRules } from "../core/rules";
import { confirmRows } from "../core/reconcile";
import { monthlyTrends } from "../core/trends";
import { cashForecast } from "../core/cashForecast";
import { goalProgress, monthlyGoalAmount } from "../core/goals";
import { LineChart } from "./LineChart";
import { balanceOn, netWorthTx, summarize } from "../core/transactions";
import { changeSince, groupBalances } from "../core/overview";
import { isLiquidItem, type Planned } from "../core/model";
import { payPlan, undoPay, type Data } from "../data";
import { G, MONTHS, Tip, today, usePhotos, type BudgetSub, type Tab } from "./common";
import { RatesPanel } from "./RatesPanel";

const MIN_INSIGHT_INCREASE = 10_000;
const MIN_INSIGHT_INCREASE_RATIO = 0.2;

export function Overview({ pid, data, go, reload, onHideChecklist, easterEggsEnabled = true, celebrityNetWorth, darkKnightTheme = false }: { pid?: string; data: Data; go: (t: Tab, sub?: BudgetSub) => void; reload?: () => void; onHideChecklist: () => void; easterEggsEnabled?: boolean; celebrityNetWorth?: number; darkKnightTheme?: boolean }) {
  const [paid, setPaid] = useState<{ plan: Planned; txId: string } | null>(null), [payErr, setPayErr] = useState("");
  const [moneyBills, setMoneyBills] = useState<{ id: string; kind: "money" | "rock" | "flame" | "batarang"; left: number; delay: number; rotation: number }[]>([]);
  const photos = usePhotos(pid, data);
  const t = today(), rules = useMemo(() => effectiveRules(data.rules), [data.rules]);
  const nw = netWorthTx(data.items, data.vals, data.txs, t), { start, end } = periodRange("monthly", t);
  const stale = confirmRows(data.items, data.vals, t).filter(r => r.stale), trends = monthlyTrends(data.items, data.vals, data.txs, t);
  const displayedNetWorth = celebrityNetWorth ?? nw.net;
  const expendableAssets = data.items.filter(i => i.kind === "asset" && !i.soldAt && isLiquidItem(i)).reduce((sum, item) => sum + balanceOn(item, data.vals, data.txs, t).expected, 0);
  const monthTxs = data.txs.filter(x => x.date >= start && x.date <= end && x.date <= t), s = summarize(monthTxs), moneyIn = s.income + s.investmentIncome, left = moneyIn - s.expenses - s.debtPayments;
  const total = Math.max(0, nw.assets) + Math.max(0, nw.liabilities), ownPct = total ? (Math.max(0, nw.assets) / total) * 100 : 0, [y, m] = start.split("-").map(Number);
  const biggestAsset = data.items.filter(i => i.kind === "asset" && !i.soldAt).reduce<{ id: string; name: string; value: number } | null>((best, item) => {
    const value = balanceOn(item, data.vals, data.txs, t).expected;
    return !best || value > best.value ? { id: item.id, name: item.name, value } : best;
  }, null);
  const biggestAssetPhoto = biggestAsset ? photos.find(p => p.itemId === biggestAsset.id) : undefined;
  const biggestLiability = data.items.filter(i => i.kind === "liability").reduce<{ name: string; value: number } | null>((best, item) => {
    const value = balanceOn(item, data.vals, data.txs, t).expected;
    return !best || value > best.value ? { name: item.name, value } : best;
  }, null);
  const where = groupBalances(data.items, data.vals, data.txs, t), change = changeSince(data.items, data.vals, data.txs, addMonths(t, -1), t);
  // this month's budget, using the same maths as the Budgets tab
  const { direct, none } = actuals(monthTxs, data.cats, start, end), roll = rollup(data.cats, direct), top = kids(data.cats, null, "expense");
  const planned = top.map(c => plannedFor(c.id, data.cats, data.budgets, data.planned, "monthly", { start, end })), hasBudget = planned.some(p => p !== null);
  const categoryBudget = planned.reduce<number>((a, p) => a + (p ?? 0), 0), spent = top.reduce((a, c) => a + (roll.get(c.id) ?? 0), 0) + none.expense;
  const budget = data.settings?.totalBudgetPeriod === "monthly" && data.settings.totalBudget !== undefined ? data.settings.totalBudget : categoryBudget;
  const hasTotalBudget = data.settings?.totalBudgetPeriod === "monthly" && data.settings.totalBudget !== undefined;
  const previousStart = addMonths(start, -1), [previousYear, previousMonth] = previousStart.split("-").map(Number);
  const previousEnd = addDays(previousStart, Math.min(dayNumber(t) - dayNumber(start), daysInMonth(previousYear, previousMonth) - 1));
  const previousActuals = actuals(data.txs, data.cats, previousStart, previousEnd), previousRoll = rollup(data.cats, previousActuals.direct);
  const spendingInsight = top.map(category => {
    const current = roll.get(category.id) ?? 0, previous = previousRoll.get(category.id) ?? 0;
    return { name: category.name, current, previous, increase: current - previous };
  }).filter(x => x.previous > 0 && x.increase >= MIN_INSIGHT_INCREASE && x.increase / x.previous >= MIN_INSIGHT_INCREASE_RATIO).sort((a, b) => b.increase - a.increase)[0];
  const forecast = cashForecast(data.planned, data.items, data.vals, data.txs, t);
  const upcomingCount = forecast.days.reduce((count, day) => count + day.events.length, 0);
  const steps: { text: string; done: boolean; optional?: boolean; to: [Tab, BudgetSub?] }[] = [
    { text: "Add an account or something you own", done: data.items.some(i => i.kind === "asset"), to: ["asset"] },
    { text: "Add anything you owe, such as a loan or card. Skip this if you owe nothing.", done: data.items.some(i => i.kind === "liability"), optional: true, to: ["liability"] },
    { text: "Record your first transaction", done: data.txs.length > 0, to: ["transactions"] },
    { text: "Set up spending categories", done: data.cats.length > 0, to: ["budgets", "categories"] },
    { text: "Set a budget for a category", done: data.budgets.length > 0, to: ["budgets", "view"] },
    { text: "Add an income or expense, such as rent or salary", done: data.planned.some(p => p.startDate && p.accountId), to: ["budgets", "recurring"] },
    { text: "Create a savings goal", done: (data.goals?.length ?? 0) > 0, optional: true, to: ["budgets", "goals"] },
  ];
  const needed = steps.filter(x => !x.optional), doneN = needed.filter(x => x.done).length, show = doneN < needed.length && !data.settings?.hideChecklist;
  const due = data.planned.filter(p => data.items.some(i => i.id === p.accountId && isLiquidItem(i))).map(p => ({ p, d: dueNow(p, t) })).filter(x => x.d.length);
  const nextGoal = [...(data.goals ?? [])].filter(g => g.saved < g.target).sort((a, b) => (a.targetDate ?? "9999-12-31").localeCompare(b.targetDate ?? "9999-12-31"))[0], goalMonthly = nextGoal ? monthlyGoalAmount(nextGoal, t) : null;
  const pay = async (p: Planned) => { if (!pid) return; try { const r = await payPlan(pid, p, data.cats, t); setPaid({ plan: p, txId: r.txId }); setPayErr(""); reload?.(); } catch (e) { setPayErr((e as Error).message); } };
  const undo = async () => { if (!pid || !paid) return; await undoPay(pid, paid.plan, paid.txId); setPaid(null); reload?.(); };
  const dropMoney = () => {
    if (!easterEggsEnabled) return;
    const kind: "money" | "rock" | "flame" | "batarang" = darkKnightTheme ? "batarang" : displayedNetWorth > 0 ? "money" : displayedNetWorth < 0 ? "flame" : "rock";
    const batch = Array.from({ length: 18 }, (_, i) => ({ id: `${kind}-${Date.now()}-${i}-${Math.random()}`, kind, left: 3 + Math.random() * 94, delay: Math.random() * 350, rotation: -25 + Math.random() * 50 }));
    setMoneyBills(current => [...current, ...batch]);
    const ids = new Set(batch.map(bill => bill.id));
    window.setTimeout(() => setMoneyBills(current => current.filter(bill => !ids.has(bill.id))), 2200);
  };

  return <div>
    {(due.length > 0 || paid) && <section className="panel due"><h3>Payments due</h3>
      <ul className="list">{due.slice(0, 5).map(({ p, d }) => <li key={p.id}><span>{p.name} <small className="muted">due {d[0]}</small></span><b>{formatRand(p.amount)}</b><button onClick={() => pay(p)}>{p.kind === "expense" ? "Pay now" : "Mark received"}</button></li>)}</ul>
      {paid && <p className="paid" role="status">Recorded {formatRand(paid.plan.amount)} for {paid.plan.name}. <button className="ghost" onClick={undo}>Undo</button></p>}{payErr && <p className="err" role="alert">{payErr}</p>}
      <p className="hint">Pay now records the payment in this app, dated today. It does not move money in your bank.</p>
      <button className="ghost" onClick={() => go("budgets", "recurring")}>Add income/expense</button></section>}

    {stale.length > 0 && <section className="panel" data-reconcile><h3>Balance check reminder</h3>
      <p className="hint">These accounts are due for a quick check against your bank or statements: {stale.slice(0, 4).map(r => `${r.item.name} (${r.days === null ? "never confirmed" : `${r.days} days ago`})`).join(", ")}{stale.length > 4 ? ` and ${stale.length - 4} more` : ""}. Confirming takes a minute and keeps your net worth trustworthy.</p>
      <button className="ghost" onClick={() => go("transactions")}>Confirm balances</button></section>}
    {nextGoal && <section className="panel" data-overview-goal><h3>Saving toward: {nextGoal.name}</h3>
      <p>{formatRand(nextGoal.saved)} of {formatRand(nextGoal.target)} · {Math.round(goalProgress(nextGoal))}%</p>
      <progress aria-label={`${nextGoal.name} progress`} max={100} value={goalProgress(nextGoal)} />
      {goalMonthly !== null && goalMonthly > 0 && <p className="hint">About {formatRand(goalMonthly)} per month to reach your target by {nextGoal.targetDate}.</p>}
      <button className="ghost" onClick={() => go("budgets", "goals")}>Update goal progress</button></section>}

    <section className="panel monthly-review" data-monthly-review>
      <details>
        <summary><span>Monthly check-in</span><small>{MONTHS[m - 1]} {y} · 3 quick reviews</small></summary>
        <p className="hint">A short review of your balances, spending plan and upcoming bills. These checks use the information you have entered; they do not change anything in your bank.</p>
        <div className="review-grid">
          <article className="review-step">
            <h4>1. Check balances</h4>
            <p>{data.items.length === 0 ? "Add accounts to keep your recorded balances up to date." : stale.length ? `${stale.length} ${stale.length === 1 ? "balance needs" : "balances need"} checking against a recent statement.` : "No balance checks are overdue."}</p>
            <button className="ghost" onClick={() => go("transactions")}>Review balances</button>
          </article>
          <article className="review-step">
            <h4>2. Review spending</h4>
            <p>{hasBudget || hasTotalBudget ? `${formatRand(spent)} spent of ${formatRand(budget)} planned so far this month.` : "Set a budget to compare your plan with recorded spending."}</p>
            <button className="ghost" onClick={() => go("budgets", "view")}>{hasBudget || hasTotalBudget ? "Review budget" : "Set a budget"}</button>
          </article>
          <article className="review-step">
            <h4>3. Look ahead</h4>
            <p>{upcomingCount ? `${upcomingCount} planned ${upcomingCount === 1 ? "payment or income item" : "payments or income items"} in the next 30 days.` : "No upcoming income or expenses are planned yet."}</p>
            <button className="ghost" onClick={() => go("budgets", "recurring")}>Review upcoming plans</button>
          </article>
        </div>
      </details>
    </section>

    <section className="panel networth">
      {moneyBills.map(bill => <span className={`money-bill ${bill.kind}`} key={bill.id} style={{ left: `${bill.left}%`, animationDelay: `${bill.delay}ms`, rotate: `${bill.rotation}deg` }} aria-hidden="true">{bill.kind === "money" ? "$" : bill.kind === "rock" ? "🪨" : bill.kind === "flame" ? "🔥" : ""}</span>)}
      <div className="networth-headline"><div><p className="label"><Tip t={G.netWorth}>Net worth</Tip> today</p>
        <button className={"big networth-trigger" + (celebrityNetWorth !== undefined ? " celebrity-networth" : displayedNetWorth < 0 ? " neg" : "")} type="button" aria-label="Drop money" onClick={dropMoney}>{celebrityNetWorth !== undefined ? formatUsd(celebrityNetWorth) : formatRand(displayedNetWorth)}</button></div>
        <div className="expendable"><p className="label">Expendable assets</p><p className="expendable-value" data-expendable>{formatRand(expendableAssets)}</p><small>Liquid assets</small></div></div>
      {total ? <><p className="plain">You own {formatRand(nw.assets)} and owe {formatRand(nw.liabilities)}.</p>
        <div className="ownbar" role="img" aria-label={`You own ${formatRand(nw.assets)} and owe ${formatRand(nw.liabilities)}`}><div className="own" style={{ width: `${ownPct}%` }} /><div className="owe" style={{ width: `${100 - ownPct}%` }} /></div></>
        : <p className="plain">Add what you own and what you owe to see your net worth here.</p>}
      {change && change.change !== 0 && <p className="changeline" data-change>{change.change > 0 ? <b className="good">Up {formatRand(change.change)}</b> : <b className="bad">Down {formatRand(-change.change)}</b>} in the last month{change.skipped ? `, not counting ${change.skipped} ${change.skipped === 1 ? "item" : "items"} added since` : ""}.</p>}
      <div className="pair"><button className="linkcard own" onClick={() => go("asset")}><span><Tip t={G.assets}>What you own</Tip></span><b>{formatRand(nw.assets)}</b><small>See and update your assets</small></button>
        <button className="linkcard owe" onClick={() => go("liability")}><span><Tip t={G.liabilities}>What you owe</Tip></span><b>{formatRand(nw.liabilities)}</b><small>See and update your liabilities</small></button></div>
      {biggestAsset || biggestLiability ? <div className="pair biggest-pair">
        {biggestAsset ? <button className="linkcard own biggest-asset" onClick={() => go("asset")}><span>Biggest asset</span><span className="biggest-asset-heading">{biggestAssetPhoto && <img src={biggestAssetPhoto.dataUrl} alt="" />}<b className="biggest-asset-name">{biggestAsset.name}</b></span><span className="biggest-asset-value">{formatRand(biggestAsset.value)} <small>current value</small></span></button>
          : <div className="linkcard own biggest-asset"><span>Biggest asset</span><b className="biggest-asset-empty">BROKE MF</b></div>}
        {biggestLiability ? <button className="linkcard owe biggest-liability" onClick={() => go("liability")}><span>Biggest liability</span><b className="biggest-liability-name">{biggestLiability.name}</b><span className="biggest-liability-value">{formatRand(biggestLiability.value)} <small>current amount owed</small></span></button>
          : <div className="linkcard owe biggest-liability"><span>Biggest liability</span><b className="biggest-liability-empty">DEBT FREEE</b></div>}
      </div> : <p className="biggest-empty-message" role="status">DID u just enter nothing during setup? :(</p>}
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
      {(hasBudget || hasTotalBudget) && <div className="glance" data-budget><p><b>{hasTotalBudget ? "Total budget this month:" : "Budget this month:"}</b> {formatRand(spent)} spent of {formatRand(budget)} planned. {spent > budget ? <b className="bad">Over by {formatRand(spent - budget)}.</b> : <b className="good">{formatRand(budget - spent)} left.</b>}</p>
        <div className="bar" aria-hidden><div className={spent > budget ? "over" : ""} style={{ width: `${budget > 0 ? Math.min(100, (spent / budget) * 100) : 0}%` }} /></div><button className="ghost" onClick={() => go("budgets", "view")}>See the budget</button></div>}
      <p className="hint">Money you move between your own accounts is not counted. {data.txs.length === 0 && "Record a transaction to see this fill in."}</p></section>

    {spendingInsight && <section className="panel spending-insight" data-spending-insight aria-labelledby="spending-insight-title">
      <h3 id="spending-insight-title">Spending insight</h3>
      <p>Recorded spending in <b>{spendingInsight.name}</b> is up {formatRand(spendingInsight.increase)} compared with the same dates last month ({formatRand(spendingInsight.current)} this month so far, versus {formatRand(spendingInsight.previous)}). This is a comparison, not a judgment; check the transactions to see what changed.</p>
      <button className="ghost" onClick={() => go("budgets", "view")}>Explore category spending</button>
    </section>}

    {trends.some(p => p.netWorth !== 0 || p.income !== 0 || p.expenses !== 0 || p.debtPayments !== 0) && <section className="panel" data-trends><h3>Trends</h3>
      <p className="hint">The last 12 months, worked out from the values and transactions you already entered. The current month is so far.</p>
      <h4>Net worth</h4>
      <LineChart label="Net worth over the last 12 months" format={formatRand} lines={[{ name: "Net worth", color: "#0b6b86", points: trends.map(p => ({ x: dayNumber(p.asOf), y: p.netWorth })) }]} />
      <h4>Income and expenses</h4>
      <LineChart label="Income and expenses over the last 12 months" format={formatRand} lines={[{ name: "Income", color: "#1a7747", points: trends.map(p => ({ x: dayNumber(p.asOf), y: p.income })) }, { name: "Expenses", color: "#b3301d", points: trends.map(p => ({ x: dayNumber(p.asOf), y: p.expenses })) }]} />
      <details><summary>Month by month</summary><div className="wide"><table><thead><tr><th>Month</th><th>Net worth</th><th>Income</th><th>Expenses</th><th>Debt payments</th><th>Left over</th><th>Savings rate</th></tr></thead><tbody>
        {trends.map(p => <tr key={p.month} data-trend={p.month.slice(0, 7)}><td>{MONTHS[Number(p.month.slice(5, 7)) - 1]} {p.month.slice(0, 4)}</td><td>{formatRand(p.netWorth)}</td><td>{formatRand(p.income)}</td><td>{formatRand(p.expenses)}</td><td>{formatRand(p.debtPayments)}</td><td>{formatRand(p.savings)}</td><td>{p.savingsRate === null ? "—" : `${Math.round(p.savingsRate * 100)}%`}</td></tr>)}
      </tbody></table></div></details></section>}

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
