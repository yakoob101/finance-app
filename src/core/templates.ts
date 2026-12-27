import type { Kind } from "./model";
export interface Tpl { type: string; label: string; kind: Kind; isAccount: boolean; tip: string }
const a = (type: string, label: string, isAccount: boolean, tip: string): Tpl => ({ type, label, kind: "asset", isAccount, tip });
const l = (type: string, label: string, tip: string): Tpl => ({ type, label, kind: "liability", isAccount: false, tip });
export const TEMPLATES: Tpl[] = [
  a("cheque", "Cheque / current account", true, "Your everyday bank account."),
  a("savings", "Savings account", true, "An ordinary savings account. Interest above the yearly exemption is taxable."),
  a("tfsa", "Tax-free savings account (TFSA)", true, "Growth is tax-free. Yearly and lifetime contribution limits apply."),
  a("ra", "Retirement annuity (RA)", true, "A retirement fund you pay into yourself."),
  a("pension", "Pension / provident fund", true, "A retirement fund, usually through your employer."),
  a("unit-trust", "Unit trust / ETF (non-TFSA)", true, "An investment account outside a tax-free or retirement wrapper."),
  a("cash", "Cash on hand", false, "Physical cash."),
  a("shares", "Shares", false, "Directly held shares."),
  a("property", "Property", false, "Value is your estimate of its market value."),
  a("vehicle", "Vehicle", false, "Loses value over time. Use the depreciation calculator under Update value / history to estimate it."),
  a("valuables", "Jewellery / valuables", false, "Items you could sell."),
  l("credit-card", "Credit card", "Amount currently owed."),
  l("store-account", "Store account", "Amount currently owed."),
  l("personal-loan", "Personal loan", "Outstanding balance."),
  l("vehicle-finance", "Vehicle finance", "Outstanding balance."),
  l("home-loan", "Home loan (bond)", "Outstanding balance."),
  l("student-loan", "Student loan", "Outstanding balance."),
  l("overdraft", "Overdraft", "Amount currently overdrawn."),
];
export interface CatTemplate { name: string; kind: "expense" | "income"; children: string[] }
export const CATEGORY_TEMPLATES: CatTemplate[] = [
  { name: "Groceries", kind: "expense", children: ["Eggs", "Meat", "Milk", "Other groceries"] },
  { name: "Housing", kind: "expense", children: ["Rent or bond", "Water & electricity", "Internet", "Maintenance"] },
  { name: "Transport", kind: "expense", children: ["Fuel", "Taxi, bus or train", "Car insurance", "Licence & repairs"] },
  { name: "Health", kind: "expense", children: ["Medical aid", "Medicine", "Doctor visits"] },
  { name: "Education", kind: "expense", children: ["School fees", "Books & stationery"] },
  { name: "Entertainment", kind: "expense", children: ["Streaming", "Outings"] },
  { name: "Phone & data", kind: "expense", children: [] }, { name: "Eating out", kind: "expense", children: [] }, { name: "Clothing", kind: "expense", children: [] }, { name: "Giving", kind: "expense", children: [] },
  { name: "Salary", kind: "income", children: [] }, { name: "Side income", kind: "income", children: ["Freelance", "Sales"] },
  { name: "Gifts & allowances", kind: "income", children: [] }, { name: "Interest & investments", kind: "income", children: [] },
];
export interface PlanTemplate { name: string; kind: "expense" | "income"; frequency: "once-off" | "weekly" | "monthly" | "annual"; category: string }
/** Starting points for the plan form. You still enter the amount, date and account. */
export const PLAN_TEMPLATES: PlanTemplate[] = [
  { name: "Rent or bond", kind: "expense", frequency: "monthly", category: "Rent or bond" }, { name: "Groceries", kind: "expense", frequency: "weekly", category: "Groceries" },
  { name: "Phone & data", kind: "expense", frequency: "monthly", category: "Phone & data" }, { name: "Fuel", kind: "expense", frequency: "weekly", category: "Fuel" },
  { name: "Streaming", kind: "expense", frequency: "monthly", category: "Streaming" }, { name: "School fees", kind: "expense", frequency: "monthly", category: "School fees" },
  { name: "Salary", kind: "income", frequency: "monthly", category: "Salary" }, { name: "Allowance", kind: "income", frequency: "monthly", category: "Gifts & allowances" },
];
export const typeLabel = (type: string) => TEMPLATES.find(t => t.type === type)?.label ?? "Custom";
