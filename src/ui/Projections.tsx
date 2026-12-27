import { useMemo, useState } from "react";
import { formatRand, parseRand, toPlain, type Cents } from "../core/money";
import { taxYear } from "../core/dates";
import type { ProjectionSettings } from "../core/model";
import { effectiveRules } from "../core/rules";
import { BUILTIN_RATES } from "../core/market";
import { balanceOn } from "../core/transactions";
import { ageAtYearEnd, paidInto } from "../core/taxcheck";
import { ACCOUNT_TYPES, SCENARIOS, compare, toToday, type AccountResult, type AccountType, type Fees, type Freq, type Person, type Scenario } from "../core/projection";
import { saveProjection, type Data } from "../data";
import { Intro, Tip, today } from "./common";
import { Refs } from "./TaxChecks";
import { pct } from "./RuleList";

const LABEL: Record<AccountType, string> = { savings: "Savings account (interest)", investment: "Investment account (unit trust or shares)", tfsa: "Tax-free savings account (TFSA)", ra: "Retirement annuity (RA)", pension: "Pension or provident fund" };
const DESC: Record<AccountType, string> = {
  savings: "Interest above the yearly exemption is taxed every year.", investment: "No tax until you sell. Then capital gains tax applies to the gain.", tfsa: "No tax on growth. There is a limit on how much you can pay in.",
  ra: "Contributions can lower your tax. Growth is untaxed inside. At retirement up to one-third can be taken as a taxed lump sum.", pension: "Works like an RA, and is usually paid from your salary.",
};
const SCEN_LABEL: Record<Scenario, string> = { conservative: "Conservative", middle: "Middle", optimistic: "Optimistic" };
const FREQ_LABEL: Record<Freq, string> = { weekly: "week", monthly: "month", annual: "year" };
const blankFees = () => Object.fromEntries(ACCOUNT_TYPES.map(t => [t, { pct: "", fixed: "", contrib: "" }]));
const DEFAULT: ProjectionSettings = { id: "projection", years: "20", start: "", contribution: "", freq: "monthly", timing: "end", escalation: "", inflation: "", rates: { conservative: "", middle: "", optimistic: "" }, accounts: ["savings", "tfsa", "ra"], fees: blankFees() };

/** "7,5" -> 0.075. Blank -> null. undefined = not a valid number in the allowed range. */
const pctOf = (s: string, min: number, max: number): number | null | undefined => { if (!s.trim()) return null; const n = Number(s.replace(",", ".")); return Number.isFinite(n) && n >= min && n <= max ? n / 100 : undefined; };
const randOf = (s: string): Cents | null | undefined => { if (!s.trim()) return null; try { const v = parseRand(s); return v >= 0 ? v : undefined; } catch { return undefined; } };

export function Projections({ pid, data }: { pid: string; data: Data; reload: () => void }) {
  const rules = useMemo(() => effectiveRules(data.rules), [data.rules]), t = today(), year = taxYear(t), { items, txs, settings, tax } = data;
  const [ps, setPs] = useState<ProjectionSettings>({ ...DEFAULT, ...data.projection, fees: { ...blankFees(), ...data.projection?.fees } });
  const [mode, setMode] = useState<"nominal" | "real">("nominal"), [pick, setPick] = useState<{ type?: AccountType; scen: Scenario }>({ scen: "middle" }), [from, setFrom] = useState("");
  const set = (patch: Partial<ProjectionSettings>) => { const next = { ...ps, ...patch }; setPs(next); saveProjection(pid, next); };
  const setFee = (t: AccountType, k: "pct" | "fixed" | "contrib", v: string) => set({ fees: { ...ps.fees, [t]: { ...ps.fees[t], [k]: v } } });
  const toggle = (a: AccountType) => set({ accounts: ps.accounts.includes(a) ? ps.accounts.filter(x => x !== a) : [...ps.accounts, a] });

  // ---- read what was typed ----
  const types = ACCOUNT_TYPES.filter(a => ps.accounts.includes(a)), errors: string[] = [], blockers: string[] = [];
  const years = Number(ps.years), start = randOf(ps.start), contrib = randOf(ps.contribution), esc = pctOf(ps.escalation, 0, 50), infl = pctOf(ps.inflation, 0, 50);
  const rate = (s: string) => pctOf(s, -50, 100), rates = { conservative: rate(ps.rates.conservative), middle: rate(ps.rates.middle), optimistic: rate(ps.rates.optimistic) };
  if (!(Number.isInteger(years) && years >= 1 && years <= 60)) errors.push("Time: enter a whole number of years from 1 to 60.");
  if (start === undefined) errors.push("Starting balance: enter an amount like 50000."); if (contrib === undefined) errors.push("Contribution: enter an amount like 2000.");
  if (esc === undefined) errors.push("Yearly increase: enter a percentage from 0 to 50."); if (infl === undefined) errors.push("Inflation: enter a percentage from 0 to 50.");
  for (const s of SCENARIOS) if (rates[s] === undefined) errors.push(`${SCEN_LABEL[s]} return: enter a percentage from -50 to 100.`);
  const feesBy = {} as Record<AccountType, Fees>;
  for (const a of ACCOUNT_TYPES) {
    const f = ps.fees[a] ?? { pct: "", fixed: "", contrib: "" }, p = pctOf(f.pct, 0, 10), x = randOf(f.fixed), c = pctOf(f.contrib, 0, 20);
    if (types.includes(a) && (p === undefined || x === undefined || c === undefined)) errors.push(`${LABEL[a]} fees: check the numbers (ongoing 0 to 10%, contribution fee 0 to 20%, fixed fee an amount).`);
    feesBy[a] = { annualPct: p ?? 0, fixedAnnual: x ?? 0, contribPct: c ?? 0 };
  }
  if (SCENARIOS.some(s => rates[s] === null)) blockers.push("Enter all three yearly returns: conservative, middle and optimistic.");
  if (!types.length) blockers.push("Choose at least one account type to compare.");
  if (!(start ?? 0) && !(contrib ?? 0)) blockers.push("Enter a starting balance, a contribution, or both.");
  const ready = !errors.length && !blockers.length;

  // ---- the person the tax steps need ----
  const by = tax?.birthYear ?? settings?.birthYear, bm = tax?.birthMonth ?? settings?.birthMonth;
  const person: Person = { resident: tax?.resident === "yes", income: tax?.annualIncome ?? null, age: by && bm ? ageAtYearEnd(year, by, bm).years : null, tfsaLifetimeUsed: (tax?.tfsaEarlier ?? 0) + (tax?.tfsaThisYearOutside ?? 0) + paidInto(["tfsa"], items, txs) };
  const results = ready ? compare(types, { years, start: start ?? 0, contribution: contrib ?? 0, freq: ps.freq, timing: ps.timing, escalation: esc ?? 0, inflation: infl ?? 0 }, { conservative: rates.conservative!, middle: rates.middle!, optimistic: rates.optimistic! }, feesBy, person, rules) : null;
  const inflation = infl ?? 0, show = (v: Cents) => (mode === "real" ? toToday(v, inflation, years) : v);
  const max = results ? Math.max(1, ...results.flatMap(r => SCENARIOS.map(s => show(r.by[s].afterTax)))) : 1;
  const chosen = results?.find(r => r.type === pick.type) ?? results?.[0], detail = chosen?.by[pick.scen];
  const assets = items.filter(i => i.kind === "asset" && !i.soldAt), missingAll = [...new Set(results?.flatMap(r => SCENARIOS.flatMap(s => (r.by[s].taxIncluded ? [] : r.by[s].missing))) ?? [])];

  return <section><h2>Projections</h2>
    <Intro>See how your savings could grow over time. You choose the returns, fees and inflation, and the app adds the tax rules. Three scenarios show a range of outcomes, not one number. <b>This is not a forecast.</b> Real returns can be lower than your conservative case.</Intro>

    <h3>1. Your savings</h3>
    <div className="form">
      <label>Time (years)<input inputMode="numeric" value={ps.years} onChange={e => set({ years: e.target.value })} /><small className="fh">How long you leave the money invested. 1 to 60.</small></label>
      <label>Starting balance (R)<input inputMode="decimal" value={ps.start} onChange={e => set({ start: e.target.value })} />
        {assets.length > 0 && <span className="inline-pick"><select aria-label="Copy a balance from" value={from} onChange={e => setFrom(e.target.value)}><option value="">Copy a balance from…</option>{assets.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
          <button type="button" className="ghost" disabled={!from} onClick={() => { const it = assets.find(a => a.id === from); if (it) set({ start: toPlain(balanceOn(it, data.vals, txs, t).expected) }); }}>Use it</button></span>}</label>
      <label>Contribution (R)<input inputMode="decimal" value={ps.contribution} onChange={e => set({ contribution: e.target.value })} /><small className="fh">What you add each period. Leave blank for none.</small></label>
      <label>How often<select value={ps.freq} onChange={e => set({ freq: e.target.value as Freq })}><option value="weekly">every week</option><option value="monthly">every month</option><option value="annual">once a year</option></select></label>
      <label><Tip t="Paying at the start of a period lets each contribution grow a little longer.">Paid at the</Tip><select value={ps.timing} onChange={e => set({ timing: e.target.value as "start" | "end" })}><option value="end">end of each period</option><option value="start">start of each period</option></select></label>
      <label>Contribution rises by (% a year)<input inputMode="decimal" value={ps.escalation} onChange={e => set({ escalation: e.target.value })} /><small className="fh">For example, if you add more as your pay grows. Blank means no rise.</small></label>
    </div>

    <h3>2. Returns and inflation</h3>
    <p className="hint">Yearly return before fees, as an effective yearly rate. These are your assumptions. Nobody knows future returns. Many people compare a low, a middle and a high case.</p>
    <div className="form">
      {SCENARIOS.map(s => <label key={s}>{SCEN_LABEL[s]} return (% a year)<input inputMode="decimal" aria-label={`${SCEN_LABEL[s]} return`} value={ps.rates[s]} onChange={e => set({ rates: { ...ps.rates, [s]: e.target.value } })} /></label>)}
      <label><Tip t="How fast prices rise each year. It shrinks what future rand can buy. It only changes the 'today's money' figures.">Inflation (% a year)</Tip><input inputMode="decimal" value={ps.inflation} onChange={e => set({ inflation: e.target.value })} /><small className="fh">Blank means none, so today's money equals future rand.</small></label>
    </div>
    <button type="button" className="ghost" onClick={() => set({ rates: { conservative: "5", middle: "8", optimistic: "11" }, inflation: String(BUILTIN_RATES.cpi.value * 100) })}>Fill in example returns (5%, 8%, 11%) and latest SA inflation ({pct(BUILTIN_RATES.cpi.value)}).</button>
    <p className="hint">Uses the latest built-in South African CPI: {pct(BUILTIN_RATES.cpi.value)} ({BUILTIN_RATES.cpi.period}). Examples only, not a forecast.</p>

    <h3>3. Accounts to compare</h3>
    <fieldset className="picks">{ACCOUNT_TYPES.map(a => <label key={a} className="pickrow"><input type="checkbox" checked={ps.accounts.includes(a)} onChange={() => toggle(a)} /><span><b>{LABEL[a]}</b><small className="fh">{DESC[a]}</small></span></label>)}</fieldset>

    {types.length > 0 && <><h3>4. Fees</h3>
      <p className="hint">Take these from your provider's fee schedule or factsheet. They depend on your provider, so there is nothing official to look up here. Blank means no fee, which makes results look better than they will be.</p>
      <div className="wide"><table><thead><tr><th>Account</th><th>Ongoing fee (% of the balance a year)</th><th>Fixed fee (R a year)</th><th>Fee on each contribution (%)</th></tr></thead><tbody>
        {types.map(a => <tr key={a}><th scope="row">{LABEL[a]}</th>{(["pct", "fixed", "contrib"] as const).map(k => <td key={k}><input inputMode="decimal" aria-label={`${LABEL[a]} ${k === "pct" ? "ongoing fee" : k === "fixed" ? "fixed fee" : "contribution fee"}`} value={ps.fees[a]?.[k] ?? ""} onChange={e => setFee(a, k, e.target.value)} /></td>)}</tr>)}</tbody></table></div></>}

    {errors.length > 0 && <div className="callout" role="alert"><b>Please check:</b><ul className="plain-list">{errors.map(e => <li key={e}>{e}</li>)}</ul></div>}
    {!errors.length && blockers.length > 0 && <div className="callout"><b>To see results:</b><ul className="plain-list">{blockers.map(b => <li key={b}>{b}</li>)}</ul></div>}

    {results && <>
      <h3>Results</h3>
      <div className="toolbar" role="group" aria-label="How to show amounts"><button className={mode === "nominal" ? "" : "ghost"} aria-pressed={mode === "nominal"} onClick={() => setMode("nominal")}><Tip t="The amount you may have in the future, without adjusting for rising prices.">Future rand</Tip></button>
        <button className={mode === "real" ? "" : "ghost"} aria-pressed={mode === "real"} onClick={() => setMode("real")}><Tip t="What that future amount could buy in today's prices, after adjusting for inflation.">In today's money</Tip></button></div>
      <p className="hint">After {years} {years === 1 ? "year" : "years"}, after fees and tax, {mode === "real" ? `in today's money (adjusted for ${pct(inflation)} a year inflation)${infl === null ? ". You left inflation blank, so these equal future rand" : ""}` : "in future rand, not adjusted for inflation"}. You pay in {formatRand(results[0].by.middle.contributed + results[0].by.middle.start)} in total{results.some(r => r.by.middle.capped > 0) ? " (less in a TFSA, which has limits)" : ""}.</p>
      <div className="wide"><table className="proj"><thead><tr><th>Account</th>{SCENARIOS.map(s => <th key={s}>{SCEN_LABEL[s]}<small className="muted"> {pct(rates[s]!)} a year</small></th>)}</tr></thead><tbody>
        {results.map(r => <tr key={r.type}><th scope="row">{LABEL[r.type]}</th>{SCENARIOS.map(s => { const x = r.by[s], v = show(x.afterTax);
          return <td key={s}><b className="num">{formatRand(v)}</b><div className="bar" aria-hidden><div style={{ width: `${(Math.max(0, v) / max) * 100}%` }} /></div>{x.capped > 0 && <small className="limit">Only {formatRand(x.contributed)} of the {formatRand(x.contributed + x.capped)} you planned fits this account's limits</small>}{!x.taxIncluded && <small className="muted">tax not included</small>}{r.type === "ra" || r.type === "pension" ? <small className="muted">annuity tax not included</small> : null}</td>; })}</tr>)}</tbody></table></div>
      {missingAll.length > 0 && <p className="callout">Some of this is not included because I need: {missingAll.join(", ")}. Add or check them under <b>Tax rules</b> and <b>Your details</b>.</p>}
      {results.some(r => r.by.middle.capped > 0) && <p className="hint"><b>Some accounts cannot take everything you plan to pay in</b> (marked in the table). Money that does not fit is not counted anywhere in this comparison, so those totals look lower. It could go into another account.</p>}
      {results.some(r => r.type === "ra" || r.type === "pension") && <p className="hint">For an RA or pension fund, the figure is after tax on the lump sum only. The rest becomes an annuity, which is taxed as income when it is paid, so it is not taken off here. Tax saved on contributions is not in the balance.</p>}

      <h3>Where the money goes</h3>
      <div className="toolbar"><label>Account<select value={chosen?.type} onChange={e => setPick({ ...pick, type: e.target.value as AccountType })}>{results.map(r => <option key={r.type} value={r.type}>{LABEL[r.type]}</option>)}</select></label>
        <label>Scenario<select value={pick.scen} onChange={e => setPick({ ...pick, scen: e.target.value as Scenario })}>{SCENARIOS.map(s => <option key={s} value={s}>{SCEN_LABEL[s]}</option>)}</select></label></div>
      {detail && <Detail x={detail} years={years} inflation={inflation} />}

      <details className="assump" open><summary>Every assumption used</summary>
        <ul className="plain-list">
          <li>Time: {years} years. Start: {formatRand(start ?? 0)}. Contribution: {formatRand(contrib ?? 0)} every {FREQ_LABEL[ps.freq]}, paid at the {ps.timing} of each period{esc ? `, rising ${pct(esc)} a year` : ", with no yearly rise"}.</li>
          <li>Returns before fees: conservative {pct(rates.conservative!)}, middle {pct(rates.middle!)}, optimistic {pct(rates.optimistic!)} a year. These are effective yearly rates, compounded monthly. They are your assumptions, not predictions.</li>
          <li>Inflation: {infl == null ? "none entered" : `${pct(infl)} a year`}. It only affects the "today's money" figures.</li>
          {types.map(a => <li key={a}>{LABEL[a]} fees: {pct(feesBy[a].annualPct)} of the balance a year, {formatRand(feesBy[a].fixedAnnual)} a year fixed, {pct(feesBy[a].contribPct)} of each contribution.{!ps.fees[a]?.pct && !ps.fees[a]?.fixed && !ps.fees[a]?.contrib ? " No fees entered." : ""}</li>)}
          <li>Tax: income tax tables, limits and your income are held the same for every year. They are not adjusted for inflation or future budgets. Your income: {person.income === null ? "not entered" : formatRand(person.income)}. Your age at the end of this tax year: {person.age ?? "not entered"}. Tax resident: {person.resident ? "yes" : "not confirmed"}.</li>
          {types.includes("savings") && <li>Savings account: each year's interest above the exemption is taxed at your income tax rates, paid from the account. Fees are not deducted from taxable interest.</li>}
          {types.includes("investment") && <li>Investment account: all growth is treated as capital gain and taxed once, when everything is sold at the end, using the yearly exclusion and inclusion rate. Dividends tax and tax on switching funds are not modelled.</li>}
          {types.includes("tfsa") && <li>TFSA: payments are limited each year and over your lifetime, and money above the limits is left out. You have already paid in {formatRand(person.tfsaLifetimeUsed)} (from your details and records). The starting balance is not counted against the limits.</li>}
          {(types.includes("ra") || types.includes("pension")) && <li>RA and pension: contributions are deducted up to the yearly limit and the tax saved is added up separately. Growth inside is untaxed. At the end, one-third is treated as a lump sum taxed with the retirement table. The rest is an annuity, taxed as income when paid (not included). Withdrawals before retirement, the two-pot system and other lump sums are not modelled.</li>}
          <li>Not included: provisional tax, medical credits, changes in your income, and any withdrawals.</li></ul>
        <h4>Rules used</h4>
        <Refs rules={rules} ids={[...new Set(types.flatMap(a => a === "savings" ? ["savings.interest_u65", "savings.interest_65"] : a === "investment" ? ["savings.cgt_exclusion", "savings.cgt_inclusion"] : a === "tfsa" ? ["tfsa.annual_limit", "tfsa.lifetime_limit"] : ["ret.deduction_pct", "ret.deduction_cap", "ret.lump_share"]).concat(types.some(a => a !== "tfsa") ? ["tax.brackets", "tax.rebate_primary"] : []))]} />
      </details>
    </>}
    <p className="hint"><b>These are estimates, not forecasts or guarantees, and not tax or financial advice.</b> A registered financial adviser can help you choose.</p>
  </section>;
}

function Detail({ x, years, inflation }: { x: AccountResult; years: number; inflation: number }) {
  const growth = x.gross - x.start - x.contributed, feeCost = x.gross - x.afterFees, taxCost = x.afterFees - x.afterTax, ra = x.type === "ra" || x.type === "pension";
  return <div className="breakdown">
    <table><tbody>
      <tr><th scope="row">Starting balance</th><td>{formatRand(x.start)}</td></tr><tr><th scope="row">+ You pay in</th><td>{formatRand(x.contributed)}</td></tr>
      <tr><th scope="row">+ Growth before fees</th><td>{formatRand(growth)}</td></tr><tr><th scope="row"><Tip t="Fees you pay, plus the growth that money would have earned.">− Fees and what they cost in lost growth</Tip></th><td>{formatRand(feeCost)}</td></tr>
      <tr><th scope="row">{ra ? "− Tax on the lump sum" : x.type === "tfsa" ? "− Tax (none in a TFSA)" : "− Tax"}</th><td>{formatRand(taxCost)}</td></tr>
      <tr className="total"><th scope="row">= Left after fees and tax</th><td><b>{formatRand(x.afterTax)}</b> <small className="muted">({formatRand(toToday(x.afterTax, inflation, years))} in today's money)</small></td></tr></tbody></table>
    {x.capped > 0 && <p className="callout">A TFSA has limits. {formatRand(x.capped)} of what you planned to pay in over the period would not fit, so it is left out here. Paying in more than the limit attracts a 40% penalty.</p>}
    {x.missing.length > 0 && <p className="callout">Some of this is not included because I need: {x.missing.join(", ")}.</p>}
    {ra && x.lump && <p className="hint">At the end, up to one-third ({formatRand(x.lump.lumpSum)}) can be taken as a lump sum, with an estimated {formatRand(x.lump.tax)} tax. The other {formatRand(x.lump.annuity)} becomes an annuity, taxed as income when it is paid, which is not included.</p>}
    {ra && x.taxSaved !== null && <p className="paid">Tax saved on your contributions: <b>{formatRand(x.taxSaved)}</b> over {years} years. This money is not inside the balance above. You can keep it or invest it.</p>}
    <details><summary>Year by year</summary><div className="wide"><table><thead><tr><th>Year</th><th>Paid in so far</th><th>Balance</th><th>In today's money</th></tr></thead><tbody>
      {x.rows.map(r => <tr key={r.year}><td>{r.year}</td><td>{formatRand(r.contributed)}</td><td>{formatRand(r.balance)}</td><td>{formatRand(toToday(r.balance, inflation, r.year))}</td></tr>)}</tbody></table></div>
      <p className="hint">Balances are after fees{x.type === "savings" ? " and each year's tax" : ""}. Tax at the end is not in this table.</p></details>
  </div>;
}
