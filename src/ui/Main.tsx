import { useEffect, useRef, useState } from "react";
import { formatRand } from "../core/money";
import { isLiquidItem, type Item, type Kind, type Photo, type Planned, type Valuation } from "../core/model";
import { balanceOn, netWorthTx, postings, type Tx } from "../core/transactions";
import { typeLabel } from "../core/templates";
import { profileStore, renameProfile, deleteProfile, setActiveProfile, type Profile } from "../core/profiles";
import { loadAll, addItem, addValuation, deleteItem, restoreItem, deleteValuation, patchSettings, renameItem, sellAsset, type Data, type DeletedItem } from "../data";
import { backupJson, restoreBackup, listSnapshots, restoreSnapshot, restoreSummary, markBackupExported, lastBackupAt, backupNotice, MAX_SNAPSHOTS, type SnapshotInfo } from "../core/backup";
import { isStoragePersisted, storageUsage } from "../core/storage";
import { subscribeChanges } from "../core/sync";
import { Transactions } from "./Transactions";
import { Budgets } from "./Budgets";
import { Rules } from "./Rules";
import { Projections } from "./Projections";
import { Photos } from "./Photos";
import { Depreciation } from "./Depreciation";
import { G, Tip, ItemForm, Intro, today, tryRand, localDay, usePhotos, type BudgetSub, type Tab } from "./common";
import { Overview } from "./Overview";
import { Tutorial } from "./Tutorial";
import { DebtPlanner } from "./DebtPlanner";
import { Learn } from "./Learn";

const CELEBRITY_NET_WORTH_USD: Record<string, number> = {
  "warren buffet": 149_000_000_000,
  "bill gates": 108_000_000_000,
  "elon musk": 500_000_000_000,
  "jeff bezos": 235_000_000_000,
  "mark zuckerberg": 250_000_000_000,
};
const CELEBRITY_NAMES = new Set(Object.keys(CELEBRITY_NET_WORTH_USD));
const DARK_KNIGHT_NAMES = new Set(["batman", "dark knight", "bruce wayne"]);
const originalProfileNameKey = (id: string) => `easter-eggs-original-name:${id}`;

function Row({ pid, item, all, vals, txs, photos, plans, reload, onDeleted }: { pid: string; item: Item; all: Item[]; vals: Valuation[]; txs: Tx[]; photos: Photo[]; plans: Planned[]; reload: () => void; onDeleted: (d: DeletedItem) => void }) {
  const [open, setOpen] = useState(false), [d, setD] = useState(today()), [v, setV] = useState(""), [err, setErr] = useState("");
  const [selling, setSelling] = useState(false), [saleAmount, setSaleAmount] = useState(""), [saleAccount, setSaleAccount] = useState(""), [saleIncome, setSaleIncome] = useState(false), [saleErr, setSaleErr] = useState("");
  const [renaming, setRenaming] = useState(false), [nm, setNm] = useState(item.name), [nmErr, setNmErr] = useState("");
  const saveName = async () => {
    const n = nm.trim();
    if (!n) return setNmErr("Enter a name."); if (n.length > 80) return setNmErr("Keep the name under 80 characters.");
    if (all.some(i => i.id !== item.id && i.name.trim().toLowerCase() === n.toLowerCase())) return setNmErr(`You already have something called "${n}". Choose a different name, so transactions can tell them apart.`);
    if (n !== item.name) await renameItem(pid, item, n);
    setRenaming(false); setNmErr(""); reload();
  };
  const mine = vals.filter(x => x.itemId === item.id);
  const photo = photos.find(p => p.itemId === item.id);
  const bal = balanceOn(item, vals, txs, today()), cur = mine.length ? bal.expected : null;
  const sign = item.kind === "asset" ? 1 : -1;
  // Everything that changed this item: recorded values and transactions, with the date it applies to and the day it was entered.
  const events = [
    ...mine.map(m => ({ key: m.id, date: m.date, at: m.createdAt, what: "Value recorded", amount: formatRand(m.value), del: m.id })),
    ...txs.filter(t => t.accountId === item.id || t.counterAccountId === item.id).map(t => {
      const e = postings(t).filter(p => p.accountId === item.id).reduce((s, p) => s + p.delta, 0) * sign;
      return { key: t.id, date: t.date, at: t.createdAt, what: t.type + (t.description ? `: ${t.description}` : ""), amount: `${e < 0 ? "−" : "+"}${formatRand(Math.abs(e))}`, del: "" };
    })].sort((a, b) => b.date.localeCompare(a.date) || b.at.localeCompare(a.at));
  const last = events.find(e => e.date <= today())?.date;
  const remove = async () => { const d = await deleteItem(pid, item.id); if (d) { onDeleted(d); reload(); } };
  const save = async () => {
    if (item.soldAt) return;
    const n = tryRand(v);
    if (n === null || n < 0 || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return setErr("Enter a date and an amount like 1500 or 1 500,50.");
    await addValuation(pid, item.id, d, n); setV(""); setErr(""); reload();
  };
  const sell = async () => {
    const n = tryRand(saleAmount);
    if (n === null || n <= 0) return setSaleErr("Enter sale proceeds above R0.");
    if (!saleAccount) return setSaleErr("Choose the account to receive the sale proceeds.");
    try {
      await sellAsset(pid, item.id, saleAccount, n, today(), saleIncome);
      setSelling(false); setSaleAmount(""); setSaleAccount(""); setSaleIncome(false); setSaleErr(""); reload();
    } catch (e) { setSaleErr((e as Error).message); }
  };
  return <li className="item">
    <div className="top"><div className="asset-heading">{photo && <img className="asset-photo" src={photo.dataUrl} alt="" />}<span><b>{item.name}</b><small>{typeLabel(item.type)}</small>{item.soldAt && <small>Sold {item.soldAt}</small>}{last && <small>Last change {last}</small>}{bal.activity !== 0 && <small>Recorded {formatRand(bal.base)}, transactions {bal.activity > 0 ? "+" : "−"}{formatRand(Math.abs(bal.activity))}</small>}</span></div><strong>{cur === null ? "—" : formatRand(cur)}</strong>
      {item.kind === "asset" && !item.soldAt && <button className="ghost" onClick={() => { setSelling(!selling); setSaleErr(""); }}>{selling ? "Cancel sale" : "Sell asset"}</button>}
      <button className="ghost" onClick={() => setOpen(!open)} aria-expanded={open}>{open ? "Close" : "Update value / history"}</button></div>
    {selling && <div className="form inline"><label>Sold for (R)<input inputMode="decimal" value={saleAmount} onChange={e => setSaleAmount(e.target.value)} /></label>
      <label>Put proceeds into<select value={saleAccount} onChange={e => setSaleAccount(e.target.value)}><option value="">Choose a liquid account</option>{all.filter(i => i.id !== item.id && isLiquidItem(i)).map(i => <option key={i.id} value={i.id}>{i.name}</option>)}</select></label>
      <label className="toggle-field"><input type="checkbox" checked={saleIncome} onChange={e => setSaleIncome(e.target.checked)} />Count this sale as income</label>
      <span><button onClick={sell}>Complete sale</button> <button className="ghost" onClick={() => setSelling(false)}>Cancel</button></span>{saleErr && <p className="err" role="alert">{saleErr}</p>}</div>}
    {open && <div className="detail">
      <div className="renamebar">{renaming ? <div className="renameform"><label>New name<input value={nm} maxLength={80} onChange={e => setNm(e.target.value)} onKeyDown={e => e.key === "Enter" && saveName()} /></label><span><button onClick={saveName}>Save name</button> <button className="ghost" onClick={() => { setRenaming(false); setNmErr(""); }}>Cancel</button></span></div>
        : <button className="ghost" onClick={() => { setNm(item.name); setNmErr(""); setRenaming(true); }}>Rename</button>}{nmErr && <p className="err" role="alert">{nmErr}</p>}</div>
      {!item.soldAt && <><div className="form inline"><label><Tip t={G.valuation}>Date</Tip><input type="date" value={d} onChange={e => setD(e.target.value)} /></label>
        <label>New {item.kind === "asset" ? "value" : "amount owed"} (R)<input inputMode="decimal" value={v} onChange={e => setV(e.target.value)} onKeyDown={e => e.key === "Enter" && save()} /></label>
        <button onClick={save}>Save value</button></div>{err && <p className="err" role="alert">{err}</p>}</>}
      <p className="hint">Saving a value sets a new starting point, for example from your bank statement. Transactions entered after it are added on top. "Entered" is the day you typed it in.</p>
      {!item.soldAt && <label className="toggle-field"><input type="checkbox" checked={isLiquidItem(item)} onChange={async e => { const liquid = e.target.checked; await (await profileStore<Item>(pid, "accounts")).put({ ...item, liquid }); reload(); }} />Liquid / available for transactions</label>}
      <div className="wide"><table><thead><tr><th>Date</th><th>What</th><th>Amount</th><th>Entered</th><th></th></tr></thead><tbody>{events.map(e => <tr key={e.key}><td>{e.date}</td><td>{e.what}</td><td>{e.amount}</td><td>{localDay(e.at)}</td>
        <td>{e.del && mine.length > 1 && <button className="ghost" onClick={async () => { await deleteValuation(pid, e.del); reload(); }}>Delete</button>}</td></tr>)}</tbody></table></div>
      {item.kind === "asset" && !item.soldAt && <><Photos pid={pid} item={item} onChange={reload} /><details className="sub"><summary><Tip t="Estimates how much a vehicle or other asset may be worth in future, using a yearly loss rate you choose.">Depreciation calculator</Tip></summary>
        <Depreciation currentValue={cur ?? 0} onRecord={async v => { await addValuation(pid, item.id, today(), v); reload(); }} /></details></>}
      <button className="danger" onClick={remove}>Delete {item.kind}</button>
    </div>}
  </li>;
}

function Items({ pid, kind, data, reload, onDeleted }: { pid: string; kind: Kind; data: Data; reload: () => void; onDeleted: (d: DeletedItem) => void }) {
  const items = data.items.filter(i => i.kind === kind), photos = usePhotos(pid, data);
  const activeItems = items.filter(i => !i.soldAt), soldItems = items.filter(i => i.soldAt);
  const sections = kind === "asset" ? [["Liquid assets", activeItems.filter(isLiquidItem)], ["Non-liquid assets", activeItems.filter(i => !isLiquidItem(i))]] as const : [["Liabilities", items]] as const;
  return <section><h2>{kind === "asset" ? <Tip t={G.assets}>Assets</Tip> : <Tip t={G.liabilities}>Liabilities</Tip>}</h2>
    <Intro>{kind === "asset" ? "Things you own that have value. Choose whether each item is liquid and available for transactions. Add its value today, then record a new value whenever it changes." : "Money you owe, such as a credit card, loan or home loan. Choose whether the item is available for transactions. Enter the amount you still owe today; payments you record as transactions lower it automatically."}</Intro>
    <ItemForm kind={kind} taken={data.items.map(i => i.name)} onAdd={async i => { await addItem(pid, { kind, type: i.type, name: i.name, isAccount: i.isAccount, liquid: i.liquid }, today(), i.value); reload(); }} />
    {sections.map(([t, xs]) => <div key={t}>{kind === "asset" && <h3><Tip t={t === "Liquid assets" ? "Liquid means easy to turn into cash or spend." : "Non-liquid means not easy to turn into cash or spend."}>{t}</Tip></h3>}
      {xs.length ? <ul className="items">{xs.map(i => <Row key={i.id} pid={pid} item={i} all={data.items} vals={data.vals} txs={data.txs} photos={photos} plans={data.planned} reload={reload} onDeleted={onDeleted} />)}</ul> : <p className="hint">{kind === "asset" ? t === "Liquid assets" ? "No liquid assets yet. Add cash, a bank account or savings, or mark an item as liquid." : "No non-liquid assets yet. Add property, a vehicle or valuables." : "Nothing owed yet. Add a loan, card or bond with the form above."}</p>}</div>)}
    {kind === "asset" && soldItems.length > 0 && <details className="sub"><summary>Sold assets ({soldItems.length})</summary><ul className="items">{soldItems.map(i => <Row key={i.id} pid={pid} item={i} all={data.items} vals={data.vals} txs={data.txs} photos={photos} plans={data.planned} reload={reload} onDeleted={onDeleted} />)}</ul></details>}
    {kind === "liability" && <DebtPlanner pid={pid} data={data} reload={reload} />}
  </section>;
}

export function Main({ pid, profiles, refresh, onNew, easterEggsEnabled, onToggleEasterEggs }: { pid: string; profiles: Profile[]; refresh: () => void; onNew: () => void; easterEggsEnabled?: boolean; onToggleEasterEggs?: () => void | Promise<void> }) {
  const [loaded, setLoaded] = useState<{ pid: string; data: Data } | null>(null), [loadErr, setLoadErr] = useState(""), [tab, setTab] = useState<Tab>("overview"), [sub, setSub] = useState<BudgetSub>("view"), [tour, setTour] = useState<number | null>(null), auto = useRef(false), seq = useRef(0);
  const [undo, setUndo] = useState<{ snap: DeletedItem; msg: string; blocked?: boolean } | null>(null), [backupMsg, setBackupMsg] = useState<{ text: string; bad?: boolean } | null>(null);
  const [snaps, setSnaps] = useState<SnapshotInfo[]>([]), [lastBackup, setLastBackup] = useState<string | null>(() => lastBackupAt());
  const refreshSnaps = () => { listSnapshots().then(setSnaps).catch(() => setSnaps([])); };
  const data = loaded?.pid === pid ? loaded.data : null;
  const reload = () => { const p = pid, n = ++seq.current; loadAll(p).then(d => { if (n === seq.current) { setLoaded({ pid: p, data: d }); setLoadErr(""); } }).catch(e => { if (n === seq.current) setLoadErr((e as Error).message || "Could not load your data."); }); };
  useEffect(() => { refreshSnaps(); }, []);
  useEffect(() => { auto.current = false; setTour(null); setLoadErr(""); setUndo(null); setBackupMsg(null); reload(); return () => { seq.current++; }; }, [pid]);   // switching profiles starts fresh, including the tutorial
  useEffect(() => { if (data?.settings && !data.settings.tutorialDone && !auto.current) { auto.current = true; setTour(0); } }, [data]);   // new profiles see the tutorial once
  useEffect(() => subscribeChanges(() => { reload(); refresh(); }), [pid]);   // another tab saved or switched profile: reload what is on screen
  useEffect(() => { if (!undo) return; const timer = setTimeout(() => setUndo(null), 15000); return () => clearTimeout(timer); }, [undo]);
  if (!data) return loadErr ? <main className="card"><h1>My Money</h1><p className="err" role="alert">Could not load this profile's data: {loadErr}</p></main> : null;
  const me = profiles.find(p => p.id === pid)!, go = (t: Tab, s?: BudgetSub) => { setTab(t); if (s) setSub(s); };
  const onDeleted = (d: DeletedItem) => {
    const txs = d.txs.length, plans = d.plans.length;
    setUndo({ snap: d, msg: `Deleted "${d.item.name}" and its history${txs ? `, including ${txs} linked transaction${txs === 1 ? "" : "s"}` : ""}${plans ? `; ${plans} repeating plan${plans === 1 ? "" : "s"} unlinked` : ""}.` });
  };
  const exportBackup = async () => {
    try {
      const url = URL.createObjectURL(new Blob([await backupJson()], { type: "application/json" })), a = document.createElement("a");
      a.href = url; a.download = `my-money-backup-${today()}.json`; a.click(); URL.revokeObjectURL(url);
      const at = new Date().toISOString(); markBackupExported(at); setLastBackup(at);
      setBackupMsg({ text: "Backup downloaded. Keep it somewhere safe." });
    } catch (e) { setBackupMsg({ text: (e as Error).message || "Could not make the backup.", bad: true }); }
  };
  const importBackup = async (f?: File) => {
    if (!f) return;
    if (f.size > 100 * 1024 * 1024) return setBackupMsg({ text: "That backup file is over 100 MB, which is too big.", bad: true });
    try { const made = await restoreBackup(await f.text()); setBackupMsg({ text: restoreSummary(made) }); refresh(); refreshSnaps(); }
    catch (e) { setBackupMsg({ text: (e as Error).message || "Could not restore that backup.", bad: true }); }
  };
  const restoreSnap = async (id: string) => {
    try { const made = await restoreSnapshot(id); setBackupMsg({ text: restoreSummary(made) }); refresh(); refreshSnaps(); }
    catch (e) { setBackupMsg({ text: (e as Error).message || "Could not restore that snapshot.", bad: true }); }
  };
  const celebrityNetWorth = easterEggsEnabled ? CELEBRITY_NET_WORTH_USD[me.name.trim().toLowerCase()] : undefined;
  const darkKnightTheme = easterEggsEnabled && DARK_KNIGHT_NAMES.has(me.name.trim().toLowerCase());
  const closeTour = async () => { setTour(null); await patchSettings(pid, { tutorialDone: true }); reload(); };
  const labels: Record<Tab, string> = { overview: "Overview", asset: "Assets", liability: "Liabilities", transactions: "Transactions", budgets: "Budgets", projections: "Projections", rules: "Tax rules", learn: "Learn" };
  return <div className={"app" + (tour !== null ? " touring" : "")} data-tab={tab} data-theme={darkKnightTheme ? "dark-knight" : undefined}>
    <header className="appbar"><div className="brand"><b>My Money</b><small>Private. Stored only on this device.</small></div>
      <div className="tools"><label><span className="sr">Profile</span><select value={pid} onChange={async e => { await setActiveProfile(e.target.value); refresh(); }}>{profiles.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        {onToggleEasterEggs && <button className="egg-toggle" type="button" data-enabled={easterEggsEnabled} aria-pressed={easterEggsEnabled} aria-label={`${easterEggsEnabled ? "Disable" : "Enable"} Easter eggs`} title={`${easterEggsEnabled ? "Disable" : "Enable"} Easter eggs`} onClick={onToggleEasterEggs}><span className="egg-symbol" aria-hidden="true" /></button>}
        <button className="ghost" onClick={() => setTour(0)}>Tutorial</button>
        <details className="menu"><summary>Profile options</summary><div className="menu-body">
          <button className="ghost" onClick={onNew}>New profile</button>
          <button className="ghost" onClick={async () => { const n = prompt("Rename profile", me.name), clean = n?.trim(); if (clean) { try { const wasCelebrity = CELEBRITY_NAMES.has(me.name.trim().toLowerCase()), isCelebrity = CELEBRITY_NAMES.has(clean.toLowerCase()); if (isCelebrity && !wasCelebrity) localStorage.setItem(originalProfileNameKey(pid), me.name); else if (!isCelebrity) localStorage.removeItem(originalProfileNameKey(pid)); await renameProfile(pid, clean); refresh(); } catch (e) { alert((e as Error).message); } } }}>Rename profile</button>
          <button className="ghost" onClick={exportBackup}>Export backup (JSON)</button>
          <label className="filebtn">Restore backup<input type="file" accept=".json,application/json" aria-label="Restore backup" onChange={e => { importBackup(e.target.files?.[0]); e.target.value = ""; }} /></label>
          {backupMsg && <p className={backupMsg.bad ? "err" : "hint"} role={backupMsg.bad ? "alert" : "status"}>{backupMsg.text}</p>}
          {snaps.length > 0 && <details className="snapshots"><summary>Automatic snapshots ({snaps.length})</summary>
            <p className="hint">Saved automatically before a restore or import. The last {MAX_SNAPSHOTS} are kept on this device.</p>
            <ul className="list">{snaps.map(s => <li key={s.id}><span>{localDay(s.createdAt)} {new Date(s.createdAt).toTimeString().slice(0, 5)} <small className="muted">{s.reason}</small></span><button className="ghost" onClick={() => restoreSnap(s.id)}>Restore</button></li>)}</ul></details>}
          <button className="danger" onClick={async () => { if (confirm(`Delete profile "${me.name}" and all its data? This cannot be undone.`)) { try { await deleteProfile(pid); refresh(); } catch (e) { setBackupMsg({ text: (e as Error).message || "Could not delete the profile.", bad: true }); } } }}>Delete profile</button></div></details></div></header>
    <StorageNote pid={pid} version={data} lastBackup={lastBackup} onExportBackup={exportBackup} />
    <nav aria-label="Sections">{(["overview", "asset", "liability", "transactions", "budgets", "projections", "rules", "learn"] as const).map(t => <button key={t} data-tab={t} className={tab === t ? "on" : ""} aria-current={tab === t ? "page" : undefined} onClick={() => setTab(t)}>{labels[t]}</button>)}</nav>
    {undo && <p className="paid undo-note" role="status">{undo.msg}{!undo.blocked && <> <button className="ghost" onClick={async () => { const name = undo.snap.item.name.trim().toLowerCase(); if (data.items.some(i => i.name.trim().toLowerCase() === name)) { setUndo({ ...undo, blocked: true, msg: `Cannot undo deleting "${undo.snap.item.name}": you already have something with that name. Rename or remove the new one first.` }); return; } await restoreItem(pid, undo.snap); setUndo(null); reload(); }}>Undo</button></>}</p>}
    {tab === "overview" && <Overview key={pid} pid={pid} reload={reload} data={data} go={go} celebrityNetWorth={celebrityNetWorth} darkKnightTheme={darkKnightTheme} easterEggsEnabled={easterEggsEnabled} onHideChecklist={async () => { await patchSettings(pid, { hideChecklist: true }); reload(); }} />}
    {(tab === "asset" || tab === "liability") && <Items key={`${pid}-${tab}`} pid={pid} kind={tab} data={data} reload={reload} onDeleted={onDeleted} />}
    {tab === "budgets" && <Budgets key={pid} pid={pid} data={data} reload={reload} sub={sub} onSub={setSub} />}
    {tab === "projections" && <Projections key={pid} pid={pid} data={data} reload={reload} />}
    {tab === "rules" && <Rules key={pid} pid={pid} data={data} reload={reload} />}
    {tab === "transactions" && <Transactions key={pid} pid={pid} data={data} reload={reload} />}
    {tab === "learn" && <Learn go={go} />}
    {tour !== null && <Tutorial step={tour} setStep={setTour} onClose={closeTour} go={go} />}
  </div>;
}

const bytesText = (n: number) => (n >= 1073741824 ? `${(n / 1073741824).toFixed(1)} GB` : n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
function StorageNote({ pid, version, lastBackup, onExportBackup }: { pid: string; version: unknown; lastBackup: string | null; onExportBackup: () => void }) {
  const [info, setInfo] = useState<{ persisted: boolean; usage: number; quota: number } | null>(null);
  useEffect(() => {
    let live = true; setInfo(null);
    Promise.all([isStoragePersisted(), storageUsage()]).then(([persisted, use]) => { if (live) setInfo({ persisted, usage: use?.usage ?? 0, quota: use?.quota ?? 0 }); });
    return () => { live = false; };
  }, [pid, version]);
  const notice = backupNotice(new Date(), lastBackup);
  return <div className={"hint storage-note" + (notice.nudge ? " backup-nudge" : "")} aria-live={notice.nudge ? "polite" : undefined}>
    <p>{info?.persisted ? "Your data is stored on this device and protected from automatic cleanup." : "Your data is stored in this browser on this device; it is not backed up."}{info ? ` About ${bytesText(info.usage)} used${info.quota ? ` (browser allowance ${bytesText(info.quota)})` : ""}.` : ""} Automatic snapshots are only a short-term safety net, not a backup.</p>
    <p>{notice.text} Export a separate file to keep a copy or restore on another device.</p>
    {notice.nudge && <button type="button" className="ghost" onClick={onExportBackup}>Export a backup</button>}
  </div>;
}
