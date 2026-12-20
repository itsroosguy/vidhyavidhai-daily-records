# Vidhya Vidhai · Daily Records

Simple, reliable daily data collection app backed directly by **Google Sheets** — designed to run on a free temp site (Vercel or Netlify) for 3+ months with **zero OAuth Playground tokens**, **zero 7-day expiry**, and **zero custom-domain blocks**.

## What’s Included
- **Login & strict access control:** Facilitators sign in with email + password and see **only** their own submissions. Admins see all records, manage users, and export daily Excel files.
- **Mobile-first Daily Form:** Preloaded with **241 schools** (with UDISE autocomplete) from `vidhyavidhai.roosstudiox.com`, draft autosave, follow-up flags, optional private Drive uploads, and optional External Link field (recommended for large videos so Drive stays under 15 GB).
- **Live Google Sheet backend (`apps-script/Code.gs`):** Runs inside your Google Sheet as the Sheet owner. Creates `Records`, `Users`, `Schools`, and `Settings` tabs automatically with salted HMAC-SHA256 password hashing and collision-safe `VV-YYYYMMDD-NNN` IDs.
- **Daily Excel Export (`.xlsx` & `.csv`):** Filter by Today / Yesterday / Last 7 Days / This Month / custom range / facilitator / district / activity, then download a formatted 2-sheet Excel workbook (`Records` + `Daily Summary`).
- **One-click Directory Import:** Pre-extracted `seedUsers.ts` & `apps-script/users-seed.csv` with the **9 admins** and **36 facilitators** from `vidhyavidhai.roosstudiox.com` (zero passwords stored in code).

## 5-Minute Live Setup
1. **Create a Google Sheet** (keep General Access set to **Restricted**).
2. Inside the Sheet, go to **Extensions → Apps Script**.
3. Replace the default code with [`apps-script/Code.gs`](./apps-script/Code.gs) and save.
4. Select **`setupDatabase`** in the toolbar and click **Run** (approve the Google prompt once).
5. Click **Deploy → New deployment → Web app**:
   - Execute as: **Me**
   - Who has access: **Anyone**
6. Copy the deployed Web app URL (ends in `/exec`).
7. Push this repo to a new GitHub repo and connect it to **Vercel** or **Netlify** (free plan).
   - Add one environment variable: `VITE_APPS_SCRIPT_URL=<your /exec URL>`
   - Deploy!
8. Open your live temp site URL — it automatically shows **First-time Admin Setup** to create your first admin account inside the Google Sheet.
9. Go to **Users → Import Missing Accounts** to pull in the 45 Vidhya Vidhai accounts in one click (and optionally paste `apps-script/schools-seed.csv` into the `Schools` tab).

## Local Development & Verification
```bash
# 1. Verify Google Apps Script backend (mocked SpreadsheetApp & DriveApp)
node tests/apps-script-verify.mjs

# 2. Run frontend typecheck, tests & production build
cd frontend
npm install
npm run typecheck
npm test
npm run build
npm run dev
```

When `VITE_APPS_SCRIPT_URL` is empty, the app runs in **Local Demo Mode** (persisted in browser `localStorage`) so you can test the entire flow immediately before connecting Google Sheets.
