import { useEffect, useMemo, useState } from "react";
import { formatRand } from "../core/money";
import { TX_TYPES, FLOW_RULES, validateTx, summarize, expectedBalance, balanceAfterTx, flow, fromFlow, sideOfType, type Tx, type TxType } from "../core/transactions";
import { pathOf, resolveCategory } from "../core/budget";
import { parseCsv, toCsv, exportRows, buildImport, guessMap, ambiguousDateCount, type ColMap, type CsvDateOrder } from "../core/csv";
import { saveSnapshot } from "../core/backup";
import { addDays, addMonths } from "../core/dates";
import { profileStore } from "../core/profiles";
import { isLiquidItem, type Valuation } from "../core/model";
import { addValuation, uid, nowISO, type Data } from "../data";
import { today, tryRand, Tip, G, Intro, usePhotos, MONTHS } from "./common";
import { confirmRows } from "../core/reconcile";
import { isValidDate, taxYear, taxYearRange } from "../core/dates";
import { taxYearCsv, taxYearReport } from "../core/taxReport";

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
type Activity = Tx | { id: string; date: string; type: "update"; itemId: string; value: number; createdAt: string };
const kindOf = (t: TxType | "update") => { if (t === "update") return "update"; const side = sideOfType(t); return side === "income" ? "in" : side === "expense" ? "out" : t === "debt-payment" ? "debt" : "move"; };
const FIELDS: [keyof ColMap, string][] = [["date", "Date"], ["amount", "Amount"], ["description", "Description"], ["type", "Type"], ["account", "Account from"], ["counter", "Account to"], ["category", "Category"], ["notes", "Notes"]];
const ACTIVITY_RANGES = [{ value: "all", label: "All activity" }, { value: "day", label: "Last 24 hours" }, { value: "7d", label: "Last 7 days" }, { value: "14d", label: "Last 2 weeks" }, { value: "month", label: "Last month" }, { value: "3m", label: "Last 3 months" }] as const;
const blank = () => ({ id: "", date: today(), type: "expense" as TxType, from: "", to: "", category: "", amount: "", description: "", notes: "" });

function BalanceCompare({ pid, item, expected, reload }: { pid: string; item: Data["items"][number]; expected: number; reload: () => void }) {
  const [open, setOpen] = useState(false), [value, setValue] = useState(""), [err, setErr] = useState("");
  const actual = value.trim() ? tryRand(value) : null, difference = actual === null ? null : actual - expected;
  const save = async () => {
    if (actual === null || actual < 0) return setErr("Enter the balance shown on your statement, as a non-negative amount.");
    await addValuation(pid, item.id, today(), actual);
    setOpen(false); setValue(""); setErr(""); reload();
  };
  return <div className="balance-compare">
    <button className="ghost" onClick={() => { setOpen(!open); setErr(""); setValue(""); }}>{open ? "Cancel comparison" : "Compare statement"}</button>
    {open && <div className="form inline">
      <label>Closing balance on your statement (R)<input inputMode="decimal" value={value} onChange={e => setValue(e.target.value)} aria-label={`Statement balance for ${item.name}`} /></label>
      {difference !== null && <p className="hint" role="status">Difference from the app: {difference === 0 ? "R0,00 — balances match." : `${difference > 0 ? "+" : "−"}${formatRand(Math.abs(difference))}. Saving records the statement balance for today.`}</p>}
      <button onClick={save} disabled={actual === null || actual < 0}>Record statement balance</button>
      {err && <p className="err" role="alert">{err}</p>}
    </div>}
  </div>;
}

export function Transactions({ pid, data, reload }: { pid: string; data: Data; reload: () => void }) {
  const { items, vals, cats } = data, photos = usePhotos(pid, data);
  const liquidItems = items.filter(isLiquidItem);
  const txs = data.txs, [f, setF] = useState({ q: "", type: "", accountId: "", from: "", to: "" });
  const [activityRange, setActivityRange] = useState<(typeof ACTIVITY_RANGES)[number]["value"]>("all");
  const [detailOpen, setDetailOpen] = useState(""), [limit, setLimit] = useState(200);
  const [deleted, setDeleted] = useState<{ tx: Tx; vals: string[] } | null>(null);
  const [form, setForm] = useState(blank()), [err, setErr] = useState("");
  const [imp, setImp] = useState<{ rows: string[][]; map: ColMap; acc: string; dateOrder: CsvDateOrder } | null>(null), [msg, setMsg] = useState("");
  useEffect(() => { setLimit(200); }, [f, activityRange]);
  const store = () => profileStore<Tx>(pid, "transactions");
  const load = () => reload();   // reload everything so balances and net worth update
  const name = (id?: string) => items.find(i => i.id === id)?.name ?? "—";
  const assetLabel = (id: string) => { const photo = photos.find(p => p.itemId === id); return <span className="activity-asset">{photo && <img src={photo.dataUrl} alt="" />}{name(id)}</span>; };
  const updates: Activity[] = vals.filter(v => v.update).map(v => ({ id: `update-${v.id}`, date: v.date, type: "update", itemId: v.itemId, value: v.value, createdAt: v.createdAt }));
  const rangeEnd = today();
  const rangeStart = activityRange === "day" ? rangeEnd : activityRange === "7d" ? addDays(rangeEnd, -6) : activityRange === "14d" ? addDays(rangeEnd, -13) : activityRange === "month" ? addMonths(rangeEnd, -1) : activityRange === "3m" ? addMonths(rangeEnd, -3) : "";
  const shown = useMemo(() => {
    const q = f.q.trim().toLowerCase();
    return [...txs, ...updates].filter(t => {
      const isUpdate = t.type === "update";
      const itemId = isUpdate ? t.itemId : undefined;
      const text = isUpdate ? `update ${name(itemId)}` : `${t.description} ${t.notes ?? ""} ${t.category}`;
      return (!f.type || t.type === f.type) && (!f.accountId || (isUpdate ? itemId === f.accountId : t.accountId === f.accountId || t.counterAccountId === f.accountId))
        && (!rangeStart || (t.date >= rangeStart && t.date <= rangeEnd))
        && (!f.from || t.date >= f.from) && (!f.to || t.date <= f.to) && (!q || text.toLowerCase().includes(q));
    }).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  }, [txs, updates, f, items, rangeStart, rangeEnd]);
  const sum = summarize(shown.filter((t): t is Tx => t.type !== "update"));
  const set = (k: keyof typeof form, v: string) => setForm({ ...form, [k]: v });
  const txSide = sideOfType(form.type) ?? undefined;

  const pick = (text: string, label: string): { id?: string; err?: string } => {
    const w = text.trim().toLowerCase(); if (!w) return {};
    const hits = items.filter(i => i.name.trim().toLowerCase() === w);
    if (hits.length > 1) return { err: "Two accounts share that name. Rename one under Assets or Liabilities." };
    if (hits.length === 1 && !isLiquidItem(hits[0])) return { err: `"${hits[0].name}" is not marked liquid. Choose a liquid account under ${label}.` };
    return hits.length ? { id: hits[0].id } : { err: `No account is named "${text.trim()}" in ${label}. Pick a liquid account from the list.` };
  };
  const rule = FLOW_RULES[form.type];
  const changeType = (type: TxType) => setForm({ ...form, type, from: "", to: "" });
  const save = async () => {
    const amount = tryRand(form.amount), fr = rule.from === "none" ? {} : pick(form.from, "Account from"), to = rule.to === "none" ? {} : pick(form.to, "Account to");
    const catId = resolveCategory({ category: form.category }, cats, txSide) ?? undefined;
    const draft = { date: form.date, type: form.type, ...fromFlow(form.type, fr.id, to.id), category: catId ? pathOf(cats, catId) : form.category.trim(), categoryId: catId, amount: amount ?? 0, description: form.description.trim(), notes: form.notes.trim() || undefined };
    const e = amount === null ? "Enter an amount like 250 or 1 250,50." : fr.err ?? to.err ?? validateTx(draft, items);
    if (e) return setErr(e);
    const old = txs.find(t => t.id === form.id);
    await (await store()).put({ ...draft, id: old?.id ?? uid(), createdAt: old?.createdAt ?? nowISO() });
    setForm(blank()); setErr(""); setDeleted(null); load();
  };
  const remove = async (t: Tx, recordBalances: boolean) => {
    const remaining = txs.filter(x => x.id !== t.id), added: string[] = [];
    await (await store()).delete(t.id);
    if (recordBalances) {
      const ids = [...new Set([t.accountId, t.counterAccountId].filter((id): id is string => !!id))];
      for (const id of ids) {
        const item = items.find(x => x.id === id);
        if (item) added.push(await addValuation(pid, id, today(), balanceAfterTx(item, vals, remaining, { ...t, date: today(), createdAt: nowISO() }).expected));
      }
    }
    setDeleted({ tx: t, vals: added });
    setMsg(recordBalances ? "Transaction reverted and affected account balance(s) recorded." : "Transaction deleted.");
    load();
  };
  const undoRemove = async () => {
    if (!deleted) return;
    await (await store()).put(deleted.tx);
    if (deleted.vals.length) await (await profileStore<Valuation>(pid, "valuations")).deleteMany(deleted.vals);
    setDeleted(null); setMsg("Transaction restored."); load();
  };
  const nm = (id?: string) => items.find(i => i.id === id)?.name ?? "";
  const edit = (t: Tx) => { const f = flow(t); setForm({ id: t.id, date: t.date, type: t.type, from: nm(f.from), to: nm(f.to), category: t.categoryId && cats.some(c => c.id === t.categoryId) ? pathOf(cats, t.categoryId) : t.category, amount: (t.amount / 100).toFixed(2), description: t.description, notes: t.notes ?? "" }); window.scrollTo?.({ top: 0 }); };
  const route = (t: Tx) => { const f = flow(t); return t.type === "expense" || t.type === "fee" ? assetLabel(f.from ?? "") : <>{f.from ? assetLabel(f.from) : "outside"} → {f.to ? assetLabel(f.to) : "outside"}</>; };
  const after = (t: Tx) => {
    const item = items.find(i => i.id === t.accountId);
    return item ? `${item.name}: ${formatRand(balanceAfterTx(item, vals, txs, t).expected)}` : "unavailable";
  };
  const detailButton = (id: string, label: string, value: string) => <span className="activity-detail"><button type="button" className="activity-detail-button" onClick={() => setDetailOpen(detailOpen === id ? "" : id)} aria-expanded={detailOpen === id}>{label}</button>{detailOpen === id && <span className="activity-detail-value">{value || "—"}</span>}</span>;
  const download = () => {
    const url = URL.createObjectURL(new Blob(["\uFEFF" + toCsv(exportRows(txs, items))], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a"); a.href = url; a.download = `transactions-${today()}.csv`; a.click(); URL.revokeObjectURL(url);
  };
  const pickFile = async (file?: File) => {
    if (!file) return; const rows = parseCsv(await file.text());
    if (rows.length < 2) return setMsg("That file has no data rows.");
    setMsg(""); setImp({ rows, map: guessMap(rows[0]), acc: liquidItems[0]?.id ?? "", dateOrder: "day-first" });
  };
  const plan = imp ? buildImport(imp.rows, imp.map, items, txs, imp.acc, cats, imp.dateOrder) : null;
  const ambiguousDates = imp ? ambiguousDateCount(imp.rows, imp.map.date) : 0;
  const doImport = async () => {
    if (!plan) return;
    try {
      await saveSnapshot("Before CSV import");
      await (await store()).putMany(plan.ok.map(d => ({ ...d, id: uid(), createdAt: nowISO() })));
    } catch (e) {
      setMsg(`Import stopped because a safety snapshot or save failed: ${(e as Error).message || "unknown error"}. Nothing was imported; export a backup and try again.`);
      return;
    }
    setMsg(`Imported ${plan.ok.length}. Skipped ${plan.duplicates} duplicates and ${plan.errors.length} rows with problems.`); setImp(null); load();
  };
  const money = (k: string, v: number, tip?: string) => <div><p className="label">{tip ? <Tip t={tip}>{k}</Tip> : k}</p><p className="num" data-sum={k}>{formatRand(v)}</p></div>;

  return <section><h2>Transactions</h2>
    <Intro>Record money coming in, going out and moving between your accounts. Pick a type first, and the form shows which accounts it needs. Every saved transaction updates your balances and net worth.</Intro>
    {liquidItems.length === 0 && <p className="hint">Add a liquid asset or mark a credit card as liquid under Assets or Liabilities before recording transactions.</p>}
    {liquidItems.length > 0 && <div className="form">
      <label>Date<input type="date" value={form.date} onChange={e => set("date", e.target.value)} /><small className="fh">When the money moved.</small></label>
      <label>Type<select value={form.type} onChange={e => changeType(e.target.value as TxType)}>{TX_TYPES.map(t => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}</select></label>
      <label>Account from{rule.from === "optional" ? " (optional)" : rule.from === "none" ? " (not needed)" : ""}<select disabled={rule.from === "none"} value={rule.from === "none" ? "" : form.from} onChange={e => set("from", e.target.value)}><option value="">{rule.from === "none" ? "Not needed" : "Choose a liquid account"}</option>{liquidItems.map(i => <option key={i.id} value={i.name}>{i.name}</option>)}</select></label>
      <label>Account to{rule.to === "optional" ? " (optional)" : rule.to === "none" ? " (not needed)" : ""}<select disabled={rule.to === "none"} value={rule.to === "none" ? "" : form.to} onChange={e => set("to", e.target.value)}><option value="">{rule.to === "none" ? "Not needed" : "Choose a liquid account"}</option>{liquidItems.map(i => <option key={i.id} value={i.name}>{i.name}</option>)}</select></label>
      <label>Amount (R)<input inputMode="decimal" value={form.amount} onChange={e => set("amount", e.target.value)} /><small className="fh">Always a positive number. The type sets the direction.</small></label>
      <label>Category (optional)<input list="cats" value={form.category} onChange={e => set("category", e.target.value)} /><datalist id="cats">{cats.filter(c => !txSide || c.kind === txSide).map(c => <option key={c.id} value={pathOf(cats, c.id)} />)}</datalist><small className="fh">Used for budgets. Pick from your list.</small>{form.category.trim() && !resolveCategory({ category: form.category }, cats, txSide) && <small className="hint">Not one of your categories yet, so budgets show it as uncategorised. Add it under Budgets.</small>}</label>
      <label>Description<input value={form.description} onChange={e => set("description", e.target.value)} /><small className="fh">For example, who you paid.</small></label>
      <label>Notes (optional)<input value={form.notes} onChange={e => set("notes", e.target.value)} /></label>
      <button type="button" onClick={save}>{form.id ? "Save changes" : "Save transaction"}</button>
      {form.id && <button type="button" className="ghost" onClick={() => { setForm(blank()); setErr(""); }}>Cancel edit</button>}
      <p className="hint">{TIPS[form.type]}</p>{err && <p className="err" role="alert">{err}</p>}
    </div>}
    <div className="toolbar"><button className="ghost" onClick={download}>Export CSV</button>
      {liquidItems.length > 0 && <label>Import CSV<input type="file" accept=".csv,.txt,text/csv" onChange={e => { pickFile(e.target.files?.[0]); e.target.value = ""; }} /></label>}</div>
    {msg && <p className="hint" role="status">{msg}{deleted && <> <button className="ghost" onClick={undoRemove}>Undo</button></>}</p>}
    {imp && plan && <div className="sub"><h3>Import preview</h3>
      <p className="hint">Check the column matches and preview the rows before importing. When there is no Type column, negative amounts are treated as expenses and positive amounts as income. Duplicate rows are skipped; rows with problems are not imported.</p>
      <div className="form">{FIELDS.map(([k, label]) => <label key={k}>{label}<select value={imp.map[k]} onChange={e => setImp({ ...imp, map: { ...imp.map, [k]: Number(e.target.value) } })}><option value={-1}>(none)</option>{imp.rows[0].map((h, i) => <option key={i} value={i}>{h || `Column ${i + 1}`}</option>)}</select></label>)}
        <label>Date order for slash/hyphen dates<select value={imp.dateOrder} onChange={e => setImp({ ...imp, dateOrder: e.target.value as CsvDateOrder })}><option value="day-first">Day first (DD/MM/YYYY) — South African format</option><option value="month-first">Month first (MM/DD/YYYY)</option></select></label>
        <label>Account when the file has none<select value={imp.acc} onChange={e => setImp({ ...imp, acc: e.target.value })}>{liquidItems.map(i => <option key={i.id} value={i.id}>{i.name}</option>)}</select></label></div>
      {ambiguousDates > 0 && <p className="callout" role="note">{ambiguousDates} {ambiguousDates === 1 ? "date could" : "dates could"} mean either day/month or month/day. Check the selected order and the preview dates before importing.</p>}
      <p><b>{plan.ok.length}</b> ready, <b>{plan.duplicates}</b> duplicates (already saved), <b>{plan.errors.length}</b> with problems.</p>
      {plan.errors.slice(0, 5).map(e => <p key={e.row} className="err">Row {e.row}: {e.msg}</p>)}
      {plan.ok.length > 0 && <div className="wide import-sample"><p className="hint">Previewing the first {Math.min(5, plan.ok.length)} transactions that will be added:</p>
        <table><thead><tr><th>Date</th><th>Type</th><th>Account(s)</th><th>Amount</th><th>Description</th></tr></thead><tbody>{plan.ok.slice(0, 5).map((row, index) => <tr key={`${row.date}-${index}`}>
          <td>{row.date}</td><td>{row.type}</td><td>{[name(row.accountId), name(row.counterAccountId)].filter(x => x !== "—").join(" → ") || "External"}</td><td>{formatRand(row.amount)}</td><td>{row.description || "—"}</td>
        </tr>)}</tbody></table></div>}
      <button onClick={doImport} disabled={!plan.ok.length}>Import {plan.ok.length} transactions</button> <button className="ghost" onClick={() => setImp(null)}>Cancel</button></div>}
    <h3>Totals for the transactions shown</h3>
    <div className="sum">{money("Income", sum.income)}{money("Investment income", sum.investmentIncome, "Interest and investment returns.")}{money("Expenses", sum.expenses)}{money("Debt payments", sum.debtPayments, "Payments towards loans and cards. Not counted as expenses.")}{money("Moved between accounts", sum.moved, "Transfers, contributions and withdrawals. Not income or expenses.")}</div>
    <div className="filters">
      <label>Activity<select value={activityRange} onChange={e => setActivityRange(e.target.value as typeof activityRange)}>{ACTIVITY_RANGES.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}</select></label>
      <label>Search<input value={f.q} onChange={e => setF({ ...f, q: e.target.value })} /></label>
      <label>Type<select value={f.type} onChange={e => setF({ ...f, type: e.target.value })}><option value="">All</option><option value="update">update (new value)</option>{TX_TYPES.map(t => <option key={t}>{t}</option>)}</select></label>
      <label>Account<select value={f.accountId} onChange={e => setF({ ...f, accountId: e.target.value })}><option value="">All</option>{items.map(i => <option key={i.id} value={i.id}>{i.name}</option>)}</select></label>
      <label>From<input type="date" value={f.from} onChange={e => setF({ ...f, from: e.target.value })} /></label>
      <label>To<input type="date" value={f.to} onChange={e => setF({ ...f, to: e.target.value })} /></label></div>
    {shown.length === 0 ? <p className="hint">{txs.length || vals.length ? "No transactions match these filters." : "No transactions yet. Add one above or import a CSV."}</p> :
      <div className="wide"><table className="tx"><thead><tr><th>Date</th><th>Type</th><th>From → to</th><th>Details</th><th>Amount</th><th>Balance after</th><th></th></tr></thead><tbody>
        {shown.slice(0, limit).map(t => t.type === "update"
          ? <tr key={t.id}><td className="nw">{t.date}</td><td><span className="badge b-update">update</span></td><td>{assetLabel(t.itemId)}</td><td>{detailButton(`${t.id}-description`, "Description", `New value for ${name(t.itemId)}`)}</td><td className="amt nw update">{formatRand(t.value)}</td><td className="nw">{formatRand(t.value)}</td><td className="nw"><small className="muted">From Assets</small></td></tr>
          : <tr key={t.id}><td className="nw">{t.date}</td><td><span className={`badge b-${kindOf(t.type)}`}>{t.type}</span></td><td>{route(t)}</td><td>{detailButton(`${t.id}-description`, "Description", t.description)} {(() => { const id = resolveCategory(t, cats, sideOfType(t.type) ?? undefined); return id ? detailButton(`${t.id}-category`, "Category", pathOf(cats, id)) : null; })()}</td><td className={`amt nw ${kindOf(t.type)}`}>{kindOf(t.type) === "in" ? "+" : kindOf(t.type) === "out" ? "−" : ""}{formatRand(t.amount)}</td>
          <td className="nw">{after(t)}</td><td className="nw">{t.assetSale ? <small className="muted">Asset sale{t.assetSaleIncome ? " (income)" : ""}</small> : <><button className="ghost" onClick={() => edit(t)}>Edit</button><button className="ghost" onClick={() => remove(t, false)}>Delete</button><button className="ghost" onClick={() => remove(t, true)}>Revert</button></>}</td></tr>)}</tbody></table>
        {shown.length > limit && <p className="hint">Showing the latest {limit} of {shown.length}. <button className="ghost" onClick={() => setLimit(limit + 200)}>Show more</button> <button className="ghost" onClick={() => setLimit(shown.length)}>Show all</button></p>}</div>}
    <div className="sub" data-balance-check><h3><Tip t={G.valuation}>Balance check</Tip></h3>
      <p className="hint">Compare an account with your latest bank statement. If the numbers differ, enter the statement balance to record a new starting point; older transactions stay in your history.</p>
      {(() => {
        const t = today(), rows = confirmRows(items, vals, t), due = rows.filter(r => r.dueThisMonth), [, m] = t.split("-").map(Number);
        return rows.length > 0 && <div data-confirm-list><h4>Confirm your balances for {MONTHS[m - 1]} {t.slice(0, 4)}</h4>
          {due.length === 0 ? <p className="hint">All accounts are confirmed for {MONTHS[m - 1]}.</p> : <div className="wide"><table><thead><tr><th>Account</th><th>Last confirmed</th><th>Balance now</th><th></th></tr></thead><tbody>
            {due.map(({ item, last }) => { const e = expectedBalance(item, vals, txs, t); return <tr key={item.id}><td>{item.name}</td><td>{last || "Never"}</td><td>{formatRand(e.expected)}</td>
              <td>{e.expected >= 0 ? <BalanceCompare pid={pid} item={item} expected={e.expected} reload={reload} /> : <small className="muted">Record a value under Assets or Liabilities</small>}</td></tr>; })}</tbody></table></div>}
        </div>;
      })()}
      <h4>All accounts</h4>
      <div className="wide"><table><thead><tr><th>Account</th><th>Last confirmed</th><th>Recorded</th><th>Transactions since</th><th>Balance now</th><th></th></tr></thead><tbody>
        {confirmRows(items, vals, today()).map(({ item: i, last, days }) => { const e = expectedBalance(i, vals, txs, today()); return <tr key={i.id}><td>{i.name}</td><td>{last ? <>{last} <small>{days === 0 ? "today" : `${days} day${days === 1 ? "" : "s"} ago`}</small></> : "Never"}</td><td>{formatRand(e.base)} <small>{e.baseDate}</small></td><td>{formatRand(e.activity)}</td><td>{formatRand(e.expected)}</td>
          <td>{e.expected >= 0 && <BalanceCompare pid={pid} item={i} expected={e.expected} reload={reload} />}</td></tr>; })}</tbody></table></div>
    </div>
    <TaxYearSummary txs={txs} items={items} cats={data.cats} />
  </section>;
}

function TaxYearSummary({ txs, items, cats }: { txs: Tx[]; items: Data["items"]; cats: Data["cats"] }) {
  const current = taxYear(today()), years = [...new Set([...Array.from({ length: 6 }, (_, i) => current - i), ...txs.filter(t => isValidDate(t.date)).map(t => taxYear(t.date))])].sort((a, b) => b - a);
  const [selected, setSelected] = useState(current), year = years.includes(selected) ? selected : current;
  const report = taxYearReport(txs, cats, year), period = taxYearRange(year), yearName = `${year - 1}/${String(year).slice(-2)}`;
  const exportReport = () => {
    const blob = new Blob([taxYearCsv(txs, cats, items, year)], { type: "text/csv;charset=utf-8" }), url = URL.createObjectURL(blob), a = document.createElement("a");
    a.href = url; a.download = `my-money-tax-year-${yearName.replace("/", "-")}.csv`; a.click(); URL.revokeObjectURL(url);
  };
  return <details className="sub" data-tax-report>
    <summary>South African tax-year summary and export</summary>
    <p className="hint">This summarizes your recorded income, investment income, expenses and fees for 1 March to the end of February. Asset sale proceeds are listed separately for reference; they are not a capital-gains calculation and may overlap with income totals if you recorded a sale as income. This report does not decide what is taxable or deductible. Keep supporting documents and check the details with SARS or a tax professional.</p>
    <div className="toolbar"><label>Tax year<select value={year} onChange={e => setSelected(Number(e.target.value))}>{years.map(y => <option key={y} value={y}>{y - 1}/{String(y).slice(-2)}</option>)}</select></label><button className="ghost" onClick={exportReport}>Download tax-year CSV</button></div>
    <p className="hint">Period: {period.start} to {period.end}</p>
    <div className="sum"><div><p className="label">Income</p><p className="num">{formatRand(report.income)}</p></div><div><p className="label">Investment income</p><p className="num">{formatRand(report.investmentIncome)}</p></div><div><p className="label">Expenses and fees</p><p className="num">{formatRand(report.expenses)}</p></div><div><p className="label">Asset sale proceeds (reference)</p><p className="num">{formatRand(report.assetSaleProceeds)}</p></div></div>
    {report.assetSales.length > 0 && <div className="wide"><h4>Asset sales (gross proceeds; reference only)</h4><table><thead><tr><th>Date</th><th>Description</th><th>Amount</th></tr></thead><tbody>{report.assetSales.map(sale => <tr key={sale.id}><td>{sale.date}</td><td>{sale.description}</td><td>{formatRand(sale.amount)}</td></tr>)}</tbody></table></div>}
    {report.categories.length > 0 ? <div className="wide"><table><thead><tr><th>Category</th><th>Kind</th><th>Transactions</th><th>Amount</th></tr></thead><tbody>{report.categories.map(row => <tr key={`${row.kind}-${row.category}`}><td>{row.category}</td><td>{row.kind}</td><td>{row.transactions}</td><td>{formatRand(row.amount)}</td></tr>)}</tbody></table></div> : <p className="hint">No income or expense transactions in this tax year yet.</p>}
    <p className="hint"><a href="https://www.sars.gov.za/client-segments/record-keeping/" target="_blank" rel="noreferrer">SARS record-keeping guidance</a></p>
  </details>;
}
