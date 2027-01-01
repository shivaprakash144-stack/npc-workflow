# NPC Workflow Manager

Complete offline-operations software for a printing & customised gifts business. Everything lives **inside the app** (built-in database — no Google Sheets): Customers → Enquiry → Job Card → Design → Production → Delivery → Payment → Dashboard.

## Features

- **Staff login** — up to any number of username + password accounts (no OTP, no SMS/email services)
- **Customers** — database with Customer ID (C000001), name, mobile, company, address, GST
- **Enquiries** — Enquiry ID (E26000001), product type, size/material, qty, design required, reference image upload, estimated price; status dropdown: New Enquiry / Quote Sent / Confirmed / Cancelled; one-tap **Convert to job**
- **Job cards** — auto Job ID **J26000001** (prefix follows the year: J27… in 2027, numbering restarts); price, advance, delivery date, priority (Normal/Urgent), order status dropdown
- **Design dept** — designer name, design file upload (image/PDF), status: Designing / Sent to Customer / Correction / Approved
- **Production dept** — machine type, work type (Digital / Flex / Laser / UV / Gift printing), status: Printing / Finishing / Packing / Ready
- **Delivery** — Pickup/Courier, courier name, tracking number, status: Ready / Dispatched / Delivered
- **Payment** — automatic Yes / Partially Paid / No + balance calculation
- **Owner dashboard** — Today's orders, Today's and Tomorrow's deliveries, Design pending, Production pending, Ready for delivery, Pending payment, Overdue deliveries, New enquiries, Completed orders + stage-wise analytics + urgent jobs list
- Every status is a **dropdown** — staff just select, no typing errors

## Deploy (all free, no approvals)

### 1. GitHub
Unzip and upload the contents to a private GitHub repo (package.json at repo root).

### 2. Vercel project
vercel.com → Add New → Project → import the repo (Next.js auto-detected). **Don't deploy yet.**

### 3. Database (2 clicks)
In your Vercel project → **Storage** tab → **Create Database** → choose **Neon (Postgres)** → Continue → Create. Vercel automatically adds `DATABASE_URL` to your project. Free tier, no card needed. Tables are created automatically on first use.

### 4. Environment variables
Project → Settings → Environment Variables:

| Name | Value |
|---|---|
| `SESSION_SECRET` | any long random string |
| `STAFF_USERS` | `username:password:role` triples, comma separated. Roles: `owner`, `manager` (full access + Dashboard/Reports), `staff` (Enquiries/Jobs/Production, no Dashboard), `production` (Production section only). Example: `owner:Pass1:owner,mgr:Pass2:manager,ravi:Pass3:staff,arun:Pass4:production`. Missing role = staff. |
| `DATABASE_URL` | already added by step 3 — don't touch |

To add/remove staff or change a password later: edit `STAFF_USERS` → Deployments → Redeploy.

### 5. Deploy
Deployments → Deploy (or push any commit). Open `https://<project>.vercel.app` on your phone → Add to Home Screen.

## Notes

- File uploads (reference images, design files) are stored in the database; keep them under **2 MB** each. For heavy design files, store the final print file on your computer/drive and upload a small preview here.
- Sessions last 30 days per device; sign out from the dashboard header.
- ID formats: Jobs `J<yy>000001`, Enquiries `E<yy>000001`, Customers `C000001`.
- WhatsApp/SMS notifications: planned next phase (needs Meta WhatsApp API or SMS provider — has approval processes, so it's kept out for now as requested).

## Run locally

```bash
npm install
# put DATABASE_URL, SESSION_SECRET, STAFF_USERS in .env.local
npm run dev
```

## v2 behaviour notes

- **Roles:** Dashboard + Reports visible only to owner/manager. `production` users see only the Production section (server-enforced).
- **Auto status:** Design "Approved" → Production · Production Printing/Finishing/Packing → Production · Production "Ready" → Ready · Delivery "Delivered" → Delivered. Payment auto-flips to "Yes" when Advance ≥ Price.
- **Auto flow:** every new job appears in the Production section immediately.
- **Reports:** Dashboard → Reports → filter by From/To date, machine type, work type, status → Download Excel (.xlsx).
- **Validation:** mandatory * fields; mobile must be exactly 10 digits for enquiries and jobs.
- **IDs:** unchanged — J26000001 / E26000001.

## v3 changes

- Payment is a manual Yes/No dropdown (default No at creation); Price and Advance fields removed everywhere including the Excel report.
- Product category and Work type dropdowns have an "Other" option that opens a text box for typing the details.
- Activity timestamps ("Jan 26, 07:25:54", Indian time) recorded on enquiry create/update, job creation, and every status/field change, with the username. Shown as an Activity list on the job detail page and inside the enquiry edit form.
- Reports: pie chart of jobs by status shown live as filters are applied; Excel download fixed (direct file blob).
- Production section: "✓ Complete" button per job — marks production Ready, logs it, and removes the job from the production list. Owner/manager can reopen it from the job detail page.
- Existing databases upgrade themselves automatically (new columns are added on first request).

## v5 changes

- Dashboard stat numbers are hyperlinks: tap any card and the matching orders/enquiries open on the dashboard itself (tap again or ✕ to close). New "Review pending" card added.
- Google review section on each job (active after Delivered): tick "Google review completed" — logged in Activity with time and user. "Ask for review on WhatsApp" one-tap message. Review Done/Pending badge on delivered jobs and a "Google Review" column in Excel.
- "Ready" notifications: one-tap "Send WhatsApp — order ready" and "Send SMS" buttons on Ready jobs (detail + list) with a pre-filled message to the customer's number. Fully-automatic sending would require Meta WhatsApp Business API / SMS DLT approval — deliberately avoided.
- "Download ALL job cards (Excel)" button on the dashboard — always contains every job automatically.
- Cancel/Reactivate is owner & manager only (hidden for others and blocked on the server).
- Job/Enquiry ID prefix now follows the Indian FINANCIAL year: J26 = Apr 1 2026 – Mar 31 2027; changes to J27 on April 1, 2027 (not Jan 1). Numbering restarts each FY.
- Jobs panel status filter made case/space-insensitive so Cancelled jobs always appear under the Cancelled chip.

## v8 changes

- Official NPC (New Print Creations) logo on the login page and app header; renamed to "Workhub".
- Helper/comment texts removed from all sections.
- Activity history and enquiry activity visible only to owner/manager.
- Desktop layout: wider content, wrapped filter chips (Cancelled always reachable without scrolling), floating centered dock on large screens.
- One active login per user: signing in on a new device signs the user out everywhere else.
- Jobs: "System (designer)" filter added. Enquiries: search bar for duplicate checking.
- Live Google Sheet mirror (optional): every job create/update rewrites the "Jobs" tab in your sheet. Setup: create a Google Sheet with a tab named "Jobs"; create/reuse a service account with Google Sheets API enabled (see section 2 of this README's original guide); share the sheet with the service account email as **Editor**; add GOOGLE_SHEET_ID, GOOGLE_SERVICE_ACCOUNT_EMAIL, GOOGLE_PRIVATE_KEY (and optional GOOGLE_SHEET_TAB=Jobs) in Vercel; redeploy.

## Read-only role (`viewer`)

- Add a user with role `viewer` (Menu → User accounts, or `STAFF_USERS` like `guest:Pass5:viewer`).
- Sees everything owner/manager sees (Dashboard, Reports, Enquiries, Jobs, Customers, Production, activity history) and can download Excel reports.
- Cannot create, edit, complete, cancel or upload anything: every non-GET `/api` request from a viewer is rejected with 403 in `middleware.js`, and edit buttons are hidden/locked in the UI. No access to User accounts.

## Payments, bills and WhatsApp receipts

- **Several payments per job** — add 2–3 (or more) payments; each has its own amount and mode (Cash / Cheque / Online / Card). Cheque and Online need the cheque / transaction number. Balance is always calculated; **Payment done** is automatic and cannot be picked by hand: *No* → *Partially Paid* (some money received) → *Yes* (full bill amount received, over any number of payments). Older jobs already marked Yes by hand stay Yes until a payment or the bill amount changes.
- **Wrong payment → Reverse, never delete** — admin / manager only, reason required. The payment, receipt number and screenshot stay on record as *Reversed*, the amount stops counting, and its receipt link shows REVERSED.
- **Payment screenshot / PDF** — upload a JPEG, PNG or PDF (up to 4 MB) when adding a payment or an advance. The transaction / UTR / cheque number is read and filled in on the user's own device (Tesseract + pdf.js served from `/ocr`, copied there by `scripts/copy-ocr.mjs` on every build), so the screenshot is never sent to an outside reading service. Always check the number. Files are saved in Vercel Blob when `BLOB_READ_WRITE_TOKEN` is set, otherwise in the database, and open only for signed-in users of that branch.
- **Bill type** — *Quotation* (non-GST) prints a **Quotation** (`QTN-<job id>`); *GST* prints a **Tax Invoice** (`INV-<job id>`) with 18% added on top of the entered amount (CGST 9% + SGST 9%). Open it from the job card → *View Quotation / Tax Invoice* → Print / Save as PDF.
- **Discount (optional)** — a ₹ amount on the job card or New job card. It comes off *before* GST, prints on the bill and receipts, has its own column in Excel and the Google Sheet, and every change is logged in Activity.
- **Bill details save themselves** — bill type, total and discount on a job card are saved as soon as they are changed, so receipts and bills never print old values.
- **Payment remarks (optional)** — a note box for every mode of payment. Staff see it on the job card, in Activity and in Excel; it is not printed on the customer's invoice or receipt.
- **Payments in Excel** — job reports have an *All Payments Received* column and a second *Payments* sheet with one row per payment (earlier and reversed ones included).
- **Business details on bills** (optional Vercel env vars): `BUSINESS_NAME`, `BUSINESS_ADDRESS`, `BUSINESS_PHONE`, `BUSINESS_GSTIN` (GSTIN prints on GST invoices only).
- **Automatic WhatsApp receipt** — sent as soon as a payment is added, using the same WhatsApp Cloud API credentials as "order ready" (`WHATSAPP_TOKEN`, `WHATSAPP_PHONE_ID`). Create one **Utility** template in Meta WhatsApp Manager:
  - Name: `payment_receipt` (or set `WHATSAPP_RECEIPT_TEMPLATE`), language `English (US)` (or `WHATSAPP_LANG`)
  - Body: `Hello {{1}}, we have received your payment of ₹{{2}} via {{3}} towards order {{4}}. Balance due: ₹{{5}}. Tap below to view your receipt. - NPC New Print Creations`
  - Button: *Visit website* → URL type **Dynamic** → `https://npc-workflow.vercel.app/r/{{1}}`
  - Sample values: Ravi / 500 / Online / J26000123 / 1,500
  Without these variables nothing breaks: each payment shows a one-tap **Send receipt on WhatsApp** button instead. Receipt links are public but unguessable (random token) and show that order with all its valid payments to date (reversed ones are left out). With two or more payments it is a **Consolidated Payment Receipt**.

## Branches (Branch 1, Branch 2, E-Commerce) and new layout

- **Opening page** shows three cards — Branch 1, Branch 2, E-Commerce. Tap one, then sign in.
- **Every job, enquiry and customer belongs to one branch.** Users only ever see their own branch's data (enforced on the server for every request). All data that existed before this change is Branch 1.
- **Inventory is shared** by all three branches.
- **Inventory by machine** — stock sits under each machine from the Production list (`lib/machines.js`): Material, Size, Quantity. Admin / manager can add more machines on the Inventory page; they also appear in the Production machine dropdown. Stock entered before this stays under *Not linked to a machine* until a machine is chosen with Edit.
- **Inventory reverse** — admin / manager can take out stock that was entered wrongly (quantity + reason). Every stock change is kept in `inventory_log` and appears in History and the stock report.
- **Who can open which branch:** Owner (admin) and Read-only logins can open any branch and switch with the branch switcher in the header / sidebar. Manager, Staff and Production logins belong to one branch; signing in on another branch is refused.
- **Logins:** Menu → User accounts → pick a Branch for each login. Moving a login to another branch (or deactivating it) signs it out immediately. All existing logins are Branch 1. `STAFF_USERS` also accepts a 4th part: `user:pass:role:b2` (`b1`, `b2`, `ec`).
- **IDs per branch:** Branch 1 keeps `J26000001` / `E26000001`; Branch 2 `J26B2000001` / `E26B2000001`; E-Commerce `J26EC000001` / `E26EC000001` — each counts from 1. Customer IDs stay shared (`C000001`).
- **Bills per branch (optional):** `BUSINESS_NAME_B2`, `BUSINESS_ADDRESS_B2`, `BUSINESS_PHONE_B2`, `BUSINESS_GSTIN_B2` (and `_EC`) override the default `BUSINESS_*` values on that branch's invoices, quotations and receipts.
- **Google Sheet** mirror now has a Branch column (first column) on both tabs.
- **Layout:** desktop gets a left sidebar (branch, sections, signed-in user); phones keep the bottom tab bar. The header always shows who is signed in, their role and branch.
