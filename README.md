# My accounts

A sales pipeline CRM for fuel, oil and DEF accounts. It installs as an app on Android, iPhone, Windows and Mac, works offline, and syncs between devices through Firebase.

## What's in it

- **Pipeline**: drag-and-drop board from Prospect to Won, with gallons per month per stage
- **Accounts**: sortable table with products, gallons, $/month, supplier, contract renewal and next step
- **Activities**: overdue, today, this week and later next steps, plus open deals with no next step
- **Notes**: general notes, optionally linked to an account and pinned
- **Reports**: active and pipeline gallons, deals won, activity per week, product mix
- **Account page**: stage bar, won and lost, scheduling, activity history with pinning, photos and files, linked notes
- **Data**: import an Excel sheet (.xlsx), a CSV or a backup; download a backup or CSV
- **Sales sheet import**: a monthly sales or commission sheet with one row per invoice line (columns like Acct#, Customer, Type, Inv#, Inv Date, Item#, Description, Qty, UoM, Ttl Gals, GP$) creates or updates accounts by account number. It fills in the name, products, New/Base class, average gallons a month and one order per invoice, and adds the month to the Sales table and the Commissions report. Subtotal rows and summary sheets are skipped. Importing the same month again replaces it.
- **Commissions**: on Reports. EM gallons and fuel/DEF/ANC gross profit for New and Base accounts, times rates you can edit (1, 0.5, 0.3 and 0.1 to start), plus a card-lock KPI bonus. Rates and bonuses are kept on each device

## Files

- `xlsx.js`: small Excel reader, no library needed

| File | What it is |
| --- | --- |
| `index.html`, `style.css`, `app.js` | The app |
| `backend.js` | Firebase sign-in and database |
| `firebase-config.js` | Your Firebase project settings |
| `firestore.rules` | Database rules: each person reads and writes only their own data |
| `sw.js`, `manifest.webmanifest`, `icons/` | Install and offline support |

## Setup

1. Create a Firebase project at https://console.firebase.google.com (the free Spark plan is enough).
2. **Build > Authentication > Get started**, then enable **Google** and **Email/Password**.
3. **Build > Firestore Database > Create database**, pick a location near you, start in production mode, then paste `firestore.rules` into the **Rules** tab and publish.
4. **Project settings > Your apps > Web app (</>)**, register it, and copy the `firebaseConfig` values into `firebase-config.js`.
5. **Authentication > Settings > Authorized domains**: add the domain where the app is hosted, such as `yourname.github.io`.
6. Host the folder on any static host (GitHub Pages, Firebase Hosting, Netlify).

After you've created your own account, you can turn off new sign-ups under **Authentication > Settings > User actions** so nobody else can register.

## Updating

When app files change, bump `VERSION` in `sw.js`. Installed copies pick up the new version the next time they open with a connection.

## Credits

Icons from [Lucide](https://lucide.dev) (ISC license). Design pass guided by unslop by @heydamir (CC BY 4.0).
