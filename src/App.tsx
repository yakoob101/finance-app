import { useEffect, useState } from "react";
import { listProfiles, getActiveProfileId, type Profile } from "./core/profiles";
import { Onboarding } from "./ui/Onboarding";
import { Main } from "./ui/Main";
export default function App() {
  const [s, setS] = useState<{ profiles: Profile[]; pid: string | null } | null>(null), [adding, setAdding] = useState(false), [err, setErr] = useState("");
  const refresh = async () => { try { setS({ profiles: await listProfiles(), pid: await getActiveProfileId() }); setErr(""); } catch (e) { setErr((e as Error).message || "Could not open your saved data."); } };
  useEffect(() => { refresh(); }, []);
  if (!s) return err ? <main className="card"><h1>My Money</h1><p className="err" role="alert">Could not open your saved data on this device: {err}. Check that private browsing or blocked storage is not stopping it, then reload.</p></main> : null;
  if (!s.pid || adding) return <Onboarding first={!s.pid} onCancel={s.pid ? () => setAdding(false) : undefined} onDone={async () => { setAdding(false); await refresh(); }} />;
  return <Main pid={s.pid} profiles={s.profiles} refresh={refresh} onNew={() => setAdding(true)} />;
}
