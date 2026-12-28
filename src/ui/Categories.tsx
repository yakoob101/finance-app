import { useState, type ReactNode } from "react";
import { canNest, descendants, kids, nameTaken, nextOrder, pathOf, swapOrder, templateAdditions, type Side } from "../core/budget";
import type { Category } from "../core/model";
import { CATEGORY_TEMPLATES } from "../core/templates";
import { profileStore } from "../core/profiles";
import { deleteCategory, restoreCategory, nowISO, uid, type Data, type DeletedCategories } from "../data";
import { Intro } from "./common";

export function Categories({ pid, data, reload }: { pid: string; data: Data; reload: () => void }) {
  const cats = data.cats, [name, setName] = useState(""), [kind, setKind] = useState<Side>("expense"), [parent, setParent] = useState(""), [err, setErr] = useState(""), [deleted, setDeleted] = useState<{ what: string; data: DeletedCategories; blocked?: boolean } | null>(null);
  const store = () => profileStore<Category>(pid, "categories");
  const remove = async (c: Category) => { const d = await deleteCategory(pid, [c.id, ...descendants(cats, c.id)]); setDeleted({ what: c.name, data: d }); reload(); };
  const undoRemove = async () => {
    if (!deleted || deleted.blocked) return;
    if (deleted.data.cats.some(c => nameTaken(cats, c.parentId, c.name, c.kind))) { setDeleted({ ...deleted, blocked: true }); return; }
    await restoreCategory(pid, deleted.data); setDeleted(null); reload();
  };
  const parentCat = cats.find(c => c.id === parent), k = parentCat ? parentCat.kind : kind;
  const add = async (n: string, parentId: string | null, kd: Side) => {
    if (!n.trim()) { setErr("Enter a name."); return false; }
    if (nameTaken(cats, parentId, n, kd)) { setErr(`"${n.trim()}" already exists there.`); return false; }
    await (await store()).put({ id: uid(), name: n.trim(), parentId, kind: kd, order: nextOrder(cats, parentId, parentId === null ? kd : undefined), createdAt: nowISO() }); setErr(""); reload(); return true;
  };
  const tree = (kd: Side) => {
    const out: ReactNode[] = [], walk = (p: string | null, depth: number) => { for (const c of kids(cats, p, p === null ? kd : undefined)) {
      const targets = cats.filter(x => x.id !== c.id && x.id !== c.parentId && canNest(cats, c.id, x.id));
      out.push(<li key={c.id} className="catrow" style={{ paddingLeft: `${depth * 1.4}rem` }}><b>{c.name}</b>
        <button className="ghost" onClick={async () => { const n = prompt(`New subcategory under ${c.name}`); if (n) add(n, c.id, c.kind); }}>+ Sub</button>
        <button className="ghost" onClick={async () => { const n = prompt("Rename category", c.name)?.trim(); if (!n) return; if (nameTaken(cats, c.parentId, n, c.kind, c.id)) return setErr(`"${n}" already exists there.`); await (await store()).put({ ...c, name: n }); setErr(""); reload(); }}>Rename</button>
        <button className="ghost" aria-label={`Move ${c.name} up`} onClick={async () => { const s = await store(); for (const u of swapOrder(cats, c.id, -1)) await s.put(u); reload(); }}>↑</button>
        <button className="ghost" aria-label={`Move ${c.name} down`} onClick={async () => { const s = await store(); for (const u of swapOrder(cats, c.id, 1)) await s.put(u); reload(); }}>↓</button>
        <select aria-label={`Move ${c.name} under`} value="" onChange={async e => { const v = e.target.value; if (!v) return; const pid2 = v === "top" ? null : v; if (nameTaken(cats, pid2, c.name, c.kind, c.id)) return setErr(`"${c.name}" already exists there.`); await (await store()).put({ ...c, parentId: pid2, order: nextOrder(cats, pid2, pid2 === null ? c.kind : undefined) }); setErr(""); reload(); }}>
          <option value="">Move to…</option>{c.parentId !== null && <option value="top">Top level</option>}{targets.map(t => <option key={t.id} value={t.id}>{pathOf(cats, t.id)}</option>)}</select>
        <button className="ghost" onClick={() => remove(c)}>Delete</button></li>);
      walk(c.id, depth + 1); } };
    walk(null, 0); return out;
  };
  return <div>
    <Intro small>Group your spending the way you think about it, for example Groceries with Eggs, Meat and Milk inside. A category's total includes everything inside it. Use a template below to start quickly.</Intro>
    {deleted && <p className="paid undo-note" role="status">{deleted.blocked ? `Cannot undo deleting "${deleted.what}": a category with that name already exists there. Rename or remove the new one first.` : <>Deleted "{deleted.what}"{deleted.data.cats.length > 1 ? ` and its ${deleted.data.cats.length - 1} subcategories` : ""}. Past transactions keep their text. <button className="ghost" onClick={undoRemove}>Undo</button></>}</p>}
    <div className="form"><label>Name<input value={name} onChange={e => setName(e.target.value)} onKeyDown={async e => { if (e.key === "Enter" && await add(name, parent || null, k)) setName(""); }} /></label>
      <label>Type<select value={k} disabled={!!parentCat} onChange={e => setKind(e.target.value as Side)}><option value="expense">expense</option><option value="income">income</option></select></label>
      <label>Inside (optional)<select value={parent} onChange={e => setParent(e.target.value)}><option value="">Top level</option>{cats.map(c => <option key={c.id} value={c.id}>{pathOf(cats, c.id)}</option>)}</select></label>
      <button onClick={async () => { if (await add(name, parent || null, k)) setName(""); }}>Add category</button>{err && <p className="err" role="alert">{err}</p>}</div>
    <details className="sub"><summary>Templates for common expenses and income</summary>
      <p className="hint">Adds the category and its subcategories. You can rename, move or delete them afterwards. Existing ones are not duplicated.</p>
      <div className="toolbar">{CATEGORY_TEMPLATES.map(t => <button key={t.kind + t.name} className="ghost" onClick={async () => { const s = await store(); for (const c of templateAdditions(cats, t, uid, nowISO())) await s.put(c); reload(); }}>{t.name}{t.children.length ? ` (${t.children.slice(0, 3).join(", ")}${t.children.length > 3 ? ", …" : ""})` : ""}</button>)}</div></details>
    {(["expense", "income"] as const).map(kd => <div key={kd}><h3>{kd === "expense" ? "Expense categories" : "Income categories"}</h3>{kids(cats, null, kd).length ? <ul className="cats">{tree(kd)}</ul> : <p className="hint">None yet.</p>}</div>)}
  </div>;
}
