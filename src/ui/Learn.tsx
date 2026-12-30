import { Intro, type BudgetSub, type Tab } from "./common";

type Destination = [Tab, BudgetSub?];
const START: { title: string; body: string; button: string; to: Destination }[] = [
  { title: "1. Add what you own and owe", body: "Start with approximate current balances from your bank app or statements. You can correct them later. Net worth is everything you own minus everything you owe.", button: "Add an account", to: ["asset"] },
  { title: "2. Record a few transactions", body: "Use the date and amount from your statement. An expense is money spent; a transfer is money moved between your own accounts, not new spending.", button: "Record a transaction", to: ["transactions"] },
  { title: "3. Make a simple spending plan", body: "Create categories that make sense to you, then set a weekly or monthly amount. Your first budget is an estimate, not a promise. Adjust it after you see a month of real spending.", button: "Set up a budget", to: ["budgets", "view"] },
  { title: "4. Plan for something ahead", body: "Add a bill or pay day under income and expenses, or create a savings goal. Plans and goals help you prepare; they do not move money or change your account balances.", button: "Create a savings goal", to: ["budgets", "goals"] },
];
const TERMS = [
  ["Asset", "Something you own that has value, such as cash, savings, investments or a car."],
  ["Liability", "Money you owe, such as a credit card, personal loan or home loan."],
  ["Liquid", "Easy to access or spend. A current account is usually liquid; a home is not."],
  ["Net worth", "Assets minus liabilities. It is a snapshot of your overall position, not the same as spendable cash."],
  ["Cash flow", "Money coming in and going out over a period. A positive month does not necessarily mean every bill is already paid."],
  ["Budget", "A spending plan for a time period. Compare it with actual transactions and adjust it when life changes."],
  ["Transfer", "Money moved between your own accounts. It should not be counted as income or an expense."],
  ["Reconcile", "Compare an account in the app with your bank statement, then record the statement balance if they differ."],
];

export function Learn({ go }: { go: (tab: Tab, sub?: BudgetSub) => void }) {
  return <section data-learn>
    <h2>Learn the basics</h2>
    <Intro>New to tracking money? Start small and learn as you go. You do not need perfect records to begin. The app stores your information on this device, and its estimates are not financial or tax advice.</Intro>
    <h3>A simple way to get started</h3>
    <div className="learn-grid">{START.map(step => <article className="learn-card" key={step.title}>
      <h3>{step.title}</h3><p>{step.body}</p><button className="ghost" onClick={() => go(step.to[0], step.to[1])}>{step.button}</button>
    </article>)}</div>
    <h3>Money words, in plain language</h3>
    <dl className="glossary">{TERMS.map(([term, meaning]) => <div key={term}><dt>{term}</dt><dd>{meaning}</dd></div>)}</dl>
    <details className="how"><summary>A few beginner-friendly habits</summary>
      <ul><li>Check your balances against a statement once a month.</li><li>Use categories you understand; you can rename or reorganize them later.</li><li>Start with one goal and an amount you can realistically set aside.</li><li>Export a backup occasionally. A backup file is separate from the data stored in this browser.</li></ul>
    </details>
  </section>;
}
