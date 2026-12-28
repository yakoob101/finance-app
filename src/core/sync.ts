// Tells other open tabs that saved data changed. A storage event is only sent to the other tabs, not the one that wrote.
const KEY = "my-money-sync";
export function announceChange() {
  try { if (typeof localStorage !== "undefined") localStorage.setItem(KEY, `${Date.now()}-${Math.random()}`); } catch { /* storage blocked: other tabs just will not refresh by themselves */ }
}
export function subscribeChanges(fn: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = (e: StorageEvent) => { if (e.key === KEY) fn(); };
  window.addEventListener("storage", handler);
  return () => window.removeEventListener("storage", handler);
}
