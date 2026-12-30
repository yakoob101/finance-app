import { describe, it, expect } from "vitest";
import { confirmRows, lastConfirmed, STALE_AFTER_DAYS } from "../src/core/reconcile";
import type { Item, Valuation } from "../src/core/model";

const item = (id: string, name: string, extra: Partial<Item> = {}): Item => ({ id, kind: "asset", type: "cheque", name, isAccount: true, createdAt: "2026-01-01", ...extra });
const val = (itemId: string, date: string): Valuation => ({ id: `${itemId}-${date}`, itemId, date, value: 100, createdAt: date });

describe("balance confirmation", () => {
  it("uses the latest recorded value on or before today, ignoring other items and future dates", () => {
    const bank = item("a", "Bank");
    const vals = [val("a", "2026-10-01"), val("a", "2026-12-01"), val("a", "2027-01-01"), val("b", "2026-12-20")];
    expect(lastConfirmed(bank, vals, "2026-12-29")).toBe("2026-12-01");
    expect(lastConfirmed(bank, [], "2026-12-29")).toBe("");
  });

  it("flags accounts that are stale or not yet confirmed this month, oldest first", () => {
    const today = "2026-12-29";
    const items = [item("new", "New", { createdAt: "2026-12-10" }), item("old", "Old"), item("never", "Never"), item("sold", "Sold", { soldAt: "2026-11-01" })];
    const vals = [val("new", "2026-12-10"), val("old", "2026-11-20"), val("sold", "2026-10-01")];
    const rows = confirmRows(items, vals, today);
    expect(rows.map(r => r.item.id)).toEqual(["never", "old", "new"]);
    expect(rows.find(r => r.item.id === "never")).toMatchObject({ last: "", days: null, stale: true, dueThisMonth: true });
    expect(rows.find(r => r.item.id === "old")).toMatchObject({ last: "2026-11-20", days: 39, stale: true, dueThisMonth: true });
    expect(rows.find(r => r.item.id === "new")).toMatchObject({ last: "2026-12-10", days: 19, stale: false, dueThisMonth: false });
  });

  it("is stale only after the threshold", () => {
    const rows = confirmRows([item("a", "A")], [val("a", "2026-11-28")], "2026-12-29");
    expect(rows[0].days).toBe(STALE_AFTER_DAYS);
    expect(rows[0].stale).toBe(false);
    expect(confirmRows([item("a", "A")], [val("a", "2026-11-27")], "2026-12-29")[0].stale).toBe(true);
  });
});
