import { Intro, type BudgetSub, type Tab } from "./common";

type Destination = [Tab, BudgetSub?];
const START: { title: string; body: string; button: string; to: Destination }[] = [
  { title: "1. Add what you own and owe", body: "Start with approximate current balances from your bank app or statements. You can correct them later. Net worth is everything you own minus everything you owe.", button: "Add an account", to: ["asset"] },
  { title: "2. Record a few transactions", body: "Use the date and amount from your statement. An expense is money spent; a transfer is money moved between your own accounts, not new spending.", button: "Record a transaction", to: ["transactions"] },
  { title: "3. Make a simple spending plan", body: "Create categories that make sense to you, then set a weekly or monthly amount. Your first budget is an estimate, not a promise. Adjust it after you see a month of real spending.", button: "Set up a budget", to: ["budgets", "view"] },
  { title: "4. Plan for something ahead", body: "Add a bill or pay day under income and expenses, or create a savings goal. Plans and goals help you prepare; they do not move money or change your account balances.", button: "Create a savings goal", to: ["budgets", "goals"] },
];
const LESSONS: { title: string; body: string; example: string; button: string; to: Destination }[] = [
  { title: "Make a budget that fits real life", body: "Start with money you expect to receive, list essential bills, then set realistic amounts for flexible spending and goals. A budget is a plan you can adjust, not a test you pass or fail.", example: "If your plan says R1 000 for groceries but you usually spend R1 200, update the plan and look for a change that feels achievable.", button: "Compare budget and actual", to: ["budgets", "view"] },
  { title: "Build a safety buffer", body: "Savings set aside for unexpected costs can help you avoid borrowing when life changes. Start with an amount you can manage regularly; there is no single right target for everyone.", example: "A small first goal could cover one common surprise bill. Keep emergency savings somewhere accessible and understand any fees or withdrawal limits.", button: "Create a savings goal", to: ["budgets", "goals"] },
  { title: "Understand debt interest", body: "Interest and fees add to the cost of borrowing. Paying only the required minimum can keep a balance around longer. Check your statements and the lender's terms to understand the actual rate and charges.", example: "One repayment approach is to keep up with every minimum, then direct any extra amount toward the highest-rate debt. Compare options against your own fees and circumstances.", button: "Open the debt planner", to: ["liability"] },
  { title: "See how compound growth works", body: "Compounding means returns can earn returns too when they stay invested. It can help savings grow over time, but investment returns vary and can also be negative.", example: "R1 000 growing by 5% each year would become R1 050 after one year and R1 102,50 after two, before fees and tax. This is an illustration, not a promised return.", button: "Explore projections", to: ["projections"] },
  { title: "Avoid counting money twice", body: "A transfer moves money you already have from one account to another. Recording it as both income and spending would make your totals look larger without changing your overall money.", example: "Moving R500 from cheque to savings is a R500 transfer, not R500 of new income plus R500 of spending.", button: "View transactions", to: ["transactions"] },
  { title: "Plan for irregular expenses", body: "Some costs are predictable even when they are not monthly, such as annual fees, school costs or vehicle services. Planning for them can make the month they arrive less surprising.", example: "If a yearly cost is R1 200, setting aside R100 each month would build up that amount over 12 months, if your budget allows.", button: "Add a savings goal", to: ["budgets", "goals"] },
  { title: "Know gross pay and take-home pay", body: "Gross pay is before deductions. Take-home pay is what reaches your account after deductions. A spending plan based on take-home pay is less likely to promise money that is already committed.", example: "If your payslip shows R20 000 gross but R16 000 deposited, use the amount that actually arrives when planning everyday spending. Check your payslip for the difference.", button: "Set up a budget", to: ["budgets", "view"] },
  { title: "Understand inflation", body: "When prices rise, the same amount of money may buy less over time. This is why a balance increasing does not always mean its purchasing power has increased.", example: "If savings grow by 4% in a year while prices rise by 5%, the balance is higher in rand, but it may buy slightly less than before, before fees and tax.", button: "Explore projections", to: ["projections"] },
];
const CHECKLISTS = [
  { title: "Before accepting credit", points: ["Compare the total amount repaid, not only the monthly payment.", "Check the interest rate, fees, repayment dates and what happens if you miss a payment.", "Make sure repayments leave room for essentials and other bills."] },
  { title: "Protect your accounts", points: ["Never share a banking password, PIN or one-time code, even with someone claiming to be from your bank.", "Pause if a message pressures you to act urgently or move money to a 'safe' account.", "Contact your bank through its official app, card number or a website address you enter yourself."] },
  { title: "A quick monthly check-in", points: ["Compare recorded balances with recent statements.", "Review what came in, what went out and which bills are due next.", "Choose one small adjustment or goal for the coming month; update your plan as circumstances change."] },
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
  ["Gross pay", "Income before tax and other deductions."],
  ["Take-home pay", "Income left after deductions, usually the amount deposited into your account."],
  ["Emergency fund", "Savings kept available for unexpected costs or a sudden change in income."],
  ["Sinking fund", "Money set aside over time for a known future cost, such as an annual bill."],
  ["Inflation", "A rise in prices over time, which can reduce what a fixed amount of money can buy."],
  ["Minimum payment", "The smallest amount a lender requires you to pay by a due date. Paying only this amount may mean paying more interest over time."],
];

export function Learn({ go }: { go: (tab: Tab, sub?: BudgetSub) => void }) {
  return <section data-learn>
    <h2>Learn the basics</h2>
    <Intro>New to tracking money? Start small and learn as you go. You do not need perfect records to begin. These lessons are general education, not personal financial or tax advice; your costs and circumstances may be different. Check current terms with your bank, lender or official tax sources before making decisions.</Intro>
    <h3>A simple way to get started</h3>
    <div className="learn-grid">{START.map(step => <article className="learn-card" key={step.title}>
      <h3>{step.title}</h3><p>{step.body}</p><button className="ghost" onClick={() => go(step.to[0], step.to[1])}>{step.button}</button>
    </article>)}</div>
    <h3>Short lessons for everyday money</h3>
    <p className="hint">Choose a topic to learn a practical idea, see an example, and open the related part of the app.</p>
    <div className="learn-grid">{LESSONS.map(lesson => <article className="learn-card learn-lesson" key={lesson.title}>
      <h3>{lesson.title}</h3><p>{lesson.body}</p><p className="learn-example"><b>Example:</b> {lesson.example}</p>
      <button className="ghost" onClick={() => go(lesson.to[0], lesson.to[1])}>{lesson.button}</button>
    </article>)}</div>
    <h3>Practical checklists</h3>
    <p className="hint">General reminders, not personal financial recommendations. Check the terms that apply to you before making a decision.</p>
    <div className="learn-grid">{CHECKLISTS.map(list => <article className="learn-card" key={list.title}>
      <h3>{list.title}</h3><ul className="plain-list">{list.points.map(point => <li key={point}>{point}</li>)}</ul>
    </article>)}</div>
    <h3>Money words, in plain language</h3>
    <dl className="glossary">{TERMS.map(([term, meaning]) => <div key={term}><dt>{term}</dt><dd>{meaning}</dd></div>)}</dl>
    <details className="how"><summary>A few beginner-friendly habits</summary>
      <ul><li>Check your balances against a statement once a month.</li><li>Use categories you understand; you can rename or reorganize them later.</li><li>Start with one goal and an amount you can realistically set aside.</li><li>Export a backup occasionally. A backup file is separate from the data stored in this browser.</li></ul>
    </details>
  </section>;
}
