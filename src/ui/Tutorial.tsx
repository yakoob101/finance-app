import { useEffect, useRef } from "react";
import type { BudgetSub, Tab } from "./common";

interface Step { tab?: Tab; sub?: BudgetSub; title: string; body: string[] }
export const STEPS: Step[] = [
  { title: "Welcome to My Money", body: ["This short tour shows you around in about two minutes. It follows the order most people set things up in.", "Everything you enter stays on this device. Nothing is sent anywhere."] },
  { tab: "asset", title: "Start with what you own", body: ["Assets are things you own that have value: bank and savings accounts, a TFSA or retirement fund, a car, property.", "Add each one with its value today. When a balance changes, open it with Update value / history and record the new value, for example from your banking app."] },
  { tab: "liability", title: "Then what you owe", body: ["Liabilities are loans, credit cards and a home loan. Enter the amount you still owe.", "Net worth is what you own minus what you owe, so paying off debt raises it."] },
  { tab: "transactions", title: "Record money moving", body: ["Pick a type first. The form then shows which accounts it needs. Account from is where the money leaves, and Account to is where it lands.", "Moving money between your own accounts is a transfer. It is not income or spending, so nothing is counted twice.", "Every transaction you save updates your balances and net worth. You can also import a bank CSV and download a South African tax-year summary."] },
  { tab: "budgets", sub: "categories", title: "Group your spending", body: ["Categories sort your spending, such as Groceries with Eggs, Meat and Milk inside it.", "Use a template to start quickly, then rename, move or add your own."] },
  { tab: "budgets", sub: "view", title: "Compare plan and actual", body: ["Set a weekly or monthly budget on any category. This page shows what you planned, what you spent and what is left.", "A category includes everything in its subcategories. Press the arrow beside a category to see them."] },
  { tab: "budgets", sub: "recurring", title: "Add income or expenses", body: ["Add rent, salary or weekly groceries as plans. Choose once-off for something that happens one time, or choose a repeating frequency. A plan is only a reminder. It counts as spent or earned when you press Record.", "Payments that come due appear in a Due now list."] },
  { tab: "budgets", sub: "goals", title: "Save toward a goal", body: ["Add a target and, if you like, a date. The app estimates how much to save each month.", "The amount saved is a planning note, not an account balance. It does not move money or change your net worth."] },
  { tab: "projections", title: "See how savings could grow", body: ["Enter what you have, what you add, and three yearly returns (low, middle, high). The app shows what each account type could be worth after fees and tax, so you can compare a savings account, a TFSA and a retirement annuity.", "These are your assumptions, not forecasts. The results are a range, and real returns can be lower than the low case."] },
  { tab: "rules", title: "Check the tax rules", body: ["This tab lists the South African rules for TFSAs, retirement annuities, pension funds and savings, each with its source and the date it was checked. You can edit any rule.", "Enter a few personal details and it shows your TFSA room, your retirement deduction and an income tax estimate. These are estimates, not tax advice."] },
  { tab: "learn", title: "Learn at your own pace", body: ["The Learn section explains the main money terms and gives you a small step-by-step starting point.", "You can revisit the tutorial or Learn section whenever you need a reminder."] },
  { tab: "overview", title: "Your overview", body: ["Your net worth, where your money is, this month's income and spending, and rates such as the repo rate and inflation are here, plus a getting-started checklist.", "Words with a dotted underline explain themselves when you hover over them or tap them."] },
  { title: "Before you go", body: ["Your data lives in this browser on this device. Clearing the browser's data erases it. Use Export backup (JSON) under Profile options to save everything, including balances, budgets, plans, photos, tax rules and settings. Export CSV in Transactions saves only your transactions.", "You can reopen this tour any time with the Tutorial button at the top."] },
];

/** A tour that sits at the bottom of the screen, so you can still see the page it is talking about. */
export function Tutorial({ step, setStep, onClose, go }: { step: number; setStep: (n: number) => void; onClose: () => void; go: (t: Tab, sub?: BudgetSub) => void }) {
  const s = STEPS[step], last = step === STEPS.length - 1, head = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (s.tab) go(s.tab, s.sub); head.current?.focus(); }, [step]);                // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); }; window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [onClose]);
  return <aside className="coach" role="dialog" aria-label="Tutorial">
    <div className="coach-head"><span>Step {step + 1} of {STEPS.length}</span><button className="ghost" onClick={onClose} aria-label="Close tutorial">Close</button></div>
    <div className="progress" role="progressbar" aria-label="Tutorial progress" aria-valuemin={1} aria-valuemax={STEPS.length} aria-valuenow={step + 1}><i style={{ width: `${((step + 1) / STEPS.length) * 100}%` }} /></div>
    <div className="coach-body"><h2 ref={head} tabIndex={-1}>{s.title}</h2>{s.body.map((p, i) => <p key={i}>{p}</p>)}</div>
    <div className="coach-nav">{step > 0 ? <button className="ghost" onClick={() => setStep(step - 1)}>Back</button> : <span />}
      {!last && <button className="ghost" onClick={onClose}>Skip tutorial</button>}<button onClick={() => (last ? onClose() : setStep(step + 1))}>{last ? "Finish" : "Next"}</button></div>
  </aside>;
}
