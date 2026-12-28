import { useState } from "react";
import { formatRand, parseRand } from "../core/money";
import { ACCOUNT_KINDS, ACCOUNT_LABEL, BUILTIN_RULES, differsFromBuiltin, exportRules, isBuiltin, isStale, parseRules, validateRule, type AccountKind, type Bracket, type Rule } from "../core/rules";
import { profileStore } from "../core/profiles";
import { resetRule, saveRule, uid } from "../data";
import { Tip, today } from "./common";

export const pct = (p: number) => `${Number((p * 100).toFixed(2))}%`;
export const STATUS_LABEL = { verified: "Verified from an official source", unverified: "Not verified. Please confirm", user: "Your value" } as const;
export function ruleValue(r: Rule) {
  if (r.kind === "money") return formatRand(r.money ?? 0);
  if (r.kind === "percent") return pct(r.percent ?? 0);
  if (r.kind === "text") return r.text ?? "";
  return null;
}
export function ruleTip(r: Rule) {
  const audience = r.accounts.map(k => ACCOUNT_LABEL[k]).join(", ");
  const scope = r.appliesTo ? ` ${r.appliesTo}.` : "";
  const effect = r.text || r.method || "A tax rule you added for this account.";
  return `Who it applies to: ${audience}.${scope} What it does: ${effect}`;
}
const tableText = (t: Bracket[]) => t.map(b => `${b.min / 100}, ${b.base / 100}, ${Number((b.rate * 100).toFixed(2))}`).join("\n");
/** Lines of "threshold, base amount, rate %" in rand. Returns the brackets or an error. */
export function parseTable(text: string): { table?: Bracket[]; error?: string } {
  const out: Bracket[] = [];
  for (const [i, line] of text.split("\n").map(l => l.trim()).filter(Boolean).entries()) {
    const parts = line.split(",").map(x => x.trim()); if (parts.length !== 3) return { error: `Line ${i + 1}: write three numbers: threshold, base amount, rate %.` };
    try { const min = parseRand(parts[0]), base = parseRand(parts[1]), rate = Number(parts[2].replace(",", ".")) / 100; if (!(rate >= 0 && rate <= 1)) return { error: `Line ${i + 1}: the rate must be from 0 to 100.` }; out.push({ min, base, rate }); } catch { return { error: `Line ${i + 1}: could not read the numbers.` }; }
  }
  return out.length ? { table: out } : { error: "Enter at least one line." };
}

function Editor({ rule, isNew, onSave, onCancel }: { rule: Rule; isNew: boolean; onSave: (r: Rule) => void; onCancel: () => void }) {
  const [kind, setKind] = useState(rule.kind), [acc, setAcc] = useState<AccountKind>(rule.accounts[0]), [title, setTitle] = useState(rule.title);
  const [val, setVal] = useState(rule.kind === "money" ? String((rule.money ?? 0) / 100) : rule.kind === "percent" ? String(Number(((rule.percent ?? 0) * 100).toFixed(2))) : rule.kind === "text" ? rule.text ?? "" : tableText(rule.table ?? []));
  const [eff, setEff] = useState(rule.effective), [src, setSrc] = useState(rule.source), [url, setUrl] = useState(rule.sourceUrl), [method, setMethod] = useState(rule.method), [err, setErr] = useState("");
  const save = () => {
    const next: Rule = { ...rule, title: title.trim(), accounts: isNew ? [acc] : rule.accounts, kind, effective: eff, source: src.trim(), sourceUrl: url.trim(), method: method.trim(), status: "user", checked: today(), money: undefined, percent: undefined, text: undefined, table: undefined };
    if (kind === "money") { try { next.money = parseRand(val); } catch { return setErr("Enter an amount like 23800."); } }
    else if (kind === "percent") { const n = Number(val.replace(",", ".")); if (!(val.trim() && Number.isFinite(n))) return setErr("Enter a percentage like 27.5."); next.percent = n / 100; }
    else if (kind === "text") next.text = val.trim();
    else { const t = parseTable(val); if (t.error) return setErr(t.error); next.table = t.table; }
    const e = validateRule(next); if (e) return setErr(e.replace(/^[^:]+: /, ""));
    onSave(next);
  };
  return <div className="form editor">
    {isNew && <><label>Rule name<input value={title} onChange={e => setTitle(e.target.value)} /></label>
      <label>Applies to<select value={acc} onChange={e => setAcc(e.target.value as AccountKind)}>{ACCOUNT_KINDS.map(k => <option key={k} value={k}>{ACCOUNT_LABEL[k]}</option>)}</select></label>
      <label>Kind of value<select value={kind} onChange={e => { setKind(e.target.value as Rule["kind"]); setVal(""); }}><option value="money">An amount (R)</option><option value="percent">A percentage</option><option value="text">A description</option></select></label></>}
    <label>{kind === "money" ? "Amount (R)" : kind === "percent" ? "Percentage (%)" : kind === "text" ? "Rule text" : "Brackets, one per line: threshold, base amount, rate %"}
      {kind === "text" || kind === "table" ? <textarea rows={kind === "table" ? 8 : 4} value={val} onChange={e => setVal(e.target.value)} /> : <input inputMode="decimal" value={val} onChange={e => setVal(e.target.value)} />}</label>
    <label>In force from (optional)<input type="date" value={eff} onChange={e => setEff(e.target.value)} /></label>
    <label>Where you got it<input value={src} onChange={e => setSrc(e.target.value)} /></label>
    <label>Link to the source (optional)<input value={url} onChange={e => setUrl(e.target.value)} placeholder="https://" /></label>
    <label>How the app uses it<textarea rows={3} value={method} onChange={e => setMethod(e.target.value)} /></label>
    <p className="hint">Saving marks this as your own value and sets "last checked" to today. Use a figure you have confirmed yourself.</p>{err && <p className="err" role="alert">{err}</p>}
    <div className="toolbar"><button onClick={save}>Save rule</button><button className="ghost" onClick={onCancel}>Cancel</button></div></div>;
}

export function RuleList({ pid, rules, reload }: { pid: string; rules: Rule[]; reload: () => void }) {
  const [filter, setFilter] = useState<"all" | AccountKind>("all"), [edit, setEdit] = useState<string | null>(null), [adding, setAdding] = useState(false), [msg, setMsg] = useState(""), [deleted, setDeleted] = useState<Rule | null>(null), t = today();
  const shown = rules.filter(r => filter === "all" || r.accounts.includes(filter));
  const save = async (r: Rule) => { await saveRule(pid, r); setEdit(null); setAdding(false); setDeleted(null); reload(); };
  const remove = async (r: Rule) => { await resetRule(pid, r.id); setDeleted(r); reload(); };
  const undoRemove = async () => { if (!deleted) return; await saveRule(pid, deleted); setDeleted(null); reload(); };
  const download = () => { const url = URL.createObjectURL(new Blob([exportRules(rules, t)], { type: "application/json" })), a = document.createElement("a"); a.href = url; a.download = `my-money-rules-${t}.json`; a.click(); URL.revokeObjectURL(url); };
  const importFile = async (file?: File) => {
    if (!file) return; const { rules: incoming, error } = parseRules(await file.text()); if (error) return setMsg(error);
    const store = await profileStore<Rule>(pid, "rules"); let changed = 0;
    for (const x of incoming) {
      if (!differsFromBuiltin(x)) { await store.delete(x.id); continue; }
      await store.put({ ...x, status: "user", checked: x.checked || t, note: [x.note, "Imported from a file."].filter(Boolean).join(" ") }); changed++;
    }
    setMsg(`Imported ${incoming.length} rules. ${changed} differ from the built-in rules and are marked as your own values.`); reload();
  };
  return <div>
    <div className="toolbar" role="group" aria-label="Filter rules"><button className={filter === "all" ? "" : "ghost"} aria-pressed={filter === "all"} onClick={() => setFilter("all")}>All</button>
      {ACCOUNT_KINDS.map(k => <button key={k} className={filter === k ? "" : "ghost"} aria-pressed={filter === k} onClick={() => setFilter(k)}>{ACCOUNT_LABEL[k]}</button>)}</div>
    <div className="toolbar"><button className="ghost" onClick={() => { setAdding(true); setEdit(null); }}>Add your own rule</button><button className="ghost" onClick={download}>Export rules (JSON)</button>
      <label>Import rules<input type="file" accept=".json,application/json" onChange={e => { importFile(e.target.files?.[0]); e.target.value = ""; }} /></label></div>
    {msg && <p className="hint" role="status">{msg}</p>}
    {deleted && <p className="paid undo-note" role="status">Deleted your rule "{deleted.title || "untitled"}". <button className="ghost" onClick={undoRemove}>Undo</button></p>}
    {adding && <Editor isNew rule={{ id: "user-" + uid(), accounts: [filter === "all" ? "savings" : filter], title: "", kind: "text", effective: "", source: "", sourceUrl: "", checked: t, method: "", status: "user" }} onSave={save} onCancel={() => setAdding(false)} />}
    {shown.map(r => { const builtin = isBuiltin(r.id), stale = isStale(r, t), v = ruleValue(r);
      return <details key={r.id} className={`rule s-${r.status}`} data-rule={r.id} open={edit === r.id || undefined}>
        <summary><span className="rt"><Tip t={ruleTip(r)}>{r.title}</Tip></span><span className="rs">{r.kind === "money" || r.kind === "percent" ? v : r.kind === "table" ?  "Brackets" : ""}</span><span className={`badge st-${r.status}`}>{STATUS_LABEL[r.status]}</span></summary>
        {v !== null ? <p className="rv">{v}</p> : <div className="wide"><table><thead><tr><th>Above</th><th>Base amount</th><th>Plus</th></tr></thead><tbody>{r.table!.map(b => <tr key={b.min}><td>{formatRand(b.min)}</td><td>{formatRand(b.base)}</td><td>{pct(b.rate)} of the amount above</td></tr>)}</tbody></table></div>}
        {r.appliesTo && <p className="muted">Applies to: {r.appliesTo}</p>}
        <dl className="meta"><div><dt>In force from</dt><dd>{r.effective || "Not stated"}</dd></div><div><dt>Last checked</dt><dd>{r.checked || "Never"}{stale && <b className="bad"> (more than 90 days ago, so check the source)</b>}</dd></div>
          <div><dt>Source</dt><dd>{r.sourceUrl ? <a href={r.sourceUrl} target="_blank" rel="noopener noreferrer">{r.source}</a> : r.source}</dd></div></dl>
        {r.status === "unverified" && <p className="callout">I could not verify this from an official source. Enter or confirm the value you want to use before relying on it.</p>}
        <details><summary>How the app uses it</summary><p>{r.method}</p>{r.note && <p className="muted">{r.note}</p>}</details>
        {edit === r.id ? <Editor isNew={false} rule={r} onSave={save} onCancel={() => setEdit(null)} /> :
          <div className="toolbar"><button className="ghost" onClick={() => { setEdit(r.id); setAdding(false); }}>{r.status === "unverified" ? "Enter or confirm" : "Edit"}</button>
            {builtin && r.status === "user" && <button className="ghost" onClick={async () => { await resetRule(pid, r.id); reload(); }}>Back to the checked value</button>}
            {!builtin && <button className="danger" onClick={() => remove(r)}>Delete</button>}</div>}
      </details>; })}
    {!shown.length && <p className="hint">No rules for this filter.</p>}
    <p className="hint">{BUILTIN_RULES.length} rules come with the app. Rules you edit or add stay on this device.</p>
  </div>;
}
