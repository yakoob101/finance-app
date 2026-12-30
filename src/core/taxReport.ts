import type { Category, Item } from "./model";
import { isValidDate, taxYearRange } from "./dates";
import { pathOf, resolveCategory } from "./budget";
import { sideOfType, summarize, flow, type Tx } from "./transactions";
import { toCsv } from "./csv";
import { toPlain } from "./money";

export interface TaxCategoryTotal {
  kind: "income" | "expense";
  category: string;
  amount: number;
  transactions: number;
}

export function taxYearReport(txs: Tx[], cats: Category[], taxYear: number) {
  const range = taxYearRange(taxYear);
  const inTaxYear = txs.filter(t => isValidDate(t.date) && t.date >= range.start && t.date <= range.end);
  const transactions = inTaxYear.filter(t => sideOfType(t.type) !== null)
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));
  const assetSales = inTaxYear.filter(t => t.assetSale)
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));
  const exportTransactions = [...new Map([...transactions, ...assetSales].map(t => [t.id, t])).values()]
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));
  const totals = summarize(transactions), grouped = new Map<string, TaxCategoryTotal>();
  for (const t of transactions) {
    const kind = sideOfType(t.type)!;
    const id = resolveCategory(t, cats, kind), category = id ? pathOf(cats, id) : "Uncategorised";
    const key = `${kind}\u0000${category}`, row = grouped.get(key) ?? { kind, category, amount: 0, transactions: 0 };
    row.amount += t.amount;
    row.transactions++;
    grouped.set(key, row);
  }
  const categories = [...grouped.values()].sort((a, b) => a.kind.localeCompare(b.kind) || a.category.localeCompare(b.category));
  return { ...range, taxYear, income: totals.income, investmentIncome: totals.investmentIncome, expenses: totals.expenses, categories, transactions, assetSales, assetSaleProceeds: assetSales.reduce((sum, sale) => sum + sale.amount, 0), exportTransactions };
}

const safe = (s: string) => /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
const label = (taxYear: number) => `${taxYear - 1}/${String(taxYear).slice(-2)}`;

export function taxYearCsv(txs: Tx[], cats: Category[], items: Item[], taxYear: number): string {
  const report = taxYearReport(txs, cats, taxYear), accountName = (id?: string) => items.find(i => i.id === id)?.name ?? "";
  const rows = [
    ["My Money - South African tax-year report", label(taxYear)],
    ["Period", report.start, "to", report.end],
    ["Amounts are recorded totals, not a determination of tax treatment."],
    [],
    ["Summary", "Amount (R)"],
    ["Income", toPlain(report.income)],
    ["Investment income", toPlain(report.investmentIncome)],
    ["Expenses and fees", toPlain(report.expenses)],
    ["Asset sale proceeds (gross; reference only, not a capital-gains calculation)", toPlain(report.assetSaleProceeds)],
    [],
    ["Category totals", "Kind", "Transactions", "Amount (R)"],
    ...report.categories.map(x => [safe(x.category), x.kind, String(x.transactions), toPlain(x.amount)]),
    [],
    ["Transactions", "Date", "Type", "Description", "Category", "Account from", "Account to", "Amount (R)", "Asset sale proceeds (reference)", "Notes"],
    ...report.exportTransactions.map(t => {
      const f = flow(t), id = resolveCategory(t, cats, sideOfType(t.type) ?? undefined);
      return ["", t.date, t.type, safe(t.description), safe(id ? pathOf(cats, id) : "Uncategorised"), safe(accountName(f.from)), safe(accountName(f.to)), toPlain(t.amount), t.assetSale ? toPlain(t.amount) : "", safe(t.notes ?? "")];
    }),
  ];
  return "\uFEFF" + toCsv(rows);
}
