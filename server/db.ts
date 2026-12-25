import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const DEFAULT_DB_PATH = path.resolve(process.cwd(), 'data', 'new_express.db');
const resolvedDbPath = process.env.SQLITE_DB_PATH
  ? path.resolve(process.env.SQLITE_DB_PATH)
  : DEFAULT_DB_PATH;

const dbDir = path.dirname(resolvedDbPath);
if (!fs.existsSync(dbDir)) {
  fs.mkdirSync(dbDir, { recursive: true });
}

export const db = new DatabaseSync(resolvedDbPath);

export function getDbPath(): string {
  return resolvedDbPath;
}

export function initDb(): void {
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');

  // PostgreSQL-compatible normalized schema:
  // Replace INTEGER PRIMARY KEY AUTOINCREMENT with SERIAL / GENERATED ALWAYS AS IDENTITY
  // and TEXT timestamps with TIMESTAMPTZ when migrating to PostgreSQL.
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE COLLATE NOCASE,
      full_name TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('owner', 'staff')),
      password_hash TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS customers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      mobile TEXT NOT NULL UNIQUE,
      address TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
      updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    );

    CREATE TABLE IF NOT EXISTS garment_rates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE COLLATE NOCASE,
      category TEXT NOT NULL DEFAULT 'Everyday',
      rate_dry_clean REAL NOT NULL DEFAULT 0 CHECK (rate_dry_clean >= 0),
      rate_wash REAL NOT NULL DEFAULT 0 CHECK (rate_wash >= 0),
      rate_press REAL NOT NULL DEFAULT 0 CHECK (rate_press >= 0),
      is_active INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    );

    CREATE TABLE IF NOT EXISTS counters (
      name TEXT PRIMARY KEY,
      value INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS bills (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      bill_number INTEGER NOT NULL UNIQUE,
      customer_id INTEGER NOT NULL,
      customer_name TEXT NOT NULL,
      customer_mobile TEXT NOT NULL,
      customer_address TEXT NOT NULL DEFAULT '',
      bill_date TEXT NOT NULL,
      delivery_date TEXT NOT NULL,
      delivery_slot TEXT NOT NULL DEFAULT '',
      subtotal REAL NOT NULL DEFAULT 0 CHECK (subtotal >= 0),
      discount_type TEXT NOT NULL DEFAULT 'amount' CHECK (discount_type IN ('percent', 'amount')),
      discount_value REAL NOT NULL DEFAULT 0 CHECK (discount_value >= 0),
      discount_amount REAL NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
      total_amount REAL NOT NULL DEFAULT 0 CHECK (total_amount >= 0),
      amount_paid REAL NOT NULL DEFAULT 0 CHECK (amount_paid >= 0),
      balance_due REAL NOT NULL DEFAULT 0 CHECK (balance_due >= 0),
      payment_status TEXT NOT NULL DEFAULT 'unpaid' CHECK (payment_status IN ('paid', 'unpaid', 'partial')),
      order_status TEXT NOT NULL DEFAULT 'pending' CHECK (order_status IN ('pending', 'processing', 'ready', 'delivered', 'cancelled')),
      notes TEXT NOT NULL DEFAULT '',
      created_by_id INTEGER,
      created_by_name TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
      updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
      FOREIGN KEY (customer_id) REFERENCES customers(id),
      FOREIGN KEY (created_by_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS bill_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      bill_id INTEGER NOT NULL,
      serial_no INTEGER NOT NULL,
      garment_name TEXT NOT NULL,
      service_type TEXT NOT NULL CHECK (service_type IN ('dry_clean', 'wash', 'press')),
      quantity REAL NOT NULL CHECK (quantity > 0),
      rate REAL NOT NULL CHECK (rate >= 0),
      amount REAL NOT NULL CHECK (amount >= 0),
      FOREIGN KEY (bill_id) REFERENCES bills(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      bill_id INTEGER NOT NULL,
      amount REAL NOT NULL CHECK (amount > 0),
      method TEXT NOT NULL DEFAULT 'cash' CHECK (method IN ('cash', 'upi', 'card', 'bank')),
      note TEXT NOT NULL DEFAULT '',
      recorded_by_name TEXT NOT NULL DEFAULT '',
      recorded_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
      FOREIGN KEY (bill_id) REFERENCES bills(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_bills_date ON bills(bill_date);
    CREATE INDEX IF NOT EXISTS idx_bills_mobile ON bills(customer_mobile);
    CREATE INDEX IF NOT EXISTS idx_bills_order_status ON bills(order_status);
    CREATE INDEX IF NOT EXISTS idx_bills_payment_status ON bills(payment_status);
    CREATE INDEX IF NOT EXISTS idx_bill_items_bill_id ON bill_items(bill_id);
    CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);
  `);

  // Ensure monotonic bill number counter starts at 10202 so first allocated bill is 10203
  db.prepare(
    `INSERT OR IGNORE INTO counters (name, value) VALUES ('bill_number', 10202)`
  ).run();

  // Seed default garment rates only when the rate table is empty
  const rateCountRow = db.prepare('SELECT COUNT(*) AS count FROM garment_rates').get() as {
    count: number;
  };

  if (rateCountRow.count === 0) {
    const seedRates: Array<[string, string, number, number, number]> = [
      ['Shirt', 'Everyday', 70, 40, 20],
      ['T-Shirt', 'Everyday', 60, 35, 15],
      ['Trouser / Pant', 'Everyday', 80, 45, 20],
      ['Jeans', 'Everyday', 90, 50, 25],
      ['Kurta', 'Ethnic', 100, 55, 25],
      ['Pyjama', 'Ethnic', 60, 35, 15],
      ['Suit (2 Piece)', 'Formal', 280, 180, 70],
      ['Suit (3 Piece)', 'Formal', 350, 220, 90],
      ['Blazer / Coat', 'Formal', 220, 140, 55],
      ['Jacket / Windcheater', 'Winter', 220, 130, 45],
      ['Sweater / Cardigan', 'Winter', 130, 80, 35],
      ['Shawl', 'Winter', 120, 70, 30],
      ['Saree (Plain / Cotton)', 'Ethnic', 180, 100, 45],
      ['Saree (Silk / Heavy)', 'Ethnic', 280, 0, 70],
      ['Lehenga / Gown', 'Ethnic', 450, 0, 120],
      ['Dupatta / Stole', 'Ethnic', 70, 40, 20],
      ['Sherwani', 'Ethnic', 450, 0, 120],
      ['Blanket (Single)', 'Home', 280, 180, 0],
      ['Blanket (Double)', 'Home', 420, 260, 0],
      ['Quilt / Razai (Double)', 'Home', 480, 300, 0],
      ['Bedsheet (Single)', 'Home', 110, 70, 30],
      ['Bedsheet (Double)', 'Home', 160, 100, 45],
      ['Curtain (Per Panel)', 'Home', 180, 120, 40],
      ['Sofa Sheet / Cover (Set)', 'Home', 350, 220, 60],
      ['Carpet (Per Sq. Ft.)', 'Home', 35, 25, 0],
    ];

    const insertRate = db.prepare(`
      INSERT INTO garment_rates (name, category, rate_dry_clean, rate_wash, rate_press)
      VALUES (?, ?, ?, ?, ?)
    `);

    for (const row of seedRates) {
      insertRate.run(row[0], row[1], row[2], row[3], row[4]);
    }
  }

  // Prune expired sessions on boot
  db.prepare(`DELETE FROM sessions WHERE expires_at <= strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`).run();
}

export function runInTransaction<T>(fn: () => T): T {
  db.exec('BEGIN IMMEDIATE;');
  try {
    const result = fn();
    db.exec('COMMIT;');
    return result;
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}

export function peekNextBillNumber(): number {
  const row = db.prepare(`SELECT value FROM counters WHERE name = 'bill_number'`).get() as
    | { value: number }
    | undefined;
  return (row?.value ?? 10202) + 1;
}

export function allocateNextBillNumber(): number {
  db.prepare(`UPDATE counters SET value = value + 1 WHERE name = 'bill_number'`).run();
  const row = db.prepare(`SELECT value FROM counters WHERE name = 'bill_number'`).get() as {
    value: number;
  };
  return row.value;
}
