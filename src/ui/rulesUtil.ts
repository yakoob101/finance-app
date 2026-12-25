/** Asks before deleting a rule you added. */
export const deleteSafe = (title: string) => confirm(`Delete your rule "${title || "untitled"}"?`);
