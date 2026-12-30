import { useState } from "react";
import { formatRand } from "../core/money";
import { balanceOn } from "../core/transactions";
import { minimumOnly, payoff, type Debt, type Payoff } from "../core/debt";
import type { Item } from "../core/model";
import { profileStore } from "../core/profiles";
import type { Data } from "../data";
import { Tip, today, tryRand } from "./common";

function DebtFields({ pid, item, reload }: { pid: string; item: Item; reload: () => void }) {
  const [rate, setRate] = useState(item.rate === undefined ? "" : String(item.rate));
  const [min, setMin] = useState(item.minPayment === undefined ? "" : (item.minPayment / 100).toFixed(2)), [err, setErr] = useState("");
  const save = async () => {
    const r = rate.trim() === "" ? undefined : Number(rate), m = min.trim() === "" ? undefined : tryRand(min);
    if (r !== undefined && (!Number.isFinite(r) || r < 0 || r > 200)) return setErr("Enter a yearly interest rate between 0 and 200%.");
    if (m !== undefined && (m === null || m <= 0)) return setErr("Enter a minimum payment above 0, like 500 or 1 250,50.");
    await (await profileStore<Item>(pid, "accounts")).put({ ...item, rate: r, minPayment: m ?? undefined });
    setErr(""); reload();
  };
  return <>
    <td><input aria-label={`Interest rate % per year for ${item.name}`} inputMode="decimal" value={rate} onChange={e => setRate(e.target.value)} placeholder="e.g. 21.5" /></td>
    <td><input aria-label={`Minimum monthly payment in rand for ${item.name}`} inputMode="decimal" value={min} onChange={e => setMin(e.target.value)} placeholder="e.g. 500" /></td>
    <td><button className="ghost" aria-label={`Save rate and minimum for ${item.name}`} onClick={save}>Save</button>{err && <p className="err" role="alert">{err}</p>}</td>
  </>;
}

const months = (n: number) => `${n} month${n === 1 ? "" : "s"}`;
const savedText = (plan: Payoff, base: Payoff | null) => base ? formatRand(Math.max(0, base.totalInterest - plan.totalInterest)) : "—";

export function DebtPlanner({ pid, data, reload }: { pid: string; data: Data; reload: () => void }) {
  const [extraText, setExtraText] = useState("");
  const t = today(), liabilities = data.items.filter(i => i.kind === "liability" && !i.soldAt);
  const rows = liabilities.map(item => ({ item, balance: balanceOn(item, data.vals, data.txs, t).expected }));
  const active = rows.filter(r => r.balance > 0);
  const missing = active.filter(r => r.item.rate === undefined || r.item.minPayment === undefined || r.item.minPayment <= 0);
  const debts: Debt[] = active.filter(r => !missing.includes(r)).map(r => ({ id: r.item.id, name: r.item.name, balance: r.balance, rate: r.item.rate!, minPayment: r.item.minPayment! }));
  const extra = extraText.trim() === "" ? 0 : tryRand(extraText), extraBad = extra === null || extra < 0;
  const base = missing.length ? null : minimumOnly(debts, t), av = missing.length || extraBad ? null : payoff(debts, extra, "avalanche", t), sn = missing.length || extraBad ? null : payoff(debts, extra, "snowball", t);

  return <div className="sub" data-debt-planner><h3>Debt payoff planner</h3>
    <p className="hint">Compare avalanche (highest interest rate first) with snowball (smallest balance first). Enter each debt's yearly interest rate and minimum monthly payment. The plan assumes you keep paying the same total every month, so a cleared debt's minimum rolls onto the next one, plus any extra you add. It is an estimate, not financial advice.</p>
    {rows.length === 0 ? <p className="hint">Add a liability above to plan how to pay it off.</p> : <>
      <div className="wide"><table><thead><tr><th>Debt</th><th>Balance now</th><th>Interest rate (% per year)</th><th>Minimum payment (R)</th><th></th></tr></thead><tbody>
        {rows.map(({ item, balance }) => <tr key={item.id}><td>{item.name}</td><td>{formatRand(balance)}</td><DebtFields pid={pid} item={item} reload={reload} /></tr>)}
      </tbody></table></div>
      <div className="toolbar"><label>Extra monthly payment (R)<input inputMode="decimal" value={extraText} onChange={e => setExtraText(e.target.value)} placeholder="0" /></label></div>
      {extraBad && <p className="err" role="alert">Enter an extra amount like 0, 500 or 1 250,50.</p>}
      {!extraBad && active.length === 0 && <p className="hint">Nothing owed on your liabilities right now.</p>}
      {!extraBad && active.length > 0 && missing.length > 0 && <p className="hint">Enter a yearly interest rate and a minimum payment above 0 for each debt to see your payoff plan.</p>}
      {!extraBad && av && sn && <>
        <div className="wide"><table data-payoff><thead><tr><th>Plan</th><th>Debt free by</th><th>Time</th><th>Total interest</th><th>Interest saved vs minimums only</th></tr></thead><tbody>
          <tr data-plan="avalanche"><th scope="row">Avalanche</th><td>{av.payoffDate}</td><td>{months(av.months)}</td><td>{formatRand(av.totalInterest)}</td><td>{savedText(av, base)}</td></tr>
          <tr data-plan="snowball"><th scope="row">Snowball</th><td>{sn.payoffDate}</td><td>{months(sn.months)}</td><td>{formatRand(sn.totalInterest)}</td><td>{savedText(sn, base)}</td></tr>
        </tbody></table></div>
        <p className="hint" data-order="avalanche">Avalanche order: {av.order.map(d => d.name).join(" → ")}. Snowball order: {sn.order.map(d => d.name).join(" → ")}.</p>
        {!base && <p className="hint">Paying only the minimums would never clear these debts, so there is no interest-saved figure to compare against.</p>}
      </>}
      {!extraBad && extra === 0 && active.length > 0 && missing.length === 0 && !av && <p className="err" role="alert">The minimum payments don't cover the interest, so these debts would never be paid off. Increase a minimum payment or add an extra monthly amount.</p>}
    </>}
  </div>;
}
