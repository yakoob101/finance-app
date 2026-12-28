import { useState } from "react";
import { formatRand, parseRand, toPlain } from "../core/money";
import { taxYear, taxYearRange } from "../core/dates";
import type { TaxDetails } from "../core/model";
import { getRule, moneyOf, type Rule } from "../core/rules";
import { ageAtYearEnd, incomeTax, interestReceived, paidInto, retirementLimit, tfsaCheck } from "../core/taxcheck";
import { saveTaxDetails, type Data } from "../data";
import { MONTHS, Tip, today } from "./common";
import { STATUS_LABEL, pct, ruleValue } from "./RuleList";

const EMPTY: TaxDetails = { id: "taxdetails", resident: "", tfsaEarlier: 0, tfsaThisYearOutside: 0, interestOutside: 0 };
const FACTOR = { "once-off": 1, weekly: 52, monthly: 12, annual: 1 } as const;
export const Refs = ({ ids, rules }: { ids: string[]; rules: Rule[] }) => <ul className="refs">{ids.map(id => { const r = getRule(rules, id); return r ? <li key={id}>{r.title}: <b>{r.kind === "table" ? "see the rules list" : ruleValue(r)}</b> <span className={`badge st-${r.status}`}>{STATUS_LABEL[r.status]}</span></li> : null; })}</ul>;
const Need = ({ what }: { what: string[] }) => <p className="callout">To work this out I need: {what.join(", ")}. Enter {what.length > 1 ? "them" : "it"} in Your details above.</p>;
const Unconfirmed = () => <p className="callout">A rule this check needs is not verified. Enter or confirm it in the rules list below.</p>;

export function TaxChecks({ pid, data, rules, reload }: { pid: string; data: Data; rules: Rule[]; reload?: () => void }) {
  const { items, txs, settings } = data, [tax, setTax] = useState<TaxDetails>(data.tax ?? EMPTY), t = today(), year = taxYear(t), range = taxYearRange(year);
  const [txt, setTxt] = useState({ income: tax.annualIncome !== undefined ? toPlain(tax.annualIncome) : "", earlier: tax.tfsaEarlier ? toPlain(tax.tfsaEarlier) : "", outside: tax.tfsaThisYearOutside ? toPlain(tax.tfsaThisYearOutside) : "", interest: tax.interestOutside ? toPlain(tax.interestOutside) : "" }), [err, setErr] = useState("");
  const save = (next: TaxDetails) => { setTax(next); saveTaxDetails(pid, next).then(() => reload?.()); };
  const money = (s: string): number | null | undefined => { if (!s.trim()) return null; try { const v = parseRand(s); return v >= 0 ? v : undefined; } catch { return undefined; } };
  const setMoney = (k: "income" | "earlier" | "outside" | "interest", s: string) => {
    setTxt({ ...txt, [k]: s }); const v = money(s); if (v === undefined) return setErr("Enter an amount like 150000. Leave it blank if none.");
    setErr(""); save(k === "income" ? { ...tax, annualIncome: v ?? undefined } : k === "earlier" ? { ...tax, tfsaEarlier: v ?? 0 } : k === "outside" ? { ...tax, tfsaThisYearOutside: v ?? 0 } : { ...tax, interestOutside: v ?? 0 });
  };
  const by = tax.birthYear ?? settings?.birthYear, bm = tax.birthMonth ?? settings?.birthMonth, age = by && bm ? ageAtYearEnd(year, by, bm) : null, income = tax.annualIncome;
  const resident = tax.resident === "yes", setupIncome = settings ? settings.incomeAmount * FACTOR[settings.incomePeriod] : null;
  const needIncome = income === undefined ? ["your yearly taxable income"] : [], needAge = age === null ? ["your birth year and month"] : [];
  const est = income !== undefined && age ? incomeTax(rules, income, age.years) : null;
  const jump = (id: string) => { const el = document.getElementById(id); el?.scrollIntoView?.({ block: "center" }); el?.focus(); };
  const missing = [...(age === null ? [{ label: "your birth year and month", id: by ? "tax-birth-month" : "tax-birth-year" }] : []), ...(income === undefined ? [{ label: "your yearly taxable income", id: "tax-income" }] : [])];

  const tf = tfsaCheck(rules, { earlier: tax.tfsaEarlier, thisYearOutside: tax.tfsaThisYearOutside, inApp: paidInto(["tfsa"], items, txs), inAppThisYear: paidInto(["tfsa"], items, txs, range) });
  const contrib = paidInto(["ra", "pension"], items, txs, range), limit = income !== undefined ? retirementLimit(rules, income) : null, deduct = limit === null ? null : Math.min(contrib, limit);
  const saving = deduct !== null && income !== undefined && age ? (() => { const a = incomeTax(rules, income, age.years), b = incomeTax(rules, income - deduct, age.years); return a && b ? a.tax - b.tax : null; })() : null;
  const interest = interestReceived(items, txs, range) + tax.interestOutside, exempt = age ? moneyOf(rules, age.years >= 65 ? "savings.interest_65" : "savings.interest_u65") : null, taxableInt = exempt === null ? null : Math.max(0, interest - exempt);
  const tfsaAccts = items.filter(i => i.type === "tfsa").map(i => i.name), retAccts = items.filter(i => i.type === "ra" || i.type === "pension").map(i => i.name);

  return <div>
    <h3>Your details</h3>
    <p className="hint">The checks below need a few personal details. Nothing is assumed. Anything left blank is asked for again where it is needed.</p>
    <div className="form">
      <label><Tip t="The rules here are for people who are South African tax residents.">Are you a South African tax resident?</Tip><select id="tax-resident" value={tax.resident} onChange={e => save({ ...tax, resident: e.target.value as TaxDetails["resident"] })}><option value="">Choose…</option><option value="yes">Yes</option><option value="unsure">I am not sure</option><option value="no">No</option></select></label>
      <label>Birth year<input id="tax-birth-year" inputMode="numeric" value={tax.birthYear ?? ""} placeholder={settings?.birthYear ? String(settings.birthYear) : "e.g. 1990"} onChange={e => { const n = Number(e.target.value); save({ ...tax, birthYear: e.target.value && Number.isInteger(n) && n > 1900 && n <= new Date().getFullYear() ? n : undefined }); }} /></label>
      <label>Birth month<select id="tax-birth-month" value={tax.birthMonth ?? ""} onChange={e => save({ ...tax, birthMonth: e.target.value ? Number(e.target.value) : undefined })}><option value="">{settings?.birthMonth ? `${MONTHS[settings.birthMonth - 1]} (from your setup)` : "Choose…"}</option>{MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}</select></label>
      <label><Tip t="Your income for the tax year after deductions, before this check's retirement deduction. Your payslip or tax certificate shows it.">Yearly taxable income (R)</Tip><input id="tax-income" inputMode="decimal" aria-label="Yearly taxable income" value={txt.income} onChange={e => setMoney("income", e.target.value)} />
        {setupIncome !== null && setupIncome > 0 && <button type="button" className="ghost" onClick={() => setMoney("income", toPlain(setupIncome))}>Use my setup income ({formatRand(setupIncome)} a year before tax)</button>}</label>
      <label>Paid into TFSAs before this app's records (R)<input inputMode="decimal" aria-label="TFSA contributions before this app" value={txt.earlier} onChange={e => setMoney("earlier", e.target.value)} /><small className="fh">Everything you ever paid into TFSAs that is not recorded here. Used for the lifetime limit.</small></label>
      <label>Paid into TFSAs this tax year, not recorded here (R)<input inputMode="decimal" aria-label="TFSA contributions this year outside the app" value={txt.outside} onChange={e => setMoney("outside", e.target.value)} /></label>
      <label>Interest received this tax year, not recorded here (R)<input inputMode="decimal" aria-label="Interest outside the app" value={txt.interest} onChange={e => setMoney("interest", e.target.value)} /></label>
      {err && <p className="err" role="alert">{err}</p>}</div>
    <p className="hint">Tax year {year - 1}/{year}: {range.start} to {range.end}.{age ? ` Your age on ${range.end} is ${age.years}${age.uncertain ? " (check this if your birthday is in this month)" : ""}.` : ""}</p>

    {resident && missing.length > 0 && <div className="callout tax-missing" role="status"><b>Still needed for all the checks:</b> These checks do not guess.<ul className="plain-list">{missing.map(m => <li key={m.id}>{m.label} <button type="button" className="ghost" aria-label={`Enter ${m.label}`} onClick={() => jump(m.id)}>Enter it</button></li>)}</ul></div>}
    {!resident ? <p className="callout">Choose "Yes" above to see the checks. They are written for South African tax residents.</p> : <div className="checks">
      <article className="check"><h4>Tax-free savings (TFSA)</h4>
        {tf === null ? <Unconfirmed /> : <><p className="rv">You can still pay in {formatRand(tf.canPay)} this tax year.</p>
          <ul className="plain-list"><li>Paid in this tax year: {formatRand(tf.thisYear)} of {formatRand(tf.annual)} (room left {formatRand(tf.annualLeft)})</li><li>Paid in over your lifetime: {formatRand(tf.lifetime)} of {formatRand(tf.life)} (room left {formatRand(tf.lifeLeft)})</li>
            {tf.excess > 0 && <li className="bad">Over a limit by {formatRand(tf.excess)}. A 40% penalty could be about {formatRand(tf.penalty)}. SARS works out the real figure from your provider's report.</li>}</ul>
          {!tfsaAccts.length && <p className="hint">No TFSA account found in your assets. Add one under Assets to count payments automatically.</p>}</>}
        <details><summary>How this is worked out</summary><p>Counts contributions and transfers into your TFSA accounts ({tfsaAccts.join(", ") || "none yet"}) from outside TFSAs. Moves between your own TFSAs, interest and growth are not counted. Money you take out and put back counts again.</p><Refs ids={["tfsa.annual_limit", "tfsa.lifetime_limit", "tfsa.penalty"]} rules={rules} /></details></article>

      <article className="check"><h4>Retirement contributions (RA, pension, provident)</h4>
        {needIncome.length ? <Need what={needIncome} /> : limit === null ? <Unconfirmed /> : <><p className="rv">You can deduct up to {formatRand(limit)} this tax year.</p>
          <ul className="plain-list"><li>Paid in so far this tax year: {formatRand(contrib)}{retAccts.length ? ` (${retAccts.join(", ")})` : ""}</li><li>Room left: {formatRand(Math.max(0, limit - contrib))}</li>
            {saving !== null ? <li>Estimated tax saved by the contributions so far: <b>{formatRand(saving)}</b></li> : needAge.length ? <li><Need what={needAge} /></li> : null}</ul>
          {!retAccts.length && <p className="hint">No RA or pension account found in your assets.</p>}</>}
        <details><summary>How this is worked out</summary><p>The deduction is the lower of the cap and the rate times your income. This estimate uses the one income figure you entered. SARS applies the rate to the greater of your remuneration and taxable income, so your real limit may be higher. Contributions above the limit carry forward. Tax saved is your tax with and without the deduction. Employer contributions only count if you recorded them.</p><Refs ids={["ret.deduction_pct", "ret.deduction_cap", "ret.carry_forward"]} rules={rules} /></details></article>

      <article className="check"><h4>Interest on savings</h4>
        {needAge.length ? <Need what={needAge} /> : exempt === null ? <Unconfirmed /> : <><p className="rv">{taxableInt === 0 ? "Your interest is within the exemption." : `About ${formatRand(taxableInt!)} of your interest may be taxable.`}</p>
          <ul className="plain-list"><li>Interest this tax year: {formatRand(interest)} ({formatRand(interest - tax.interestOutside)} recorded here, {formatRand(tax.interestOutside)} entered above)</li><li>Exemption at age {age!.years}: {formatRand(exempt)}</li>
            {taxableInt! > 0 && est && <li>Roughly {formatRand(Math.round(taxableInt! * est.marginal))} extra tax, at your {pct(est.marginal)} rate, if your income figure does not already include this interest.</li>}</ul></>}
        <details><summary>How this is worked out</summary><p>Interest in TFSAs and retirement funds is not counted. Interest above the exemption is taxed at your income tax rates. The age used is on the last day of the tax year.</p><Refs ids={["savings.interest_u65", "savings.interest_65", "savings.interest_excess", "tax.age_basis"]} rules={rules} /></details></article>

      <article className="check"><h4>Income tax estimate</h4>
        {needIncome.length || needAge.length ? <Need what={[...needIncome, ...needAge]} /> : est === null ? <Unconfirmed /> : <><p className="rv">Estimated income tax: {formatRand(est.tax)} for the year.</p>
          <ul className="plain-list"><li>Tax from the brackets: {formatRand(est.before)}</li><li>Rebates for age {age!.years}: {formatRand(est.rebates)}</li><li>Your next rand is taxed at {pct(est.marginal)}. On average you pay {pct(est.average)}.</li></ul></>}
        <details><summary>How this is worked out</summary><p>Tax from the brackets minus your age-based rebates. Medical tax credits, other credits and provisional tax are not included.</p><Refs ids={["tax.brackets", "tax.rebate_primary", "tax.rebate_secondary", "tax.rebate_tertiary"]} rules={rules} /></details></article>
    </div>}
    <p className="hint"><b>These are estimates, not tax filing results and not tax or financial advice.</b> SARS and a registered tax practitioner decide what you actually owe.</p>
  </div>;
}
