import { describe, it, expect } from "vitest";
import { periodRange, shiftPeriod, convert, kids, descendants, pathOf, resolveCategory, swapOrder, canNest, nameTaken, templateAdditions, actuals, rollup, plannedFor, occurrence, dueNow, sideOf } from "../src/core/budget";
import { CATEGORY_TEMPLATES } from "../src/core/templates";
import type { Budget, Category, Planned } from "../src/core/model";
import type { Tx } from "../src/core/transactions";

const cat = (id: string, name: string, parentId: string | null = null, order = 0, kind: "expense" | "income" = "expense"): Category => ({ id, name, parentId, kind, order, createdAt: "" });
const cats = [cat("g", "Groceries"), cat("e", "Eggs", "g", 0), cat("m", "Meat", "g", 1), cat("o", "Other groceries", "g", 2), cat("r", "Rent"), cat("sal", "Salary", null, 0, "income")];
const tx = (o: Partial<Tx> & { id: string }): Tx => ({ date: "2026-10-10", type: "expense", accountId: "bank", category: "", amount: 0, description: "", createdAt: "1", ...o });

describe("periods", () => {
  it("weeks run Monday to Sunday", () => {
    expect(periodRange("weekly", "2026-10-28")).toEqual({ start: "2026-10-26", end: "2026-11-01" });   // 26 Oct 2026 is a Monday
    expect(periodRange("weekly", "2026-10-26").start).toBe("2026-10-26"); expect(periodRange("weekly", "2026-11-01").start).toBe("2026-10-26");
  });
  it("months are calendar months, including leap years", () => {
    expect(periodRange("monthly", "2028-02-10")).toEqual({ start: "2028-02-01", end: "2028-02-29" }); expect(periodRange("monthly", "2026-10-26").end).toBe("2026-10-31");
  });
  it("steps to the previous and next period", () => { expect(shiftPeriod("weekly", "2026-10-26", -1)).toBe("2026-10-19"); expect(shiftPeriod("monthly", "2026-01-31", 1)).toBe("2026-02-28"); });
  it("converts weekly, monthly and annual amounts (52 weeks = 12 months)", () => {
    expect(convert(100_00, "weekly", "monthly")).toBe(433_33); expect(convert(1200_00, "annual", "monthly")).toBe(100_00);
    expect(convert(1000_00, "monthly", "weekly")).toBe(230_77); expect(convert(500_00, "monthly", "monthly")).toBe(500_00);
  });
});
describe("category tree", () => {
  it("lists children in order, finds descendants and full paths", () => {
    expect(kids(cats, "g").map(c => c.name)).toEqual(["Eggs", "Meat", "Other groceries"]); expect(descendants(cats, "g").sort()).toEqual(["e", "m", "o"]); expect(pathOf(cats, "e")).toBe("Groceries › Eggs");
  });
  it("matches transaction text to a category by id, full path, or unique name", () => {
    expect(resolveCategory({ category: "x", categoryId: "m" }, cats)).toBe("m"); expect(resolveCategory({ category: "groceries > eggs" }, cats)).toBe("e");
    expect(resolveCategory({ category: " rent " }, cats)).toBe("r"); expect(resolveCategory({ category: "nothing" }, cats)).toBeNull(); expect(resolveCategory({ category: "" }, cats)).toBeNull();
    expect(resolveCategory({ category: "Eggs" }, [...cats, cat("e2", "Eggs", "r")])).toBeNull();               // ambiguous name
  });
  it("only matches categories on the transaction's side", () => {
    expect(resolveCategory({ category: "Salary" }, cats, "expense")).toBeNull(); expect(resolveCategory({ category: "Salary" }, cats, "income")).toBe("sal");
    expect(resolveCategory({ category: "Groceries" }, cats, "income")).toBeNull();
    expect(resolveCategory({ categoryId: "sal", category: "Salary" }, cats, "expense")).toBeNull();   // a wrong-kind link does not count
    expect(resolveCategory({ categoryId: "sal", category: "Groceries" }, cats, "expense")).toBe("g"); // but its text can still match
  });
  it("reorders among siblings", () => {
    const up = swapOrder(cats, "m", -1); expect(up.map(c => [c.name, c.order]).sort()).toEqual([["Eggs", 1], ["Meat", 0]]); expect(swapOrder(cats, "e", -1)).toEqual([]); expect(swapOrder(cats, "o", 1)).toEqual([]);
  });
  it("only allows sensible nesting", () => {
    expect(canNest(cats, "g", "e")).toBe(false); expect(canNest(cats, "g", "g")).toBe(false); expect(canNest(cats, "r", "g")).toBe(true);
    expect(canNest(cats, "r", "sal")).toBe(false);          // an expense cannot go under income
    expect(canNest(cats, "e", null)).toBe(true);
  });
  it("detects duplicate names among siblings only", () => { expect(nameTaken(cats, "g", "eggs", "expense")).toBe(true); expect(nameTaken(cats, "r", "Eggs", "expense")).toBe(false); });
  it("adds a template without duplicating what exists", () => {
    let n = 0; const id = () => "n" + n++, groc = CATEGORY_TEMPLATES[0], add = templateAdditions(cats, groc, id, "t");
    expect(add.map(c => c.name)).toEqual(["Milk"]);                                      // only the missing subcategory is added
    const fresh = templateAdditions([], groc, id, "t"); expect(fresh.map(c => c.name)).toEqual(["Groceries", "Eggs", "Meat", "Milk", "Other groceries"]);
    expect(fresh.filter(c => c.parentId === fresh[0].id)).toHaveLength(4);
    expect(templateAdditions([cat("g", "Groceries")], groc, id, "t").map(c => c.name)).toEqual(["Eggs", "Meat", "Milk", "Other groceries"]);
  });
});
describe("actual spending", () => {
  const txs = [tx({ id: "1", categoryId: "e", amount: 50_00 }), tx({ id: "2", category: "Groceries", amount: 100_00 }), tx({ id: "3", category: "Groceries › Meat", amount: 70_00 }),
    tx({ id: "4", amount: 30_00 }), tx({ id: "5", type: "transfer", counterAccountId: "x", amount: 999_00 }), tx({ id: "6", date: "2026-09-30", categoryId: "e", amount: 5_00 }),
    tx({ id: "7", type: "debt-payment", counterAccountId: "x", amount: 800_00 }), tx({ id: "8", type: "income", category: "Salary", amount: 10_000_00 })];
  const { direct, none } = actuals(txs, cats, "2026-10-01", "2026-10-31"), roll = rollup(cats, direct);
  it("counts only expenses and income in the period", () => { expect(none).toEqual({ expense: 30_00, income: 0 }); expect(roll.get("sal")).toBe(10_000_00); });
  it("a parent includes its children, and nothing is counted twice", () => {
    expect(roll.get("e")).toBe(50_00); expect(roll.get("m")).toBe(70_00); expect(roll.get("g")).toBe(50_00 + 100_00 + 70_00);
    const topTotal = kids(cats, null, "expense").reduce((s, c) => s + (roll.get(c.id) ?? 0), 0) + none.expense;
    expect(topTotal).toBe(50_00 + 100_00 + 70_00 + 30_00);                               // equals the sum of all expense transactions
  });
  it("sorts transaction types into sides", () => { expect(sideOf(tx({ id: "a", type: "fee" }))).toBe("expense"); expect(sideOf(tx({ id: "b", type: "interest" }))).toBe("income"); expect(sideOf(tx({ id: "c", type: "contribution" }))).toBeNull(); });
  it("does not count an expense under an income category", () => {
    const r = actuals([tx({ id: "bad", categoryId: "sal", category: "Salary", amount: 20_00 })], cats, "2026-10-01", "2026-10-31");
    expect(r.direct.has("sal")).toBe(false); expect(r.none.expense).toBe(20_00); expect(r.direct.get("g") ?? 0).toBe(0);
  });
});
describe("planned amounts", () => {
  const plan = (o: Partial<Planned>): Planned => ({ id: "p", kind: "expense", name: "x", amount: 0, frequency: "monthly", ...o });
  const budgets: Budget[] = [{ id: "g", categoryId: "g", period: "weekly", amount: 500_00 }, { id: "e", categoryId: "e", period: "monthly", amount: 200_00 }];
  it("a category's own budget wins over its subcategories, converted to the period shown", () => {
    expect(plannedFor("g", cats, budgets, [], "weekly")).toBe(500_00); expect(plannedFor("g", cats, budgets, [], "monthly")).toBe(2166_67); expect(plannedFor("e", cats, budgets, [], "weekly")).toBe(46_15);
  });
  it("without a budget it adds up recurring plans and subcategories", () => {
    const plans = [plan({ categoryId: "r", amount: 5000_00 }), plan({ id: "q", categoryId: "m", amount: 100_00, frequency: "weekly" })];
    expect(plannedFor("r", cats, [], plans, "monthly")).toBe(5000_00); expect(plannedFor("g", cats, [], plans, "monthly")).toBe(433_33);
    expect(plannedFor("o", cats, [], plans, "monthly")).toBeNull(); expect(plannedFor("sal", cats, [], plans, "monthly")).toBeNull();
  });
  it("counts a once-off plan in full only in the period containing its date", () => {
    const plans = [plan({ categoryId: "r", amount: 12000_00, frequency: "once-off", startDate: "2026-10-15" })];
    expect(plannedFor("r", cats, [], plans, "monthly", { start: "2026-09-01", end: "2026-09-30" })).toBeNull();
    expect(plannedFor("r", cats, [], plans, "monthly", { start: "2026-10-01", end: "2026-10-31" })).toBe(12000_00);
    expect(plannedFor("r", cats, [], plans, "monthly", { start: "2026-11-01", end: "2026-11-30" })).toBeNull();
    expect(plannedFor("r", cats, [], plans, "weekly", { start: "2026-10-12", end: "2026-10-18" })).toBe(12000_00);
    expect(plannedFor("r", cats, [], plans, "weekly", { start: "2026-10-19", end: "2026-10-25" })).toBeNull();
    expect(plannedFor("r", cats, [], [{ ...plans[0], startDate: undefined }], "monthly", { start: "2026-10-01", end: "2026-10-31" })).toBeNull();
  });
});
describe("recurring plans stay separate from spending", () => {
  const p: Planned = { id: "p", kind: "expense", name: "Rent", amount: 5000_00, frequency: "monthly", startDate: "2026-01-31", accountId: "bank", categoryId: "r" };
  it("a plan is not spending until a transaction is recorded", () => { expect(actuals([], cats, "2026-10-01", "2026-10-31").direct.size).toBe(0); });
  it("monthly dates keep the original day without drifting", () => { expect(occurrence(p, 1)).toBe("2026-02-28"); expect(occurrence(p, 2)).toBe("2026-03-31"); expect(occurrence({ ...p, frequency: "weekly" }, 2)).toBe("2026-02-14"); expect(occurrence({ ...p, frequency: "annual" }, 1)).toBe("2027-01-31"); expect(occurrence({ ...p, frequency: "once-off" }, 0)).toBe("2026-01-31"); expect(occurrence({ ...p, frequency: "once-off" }, 1)).toBeNull(); });
  it("lists what is due, oldest first, and moves on when recorded or skipped", () => {
    expect(dueNow(p, "2026-03-15")).toEqual(["2026-01-31", "2026-02-28"]); expect(dueNow({ ...p, done: 1 }, "2026-03-15")).toEqual(["2026-02-28"]); expect(dueNow({ ...p, done: 2 }, "2026-03-15")).toEqual([]);
  });
  it("lists every due occurrence, even after a long gap", () => {
    const w = dueNow({ ...p, frequency: "weekly", startDate: "2025-01-01" }, "2026-01-01");
    expect(w.length).toBe(53); expect(w[0]).toBe("2025-01-01"); expect(w[w.length - 1]).toBe("2025-12-31");
  });
  it("needs a start date and an account to remind you", () => { expect(dueNow({ ...p, startDate: undefined }, "2026-12-01")).toEqual([]); expect(dueNow({ ...p, accountId: undefined }, "2026-12-01")).toEqual([]); });
});
