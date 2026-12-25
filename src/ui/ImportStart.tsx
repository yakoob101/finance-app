import { useState } from "react";
import { parseCsv } from "../core/csv";
import { readStartFile } from "../core/importstart";
import { TEMPLATES } from "../core/templates";
import { previewStart, runStart, type StartPlan } from "../startImport";
import { today, tryRand } from "./common";

export function ImportStart({ onDone, onBack }: { onDone: () => void; onBack: () => void }) {
  const [file, setFile] = useState<{ rows: string[][]; read: ReturnType<typeof readStartFile>; name: string } | null>(null);
  const [msg, setMsg] = useState(""), [busy, setBusy] = useState(false), [name, setName] = useState(""), [accts, setAccts] = useState<{ name: string; type: string; opening: string }[]>([]);
  const pick = async (f?: File) => {
    if (!f) return; setMsg("");
    if (f.size > 20 * 1024 * 1024) { setFile(null); return setMsg("That file is over 20 MB, which is too big for a transactions file."); }
    const rows = parseCsv(await f.text()), read = readStartFile(rows);
    if (read.problem) { setFile(null); return setMsg(read.problem); }
    setFile({ rows, read, name: f.name }); setAccts((read.accounts.length ? read.accounts : [{ name: "My account", type: "cheque" }]).map(a => ({ ...a, opening: "" })));
  };
  const noAccountColumn = !!file && file.read.accounts.length === 0;
  const openings = accts.map(a => (a.opening.trim() ? tryRand(a.opening) : 0)), badOpening = openings.some(o => o === null || o < 0);
  const plan: StartPlan = { profileName: name.trim(), accounts: accts.map((a, i) => ({ name: a.name.trim(), type: a.type, opening: openings[i] ?? 0 })) };
  const namesOk = accts.every(a => a.name.trim()) && new Set(accts.map(a => a.name.trim().toLowerCase())).size === accts.length;
  const pv = file && namesOk ? previewStart(file.rows, file.read.map, plan) : null;
  const set = (i: number, patch: Partial<(typeof accts)[number]>) => setAccts(accts.map((a, j) => (j === i ? { ...a, ...patch } : a)));
  const ready = !!pv && pv.ok > 0 && !!name.trim() && !badOpening && !busy;
  const go = async () => { if (!file || !pv || !ready) return; setBusy(true); setMsg(""); try { await runStart(file.rows, file.read.map, plan, today()); onDone(); } catch (e) { setMsg((e as Error).message); setBusy(false); } };
  return <main className="card">
    <h1>Import from a CSV file</h1>
    <p className="intro">Use a file made with <b>Export CSV</b> on the Transactions tab. I will create your profile, your accounts and your categories from it, so you do not have to set everything up again.</p>
    <p className="hint">The file holds transactions only, so it does not hold account balances. Enter what each account held before the first transaction, or leave it blank and correct it later under Assets.</p>
    <label className="filebtn">Choose your CSV file<input type="file" accept=".csv,.txt,text/csv" onChange={e => { pick(e.target.files?.[0]); e.target.value = ""; }} /></label>
    {msg && <p className="err" role="alert">{msg}</p>}
    {file && <>
      <p><b>{file.name}</b>: {file.rows.length - 1} rows and {accts.length} {accts.length === 1 ? "account" : "accounts"}.</p>
      <div className="form"><label>Profile name<input value={name} onChange={e => setName(e.target.value)} /></label></div>
      <div className="wide"><table><thead><tr><th>Account</th><th>Kind</th><th>Balance before the first transaction (R)</th></tr></thead><tbody>
        {accts.map((a, i) => <tr key={i}><th scope="row">{noAccountColumn ? <input aria-label="Account name" value={a.name} onChange={e => set(i, { name: e.target.value })} /> : a.name}</th>
          <td><select aria-label={`Kind of ${a.name || "account"}`} value={a.type} onChange={e => set(i, { type: e.target.value })}>{TEMPLATES.map(t => <option key={t.type} value={t.type}>{t.label}</option>)}</select></td>
          <td><input inputMode="decimal" aria-label={`Balance before the first transaction for ${a.name || "account"}`} value={a.opening} onChange={e => set(i, { opening: e.target.value })} /></td></tr>)}</tbody></table></div>
      <p className="hint">For a loan or card, enter the amount owed. I guessed each kind from the file, or from the name if the file did not say. Change any that are wrong.</p>
      {noAccountColumn && <p className="hint">This file does not name accounts, so all its rows go into one account.</p>}
      {badOpening && <p className="err" role="alert">A balance is not a number. Use an amount like 5000, or leave it blank.</p>}
      {!namesOk && <p className="err" role="alert">Each account needs its own name.</p>}
      {pv && <p>{pv.ok} {pv.ok === 1 ? "transaction" : "transactions"} will be imported{pv.categories ? `, with ${pv.categories} ${pv.categories === 1 ? "category" : "categories"}` : ""}.{pv.errors.length ? ` ${pv.errors.length} ${pv.errors.length === 1 ? "row has a problem and" : "rows have problems and"} will be skipped.` : ""}</p>}
      {pv?.errors.slice(0, 5).map(e => <p key={e.row} className="err">Row {e.row}: {e.msg}</p>)}</>}
    <div className="nav"><button className="ghost" onClick={onBack}>Back</button><button onClick={go} disabled={!ready}>{busy ? "Importing…" : `Create profile and import${pv ? ` ${pv.ok} ${pv.ok === 1 ? "transaction" : "transactions"}` : ""}`}</button></div>
  </main>;
}
