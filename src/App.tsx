import { useEffect, useState } from "react";
import { listProfiles, getActiveProfileId, type Profile } from "./core/profiles";
import { Onboarding } from "./ui/Onboarding";
import { Main } from "./ui/Main";
export default function App() {
  const [s, setS] = useState<{ profiles: Profile[]; pid: string | null } | null>(null), [adding, setAdding] = useState(false);
  const refresh = async () => setS({ profiles: await listProfiles(), pid: await getActiveProfileId() });
  useEffect(() => { refresh(); }, []);
  if (!s) return null;
  if (!s.pid || adding) return <Onboarding first={!s.pid} onCancel={s.pid ? () => setAdding(false) : undefined} onDone={async () => { setAdding(false); await refresh(); }} />;
  return <Main pid={s.pid} profiles={s.profiles} refresh={refresh} onNew={() => setAdding(true)} />;
}
