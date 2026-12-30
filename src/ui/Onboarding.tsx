import { useRef, useState, type ReactNode } from "react";
import { formatRand } from "../core/money";
import type { Freq, Planned } from "../core/model";
import { createProfile, deleteProfile, setActiveProfile, profileStore } from "../core/profiles";
import type { Settings } from "../core/model";
import { addItem, uid } from "../data";
import { restoreBackup, restoreSummary } from "../core/backup";
import { ItemForm, G, Tip, MONTHS, today, tryRand, type NewItem } from "./common";
import { ImportStart } from "./ImportStart";
import type { Kind } from "../core/model";

type Draft = (NewItem & { kind: Kind })[];
const FREQ: Freq[] = ["weekly", "monthly", "annual"];

function Frame({ title, intro, step, children, back, next, nextLabel = "Next", skip }: { title: string; intro?: ReactNode; step?: number; children: ReactNode; back?: () => void; next: () => void; nextLabel?: string; skip?: () => void }) {
  return <main className="card">{step && <><div className="progress" role="progressbar" aria-label={`Step ${step} of 5`} aria-valuemin={1} aria-valuemax={5} aria-valuenow={step}><i style={{ width: `${step * 20}%` }} /></div><p className="stepno">Step {step} of 5</p></>}<h1>{title}</h1>{intro && <p className="intro">{intro}</p>}{children}
    <div className="nav">{back && <button className="ghost" onClick={back}>Back</button>}{skip && <button className="ghost" onClick={skip}>Skip</button>}<button onClick={next}>{nextLabel}</button></div></main>;
}
function ItemList({ list, setList, kind }: { list: Draft; setList: (d: Draft) => void; kind: Kind }) {
  const mine = list.map((x, i) => ({ x, i })).filter(({ x }) => x.kind === kind);
  return <ul className="list">{mine.map(({ x, i }) => <li key={i}><span>{x.name}</span><b>{formatRand(x.value)}</b><button className="ghost" onClick={() => setList(list.filter((_, j) => j !== i))}>Remove</button></li>)}</ul>;
}

export function Onboarding({ first, onCancel, onDone }: { first: boolean; onCancel?: () => void; onDone: () => void }) {
  const [step, setStep] = useState(0), [err, setErr] = useState(""), [mode, setMode] = useState<"" | "import">(""), [restoring, setRestoring] = useState(false), [restored, setRestored] = useState<string | null>(null);
  const [name, setName] = useState(""), [bm, setBm] = useState(""), [by, setBy] = useState("");
  const busy = useRef(false);
  const [inc, setInc] = useState(""), [per, setPer] = useState<Freq>("monthly");
  const [list, setList] = useState<Draft>([]), [planned, setPlanned] = useState<Planned[]>([]);
  const [pk, setPk] = useState<"income" | "expense">("expense"), [pn, setPn] = useState(""), [pa, setPa] = useState(""), [pf, setPf] = useState<Freq>("monthly");
  const go = (n: number) => { setErr(""); setStep(n); };

  const about = () => {
    const m = bm ? Number(bm) : undefined, y = Number(by), i = inc.trim() ? tryRand(inc) : 0;
    if (!name.trim()) return setErr("Enter a profile name.");
    if (m !== undefined && (!Number.isInteger(m) || m < 1 || m > 12)) return setErr("Choose a valid birth month or leave it blank.");
    if (!by.trim() || !Number.isInteger(y) || y < 1900 || y > new Date().getFullYear()) return setErr("Enter your birth year, for example 1990.");
    if (i === null || i < 0) return setErr("Enter your income, for example 15000, or leave it blank to use 0.");
    go(2);
  };
  const addPlanned = () => {
    const v = tryRand(pa);
    if (!pn.trim() || v === null || v <= 0) return setErr("Enter a name and an amount above 0.");
    setPlanned([...planned, { id: uid(), kind: pk, name: pn.trim(), amount: v, frequency: pf }]); setPn(""); setPa(""); setErr("");
  };
  const finish = async () => {
    if (busy.current) return;
    busy.current = true;
    let id: string | undefined;
    try {
      const p = await createProfile(name); id = p.id;
      const s: Settings = { id: "settings", name: name.trim(), ...(bm ? { birthMonth: Number(bm) } : {}), birthYear: Number(by), incomeAmount: inc.trim() ? (tryRand(inc) ?? 0) : 0, incomePeriod: per };
      await (await profileStore<Settings>(p.id, "settings")).put(s);
      for (const x of list) await addItem(p.id, { kind: x.kind, type: x.type, name: x.name, isAccount: x.isAccount, liquid: x.liquid }, today(), x.value);
      await (await profileStore<Planned>(p.id, "recurring")).putMany(planned);
      await setActiveProfile(p.id);
    } catch (e) {
      if (id) { try { await deleteProfile(id); } catch { /* keep showing the original error */ } }
      busy.current = false; go(1); setErr((e as Error).message); return;
    }
    onDone();
  };
  const add = (kind: Kind) => (i: NewItem) => setList([...list, { ...i, kind }]);
  const restore = async (f?: File) => {
    if (!f) return;
    if (f.size > 100 * 1024 * 1024) return setErr("That backup file is over 100 MB, which is too big.");
    setErr(""); setRestored(null); setRestoring(true);
    try {
      const made = await restoreBackup(await f.text(), true);
      // Show what was skipped before leaving the welcome screen, so damaged entries are never dropped silently.
      if (made.skipped.length) { setRestoring(false); setRestored(restoreSummary(made)); }
      else onDone();
    }
    catch (e) { setRestoring(false); setErr((e as Error).message || "Could not restore that backup."); }
  };

  if (mode === "import") return <ImportStart onDone={onDone} onBack={() => setMode("")} />;
  if (step === 0) return <main className="card welcome"><h1>Welcome to My Money</h1>
    <p className="intro">A private place to keep track of your money. Everything stays on this device.</p>
    <ul className="ticks"><li>See what you own and what you owe, and your net worth.</li><li>Record money coming in and going out.</li><li>Plan with budgets and repeating payments.</li></ul>
    <p className="intro">Setup takes five short steps. You can skip any of them and add things later.</p>
    <p className="intro"><b>Used My Money before?</b> Restore a backup file under Profile options → Export backup (JSON) to get everything back. A transactions CSV file brings back only your transactions, accounts and categories.</p>
    {restored && <><p className="hint" role="status">{restored}</p><button onClick={onDone}>Continue</button></>}
    {restoring && <p className="hint" role="status">Restoring your backup…</p>}{err && <p className="err" role="alert">{err}</p>}
    <div className="nav">{onCancel && <button className="ghost" onClick={onCancel}>Cancel</button>}<label className="filebtn">Restore a backup<input type="file" accept=".json,application/json" aria-label="Restore a backup" disabled={restoring} onChange={e => { restore(e.target.files?.[0]); e.target.value = ""; }} /></label><button className="ghost" onClick={() => setMode("import")}>Import a CSV file</button><button onClick={() => go(1)} disabled={restoring}>{first ? "Get started" : "Set up profile"}</button></div></main>;
  if (step === 1) return <Frame key="step1" step={1} title="About you" intro="Birth year is needed for age-based tax estimates; birth month is optional and can make them more precise. Income is optional and defaults to R0 if left blank. All of it stays on this device." back={() => go(0)} next={about}>
    <div className="form">
      <label>Profile name<input value={name} onChange={e => setName(e.target.value)} /></label>
      <label><Tip t={G.birthMonth}>Birth month (optional)</Tip><select value={bm} onChange={e => setBm(e.target.value)}><option value="">Skip for now</option>{MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}</select></label>
      <label>Birth year<input inputMode="numeric" value={by} onChange={e => setBy(e.target.value)} /></label>
      <label><Tip t={G.gross}>Income from your job, before tax (R; optional)</Tip><input inputMode="decimal" value={inc} onChange={e => setInc(e.target.value)} /></label>
      <label>How often<select value={per} onChange={e => setPer(e.target.value as Freq)}>{FREQ.map(f => <option key={f}>{f}</option>)}</select></label>
    </div>{err && <p className="err" role="alert">{err}</p>}</Frame>;
  if (step === 2) return <Frame key="step2" step={2} title="Your accounts" intro={<>Do you have any <Tip t={G.accounts}>bank or savings accounts</Tip>, a <Tip t={G.tfsa}>TFSA</Tip>, or a <Tip t={G.ra}>retirement annuity</Tip>? Add each one with its balance.</>} back={() => go(1)} next={() => go(3)} skip={() => go(3)}>
    <ItemForm kind="asset" only="accounts" onAdd={add("asset")} taken={list.map(x => x.name)} /><ItemList list={list.filter(x => x.isAccount)} setList={d => setList([...d, ...list.filter(x => !x.isAccount)])} kind="asset" /></Frame>;
  if (step === 3) return <Frame key="step3" step={3} title="Other assets" intro={<>Things you own, such as property or a vehicle. See <Tip t={G.assets}>assets</Tip>.</>} back={() => go(2)} next={() => go(4)} skip={() => go(4)}>
    <ItemForm kind="asset" only="other" onAdd={add("asset")} taken={list.map(x => x.name)} /><ItemList list={list.filter(x => !x.isAccount)} setList={d => setList([...list.filter(x => x.isAccount), ...d])} kind="asset" /></Frame>;
  if (step === 4) return <Frame key="step4" step={4} title="What you owe" intro={<>Loans, cards and bonds. See <Tip t={G.liabilities}>liabilities</Tip>.</>} back={() => go(3)} next={() => go(5)} skip={() => go(5)}>
    <ItemForm kind="liability" onAdd={add("liability")} taken={list.map(x => x.name)} /><ItemList list={list} setList={setList} kind="liability" /></Frame>;
  return <Frame key="step5" step={5} title="Regular income and expenses" intro={<>Add anything that repeats, such as rent or groceries. These are <Tip t={G.planned}>plans</Tip>, not spending yet.</>} back={() => go(4)} next={finish} nextLabel="Finish" skip={finish}>
    <div className="form">
      <label>Type<select value={pk} onChange={e => setPk(e.target.value as "income" | "expense")}><option value="expense">expense</option><option value="income">extra income</option></select></label>
      <label>Name<input value={pn} onChange={e => setPn(e.target.value)} /></label>
      <label>Amount (R)<input inputMode="decimal" value={pa} onChange={e => setPa(e.target.value)} /></label>
      <label>How often<select value={pf} onChange={e => setPf(e.target.value as Freq)}>{FREQ.map(f => <option key={f}>{f}</option>)}</select></label>
      <button type="button" onClick={addPlanned}>Add</button></div>
    {err && <p className="err" role="alert">{err}</p>}
    <ul className="list">{planned.map(p => <li key={p.id}><span>{p.name} ({p.kind}, {p.frequency})</span><b>{formatRand(p.amount)}</b><button className="ghost" onClick={() => setPlanned(planned.filter(x => x.id !== p.id))}>Remove</button></li>)}</ul></Frame>;
}
