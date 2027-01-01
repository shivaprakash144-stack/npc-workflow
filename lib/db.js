// Built-in database (Neon Postgres over HTTP — works on Vercel serverless).
import { neon } from "@neondatabase/serverless";

let schemaReady = false;

export function sql() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("Database is not configured. Add DATABASE_URL in Vercel.");
  return neon(url);
}

export async function ensureSchema() {
  if (schemaReady) return;
  const q = sql();
  await q`CREATE TABLE IF NOT EXISTS customers (
    customer_id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    mobile TEXT DEFAULT '',
    company TEXT DEFAULT '',
    address TEXT DEFAULT '',
    gst TEXT DEFAULT '',
    created_at TIMESTAMPTZ DEFAULT now()
  )`;
  await q`CREATE TABLE IF NOT EXISTS enquiries (
    enquiry_id TEXT PRIMARY KEY,
    customer_id TEXT DEFAULT '',
    customer_name TEXT DEFAULT '',
    mobile TEXT DEFAULT '',
    product_type TEXT DEFAULT '',
    size_material TEXT DEFAULT '',
    quantity TEXT DEFAULT '',
    design_required TEXT DEFAULT 'No',
    ref_image TEXT DEFAULT '',
    est_price TEXT DEFAULT '',
    status TEXT DEFAULT 'New Enquiry',
    created_at TIMESTAMPTZ DEFAULT now()
  )`;
  await q`CREATE TABLE IF NOT EXISTS jobs (
    job_id TEXT PRIMARY KEY,
    enquiry_id TEXT DEFAULT '',
    customer_id TEXT DEFAULT '',
    customer_name TEXT DEFAULT '',
    mobile TEXT DEFAULT '',
    product_category TEXT DEFAULT '',
    quantity TEXT DEFAULT '',
    price TEXT DEFAULT '',
    advance TEXT DEFAULT '',
    payment_status TEXT DEFAULT 'No',
    order_date DATE DEFAULT CURRENT_DATE,
    delivery_date DATE,
    priority TEXT DEFAULT 'Normal',
    order_status TEXT DEFAULT 'Design Pending',
    designer_name TEXT DEFAULT '',
    design_file TEXT DEFAULT '',
    design_status TEXT DEFAULT '',
    machine_type TEXT DEFAULT '',
    work_type TEXT DEFAULT '',
    production_status TEXT DEFAULT '',
    delivery_method TEXT DEFAULT '',
    courier_name TEXT DEFAULT '',
    tracking_number TEXT DEFAULT '',
    delivery_status TEXT DEFAULT '',
    notes TEXT DEFAULT '',
    created_at TIMESTAMPTZ DEFAULT now()
  )`;
  // Upgrades for existing databases (safe to run every time)
  await q`ALTER TABLE jobs ADD COLUMN IF NOT EXISTS history TEXT DEFAULT '[]'`;
  await q`ALTER TABLE jobs ADD COLUMN IF NOT EXISTS production_complete BOOLEAN DEFAULT false`;
  await q`ALTER TABLE enquiries ADD COLUMN IF NOT EXISTS history TEXT DEFAULT '[]'`;
  await q`ALTER TABLE jobs ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT now()`;
  await q`ALTER TABLE enquiries ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT now()`;
  await q`ALTER TABLE jobs ADD COLUMN IF NOT EXISTS review_done BOOLEAN DEFAULT false`;
  await q`ALTER TABLE jobs ADD COLUMN IF NOT EXISTS design_required TEXT DEFAULT 'No'`;
  await q`ALTER TABLE jobs ADD COLUMN IF NOT EXISTS production_unit TEXT DEFAULT ''`;
  await q`ALTER TABLE jobs ADD COLUMN IF NOT EXISTS cancel_reason TEXT DEFAULT ''`;
  await q`ALTER TABLE enquiries ADD COLUMN IF NOT EXISTS designer_name TEXT DEFAULT ''`;
  await q`ALTER TABLE enquiries ADD COLUMN IF NOT EXISTS priority TEXT DEFAULT 'Normal'`;
  await q`ALTER TABLE enquiries ADD COLUMN IF NOT EXISTS enquiry_mode TEXT DEFAULT ''`;
  await q`ALTER TABLE enquiries ADD COLUMN IF NOT EXISTS cancel_reason TEXT DEFAULT ''`;
  await q`ALTER TABLE jobs ADD COLUMN IF NOT EXISTS size_material TEXT DEFAULT ''`;
  await q`ALTER TABLE jobs ADD COLUMN IF NOT EXISTS work_file_link TEXT DEFAULT ''`;
  await q`ALTER TABLE jobs ADD COLUMN IF NOT EXISTS product_type TEXT DEFAULT ''`;
  await q`ALTER TABLE enquiries ADD COLUMN IF NOT EXISTS product_category TEXT DEFAULT ''`;
  // Inventory: material (required), size (optional), quantity (required).
  // One row per machine + material + size combination (case-insensitive).
  await q`CREATE TABLE IF NOT EXISTS inventory (
    id SERIAL PRIMARY KEY,
    material TEXT NOT NULL,
    size TEXT NOT NULL DEFAULT '',
    quantity NUMERIC NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
  )`;
  await q`ALTER TABLE inventory ADD COLUMN IF NOT EXISTS machine TEXT NOT NULL DEFAULT ''`;
  // The index keeps its first name, so an older version of the app would leave it alone.
  await q`DO $$ BEGIN
    IF EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = current_schema() AND indexname = 'inventory_material_size_uq' AND indexdef NOT LIKE '%machine%') THEN
      DROP INDEX IF EXISTS inventory_material_size_uq;
    END IF;
    CREATE UNIQUE INDEX IF NOT EXISTS inventory_material_size_uq ON inventory (lower(machine), lower(material), lower(size));
  END $$`;
  // Machines added by a manager, on top of the Production list in lib/machines.js.
  await q`CREATE TABLE IF NOT EXISTS machines (
    name TEXT PRIMARY KEY,
    added_by TEXT DEFAULT '',
    created_at TIMESTAMPTZ DEFAULT now()
  )`;
  await q`CREATE UNIQUE INDEX IF NOT EXISTS machines_name_uq ON machines (lower(name))`;
  // Every stock change, with who / when / why. Items from before this start with their balance.
  await q`CREATE TABLE IF NOT EXISTS inventory_log (
    id SERIAL PRIMARY KEY,
    item_id INTEGER NOT NULL,
    material TEXT NOT NULL,
    size TEXT NOT NULL DEFAULT '',
    kind TEXT NOT NULL,
    change NUMERIC NOT NULL,
    balance NUMERIC NOT NULL,
    job_id TEXT DEFAULT '',
    reason TEXT DEFAULT '',
    by_user TEXT DEFAULT '',
    created_at TIMESTAMPTZ DEFAULT now()
  )`;
  await q`INSERT INTO inventory_log (item_id, material, size, kind, change, balance, by_user)
    SELECT i.id, i.material, i.size, 'Opening balance', i.quantity, i.quantity, 'system' FROM inventory i
    WHERE NOT EXISTS (SELECT 1 FROM inventory_log l WHERE l.item_id = i.id)`;
  // One-time fresh start asked for on 1 Jan 2027: stock entered before then leaves Inventory
  // (machines stay). Nothing is lost: each row is kept in inventory_cleared, and a row copied
  // back from there is not cleared again.
  await q`CREATE TABLE IF NOT EXISTS inventory_cleared (
    id INTEGER PRIMARY KEY,
    machine TEXT NOT NULL DEFAULT '',
    material TEXT NOT NULL,
    size TEXT NOT NULL DEFAULT '',
    quantity NUMERIC NOT NULL,
    created_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ,
    cleared_at TIMESTAMPTZ DEFAULT now()
  )`;
  await q`WITH d AS (
      DELETE FROM inventory i WHERE i.created_at < '2027-01-01T15:57:00Z'
        AND NOT EXISTS (SELECT 1 FROM inventory_cleared c WHERE c.id = i.id)
      RETURNING id, machine, material, size, quantity, created_at, updated_at
    ), l AS (
      INSERT INTO inventory_log (item_id, material, size, kind, change, balance, reason, by_user)
      SELECT id, material, size, 'Cleared', -quantity, 0, 'Inventory restarted', 'system' FROM d
    ) INSERT INTO inventory_cleared (id, machine, material, size, quantity, created_at, updated_at)
      SELECT id, machine, material, size, quantity, created_at, updated_at FROM d`;
  // A job card can point at one inventory item. inv_applied_* remember how much
  // stock this job has actually taken, so edits / cancels give the right amount back.
  await q`ALTER TABLE jobs ADD COLUMN IF NOT EXISTS inv_item_id INTEGER`;
  await q`ALTER TABLE jobs ADD COLUMN IF NOT EXISTS inv_applied_item_id INTEGER`;
  await q`ALTER TABLE jobs ADD COLUMN IF NOT EXISTS inv_applied_qty NUMERIC DEFAULT 0`;
  // Payment details (total, advance, mode, transaction / cheque number); balance is calculated.
  await q`ALTER TABLE jobs ADD COLUMN IF NOT EXISTS total_amount NUMERIC`;
  await q`ALTER TABLE jobs ADD COLUMN IF NOT EXISTS advance_paid NUMERIC`;
  await q`ALTER TABLE jobs ADD COLUMN IF NOT EXISTS payment_mode TEXT DEFAULT ''`;
  await q`ALTER TABLE jobs ADD COLUMN IF NOT EXISTS payment_ref TEXT DEFAULT ''`;
  await q`ALTER TABLE jobs ADD COLUMN IF NOT EXISTS discount NUMERIC DEFAULT 0`;
  // Multiple payments per job + GST / Non-GST bill type.
  await q`ALTER TABLE jobs ADD COLUMN IF NOT EXISTS bill_type TEXT DEFAULT 'Non-GST'`;
  await q`CREATE TABLE IF NOT EXISTS payments (
    id SERIAL PRIMARY KEY,
    job_id TEXT NOT NULL,
    amount NUMERIC NOT NULL,
    mode TEXT DEFAULT '',
    ref TEXT DEFAULT '',
    paid_at TIMESTAMPTZ DEFAULT now(),
    received_by TEXT DEFAULT '',
    receipt_no TEXT DEFAULT '',
    token TEXT DEFAULT '',
    wa_status TEXT DEFAULT ''
  )`;
  await q`CREATE INDEX IF NOT EXISTS payments_job_idx ON payments (job_id)`;
  // One-time carry-over of the earlier single "advance" into the new payment list.
  await q`INSERT INTO payments (job_id, amount, mode, ref, received_by, token)
    SELECT j.job_id, j.advance_paid, COALESCE(j.payment_mode, ''), COALESCE(j.payment_ref, ''), 'migrated',
           substr(replace(gen_random_uuid()::text, '-', ''), 1, 24)
    FROM jobs j WHERE COALESCE(j.advance_paid, 0) > 0
      AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.job_id = j.job_id)`;
  await q`UPDATE payments SET receipt_no = 'RCP-' || lpad(id::text, 6, '0') WHERE receipt_no = ''`;
  await q`UPDATE payments SET token = substr(replace(gen_random_uuid()::text, '-', ''), 1, 24) WHERE token = ''`;
  // Wrong payments are reversed, never deleted. proof_id = the saved screenshot / PDF.
  await q`ALTER TABLE payments ADD COLUMN IF NOT EXISTS reversed_at TIMESTAMPTZ`;
  await q`ALTER TABLE payments ADD COLUMN IF NOT EXISTS reversed_by TEXT DEFAULT ''`;
  await q`ALTER TABLE payments ADD COLUMN IF NOT EXISTS reverse_reason TEXT DEFAULT ''`;
  await q`ALTER TABLE payments ADD COLUMN IF NOT EXISTS proof_id TEXT DEFAULT ''`;
  await q`ALTER TABLE payments ADD COLUMN IF NOT EXISTS note TEXT DEFAULT ''`;
  await q`CREATE TABLE IF NOT EXISTS payment_proofs (
    id TEXT PRIMARY KEY,
    branch TEXT NOT NULL,
    content_type TEXT NOT NULL,
    blob_url TEXT DEFAULT '',
    data_b64 TEXT DEFAULT '',
    uploaded_by TEXT DEFAULT '',
    created_at TIMESTAMPTZ DEFAULT now()
  )`;
  // Jobs still marked "No" although money was received → Partially Paid / Yes.
  await q`UPDATE jobs SET payment_status = CASE
      WHEN COALESCE(total_amount, 0) > 0
        AND advance_paid + 0.001 >= round((total_amount - COALESCE(discount, 0)) * (CASE WHEN bill_type = 'GST' THEN 1.18 ELSE 1 END), 2) THEN 'Yes'
      ELSE 'Partially Paid' END
    WHERE COALESCE(advance_paid, 0) > 0 AND COALESCE(payment_status, 'No') IN ('No', '')`;
  // Branches: Branch 1 (b1), Branch 2 (b2), E-Commerce (ec). Existing data = Branch 1.
  await q`ALTER TABLE jobs ADD COLUMN IF NOT EXISTS branch TEXT DEFAULT 'b1'`;
  await q`ALTER TABLE enquiries ADD COLUMN IF NOT EXISTS branch TEXT DEFAULT 'b1'`;
  await q`ALTER TABLE customers ADD COLUMN IF NOT EXISTS branch TEXT DEFAULT 'b1'`;
  await q`CREATE INDEX IF NOT EXISTS jobs_branch_idx ON jobs (branch)`;
  await q`CREATE INDEX IF NOT EXISTS enquiries_branch_idx ON enquiries (branch)`;
  await q`CREATE TABLE IF NOT EXISTS sessions (
    username TEXT PRIMARY KEY,
    token_id TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT now()
  )`;
  await q`CREATE TABLE IF NOT EXISTS users (
    username TEXT PRIMARY KEY,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'staff',
    active BOOLEAN DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
  )`;
  await q`ALTER TABLE users ADD COLUMN IF NOT EXISTS branch TEXT DEFAULT 'b1'`;
  await seedUsersFromEnvOnce(q);
  schemaReady = true;
}

// One-time migration: the first time the `users` table is empty, copy every
// account out of the STAFF_USERS env var so logins keep working right after
// this feature deploys. After this, accounts are managed in-app (Menu → User
// accounts) and STAFF_USERS is only a fallback if the DB is unreachable.
async function seedUsersFromEnvOnce(q) {
  try {
    const existing = await q`SELECT COUNT(*)::int AS n FROM users`;
    if (existing[0]?.n > 0) return;
    const { hashPassword } = await import("./auth");
    const raw = process.env.STAFF_USERS || "admin:admin123:owner";
    for (const entry of raw.split(",")) {
      const parts = entry.split(":");
      if (parts.length < 2) continue;
      const u = parts[0].trim().toLowerCase();
      const p = parts[1].trim();
      let role = (parts[2] || "").trim().toLowerCase();
      if (role === "admin") role = "owner";
      if (!["owner", "manager", "staff", "production", "viewer"].includes(role)) role = "staff";
      const branch = ["b1", "b2", "ec"].includes((parts[3] || "").trim().toLowerCase()) ? (parts[3] || "").trim().toLowerCase() : "b1";
      if (!u || !p) continue;
      const hash = hashPassword(p);
      await q`INSERT INTO users (username, password_hash, role, active, branch)
        VALUES (${u}, ${hash}, ${role}, true, ${branch})
        ON CONFLICT (username) DO NOTHING`;
    }
  } catch {
    // Non-fatal — STAFF_USERS keeps working as a fallback either way
  }
}

// Auto-cancel enquiries that have had no changes (no edits) in 30 days.
// Runs on every enquiries load — self-healing, no separate cron needed.
// "Confirmed" and already-"Cancelled" enquiries are left alone.
export async function autoCancelStaleEnquiries(q) {
  try {
    const { entry, parseHistory } = await import("./history");
    const stale = await q`SELECT enquiry_id, history FROM enquiries
      WHERE status NOT IN ('Cancelled', 'Confirmed')
      AND updated_at < now() - interval '30 days'`;
    for (const row of stale) {
      const history = parseHistory(row.history);
      history.push(entry("system", "Enquiry auto-cancelled — no changes made in 30 days"));
      await q`UPDATE enquiries SET status='Cancelled', cancel_reason='Auto-cancelled after 30 days with no changes', history=${JSON.stringify(history)}, updated_at=now() WHERE enquiry_id=${row.enquiry_id}`;
    }
  } catch {
    // Non-fatal — the list still loads even if the sweep fails
  }
}

// ---- Auto IDs (Indian financial year) ----
// Prefix follows the financial year: J26 = Apr 1 2026 to Mar 31 2027.
// It changes to J27 on April 1, 2027 (NOT on Jan 1) and numbering restarts.
export function financialYearYY(d = new Date()) {
  const fy = d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1; // month 3 = April
  return String(fy).slice(-2);
}

// Per-branch numbering: Branch 1 keeps J26000001 / E26000001,
// Branch 2 → J26B2000001, E-Commerce → J26EC000001 (each counts from 1).
const BRANCH_TAG = { b1: "", b2: "B2", ec: "EC" };

export async function nextJobId(q, branch = "b1") {
  const prefix = `J${financialYearYY()}${BRANCH_TAG[branch] || ""}`;
  const pattern = `^${prefix}[0-9]{6}$`;
  const rows = await q`SELECT job_id FROM jobs WHERE job_id ~ ${pattern} ORDER BY job_id DESC LIMIT 1`;
  const n = rows.length ? parseInt(rows[0].job_id.slice(prefix.length), 10) + 1 : 1;
  return prefix + String(n).padStart(6, "0");
}

export async function nextEnquiryId(q, branch = "b1") {
  const prefix = `E${financialYearYY()}${BRANCH_TAG[branch] || ""}`;
  const pattern = `^${prefix}[0-9]{6}$`;
  const rows = await q`SELECT enquiry_id FROM enquiries WHERE enquiry_id ~ ${pattern} ORDER BY enquiry_id DESC LIMIT 1`;
  const n = rows.length ? parseInt(rows[0].enquiry_id.slice(prefix.length), 10) + 1 : 1;
  return prefix + String(n).padStart(6, "0");
}

export async function nextCustomerId(q) {
  const rows = await q`SELECT customer_id FROM customers WHERE customer_id LIKE 'C%' ORDER BY customer_id DESC LIMIT 1`;
  const n = rows.length ? parseInt(rows[0].customer_id.slice(1), 10) + 1 : 1;
  return "C" + String(n).padStart(6, "0");
}
