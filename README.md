# My Money

A small personal finance app that runs in the browser. Track transactions, budgets, savings goals, recurring items, accounts, projections and net worth across multiple profiles.

All data is stored locally in your browser (IndexedDB) — nothing is sent to a server.

Import bank transactions from CSV with a review step and duplicate detection, compare account balances with a statement, see a 30-day estimate from dated income and expense plans, and export a South African tax-year summary. The Learn section explains common money terms and walks beginners through setting up the app. Goals and cash-flow estimates are planning aids; tax exports summarize what you recorded and do not determine tax treatment.

Live: https://yakoob101.github.io/finance-app/

## Run

```bash
npm install
npm run dev
```

## Test and build

```bash
npm test
npm run build
```

## Easter eggs

These hidden extras are built into the app.

- **“67” highlight** — any visible text containing a `6` followed by a `7` (with or without a space, such as R67 or R1 267,00) has the 6 and 7 coloured pink. In the Dark Knight theme they turn grey instead. Typed input fields are not affected.
- **Celebrity net worth** — name a profile one of these (not case-sensitive) to show that person’s net worth in US dollars instead of your own on the Overview:
  - Warren Buffet — $149,000,000,000
  - Bill Gates — $108,000,000,000
  - Elon Musk — $500,000,000,000
  - Jeff Bezos — $235,000,000,000
  - Mark Zuckerberg — $250,000,000,000

  The rest of the page still uses your real figures. If you rename the profile to a celebrity name, the app remembers the old name and restores it when Easter eggs are turned off. If you turn Easter eggs off while a celebrity profile is active, it asks you for a new profile name first.
- **Dark Knight mode** — name a profile `Batman`, `Dark Knight` or `Bruce Wayne` (not case-sensitive) to switch the whole app to a dark, greyscale theme. Clicking the net worth then drops batarangs instead of money.
- **Drop money** — click the big net worth figure on the Overview to drop 18 animated icons for about two seconds:
  - positive net worth: green dollar bills
  - negative net worth: flames
  - exactly zero: rocks
  - Dark Knight profile: batarangs
- **Empty-dashboard messages** — the Biggest asset / Biggest liability cards on the Overview say:
  - no assets: `BROKE MF`
  - no liabilities: `DEBT FREEE`
  - neither assets nor liabilities: `DID u just enter nothing during setup? :(`
- **Easter eggs toggle** — the egg-shaped button in the top bar turns all the Easter eggs on or off. The setting is saved in the browser (`easter-eggs-enabled`) and they are on by default. Turning them off removes the “67” highlights, the Dark Knight theme, the celebrity net worth and the money drop.

## Tech

React 18, TypeScript, Vite, Vitest.
