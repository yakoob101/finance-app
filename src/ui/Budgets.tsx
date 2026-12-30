import { useState } from "react";
import type { Data } from "../data";
import { BudgetView } from "./BudgetView";
import { Categories } from "./Categories";
import { Recurring } from "./Recurring";
import { today, Intro, type BudgetSub } from "./common";
import { dueNow } from "../core/budget";
import { Goals } from "./Goals";

export function Budgets({ pid, data, reload, sub: subProp, onSub }: { pid: string; data: Data; reload: () => void; sub?: BudgetSub; onSub?: (s: BudgetSub) => void }) {
  const [local, setLocal] = useState<BudgetSub>("view"), sub = subProp ?? local, setSub = (s: BudgetSub) => (onSub ? onSub(s) : setLocal(s));
  const due = data.planned.filter(p => data.items.some(i => i.id === p.accountId)).reduce((n, p) => n + (dueNow(p, today()).length ? 1 : 0), 0);
  const tabs = [["recurring", due ? `Add income/expense (${due} due)` : "Add income/expense"], ["view", "Budget vs actual"], ["categories", "Categories"], ["goals", "Savings goals"]] as const;
  return <section><h2>Budgets</h2>
    <Intro>Plan your money here. Sort spending into categories, set budgets, and add income or expenses, including once-off and repeating amounts. Then compare what you planned with what you actually spent.</Intro>
    <div className="toolbar" role="group" aria-label="Budget sections">{tabs.map(([k, l]) => <button key={k} className={sub === k ? "" : "ghost"} aria-pressed={sub === k} onClick={() => setSub(k)}>{l}</button>)}</div>
    {sub === "view" && <BudgetView pid={pid} data={data} reload={reload} />}
    {sub === "categories" && <Categories pid={pid} data={data} reload={reload} />}
    {sub === "recurring" && <Recurring pid={pid} data={data} reload={reload} />}
    {sub === "goals" && <Goals pid={pid} data={data} reload={reload} />}
  </section>;
}
