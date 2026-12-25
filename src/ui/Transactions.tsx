import { useMemo, useState } from "react";
import { formatRand } from "../core/money";
import { TX_TYPES, FLOW_RULES, validateTx, summarize, expectedBalance, filterTx, flow, fromFlow, type Tx, type TxType } from "../core/transactions";
import { pathOf, resolveCategory } from "../core/budget";
import { parseCsv, toCsv, exportRows, buildImport, guessMap, type ColMap } from "../core/csv";
import { profileStore } from "../core/profiles";
import { addValuation, uid, nowISO, type Data } from "../data";
import { today, tryRand, Tip, G, Intro } from "./common";

const TIPS: Record<TxType, string> = {
  income: "Money you earn, like salary. It comes from outside, so only \"Account to\" (where it lands) is used. Counts as income.",
  expense: "Money you spend. Use \"Account from\" for the account you paid with. Counts as an expense.",
  transfer: "Moving money from one of your accounts to another. Not income or an expense.",
  contribution: "Money paid into a savings or retirement account (\"Account to\"). Add \"Account from\" if it came from one of your accounts.",
  withdrawal: "Money taken out of a savings or retirement account (\"Account from\"). Add \"Account to\" if it went into one of your accounts.",
  interest: "Interest paid into an account (\"Account to\"). Counts as investment income.",
  "investment-return": "Growth or dividends paid into an investment account (\"Account to\"). Counts as investment income.",
  fee: "Bank or fund fees taken from \"Account from\". Counts as an expense.",
  "debt-payment": "A payment towards a loan or card. \"Account to\" is the debt. It is not counted as an expense, because it lowers what you owe.",
};
const TYPE_LABEL: Record<TxType, string> = { income: "Income (money earned)", expense: "Expense (money spent)", transfer: "Transfer (own accounts)", contribution: "Contribution (to savings)", withdrawal: "Withdrawal (from savings)",
  interest: "Interest received", "investment-return": "Investment return", fee: "Fee (bank or fund)", "debt-payment": "Debt payment (loan, card)" };
const kindOf = (t: TxType) => (t === "income" || t === "interest" || t === "investment-return" ? "in" : t === "expense" || t === "fee" ? "out" : t === "debt-payment" ? "debt" : "move");
const FIELDS: [keyof ColMap, string][] = [["date", "Date"], ["amount", "Amount"], ["description", "Description"], ["type", "Type"], ["account", "Account from"], ["counter", "Account to"], ["category", "Category"], ["notes", "Notes"]];
const blank = (from: string) => ({ id: "", date: today(), type: "expense" as TxType, from, to: "", category: "", amount: "", description: "", notes: "" });

export function Transactions({ pid, data, reload }: { pid: string; data: Data; reload: () => void }) {
  const { items, vals, cats } = data;
  const txs = data.txs, [f, setF] = useState({ q: "", type: "", accountId: "", from: "", to: "" });
  const [form, setForm] = useState(blank(items[0]?.name ?? "")), [err, setErr] = useState("");
  const [imp, setImp] = useState<{ rows: string[][]; map: ColMap; acc: string } | null>(null), [msg, setMsg] = useState("");
  const store = () => profileStore<Tx>(pid, "transactions");
  const load = () => reload();   // reload everything so balances and net worth update
  const name = (id?: string) => items.find(i => i.id === id)?.name ?? "—";
  const shown = useMemo(() => filterTx(txs, f), [txs, f]);
  const sum = summarize(shown);
  const set = (k: keyof typeof form, v: string) => setForm({ ...form, [k]: v });
  if (!items.length) return <section><h2>Transactions</h2><p className="hint">Add an account under Assets first, then record transactions here.</p></section>;

  const pick = (text: string, label: string): { id?: string; err?: string } => {
    const w = text.trim().toLowerCase(); if (!w) return {};
    const hits = items.filter(i => i.name.trim().toLowerCase() === w);
    return hits.length === 1 ? { id: hits[0].id } : { err: hits.length ? "Two accounts share that name. Rename one under Assets or Liabilities." : `No account is named "${text.trim()}" in ${label}. Pick one from the list.` };
  };
  const rule = FLOW_RULES[form.type];
  const changeType = (type: TxType) => { const r = FLOW_RULES[type]; setForm({ ...form, type, to: r.to !== "none" && !form.to ? form.from || (items[0]?.name ?? "") : form.to }); };
  const save = async () => {
    const amount = tryRand(form.amount), fr = rule.from === "none" ? {} : pick(form.from, "Account from"), to = rule.to === "none" ? {} : pick(form.to, "Account to");
    const catId = resolveCategory({ category: form.category }, cats) ?? undefined;
    const draft = { date: form.date, type: form.type, ...fromFlow(form.type, fr.id, to.id), category: catId ? pathOf(cats, catId) : form.category.trim(), categoryId: catId, amount: amount ?? 0, description: form.description.trim(), notes: form.notes.trim() || undefined };
    const e = amount === null ? "Enter an amount like 250 or 1 250,50." : fr.err ?? to.err ?? validateTx(draft, items);
    if (e) return setErr(e);
    const old = txs.find(t => t.id === form.id);
    await (await store()).put({ ...draft, id: old?.id ?? uid(), createdAt: old?.createdAt ?? nowISO() });
    setForm(blank(form.from)); setErr(""); load();
  };
  const nm = (id?: string) => items.find(i => i.id === id)?.name ?? "";
  const edit = (t: Tx) => { const f = flow(t); setForm({ id: t.id, date: t.date, type: t.type, from: nm(f.from), to: nm(f.to), category: t.categoryId && cats.some(c => c.id === t.categoryId) ? pathOf(cats, t.categoryId) : t.category, amount: (t.amount / 100).toFixed(2), description: t.description, notes: t.notes ?? "" }); window.scrollTo?.({ top: 0 }); };
  const route = (t: Tx) => { const f = flow(t); return t.type === "expense" || t.type === "fee" ? name(f.from) : `${f.from ? name(f.from) : "outside"} → ${f.to ? name(f.to) : "outside"}`; };
  const download = () => {
    const url = URL.createObjectURL(new Blob(["\uFEFF" + toCsv(exportRows(txs, items))], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a"); a.href = url; a.download = `transactions-${today()}.csv`; a.click(); URL.revokeObjectURL(url);
  };
  const pickFile = async (file?: File) => {
    if (!file) return; const rows = parseCsv(await file.text());
    if (rows.length < 2) return setMsg("That file has no data rows.");
    setMsg(""); setImp({ rows, map: guessMap(rows[0]), acc: items[0].id });
  };
  const plan = imp ? buildImport(imp.rows, imp.map, items, txs, imp.acc, cats) : null;
  const doImport = async () => {
    if (!plan) return; const s = await store();
    for (const d of plan.ok) await s.put({ ...d, id: uid(), createdAt: nowISO() });
    setMsg(`Imported ${plan.ok.length}. Skipped ${plan.duplicates} duplicates and ${plan.errors.length} rows with problems.`); setImp(null); load();
  };
  const money = (k: string, v: number, tip?: string) => <div><p className="label">{tip ? <Tip t={tip}>{k}</Tip> : k}</p><p className="num" data-sum={k}>{formatRand(v)}</p></div>;

  return <section><h2>Transactions</h2>
    <Intro>Record money coming in, going out and moving between your accounts. Pick a type first, and the form shows which accounts it needs. Every saved transaction updates your balances and net worth.</Intro>
    <div className="form">
      <label>Date<input type="date" value={form.date} onChange={e => set("date", e.target.value)} /><small className="fh">When the money moved.</small></label>
      <label>Type<select value={form.type} onChange={e => changeType(e.target.value as TxType)}>{TX_TYPES.map(t => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}</select></label>
      <label>Account from{rule.from === "optional" ? " (optional)" : rule.from === "none" ? " (not needed)" : ""}<input list="froms" disabled={rule.from === "none"} placeholder={rule.from === "none" ? "Comes from outside" : "Type or pick an account"} value={rule.from === "none" ? "" : form.from} onChange={e => set("from", e.target.value)} /><datalist id="froms">{items.map(i => <option key={i.id} value={i.name} />)}</datalist></label>
      <label>Account to{rule.to === "optional" ? " (optional)" : rule.to === "none" ? " (not needed)" : ""}<input list="tos" disabled={rule.to === "none"} placeholder={rule.to === "none" ? "Not needed" : "Type or pick an account"} value={rule.to === "none" ? "" : form.to} onChange={e => set("to", e.target.value)} /><datalist id="tos">{items.map(i => <option key={i.id} value={i.name} />)}</datalist></label>
      <label>Amount (R)<input inputMode="decimal" value={form.amount} onChange={e => set("amount", e.target.value)} /><small className="fh">Always a positive number. The type sets the direction.</small></label>
      <label>Category (optional)<input list="cats" value={form.category} onChange={e => set("category", e.target.value)} /><datalist id="cats">{cats.map(c => <option key={c.id} value={pathOf(cats, c.id)} />)}</datalist><small className="fh">Used for budgets. Pick from your list.</small>{form.category.trim() && !resolveCategory({ category: form.category }, cats) && <small className="hint">Not one of your categories yet, so budgets show it as uncategorised. Add it under Budgets.</small>}</label>
      <label>Description<input value={form.description} onChange={e => set("description", e.target.value)} /><small className="fh">For example, who you paid.</small></label>
      <label>Notes (optional)<input value={form.notes} onChange={e => set("notes", e.target.value)} /></label>
      <button type="button" onClick={save}>{form.id ? "Save changes" : "Save transaction"}</button>
      {form.id && <button type="button" className="ghost" onClick={() => { setForm(blank(form.from)); setErr(""); }}>Cancel edit</button>}
      <p className="hint">{TIPS[form.type]}</p>{err && <p className="err" role="alert">{err}</p>}
    </div>
    <div className="toolbar"><button className="ghost" onClick={download}>Export CSV</button>
      <label>Import CSV<input type="file" accept=".csv,.txt,text/csv" onChange={e => { pickFile(e.target.files?.[0]); e.target.value = ""; }} /></label></div>
    {msg && <p className="hint" role="status">{msg}</p>}
    {imp && plan && <div className="sub"><h3>Import preview</h3>
      <p className="hint">Match your file's columns. Dates like 03/04/2026 are read as day/month/year. Without a Type column, negative amounts become expenses and positive amounts become income.</p>
      <div className="form">{FIELDS.map(([k, label]) => <label key={k}>{label}<select value={imp.map[k]} onChange={e => setImp({ ...imp, map: { ...imp.map, [k]: Number(e.target.value) } })}><option value={-1}>(none)</option>{imp.rows[0].map((h, i) => <option key={i} value={i}>{h}</option>)}</select></label>)}
        <label>Account when the file has none<select value={imp.acc} onChange={e => setImp({ ...imp, acc: e.target.value })}>{items.map(i => <option key={i.id} value={i.id}>{i.name}</option>)}</select></label></div>
      <p><b>{plan.ok.length}</b> ready, <b>{plan.duplicates}</b> duplicates (already saved), <b>{plan.errors.length}</b> with problems.</p>
      {plan.errors.slice(0, 5).map(e => <p key={e.row} className="err">Row {e.row}: {e.msg}</p>)}
      <button onClick={doImport} disabled={!plan.ok.length}>Import {plan.ok.length} transactions</button> <button className="ghost" onClick={() => setImp(null)}>Cancel</button></div>}
    <h3>Totals for the transactions shown</h3>
    <div className="sum">{money("Income", sum.income)}{money("Investment income", sum.investmentIncome, "Interest and investment returns.")}{money("Expenses", sum.expenses)}{money("Debt payments", sum.debtPayments, "Payments towards loans and cards. Not counted as expenses.")}{money("Moved between accounts", sum.moved, "Transfers, contributions and withdrawals. Not income or expenses.")}</div>
    <div className="filters">
      <label>Search<input value={f.q} onChange={e => setF({ ...f, q: e.target.value })} /></label>
      <label>Type<select value={f.type} onChange={e => setF({ ...f, type: e.target.value })}><option value="">All</option>{TX_TYPES.map(t => <option key={t}>{t}</option>)}</select></label>
      <label>Account<select value={f.accountId} onChange={e => setF({ ...f, accountId: e.target.value })}><option value="">All</option>{items.map(i => <option key={i.id} value={i.id}>{i.name}</option>)}</select></label>
      <label>From<input type="date" value={f.from} onChange={e => setF({ ...f, from: e.target.value })} /></label>
      <label>To<input type="date" value={f.to} onChange={e => setF({ ...f, to: e.target.value })} /></label></div>
    {shown.length === 0 ? <p className="hint">{txs.length ? "No transactions match these filters." : "No transactions yet. Add one above or import a CSV."}</p> :
      <div className="wide"><table className="tx"><thead><tr><th>Date</th><th>Type</th><th>From → to</th><th>Category</th><th>Description</th><th>Amount</th><th></th></tr></thead><tbody>
        {shown.slice(0, 200).map(t => <tr key={t.id}><td className="nw">{t.date}</td><td><span className={`badge b-${kindOf(t.type)}`}>{t.type}</span></td><td>{route(t)}</td><td>{(() => { const id = resolveCategory(t, cats); return id ? pathOf(cats, id) : t.category; })()}</td><td>{t.description}</td><td className={`amt nw ${kindOf(t.type)}`}>{kindOf(t.type) === "in" ? "+" : kindOf(t.type) === "out" ? "−" : ""}{formatRand(t.amount)}</td>
          <td className="nw"><button className="ghost" onClick={() => edit(t)}>Edit</button><button className="ghost" onClick={async () => { if (confirm("Delete this transaction?")) { await (await store()).delete(t.id); load(); } }}>Delete</button></td></tr>)}</tbody></table>
        {shown.length > 200 && <p className="hint">Showing the latest 200 of {shown.length}. Use filters to narrow down.</p>}</div>}
    <div className="sub"><h3><Tip t={G.valuation}>Balance check</Tip></h3>
      <p className="hint">Each account's balance is its last recorded value plus the transactions entered after it, up to today. If it differs from your bank, set the correct value under Assets or Liabilities.</p>
      <div className="wide"><table><thead><tr><th>Account</th><th>Recorded</th><th>Transactions since</th><th>Balance now</th><th></th></tr></thead><tbody>
        {items.map(i => { const e = expectedBalance(i, vals, txs, today()); return <tr key={i.id}><td>{i.name}</td><td>{formatRand(e.base)} <small>{e.baseDate}</small></td><td>{formatRand(e.activity)}</td><td>{formatRand(e.expected)}</td>
          <td>{e.activity !== 0 && e.expected >= 0 && <button className="ghost" onClick={async () => { await addValuation(pid, i.id, today(), e.expected); reload(); }}>Save as recorded value</button>}</td></tr>; })}</tbody></table></div></div>
  </section>;
}
