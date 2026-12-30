import type { Item, Planned, Valuation } from "./model";
import { addDays, dayNumber, isValidDate, type ISODate } from "./dates";
import { isLiquidItem } from "./model";
import { balanceOn, type Tx } from "./transactions";
import { occurrence } from "./budget";

export interface ForecastEvent { plan: Planned; date: ISODate }
export interface ForecastDay { date: ISODate; events: ForecastEvent[]; income: number; expenses: number; balance: number }

/** A 30-day estimate from today's liquid balances and dated plans; it never changes account values. */
export function cashForecast(plans: Planned[], items: Item[], vals: Valuation[], txs: Tx[], today: ISODate): { starting: number; income: number; expenses: number; ending: number; days: ForecastDay[] } {
  const end = addDays(today, 29);
  const starting = items.filter(isLiquidItem).reduce((sum, item) => {
    const value = balanceOn(item, vals, txs, today).expected;
    return sum + (item.kind === "asset" ? value : -value);
  }, 0);
  const events: ForecastEvent[] = [];
  for (const plan of plans) {
    if (!plan.startDate || !isValidDate(plan.startDate)) continue;
    let index = plan.done ?? 0;
    if (plan.frequency === "weekly") index = Math.max(index, Math.ceil((dayNumber(today) - dayNumber(plan.startDate)) / 7));
    else if (plan.frequency === "monthly" || plan.frequency === "annual") {
      const [startYear, startMonth] = plan.startDate.split("-").map(Number), [todayYear, todayMonth] = today.split("-").map(Number);
      const interval = plan.frequency === "annual" ? 12 : 1;
      index = Math.max(index, Math.floor(((todayYear - startYear) * 12 + todayMonth - startMonth) / interval));
    }
    while (occurrence(plan, index) && occurrence(plan, index)! < today) index++;
    for (; ; index++) {
      const date = occurrence(plan, index);
      if (!date || date > end) break;
      events.push({ plan, date });
      if (plan.frequency === "once-off") break;
    }
  }
  events.sort((a, b) => a.date.localeCompare(b.date) || a.plan.name.localeCompare(b.plan.name));
  const days: ForecastDay[] = [];
  for (const event of events) {
    let day = days[days.length - 1];
    if (!day || day.date !== event.date) {
      day = { date: event.date, events: [], income: 0, expenses: 0, balance: 0 };
      days.push(day);
    }
    day.events.push(event);
    if (event.plan.kind === "income") day.income += event.plan.amount;
    else day.expenses += event.plan.amount;
  }
  let balance = starting;
  for (const day of days) { balance += day.income - day.expenses; day.balance = balance; }
  const income = days.reduce((sum, day) => sum + day.income, 0), expenses = days.reduce((sum, day) => sum + day.expenses, 0);
  return { starting, income, expenses, ending: starting + income - expenses, days };
}
