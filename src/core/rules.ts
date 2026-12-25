import type { Cents } from "./money";
import type { ISODate } from "./dates";
import { addDays, dayNumber, isValidDate } from "./dates";

export type AccountKind = "ra" | "pension" | "tfsa" | "savings" | "tax";
export const ACCOUNT_KINDS: AccountKind[] = ["tax", "tfsa", "ra", "pension", "savings"];
export const ACCOUNT_LABEL: Record<AccountKind, string> = { tax: "Income tax", tfsa: "Tax-free savings (TFSA)", ra: "Retirement annuity (RA)", pension: "Pension & provident funds", savings: "Savings & investments" };
/** min = the threshold the bracket starts above. Tax in a bracket = base + rate x (income - min). */
export interface Bracket { min: Cents; base: Cents; rate: number }
/** verified = checked against an official source. unverified = could not be confirmed (needs you). user = a value you entered or confirmed. */
export type RuleStatus = "verified" | "unverified" | "user";
export interface Rule {
  id: string; accounts: AccountKind[]; title: string; kind: "money" | "percent" | "text" | "table";
  money?: Cents; percent?: number; text?: string; table?: Bracket[];
  appliesTo?: string; effective: ISODate | ""; source: string; sourceUrl: string; checked: ISODate | ""; method: string; status: RuleStatus; note?: string;
}

// ---------- the rules, as checked on the date below. Each one can be overridden in the app. ----------
export const RULES_CHECKED: ISODate = "2026-10-28";
const GUIDE = { source: "SARS Tax Pocket Guide 2026/27 (published with Budget 2026)", sourceUrl: "https://archive.treasury.gov.za/documents/national%20budget/2026/sars/Budget%202026%20Tax%20guide.pdf" };
const FAQ = { source: "SARS: Budget 2026 Frequently Asked Questions (page updated 12 Aug 2026)", sourceUrl: "https://www.sars.gov.za/about/sars-tax-and-customs-system/budget/budget-2026-frequently-asked-questions/" };
const TFSA = { source: "SARS: Tax Free Investments (page updated 20 Mar 2026)", sourceUrl: "https://www.sars.gov.za/types-of-tax/personal-income-tax/tax-free-investments/" };
const RET = { source: "SARS: Tax and Retirement", sourceUrl: "https://www.sars.gov.za/individuals/tax-and-retirement/" };
const POT = { source: "SARS: Explanatory Memorandum on the Revenue Laws Amendment Bill, 2024 (two-pot system)", sourceUrl: "https://www.sars.gov.za/legal-lprep-em-2024-04-explanatory-memorandum-on-revenue-laws-amendment-bill-2024-savings-pension-24-december-2024" };
const NONE = { source: "Not confirmed in the official sources checked", sourceUrl: "" };
const YEAR = "Tax year 1 March 2026 to 28 February 2027", FROM_2026 = "2026-03-01";
const r = (o: Omit<Rule, "checked" | "status" | "effective"> & { status?: RuleStatus; effective?: ISODate | "" }): Rule => ({ status: "verified", checked: RULES_CHECKED, effective: FROM_2026, ...o });
const R = (rand: number): Cents => rand * 100;
const row = (min: number, base: number, rate: number): Bracket => ({ min: R(min), base: R(base), rate });

export const BUILTIN_RULES: Rule[] = [
  // ----- income tax -----
  r({ id: "tax.brackets", accounts: ["tax"], title: "Income tax brackets (individuals)", kind: "table", appliesTo: YEAR, ...GUIDE,
    table: [row(0, 0, 0.18), row(245_100, 44_118, 0.26), row(383_100, 79_998, 0.31), row(530_200, 125_599, 0.36), row(695_800, 185_215, 0.39), row(887_000, 259_783, 0.41), row(1_878_600, 666_339, 0.45)],
    method: "Find the highest bracket your taxable income is above. Tax = that bracket's base amount + its rate x (taxable income minus the bracket's threshold). Then subtract your rebates. Medical tax credits and other credits are not included." }),
  r({ id: "tax.rebate_primary", accounts: ["tax"], title: "Primary rebate (everyone)", kind: "money", money: R(17_820), appliesTo: YEAR, ...GUIDE, method: "Subtracted from the tax worked out from the brackets." }),
  r({ id: "tax.rebate_secondary", accounts: ["tax"], title: "Secondary rebate (age 65 and over)", kind: "money", money: R(9_765), appliesTo: YEAR, ...GUIDE, method: "Added to the primary rebate if you are 65 or older." }),
  r({ id: "tax.rebate_tertiary", accounts: ["tax"], title: "Tertiary rebate (age 75 and over)", kind: "money", money: R(3_249), appliesTo: YEAR, ...GUIDE, method: "Added to the primary and secondary rebates if you are 75 or older." }),
  r({ id: "tax.threshold_u65", accounts: ["tax"], title: "Tax threshold (under 65)", kind: "money", money: R(99_000), appliesTo: YEAR, ...GUIDE, method: "Below this taxable income no income tax is payable (before other credits). Shown for information." }),
  r({ id: "tax.threshold_65", accounts: ["tax"], title: "Tax threshold (65 to 74)", kind: "money", money: R(153_250), appliesTo: YEAR, ...GUIDE, method: "Shown for information." }),
  r({ id: "tax.threshold_75", accounts: ["tax"], title: "Tax threshold (75 and over)", kind: "money", money: R(171_300), appliesTo: YEAR, ...GUIDE, method: "Shown for information." }),
  r({ id: "tax.age_basis", accounts: ["tax", "savings"], title: "Which date your age is measured on", kind: "text", status: "unverified", effective: "", ...NONE,
    text: "Age for the rebates and the interest exemption is normally measured on the last day of the tax year (28 February). This app uses that.", method: "Used to choose rebates and the interest exemption. Confirm with SARS if your birthday is in February.", note: "The sources checked list the age groups but do not say which date applies." }),
  // ----- savings and investments -----
  r({ id: "savings.interest_u65", accounts: ["savings"], title: "Interest exemption (under 65)", kind: "money", money: R(23_800), appliesTo: "Per tax year, South African-source interest", ...GUIDE, method: "Interest up to this amount per tax year is exempt from income tax. Interest inside a TFSA does not use it up." }),
  r({ id: "savings.interest_65", accounts: ["savings"], title: "Interest exemption (65 and over)", kind: "money", money: R(34_500), appliesTo: "Per tax year, South African-source interest", ...GUIDE, method: "The same exemption for people aged 65 and over." }),
  r({ id: "savings.interest_excess", accounts: ["savings"], title: "Interest above the exemption", kind: "text", ...GUIDE,
    text: "Only interest up to the exemption is exempt. Interest above it is not exempt, so it forms part of your taxable income and is taxed at your income tax rates.", method: "Interest above the exemption is added to taxable income before the brackets are applied.", note: "Worked out from the SARS wording that the exemption applies 'up to' the limit." }),
  r({ id: "savings.dividends_tax", accounts: ["savings"], title: "Dividends tax", kind: "percent", percent: 0.2, ...GUIDE, method: "Dividends from South African companies are exempt from income tax, but 20% dividends tax is withheld by the payer. Dividends from REITs are taxed as income instead." }),
  r({ id: "savings.cgt_exclusion", accounts: ["savings"], title: "Capital gains: yearly exclusion", kind: "money", money: R(50_000), ...GUIDE, method: "The first R50 000 of capital gain (or loss) each tax year for an individual is excluded." }),
  r({ id: "savings.cgt_inclusion", accounts: ["savings"], title: "Capital gains: inclusion rate (individuals)", kind: "percent", percent: 0.4, ...GUIDE,
    method: "Only this share of a net capital gain (after the yearly exclusion) is added to your taxable income and taxed at your rates.", note: "The 40% rate for individuals is shown in the Budget 2026 Tax Guide's CGT table (seen in an extract) and fits the guide's 18% maximum effective rate (40% of 45%)." }),
  r({ id: "savings.cgt_max_rate", accounts: ["savings"], title: "Capital gains: maximum effective rate (individuals)", kind: "percent", percent: 0.18, ...GUIDE, method: "The most you can pay on a capital gain, because only part of the gain is included in taxable income." }),
  r({ id: "savings.cgt_residence", accounts: ["savings"], title: "Capital gains: primary residence exclusion", kind: "money", money: R(3_000_000), ...GUIDE, method: "The first R3 million of gain or loss on your primary residence is excluded." }),
  r({ id: "savings.fees", accounts: ["savings"], title: "Fees on savings and investment accounts", kind: "text", status: "unverified", effective: "", ...NONE,
    text: "Fees depend on your bank or provider and the product.", method: "Enter your own fees from your provider's fee schedule or factsheet. The projections phase asks you for them.", note: "Not a South African tax rule, so there is nothing official to verify." }),
  // ----- TFSA -----
  r({ id: "tfsa.annual_limit", accounts: ["tfsa"], title: "TFSA yearly contribution limit", kind: "money", money: R(46_000), appliesTo: "Per tax year, across all your TFSAs", ...TFSA, method: "Add up everything you paid into all your TFSAs in the tax year. Unused room is lost at year end." }),
  r({ id: "tfsa.lifetime_limit", accounts: ["tfsa"], title: "TFSA lifetime contribution limit", kind: "money", money: R(500_000), effective: "2015-03-01", appliesTo: "Per person, across all your TFSAs", ...TFSA, method: "Add up everything you have ever paid into TFSAs. Returns that stay in the account are not contributions." }),
  r({ id: "tfsa.penalty", accounts: ["tfsa"], title: "TFSA penalty on excess contributions", kind: "percent", percent: 0.4, effective: "2015-03-01", ...TFSA, method: "40% of the amount above the yearly or lifetime limit is added to your tax. Example from SARS: R50 000 paid in when the limit is R46 000 gives a R1 600 penalty." }),
  r({ id: "tfsa.treatment", accounts: ["tfsa"], title: "How a TFSA is taxed", kind: "text", effective: "2015-03-01", ...TFSA,
    text: "Interest, dividends and capital gains inside a TFSA are free of income tax, dividends tax and capital gains tax. Money you take out and later put back counts as a new contribution. Moving money between TFSAs does not count as a new contribution.", method: "Only money you pay in counts towards the limits. Returns added inside the account do not." }),
  r({ id: "tfsa.fees", accounts: ["tfsa"], title: "Fees on TFSAs", kind: "text", status: "unverified", effective: "", ...NONE, text: "Fees depend on your provider and the underlying investment.", method: "Enter your own fees from your provider's fee schedule.", note: "Not a South African tax rule, so there is nothing official to verify." }),
  // ----- retirement funds (RA, pension, provident) -----
  r({ id: "ret.deduction_pct", accounts: ["ra", "pension"], title: "Retirement contribution deduction: rate", kind: "percent", percent: 0.275, appliesTo: "Pension, provident and retirement annuity contributions combined", ...GUIDE, method: "You can deduct contributions up to 27.5% of the greater of your remuneration or taxable income, but never more than the cap below." }),
  r({ id: "ret.deduction_cap", accounts: ["ra", "pension"], title: "Retirement contribution deduction: yearly cap", kind: "money", money: R(430_000), appliesTo: YEAR, ...GUIDE, method: "The deduction is the lower of this cap and 27.5% of taxable income. The cap rose from R350 000 on 1 March 2026." }),
  r({ id: "ret.carry_forward", accounts: ["ra", "pension"], title: "Contributions above the deduction limit", kind: "text", ...GUIDE, text: "Contributions above the limit are carried forward to the next tax year and treated as contributed then. They are not lost.", method: "Not included in the estimates in this app." }),
  r({ id: "ret.employer", accounts: ["pension"], title: "Employer contributions", kind: "text", ...GUIDE, text: "Contributions your employer makes that are taxed as a fringe benefit are treated as your own contributions for the deduction.", method: "Record them as contributions if you want them to count in the checks." }),
  r({ id: "ret.lump_third", accounts: ["ra", "pension"], title: "Lump sum at retirement", kind: "text", effective: "", ...RET,
    text: "When you retire from a pension fund, pension preservation fund or retirement annuity fund you may take up to one-third of your retirement interest as a lump sum. The rest is paid as an annuity (regular income).", method: "Applies at retirement, not before." }),
  r({ id: "ret.lump_share", accounts: ["ra", "pension"], title: "Largest share you may take as a lump sum at retirement", kind: "percent", percent: 1 / 3, effective: "", ...RET, method: "One-third of your retirement interest. The rest must be taken as an annuity." }),
  r({ id: "ret.lump_table", accounts: ["ra", "pension"], title: "Tax on a lump sum at retirement (or death, severance)", kind: "table", appliesTo: YEAR, ...GUIDE,
    table: [row(0, 0, 0), row(550_000, 0, 0.18), row(770_000, 39_600, 0.27), row(1_155_000, 143_550, 0.36)],
    method: "Same method as the income tax brackets, but on the lump sum. All earlier retirement lump sums since 1 October 2007 are added together first, and tax already worked out on them is subtracted." }),
  r({ id: "ret.withdrawal_table", accounts: ["ra", "pension"], title: "Tax on a lump sum withdrawal before retirement", kind: "table", appliesTo: YEAR, ...GUIDE,
    table: [row(0, 0, 0), row(27_500, 0, 0.18), row(726_000, 125_730, 0.27), row(1_089_000, 223_740, 0.36)],
    method: "Same method as the income tax brackets, on the withdrawal. Earlier withdrawals since 1 March 2009 are added together first." }),
  r({ id: "ret.de_minimis", accounts: ["ra", "pension"], title: "Small retirement balance: take it all in cash", kind: "money", money: R(360_000), ...FAQ, method: "If your total retirement interest is below this amount you do not have to buy an annuity. SARS says it rose from R247 500." }),
  r({ id: "ret.commute", accounts: ["ra", "pension"], title: "Small living annuity: cash it in", kind: "money", money: R(150_000), ...FAQ, method: "A pensioner may cash in a living annuity worth less than this. SARS says it rose from R125 000." }),
  r({ id: "ret.pot_split", accounts: ["ra", "pension"], title: "Two-pot system: how contributions are split", kind: "text", effective: "2024-09-01", ...POT,
    text: "From 1 September 2024, one-third of your retirement contributions go to a savings component and two-thirds to a retirement component. Retirement savings built up before then sit in a vested component.", method: "The retirement component must be kept until you retire." }),
  r({ id: "ret.pot_min", accounts: ["ra", "pension"], title: "Two-pot: smallest savings withdrawal", kind: "money", money: R(2_000), effective: "2024-09-01", ...POT, method: "A savings withdrawal must be at least this amount." }),
  r({ id: "ret.pot_tax", accounts: ["ra", "pension"], title: "Two-pot: tax on a savings withdrawal", kind: "text", effective: "2024-09-01", ...FAQ,
    text: "A savings withdrawal is taxed at your marginal income tax rate, not with the retirement lump sum tables. If too little tax is held back, the shortfall shows up on your yearly tax assessment.", method: "Use the income tax estimate on this page to see your marginal rate." }),
  r({ id: "ret.pot_once", accounts: ["ra", "pension"], title: "Two-pot: how often you can withdraw", kind: "text", status: "unverified", effective: "", ...NONE,
    text: "Fund providers say you may make one savings withdrawal per tax year.", method: "Check with your fund before relying on this.", note: "Stated by fund providers. I could not confirm it on a SARS page." }),
  r({ id: "ret.age", accounts: ["ra", "pension"], title: "Earliest retirement age", kind: "text", status: "unverified", effective: "", ...NONE,
    text: "Retirement from a retirement fund is generally possible from age 55, unless you retire early because of ill health.", method: "The SARS Tax Guide mentions age 55 for retirement lump sums, but your fund's rules decide.", note: "Confirm with your fund." }),
  r({ id: "ret.provident", accounts: ["pension"], title: "Provident funds at retirement", kind: "text", status: "unverified", effective: "", ...NONE,
    text: "Provident funds used to allow the whole balance as cash. Rules changed from 1 March 2021 for contributions made after that date.", method: "Ask your fund how much you can take as cash.", note: "The SARS page checked describes the older position. Confirm with your fund." }),
  r({ id: "ret.dividends", accounts: ["ra", "pension"], title: "Dividends received by a retirement fund", kind: "text", ...GUIDE, text: "Dividends are exempt from dividends tax when the beneficial owner is a retirement fund.", method: "Applies to dividends earned inside the fund." }),
  r({ id: "ret.growth", accounts: ["ra", "pension"], title: "Interest and capital gains inside a retirement fund", kind: "text", status: "unverified", effective: "", ...NONE,
    text: "Investment growth inside a retirement fund is generally not taxed while it stays in the fund. Tax applies when benefits are paid out.", method: "Not used in any calculation here.", note: "Widely stated, but I could not confirm it on a SARS page for interest and capital gains." }),
  r({ id: "ret.fees", accounts: ["ra", "pension"], title: "Fees on retirement funds", kind: "text", status: "unverified", effective: "", ...NONE, text: "Fees depend on your fund and provider (admin, advice and investment fees).", method: "Enter your own fees from your fund's fee disclosure.", note: "Not a South African tax rule, so there is nothing official to verify." }),
];

export const isBuiltin = (id: string) => BUILTIN_RULES.some(x => x.id === id);
/** The rules in force: your edits replace the built-in ones, and any rules you added are included. */
export function effectiveRules(overrides: Rule[]): Rule[] {
  const by = new Map(overrides.map(o => [o.id, o]));
  return [...BUILTIN_RULES.map(b => by.get(b.id) ?? b), ...overrides.filter(o => !isBuiltin(o.id))];
}
export const getRule = (rules: Rule[], id: string) => rules.find(x => x.id === id);
/** A value the app may use: present, and not an unconfirmed (unverified) rule. Otherwise null, and the screen asks you to enter or confirm it. */
const usable = (x?: Rule) => (x && x.status !== "unverified" ? x : undefined);
export const moneyOf = (rules: Rule[], id: string): Cents | null => { const x = usable(getRule(rules, id)); return x?.kind === "money" && x.money !== undefined ? x.money : null; };
export const percentOf = (rules: Rule[], id: string): number | null => { const x = usable(getRule(rules, id)); return x?.kind === "percent" && x.percent !== undefined ? x.percent : null; };
export const tableOf = (rules: Rule[], id: string): Bracket[] | null => { const x = usable(getRule(rules, id)); return x?.kind === "table" && x.table?.length ? x.table : null; };
export const STALE_DAYS = 90;
export const daysSince = (d: ISODate | "", today: ISODate) => (d && isValidDate(d) ? dayNumber(today) - dayNumber(d) : Infinity);
export const isStale = (x: Rule, today: ISODate) => daysSince(x.checked, today) > STALE_DAYS;

// ---------- editing, saving and sharing ----------
const URL_OK = /^https?:\/\/\S+$/i;
/** Returns a problem with the rule, or null if it is fine. Only http(s) links are allowed. */
export function validateRule(x: unknown): string | null {
  if (!x || typeof x !== "object") return "Not a rule.";
  const v = x as Record<string, unknown>, str = (k: string, max: number) => typeof v[k] === "string" && (v[k] as string).length <= max;
  if (!str("id", 80) || !(v.id as string)) return "A rule needs an id.";
  if (!Array.isArray(v.accounts) || !v.accounts.length || !v.accounts.every(a => ACCOUNT_KINDS.includes(a as AccountKind))) return `${v.id}: choose at least one valid account type.`;
  if (!str("title", 200) || !(v.title as string).trim()) return `${v.id}: a rule needs a title.`;
  if (!["money", "percent", "text", "table"].includes(v.kind as string)) return `${v.id}: unknown kind.`;
  if (v.kind === "money" && !(Number.isSafeInteger(v.money) && (v.money as number) >= 0)) return `${v.id}: enter an amount of 0 or more.`;
  if (v.kind === "percent" && !(typeof v.percent === "number" && v.percent >= 0 && v.percent <= 1)) return `${v.id}: a percentage must be between 0 and 100.`;
  if (v.kind === "text" && !(str("text", 3000) && (v.text as string).trim())) return `${v.id}: enter the text.`;
  if (v.kind === "table") {
    const t = v.table; if (!Array.isArray(t) || !t.length || t.length > 30) return `${v.id}: a table needs 1 to 30 rows.`;
    let last = -1; for (const b of t as Bracket[]) { if (!b || !Number.isSafeInteger(b.min) || !Number.isSafeInteger(b.base) || b.min < 0 || b.base < 0 || typeof b.rate !== "number" || b.rate < 0 || b.rate > 1) return `${v.id}: each row needs a threshold, a base amount and a rate from 0 to 100%.`; if (b.min <= last) return `${v.id}: rows must go up in order of threshold.`; last = b.min; }
  }
  for (const k of ["effective", "checked"]) if (v[k] !== "" && !(typeof v[k] === "string" && isValidDate(v[k] as string))) return `${v.id}: ${k} must be a date (YYYY-MM-DD) or empty.`;
  if (!str("source", 300) || !str("method", 3000) || !(v.note === undefined || str("note", 3000)) || !(v.appliesTo === undefined || str("appliesTo", 300))) return `${v.id}: a text field is missing or too long.`;
  if (typeof v.sourceUrl !== "string" || (v.sourceUrl !== "" && !URL_OK.test(v.sourceUrl))) return `${v.id}: the source link must start with http:// or https://.`;
  if (!["verified", "unverified", "user"].includes(v.status as string)) return `${v.id}: unknown status.`;
  return null;
}
export const RULES_FORMAT = "my-money-rules";
export const exportRules = (rules: Rule[], today: ISODate) => JSON.stringify({ format: RULES_FORMAT, version: 1, exported: today, rules }, null, 2);
/** Reads a rules file. Every rule must be valid or nothing is imported. */
export function parseRules(text: string): { rules: Rule[]; error: string | null } {
  let data: unknown; try { data = JSON.parse(text); } catch { return { rules: [], error: "That file is not valid JSON." }; }
  const d = data as { format?: string; rules?: unknown[] };
  if (!d || d.format !== RULES_FORMAT || !Array.isArray(d.rules)) return { rules: [], error: "That is not a My Money rules file." };
  if (d.rules.length > 300) return { rules: [], error: "Too many rules in the file." };
  for (const x of d.rules) { const e = validateRule(x); if (e) return { rules: [], error: e }; }
  const seen = new Set<string>(); for (const x of d.rules as Rule[]) { if (seen.has(x.id)) return { rules: [], error: `${x.id}: appears twice.` }; seen.add(x.id); }
  return { rules: d.rules as Rule[], error: null };
}
/** Rules from a file or edit that differ from the built-in ones (identical ones need not be stored). */
export const differsFromBuiltin = (x: Rule) => { const b = BUILTIN_RULES.find(y => y.id === x.id); return !b || JSON.stringify(b) !== JSON.stringify(x); };
export const addDaysISO = addDays;
