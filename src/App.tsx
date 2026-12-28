import { useEffect, useState } from "react";
import { listProfiles, getActiveProfileId, renameProfile, type Profile } from "./core/profiles";
import { requestPersistentStorage } from "./core/storage";
import { subscribeChanges } from "./core/sync";
import { Onboarding } from "./ui/Onboarding";
import { Main } from "./ui/Main";
const EASTER_EGG_1 = /6(\s*)7/g;
const CELEBRITY_NAMES = new Set(["warren buffet", "bill gates", "elon musk", "jeff bezos", "mark zuckerberg"]);
const DARK_KNIGHT_NAMES = new Set(["batman", "dark knight", "bruce wayne"]);
const originalProfileNameKey = (id: string) => `easter-eggs-original-name:${id}`;
export default function App() {
  const [s, setS] = useState<{ profiles: Profile[]; pid: string | null } | null>(null), [adding, setAdding] = useState(false), [err, setErr] = useState("");
  const [easterEggsEnabled, setEasterEggsEnabled] = useState(() => { try { return localStorage.getItem("easter-eggs-enabled") !== "false"; } catch { return true; } });
  const refresh = async () => { try { setS({ profiles: await listProfiles(), pid: await getActiveProfileId() }); setErr(""); } catch (e) { setErr((e as Error).message || "Could not open your saved data."); } };
  useEffect(() => { refresh(); void requestPersistentStorage(); }, []);   // ask the browser to keep this site's data, if it allows it
  useEffect(() => subscribeChanges(() => { refresh(); }), []);
  useEffect(() => { try { localStorage.setItem("easter-eggs-enabled", String(easterEggsEnabled)); } catch { /* storage blocked: keep the choice for this session */ } }, [easterEggsEnabled]);
  useEffect(() => {
    const profile = s?.pid ? s.profiles.find(p => p.id === s.pid) : undefined;
    const darkKnight = easterEggsEnabled && profile && DARK_KNIGHT_NAMES.has(profile.name.trim().toLowerCase());
    document.body.dataset.theme = darkKnight ? "dark-knight" : "";
    return () => { delete document.body.dataset.theme; };
  }, [s, easterEggsEnabled]);
  useEffect(() => {
    const unwrap = () => {
      const parents = new Set<ParentNode>();
      for (const mark of [...document.querySelectorAll(".easter-egg-1")]) {
        if (mark.parentNode) parents.add(mark.parentNode);
        mark.replaceWith(document.createTextNode(mark.textContent ?? ""));
      }
      for (const parent of parents) parent.normalize();
    };
    const highlight = () => {
      if (!easterEggsEnabled) {
        unwrap();
        return;
      }
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      const nodes: Text[] = [];
      let node: Node | null;
      while ((node = walker.nextNode())) {
        const parent = node.parentElement;
        if (parent && !parent.closest("input, textarea, select, script, style, .easter-egg-1") && node.nodeValue && /6\s*7/.test(node.nodeValue)) {
          nodes.push(node as Text);
        }
      }
      for (const text of nodes) {
        const value = text.nodeValue ?? "";
        EASTER_EGG_1.lastIndex = 0;
        const fragment = document.createDocumentFragment();
        let lastIndex = 0, match: RegExpExecArray | null;
        while ((match = EASTER_EGG_1.exec(value))) {
          fragment.append(document.createTextNode(value.slice(lastIndex, match.index)));
          const six = document.createElement("span");
          six.className = "easter-egg-1";
          six.textContent = "6";
          fragment.append(six);
          if (match[1]) fragment.append(document.createTextNode(match[1]));
          const seven = document.createElement("span");
          seven.className = "easter-egg-1";
          seven.textContent = "7";
          fragment.append(seven);
          lastIndex = match.index + match[0].length;
        }
        fragment.append(document.createTextNode(value.slice(lastIndex)));
        text.replaceWith(fragment);
      }
    };
    const observer = new MutationObserver(highlight);
    observer.observe(document.body, { childList: true, characterData: true, subtree: true });
    if (easterEggsEnabled) unwrap();
    highlight();
    return () => observer.disconnect();
  }, [easterEggsEnabled]);
  const toggleEasterEggs = async () => {
    if (easterEggsEnabled && s?.pid) {
      const profile = s.profiles.find(p => p.id === s.pid);
      if (profile && CELEBRITY_NAMES.has(profile.name.trim().toLowerCase())) {
        let originalName = localStorage.getItem(originalProfileNameKey(profile.id));
        if (!originalName) {
          originalName = prompt("Enter a new profile name before turning off Easter eggs.", "");
        }
        if (!originalName?.trim()) return;
        await renameProfile(profile.id, originalName.trim());
        localStorage.removeItem(originalProfileNameKey(profile.id));
        await refresh();
      }
    }
    setEasterEggsEnabled(enabled => !enabled);
  };
  if (!s) return err ? <main className="card"><h1>My Money</h1><p className="err" role="alert">Could not open your saved data on this device: {err}. Check that private browsing or blocked storage is not stopping it, then reload.</p></main> : null;
  const active = s.profiles.find(p => p.id === s.pid);
  if (!active || adding) return <Onboarding first={!active} onCancel={active ? () => setAdding(false) : undefined} onDone={async () => { setAdding(false); await refresh(); }} />;
  return <Main pid={active.id} profiles={s.profiles} refresh={refresh} onNew={() => setAdding(true)} easterEggsEnabled={easterEggsEnabled} onToggleEasterEggs={toggleEasterEggs} />;
}
