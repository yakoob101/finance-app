import { useState } from "react";
import type { Data } from "../data";
import { deleteGoal, saveGoal, uid, nowISO } from "../data";
import { goalProgress, monthlyGoalAmount } from "../core/goals";
import { formatRand } from "../core/money";
import { today, tryRand, Intro } from "./common";
import type { Goal } from "../core/model";
import { isValidDate } from "../core/dates";

export function Goals({ pid, data, reload }: { pid: string; data: Data; reload: () => void }) {
  const [name, setName] = useState(""), [target, setTarget] = useState(""), [saved, setSaved] = useState(""), [targetDate, setTargetDate] = useState("");
  const [editing, setEditing] = useState<{ id: Goal["id"]; value: string } | null>(null), [err, setErr] = useState("");
  const add = async () => {
    const amount = tryRand(target), current = saved.trim() ? tryRand(saved) : 0;
    if (!name.trim()) return setErr("Give this goal a name, such as Emergency fund.");
    if (amount === null || amount <= 0) return setErr("Enter a target above R0.");
    if (current === null || current < 0) return setErr("Enter an amount saved of R0 or more.");
    if (targetDate && (!isValidDate(targetDate) || targetDate < today())) return setErr("Choose a valid date today or in the future.");
    await saveGoal(pid, { id: `goal:${uid()}`, name: name.trim(), target: amount, saved: current, targetDate: targetDate || undefined, createdAt: nowISO() });
    setName(""); setTarget(""); setSaved(""); setTargetDate(""); setErr(""); reload();
  };
  const update = async (goal: Goal) => {
    if (!editing || editing.id !== goal.id) return;
    const amount = tryRand(editing.value);
    if (amount === null || amount < 0) return setErr("Enter an amount saved of R0 or more.");
    await saveGoal(pid, { ...goal, saved: amount });
    setEditing(null); setErr(""); reload();
  };
  const remove = async (goal: Goal) => {
    if (!confirm(`Delete the "${goal.name}" goal? This will not change your accounts or transactions.`)) return;
    await deleteGoal(pid, goal.id); reload();
  };
  const sorted = [...(data.goals ?? [])].sort((a, b) => (a.targetDate ?? "9999-12-31").localeCompare(b.targetDate ?? "9999-12-31") || a.createdAt.localeCompare(b.createdAt));

  return <section data-goals>
    <h2>Savings goals</h2>
    <Intro>Choose something you want to save for and track your progress. A goal is only a planning note: it does not move money or change your account balances or net worth. Enter the amount you have set aside; update it as that changes.</Intro>
    <div className="sub"><h3>Create a goal</h3>
      <div className="form">
        <label>What are you saving for?<input value={name} maxLength={60} onChange={e => setName(e.target.value)} placeholder="Emergency fund" /></label>
        <label>Target amount (R)<input inputMode="decimal" value={target} onChange={e => setTarget(e.target.value)} placeholder="10 000" /></label>
        <label>Already saved (R)<input inputMode="decimal" value={saved} onChange={e => setSaved(e.target.value)} placeholder="0" /></label>
        <label>Target date (optional)<input type="date" min={today()} value={targetDate} onChange={e => setTargetDate(e.target.value)} /><small className="fh">A date lets the app estimate a monthly saving amount.</small></label>
        <button type="button" onClick={add}>Add savings goal</button>
        {err && <p className="err" role="alert">{err}</p>}
      </div>
    </div>
    {sorted.length === 0 ? <p className="hint">No goals yet. Start with one important thing you want to save for.</p> :
      <ul className="items">{sorted.map(goal => {
        const progress = goalProgress(goal), monthly = monthlyGoalAmount(goal, today());
        return <li className="item" key={goal.id} data-goal={goal.id}>
          <div className="toolbar"><h3>{goal.name}</h3><button className="danger" onClick={() => remove(goal)}>Delete goal</button></div>
          <p><b>{formatRand(goal.saved)}</b> saved of <b>{formatRand(goal.target)}</b>{goal.targetDate && <> · target {goal.targetDate}</>}</p>
          <progress aria-label={`${goal.name} progress`} max={100} value={progress}>{Math.round(progress)}%</progress>
          <p className="hint">{Math.round(progress)}% of your target. {monthly === null ? goal.targetDate && goal.targetDate < today() ? "The target date has passed; choose a new date if you still want a monthly estimate." : "Add a target date to see an estimated monthly amount." : monthly === 0 ? "You have reached this target." : `To reach it by your target date, aim to save about ${formatRand(monthly)} per month.`}</p>
          {editing?.id === goal.id ? <div className="form inline">
            <label>Amount saved so far (R)<input inputMode="decimal" value={editing.value} onChange={e => setEditing({ ...editing, value: e.target.value })} /></label>
            <button onClick={() => update(goal)}>Save progress</button>
            <button className="ghost" onClick={() => { setEditing(null); setErr(""); }}>Cancel</button>
          </div> : <button className="ghost" onClick={() => { setErr(""); setEditing({ id: goal.id, value: (goal.saved / 100).toFixed(2) }); }}>Update amount saved</button>}
        </li>;
      })}</ul>}
  </section>;
}
