import type { Cents } from "./money";
export type Kind = "asset" | "liability";
export type Freq = "once-off" | "weekly" | "monthly" | "annual";
export interface Item { id: string; kind: Kind; type: string; name: string; isAccount: boolean; liquid?: boolean; soldAt?: string; createdAt: string }
const LIQUID_ASSET_TYPES = new Set(["cash", "cheque", "savings", "tfsa"]);
const LIQUID_LIABILITY_TYPES = new Set(["credit-card", "store-account", "overdraft"]);
/** Legacy records infer liquidity from known types; an explicit value always takes precedence. */
export function isLiquidItem(item: Pick<Item, "kind" | "type" | "liquid" | "soldAt">): boolean {
  if (item.soldAt) return false;
  if (item.liquid !== undefined) return item.liquid;
  return item.kind === "asset" ? LIQUID_ASSET_TYPES.has(item.type) : LIQUID_LIABILITY_TYPES.has(item.type);
}
/** A dated value. Liabilities store the amount owed as a positive number. */
export interface Valuation { id: string; itemId: string; date: string; value: Cents; createdAt: string; update?: boolean }
export interface Settings { id: "settings"; name: string; age?: number; birthMonth?: number; birthYear?: number; incomeAmount: Cents; incomePeriod: Freq; totalBudget?: Cents; totalBudgetPeriod?: "weekly" | "monthly"; tutorialDone?: boolean; hideChecklist?: boolean }
export interface Photo { id: string; itemId: string; name: string; dataUrl: string; createdAt: string }
/** A planned income or expense. It is only a reminder and planned amount: nothing counts as earned or spent until you record it as a transaction. */
export interface Planned { id: string; kind: "income" | "expense"; name: string; amount: Cents; frequency: Freq; startDate?: string; accountId?: string; categoryId?: string; done?: number }
/** Personal details the tax checks need. Nothing here is guessed: blank means "not entered yet". */
export interface TaxDetails { id: "taxdetails"; resident: "" | "yes" | "no" | "unsure"; birthYear?: number; birthMonth?: number; annualIncome?: Cents; tfsaEarlier: Cents; tfsaThisYearOutside: Cents; interestOutside: Cents }
/** What you typed on the Projections tab, kept as text so nothing you type is changed behind your back. */
export interface ProjectionSettings {
  id: "projection"; years: string; start: string; contribution: string; freq: "weekly" | "monthly" | "annual"; timing: "start" | "end"; escalation: string; inflation: string;
  rates: { conservative: string; middle: string; optimistic: string }; accounts: string[]; fees: Record<string, { pct: string; fixed: string; contrib: string }>;
}
export interface Category { id: string; name: string; parentId: string | null; kind: "expense" | "income"; order: number; createdAt: string }
export interface Budget { id: string; categoryId: string; period: "weekly" | "monthly"; amount: Cents }

/** Latest value on or before `date` (carried forward). Same-day ties: most recently entered wins. */
export function valueOn(vals: Valuation[], itemId: string, date: string): Cents | null {
  let best: Valuation | null = null;
  for (const v of vals) {
    if (v.itemId !== itemId || v.date > date) continue;
    if (!best || v.date > best.date || (v.date === best.date && v.createdAt >= best.createdAt)) best = v;
  }
  return best ? best.value : null;
}
