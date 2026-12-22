# My accounts CRM: notes for Claude

A personal sales CRM for one B2B fuel, oil and DEF salesperson. It's a static PWA hosted on GitHub Pages from `main` at the repo root, with Firebase Auth and Firestore (project `my-accounts-290ae`) for sign-in and sync. There's no build step: plain ES modules.

## Working on it
- Push straight to `main`; the owner asked for no pull requests. GitHub Pages redeploys in about a minute.
- **Bump `VERSION` in `sw.js` on every change**, or installed apps keep old files.
- Check the live site after pushing: fetch `https://michaelarechiga0-png.github.io/my-accounts-crm/sw.js` and confirm the new VERSION. Cloud sessions need that host allowed; the `my-accounts-crm` environment allows it.
- Test locally in demo mode: `python3 -m http.server 8766` in the repo, then open `http://localhost:8766/?demo` with Playwright. Demo data lives in localStorage (`crm.demo.v1`). Firebase (gstatic) is unreachable from cloud sessions, so real sign-in can't be tested there.
- **Never commit, publish or put into the demo any real customer data** from the owner's sheets. Test with the owner's uploads locally only.
- The owner uses Android (installed PWA) and a desktop. Check phone layouts (Playwright `devices['Pixel 7']`).
- Style: graphite neutrals, brand blue `--brand:#1d5c9e` and lime `--brand2:#7cb94a`, IBM Plex, Lucide icons in `icons.js`. Opportunity is yellow (`--opp`).

## Files
- `index.html`: all screens and modals.
- `style.css`
- `app.js`: all logic.
- `backend.js`: Firebase wrapper.
- `demo.js`: localStorage backend with sample data.
- `xlsx.js`: tiny .xlsx reader using DecompressionStream.
- `firebase-config.js`
- `firestore.rules`: `users/{uid}/**` is readable and writable only by the signed-in user who owns it.
- `widget.html`, `widget.js`, `widget.webmanifest`: the desktop gallons widget, installed as its own small app (separate manifest `id`). It signs in through the same Firebase session and sums `sales[month].gal + lub` across accounts, so it matches the Reports month table. Linked from the sidebar as "Desktop widget" (hidden on phones).
- `sw.js`: network-first with `cache: 'no-cache'` for the app's own files.

## Data (Firestore `users/{uid}/accounts|notes|files|settings`)
- **Account fields:**
  - `company`, `stage` (Prospect, Contacted, Site visit, Quoted, Negotiating, Active, Lost, Inactive), `acctNo`.
  - `seg` (New or Base commission class), `since` (first invoice date).
  - `products[]`, `gallons`, `galAuto`.
  - `tags[]`: category overrides like `Fuel:Win`, `DEF:None`.
  - `acts[]`: history. Orders imported from sheets have `src:'sheet'`, `inv`, `gp`, `cg` (gallons per category) and `cn` (lines per category).
  - `sales{YYYY-MM: {seg, gal, fuel, def, lub, em, emGp, gp}}`.
  - `follow`, `nextType`, `next`: the scheduled next step.
  - `wonAt`, `autoLost`, `keepActive`, `riskOk`.
- The **Active** stage is shown as "Won · new", "Won · base" or "Won" (display only, from `wonName`).

## Business rules (all in `app.js`)
- **Sales sheet import:**
  - One row per invoice line. Columns: Acct#, Customer, Type ("… NEW/BASE EM" or "… FUEL/DEF/ANC"), Inv#, Inv Date, Item#, Description, Qty, UoM, Ttl Gals, GP$.
  - Subtotal rows and summary sheets are skipped.
  - The month is the most common invoice month and can be changed in the preview. Re-importing a month replaces it.
  - Accounts are matched by account number, then by name.
- **Commission:**
  - EM (Mobil lubes) is paid on gallons; fuel, DEF and ancillary on GP.
  - Rates: New EM 1.00, Base EM 0.50, New fuel 0.30, Base fuel 0.10. They're editable and sync through `settings/rates`, with a localStorage copy (`crm.rates`) for first paint. Each edit merges only the rate that changed.
  - There's no KPI bonus (the owner doesn't get one).
- **Win, loss and opportunity by category (Fuel, DEF, Lubes):** computed from orders, counted back from the newest imported invoice (`asOf`).
  - Fuel and DEF: a purchase in the last 90 days is a Win; bought before but not in that window is a Loss.
  - Lubes: Win needs a purchase in 180 days and 55+ gallons over the last 6 months.
  - Never bought that category, but bought something else: Opportunity.
  - Never bought anything: no labels (a prospect).
  - A manual choice (tag) overrides the computed result. `None` means they don't take the product and hides the category.
- **Whole-account Lost:**
  - A Won account with no order of any kind in 60 days moves to Lost automatically, after each import and once per app open.
  - Customers missing from all sheets count too, as long as the imported months reach back 60 days.
  - Accounts won within the last 60 days are skipped.
  - Tapping Won sets `keepActive`, which holds until a newer sheet is imported.
- **At risk:**
  - Won customers with no order in 45 to 59 days show in the Activities "At risk" tab.
  - Dismiss sets `riskOk`, which also skips the auto-Lost rule for that gap.
- **"Won, last 90 days" card:** counts New customers by first invoice date, plus manual wins (`wonAt`) for accounts with no class.

## Open ideas the owner may want
- Gemini through Firebase AI Logic for questions about the data, drafting emails and filling forms from photos. Raise the data-privacy and employer-policy check first.
- A "This week" home screen.
- The owner declined margin per account and a map.
