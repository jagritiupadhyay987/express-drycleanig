import { Router } from 'express';
import type { Request, Response } from 'express';
import {
  db,
  peekNextBillNumber,
  allocateNextBillNumber,
  runInTransaction,
} from './db.ts';
import {
  type AuthedRequest,
  checkLoginRateLimit,
  clearLoginRateLimit,
  createSession,
  getOwnerEnvConfig,
  hasAnyUser,
  hashPassword,
  requireAuth,
  requireOwner,
  revokeSession,
  revokeUserSessions,
  verifyPassword,
} from './auth.ts';
import {
  ALLOWED_ORDER_STATUSES,
  ALLOWED_PAYMENT_METHODS,
  derivePaymentStatus,
  isIsoDate,
  normalizeMobile,
  recalculateBillTotals,
  roundMoney,
  type OrderStatus,
  type PaymentMethod,
} from './billing.ts';

export const apiRouter = Router();

function todayIso(): string {
  // Format local IST date (Asia/Kolkata) cleanly for Gurugram shop operations
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(new Date());
}

function monthStartIso(refDate: string): string {
  return `${refDate.slice(0, 7)}-01`;
}

function mapRateRow(row: Record<string, unknown>) {
  return {
    id: Number(row.id),
    name: String(row.name),
    category: String(row.category),
    rateDryClean: Number(row.rate_dry_clean),
    rateWash: Number(row.rate_wash),
    ratePress: Number(row.rate_press),
    isActive: Number(row.is_active) === 1,
    updatedAt: String(row.updated_at),
  };
}

function mapCustomerRow(row: Record<string, unknown>) {
  return {
    id: Number(row.id),
    name: String(row.name),
    mobile: String(row.mobile),
    address: String(row.address ?? ''),
    notes: String(row.notes ?? ''),
    billCount: Number(row.bill_count ?? 0),
    totalSpent: roundMoney(Number(row.total_spent ?? 0)),
    totalDue: roundMoney(Number(row.total_due ?? 0)),
    lastBillDate: row.last_bill_date ? String(row.last_bill_date) : null,
    createdAt: String(row.created_at),
  };
}

function mapBillSummary(row: Record<string, unknown>) {
  return {
    id: Number(row.id),
    billNumber: Number(row.bill_number),
    customerId: Number(row.customer_id),
    customerName: String(row.customer_name),
    customerMobile: String(row.customer_mobile),
    customerAddress: String(row.customer_address ?? ''),
    billDate: String(row.bill_date),
    deliveryDate: String(row.delivery_date),
    deliverySlot: String(row.delivery_slot ?? ''),
    subtotal: roundMoney(Number(row.subtotal)),
    discountType: String(row.discount_type) as 'percent' | 'amount',
    discountValue: roundMoney(Number(row.discount_value)),
    discountAmount: roundMoney(Number(row.discount_amount)),
    totalAmount: roundMoney(Number(row.total_amount)),
    amountPaid: roundMoney(Number(row.amount_paid)),
    balanceDue: roundMoney(Number(row.balance_due)),
    paymentStatus: String(row.payment_status) as 'paid' | 'unpaid' | 'partial',
    orderStatus: String(row.order_status) as OrderStatus,
    notes: String(row.notes ?? ''),
    itemCount: Number(row.item_count ?? 0),
    createdByName: String(row.created_by_name ?? ''),
    createdAt: String(row.created_at),
  };
}

function loadBillDetail(billId: number) {
  const billRow = db
    .prepare(
      `
      SELECT b.*, (SELECT COUNT(*) FROM bill_items bi WHERE bi.bill_id = b.id) AS item_count
      FROM bills b
      WHERE b.id = ?
    `
    )
    .get(billId) as Record<string, unknown> | undefined;

  if (!billRow) return null;

  const itemRows = db
    .prepare(
      `
      SELECT id, serial_no, garment_name, service_type, quantity, rate, amount
      FROM bill_items
      WHERE bill_id = ?
      ORDER BY serial_no ASC
    `
    )
    .all(billId) as Array<Record<string, unknown>>;

  const paymentRows = db
    .prepare(
      `
      SELECT id, amount, method, note, recorded_by_name, recorded_at
      FROM payments
      WHERE bill_id = ?
      ORDER BY recorded_at DESC, id DESC
    `
    )
    .all(billId) as Array<Record<string, unknown>>;

  return {
    ...mapBillSummary(billRow),
    items: itemRows.map((i) => ({
      id: Number(i.id),
      serialNo: Number(i.serial_no),
      garmentName: String(i.garment_name),
      serviceType: String(i.service_type) as 'dry_clean' | 'wash' | 'press',
      quantity: Number(i.quantity),
      rate: roundMoney(Number(i.rate)),
      amount: roundMoney(Number(i.amount)),
    })),
    payments: paymentRows.map((p) => ({
      id: Number(p.id),
      amount: roundMoney(Number(p.amount)),
      method: String(p.method) as PaymentMethod,
      note: String(p.note ?? ''),
      recordedByName: String(p.recorded_by_name ?? ''),
      recordedAt: String(p.recorded_at),
    })),
  };
}

// ---------------------------------------------------------------------------
// Public Auth Routes
// ---------------------------------------------------------------------------

apiRouter.get('/auth/status', (_req: Request, res: Response) => {
  const envOwner = getOwnerEnvConfig();
  res.json({
    needsSetup: !hasAnyUser() && !envOwner,
    envOwnerConfigured: Boolean(envOwner),
  });
});

apiRouter.post('/auth/setup', (req: Request, res: Response) => {
  if (getOwnerEnvConfig() || hasAnyUser()) {
    res.status(403).json({ error: 'Owner account is already set up. Please sign in.' });
    return;
  }

  const fullName = typeof req.body?.fullName === 'string' ? req.body.fullName.trim() : '';
  const username =
    typeof req.body?.username === 'string' ? req.body.username.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (fullName.length < 2 || fullName.length > 80) {
    res.status(400).json({ error: 'Enter a valid owner name (2–80 characters).' });
    return;
  }
  if (!/^[a-z0-9._-]{3,40}$/.test(username)) {
    res.status(400).json({
      error: 'Username must be 3–40 characters (letters, numbers, dots, underscores, or hyphens).',
    });
    return;
  }
  if (password.length < 6 || password.length > 128) {
    res.status(400).json({ error: 'Password must be at least 6 characters.' });
    return;
  }

  const passwordHash = hashPassword(password);

  try {
    const result = runInTransaction(() => {
      const countRow = db.prepare(`SELECT COUNT(*) AS count FROM users`).get() as {
        count: number;
      };
      if (countRow.count > 0) {
        return null;
      }
      const insert = db
        .prepare(
          `INSERT INTO users (username, full_name, role, password_hash, is_active) VALUES (?, ?, 'owner', ?, 1)`
        )
        .run(username, fullName, passwordHash);
      const userId = Number(insert.lastInsertRowid);
      const session = createSession(userId);
      return { userId, session };
    });

    if (!result) {
      res.status(403).json({ error: 'Owner account was already created.' });
      return;
    }

    res.status(201).json({
      token: result.session.token,
      expiresAt: result.session.expiresAt,
      user: {
        id: result.userId,
        username,
        fullName,
        role: 'owner',
        isActive: true,
      },
    });
  } catch (err) {
    console.error('Setup error:', err);
    res.status(500).json({ error: 'Could not create owner account.' });
  }
});

apiRouter.post('/auth/login', (req: Request, res: Response) => {
  const username =
    typeof req.body?.username === 'string' ? req.body.username.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!username || !password) {
    res.status(400).json({ error: 'Enter both username and password.' });
    return;
  }

  const rateKey = `${req.ip || 'unknown'}:${username}`;
  if (!checkLoginRateLimit(rateKey)) {
    res.status(429).json({
      error: 'Too many failed sign-in attempts. Please wait a few minutes and try again.',
    });
    return;
  }

  const row = db
    .prepare(
      `SELECT id, username, full_name, role, password_hash, is_active FROM users WHERE username = ?`
    )
    .get(username) as
    | {
        id: number;
        username: string;
        full_name: string;
        role: 'owner' | 'staff';
        password_hash: string;
        is_active: number;
      }
    | undefined;

  if (!row || row.is_active !== 1 || !verifyPassword(password, row.password_hash)) {
    res.status(401).json({ error: 'Invalid username or password.' });
    return;
  }

  clearLoginRateLimit(rateKey);
  const session = createSession(row.id);

  res.json({
    token: session.token,
    expiresAt: session.expiresAt,
    user: {
      id: row.id,
      username: row.username,
      fullName: row.full_name,
      role: row.role,
      isActive: true,
    },
  });
});

// ---------------------------------------------------------------------------
// Authenticated Routes Below
// ---------------------------------------------------------------------------

apiRouter.use(requireAuth);

apiRouter.get('/auth/me', (req: AuthedRequest, res: Response) => {
  res.json({ user: req.user });
});

apiRouter.post('/auth/logout', (req: AuthedRequest, res: Response) => {
  if (req.sessionTokenHash) {
    revokeSession(req.sessionTokenHash);
  }
  res.json({ ok: true });
});

apiRouter.post('/auth/change-password', (req: AuthedRequest, res: Response) => {
  const currentPassword =
    typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
  const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

  if (newPassword.length < 6 || newPassword.length > 128) {
    res.status(400).json({ error: 'New password must be at least 6 characters.' });
    return;
  }

  const row = db
    .prepare(`SELECT password_hash FROM users WHERE id = ?`)
    .get(req.user!.id) as { password_hash: string } | undefined;

  if (!row || !verifyPassword(currentPassword, row.password_hash)) {
    res.status(400).json({ error: 'Current password is incorrect.' });
    return;
  }

  const newHash = hashPassword(newPassword);
  db.prepare(`UPDATE users SET password_hash = ? WHERE id = ?`).run(newHash, req.user!.id);
  res.json({ ok: true });
});

// ---------------------------------------------------------------------------
// Dashboard Route
// ---------------------------------------------------------------------------

apiRouter.get('/dashboard', (_req: AuthedRequest, res: Response) => {
  const today = todayIso();
  const monthStart = monthStartIso(today);

  const dailyRow = db
    .prepare(
      `
      SELECT COUNT(*) AS count, COALESCE(SUM(total_amount), 0) AS sales, COALESCE(SUM(amount_paid), 0) AS collected
      FROM bills
      WHERE bill_date = ? AND order_status != 'cancelled'
    `
    )
    .get(today) as { count: number; sales: number; collected: number };

  const monthlyRow = db
    .prepare(
      `
      SELECT COUNT(*) AS count, COALESCE(SUM(total_amount), 0) AS revenue, COALESCE(SUM(amount_paid), 0) AS collected
      FROM bills
      WHERE bill_date >= ? AND bill_date <= ? AND order_status != 'cancelled'
    `
    )
    .get(monthStart, today) as { count: number; revenue: number; collected: number };

  const pendingRow = db
    .prepare(
      `
      SELECT
        COUNT(CASE WHEN order_status IN ('pending', 'processing', 'ready') THEN 1 END) AS open_orders,
        COUNT(CASE WHEN order_status = 'pending' THEN 1 END) AS pending_count,
        COUNT(CASE WHEN order_status = 'processing' THEN 1 END) AS processing_count,
        COUNT(CASE WHEN order_status = 'ready' THEN 1 END) AS ready_count,
        COUNT(CASE WHEN delivery_date = ? AND order_status IN ('pending', 'processing', 'ready') THEN 1 END) AS due_today
      FROM bills
    `
    )
    .get(today) as {
    open_orders: number;
    pending_count: number;
    processing_count: number;
    ready_count: number;
    due_today: number;
  };

  const dueRow = db
    .prepare(
      `
      SELECT COUNT(*) AS count, COALESCE(SUM(balance_due), 0) AS total_due
      FROM bills
      WHERE balance_due > 0 AND order_status != 'cancelled'
    `
    )
    .get() as { count: number; total_due: number };

  // Build 7-day sales series ending today
  const sevenDays: Array<{ date: string; label: string; sales: number; count: number }> = [];
  const baseDate = new Date(`${today}T00:00:00Z`);
  for (let offset = 6; offset >= 0; offset -= 1) {
    const d = new Date(baseDate.getTime() - offset * 86400000);
    const iso = d.toISOString().slice(0, 10);
    const label = d.toLocaleDateString('en-IN', {
      weekday: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    });
    const r = db
      .prepare(
        `
        SELECT COUNT(*) AS count, COALESCE(SUM(total_amount), 0) AS sales
        FROM bills
        WHERE bill_date = ? AND order_status != 'cancelled'
      `
      )
      .get(iso) as { count: number; sales: number };
    sevenDays.push({
      date: iso,
      label,
      sales: roundMoney(Number(r.sales)),
      count: Number(r.count),
    });
  }

  const recentBills = db
    .prepare(
      `
      SELECT b.*, (SELECT COUNT(*) FROM bill_items bi WHERE bi.bill_id = b.id) AS item_count
      FROM bills b
      ORDER BY b.bill_number DESC
      LIMIT 8
    `
    )
    .all() as Array<Record<string, unknown>>;

  const readyQueue = db
    .prepare(
      `
      SELECT b.*, (SELECT COUNT(*) FROM bill_items bi WHERE bi.bill_id = b.id) AS item_count
      FROM bills b
      WHERE b.order_status IN ('ready', 'pending', 'processing')
      ORDER BY b.delivery_date ASC, b.bill_number ASC
      LIMIT 6
    `
    )
    .all() as Array<Record<string, unknown>>;

  res.json({
    today,
    nextBillNumber: peekNextBillNumber(),
    dailySales: roundMoney(Number(dailyRow.sales)),
    dailyCollected: roundMoney(Number(dailyRow.collected)),
    dailyBills: Number(dailyRow.count),
    monthlyRevenue: roundMoney(Number(monthlyRow.revenue)),
    monthlyCollected: roundMoney(Number(monthlyRow.collected)),
    monthlyBills: Number(monthlyRow.count),
    openOrders: Number(pendingRow.open_orders),
    statusBreakdown: {
      pending: Number(pendingRow.pending_count),
      processing: Number(pendingRow.processing_count),
      ready: Number(pendingRow.ready_count),
      dueToday: Number(pendingRow.due_today),
    },
    moneyDue: roundMoney(Number(dueRow.total_due)),
    unpaidBillsCount: Number(dueRow.count),
    sevenDaySales: sevenDays,
    recentBills: recentBills.map(mapBillSummary),
    deliveryQueue: readyQueue.map(mapBillSummary),
  });
});

// ---------------------------------------------------------------------------
// Customer Routes
// ---------------------------------------------------------------------------

apiRouter.get('/customers', (req: AuthedRequest, res: Response) => {
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';

  const baseQuery = `
    SELECT
      c.*,
      COUNT(CASE WHEN b.order_status != 'cancelled' THEN 1 END) AS bill_count,
      COALESCE(SUM(CASE WHEN b.order_status != 'cancelled' THEN b.total_amount ELSE 0 END), 0) AS total_spent,
      COALESCE(SUM(CASE WHEN b.order_status != 'cancelled' THEN b.balance_due ELSE 0 END), 0) AS total_due,
      MAX(CASE WHEN b.order_status != 'cancelled' THEN b.bill_date END) AS last_bill_date
    FROM customers c
    LEFT JOIN bills b ON b.customer_id = c.id
  `;

  let rows: Array<Record<string, unknown>>;
  if (search) {
    const like = `%${search}%`;
    rows = db
      .prepare(
        `
        ${baseQuery}
        WHERE c.name LIKE ? OR c.mobile LIKE ? OR c.address LIKE ?
        GROUP BY c.id
        ORDER BY c.updated_at DESC, c.name ASC
        LIMIT 200
      `
      )
      .all(like, like, like) as Array<Record<string, unknown>>;
  } else {
    rows = db
      .prepare(
        `
        ${baseQuery}
        GROUP BY c.id
        ORDER BY c.updated_at DESC, c.name ASC
        LIMIT 200
      `
      )
      .all() as Array<Record<string, unknown>>;
  }

  res.json({ customers: rows.map(mapCustomerRow) });
});

apiRouter.get('/customers/lookup', (req: AuthedRequest, res: Response) => {
  const rawMobile = typeof req.query.mobile === 'string' ? req.query.mobile : '';
  const digits = rawMobile.replace(/\D/g, '');
  if (digits.length < 4) {
    res.json({ customer: null, matches: [] });
    return;
  }

  const normalized = normalizeMobile(rawMobile);
  const exact = normalized
    ? (db.prepare(`SELECT * FROM customers WHERE mobile = ?`).get(normalized) as
        | Record<string, unknown>
        | undefined)
    : undefined;

  const matches = db
    .prepare(
      `SELECT * FROM customers WHERE mobile LIKE ? ORDER BY updated_at DESC LIMIT 6`
    )
    .all(`%${digits}%`) as Array<Record<string, unknown>>;

  res.json({
    customer: exact ? mapCustomerRow(exact) : null,
    matches: matches.map(mapCustomerRow),
  });
});

apiRouter.post('/customers', (req: AuthedRequest, res: Response) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const mobile = normalizeMobile(req.body?.mobile);
  const address = typeof req.body?.address === 'string' ? req.body.address.trim() : '';
  const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim() : '';

  if (name.length < 2 || name.length > 120) {
    res.status(400).json({ error: 'Enter a valid customer name.' });
    return;
  }
  if (!mobile) {
    res.status(400).json({ error: 'Enter a valid 10-digit mobile number.' });
    return;
  }

  const existing = db.prepare(`SELECT id FROM customers WHERE mobile = ?`).get(mobile) as
    | { id: number }
    | undefined;
  if (existing) {
    res.status(409).json({ error: 'A customer with this mobile number already exists.' });
    return;
  }

  const insert = db
    .prepare(
      `INSERT INTO customers (name, mobile, address, notes) VALUES (?, ?, ?, ?)`
    )
    .run(name, mobile, address.slice(0, 300), notes.slice(0, 300));

  const row = db
    .prepare(`SELECT * FROM customers WHERE id = ?`)
    .get(Number(insert.lastInsertRowid)) as Record<string, unknown>;
  res.status(201).json({ customer: mapCustomerRow(row) });
});

apiRouter.put('/customers/:id', (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid customer ID.' });
    return;
  }

  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const mobile = normalizeMobile(req.body?.mobile);
  const address = typeof req.body?.address === 'string' ? req.body.address.trim() : '';
  const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim() : '';

  if (name.length < 2 || name.length > 120) {
    res.status(400).json({ error: 'Enter a valid customer name.' });
    return;
  }
  if (!mobile) {
    res.status(400).json({ error: 'Enter a valid 10-digit mobile number.' });
    return;
  }

  const existing = db.prepare(`SELECT id FROM customers WHERE id = ?`).get(id) as
    | { id: number }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Customer not found.' });
    return;
  }

  const conflict = db
    .prepare(`SELECT id FROM customers WHERE mobile = ? AND id != ?`)
    .get(mobile, id) as { id: number } | undefined;
  if (conflict) {
    res.status(409).json({ error: 'Another customer already uses this mobile number.' });
    return;
  }

  db.prepare(
    `
    UPDATE customers
    SET name = ?, mobile = ?, address = ?, notes = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
    WHERE id = ?
  `
  ).run(name, mobile, address.slice(0, 300), notes.slice(0, 300), id);

  const row = db.prepare(`SELECT * FROM customers WHERE id = ?`).get(id) as Record<
    string,
    unknown
  >;
  res.json({ customer: mapCustomerRow(row) });
});

apiRouter.get('/customers/:id/bills', (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid customer ID.' });
    return;
  }

  const rows = db
    .prepare(
      `
      SELECT b.*, (SELECT COUNT(*) FROM bill_items bi WHERE bi.bill_id = b.id) AS item_count
      FROM bills b
      WHERE b.customer_id = ?
      ORDER BY b.bill_number DESC
    `
    )
    .all(id) as Array<Record<string, unknown>>;

  res.json({ bills: rows.map(mapBillSummary) });
});

// ---------------------------------------------------------------------------
// Garment Rate List Routes
// ---------------------------------------------------------------------------

apiRouter.get('/rates', (req: AuthedRequest, res: Response) => {
  const includeInactive = req.query.includeInactive === 'true';
  const rows = (
    includeInactive
      ? db.prepare(`SELECT * FROM garment_rates ORDER BY category ASC, name ASC`).all()
      : db
          .prepare(
            `SELECT * FROM garment_rates WHERE is_active = 1 ORDER BY category ASC, name ASC`
          )
          .all()
  ) as Array<Record<string, unknown>>;
  res.json({ rates: rows.map(mapRateRow) });
});

apiRouter.post('/rates', (req: AuthedRequest, res: Response) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const category =
    typeof req.body?.category === 'string' && req.body.category.trim()
      ? req.body.category.trim().slice(0, 40)
      : 'Everyday';
  const rateDryClean = Number(req.body?.rateDryClean ?? 0);
  const rateWash = Number(req.body?.rateWash ?? 0);
  const ratePress = Number(req.body?.ratePress ?? 0);

  if (name.length < 2 || name.length > 80) {
    res.status(400).json({ error: 'Enter a valid garment name.' });
    return;
  }
  if (
    !Number.isFinite(rateDryClean) ||
    rateDryClean < 0 ||
    !Number.isFinite(rateWash) ||
    rateWash < 0 ||
    !Number.isFinite(ratePress) ||
    ratePress < 0
  ) {
    res.status(400).json({ error: 'Rates must be valid non-negative numbers.' });
    return;
  }

  try {
    const insert = db
      .prepare(
        `
        INSERT INTO garment_rates (name, category, rate_dry_clean, rate_wash, rate_press, is_active)
        VALUES (?, ?, ?, ?, ?, 1)
      `
      )
      .run(name, category, roundMoney(rateDryClean), roundMoney(rateWash), roundMoney(ratePress));
    const row = db
      .prepare(`SELECT * FROM garment_rates WHERE id = ?`)
      .get(Number(insert.lastInsertRowid)) as Record<string, unknown>;
    res.status(201).json({ rate: mapRateRow(row) });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg.includes('UNIQUE')) {
      res.status(409).json({ error: 'A garment with this name already exists in the rate list.' });
      return;
    }
    res.status(500).json({ error: 'Could not add garment rate.' });
  }
});

apiRouter.put('/rates/:id', (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid rate ID.' });
    return;
  }

  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const category =
    typeof req.body?.category === 'string' && req.body.category.trim()
      ? req.body.category.trim().slice(0, 40)
      : 'Everyday';
  const rateDryClean = Number(req.body?.rateDryClean ?? 0);
  const rateWash = Number(req.body?.rateWash ?? 0);
  const ratePress = Number(req.body?.ratePress ?? 0);
  const isActive = req.body?.isActive === false ? 0 : 1;

  if (name.length < 2 || name.length > 80) {
    res.status(400).json({ error: 'Enter a valid garment name.' });
    return;
  }
  if (
    !Number.isFinite(rateDryClean) ||
    rateDryClean < 0 ||
    !Number.isFinite(rateWash) ||
    rateWash < 0 ||
    !Number.isFinite(ratePress) ||
    ratePress < 0
  ) {
    res.status(400).json({ error: 'Rates must be valid non-negative numbers.' });
    return;
  }

  try {
    const info = db
      .prepare(
        `
        UPDATE garment_rates
        SET name = ?, category = ?, rate_dry_clean = ?, rate_wash = ?, rate_press = ?, is_active = ?,
            updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        WHERE id = ?
      `
      )
      .run(
        name,
        category,
        roundMoney(rateDryClean),
        roundMoney(rateWash),
        roundMoney(ratePress),
        isActive,
        id
      );

    if (Number(info.changes) === 0) {
      res.status(404).json({ error: 'Garment rate not found.' });
      return;
    }

    const row = db.prepare(`SELECT * FROM garment_rates WHERE id = ?`).get(id) as Record<
      string,
      unknown
    >;
    res.json({ rate: mapRateRow(row) });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg.includes('UNIQUE')) {
      res.status(409).json({ error: 'Another garment already has this name.' });
      return;
    }
    res.status(500).json({ error: 'Could not update garment rate.' });
  }
});

apiRouter.delete('/rates/:id', (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid rate ID.' });
    return;
  }
  const info = db.prepare(`DELETE FROM garment_rates WHERE id = ?`).run(id);
  if (Number(info.changes) === 0) {
    res.status(404).json({ error: 'Garment rate not found.' });
    return;
  }
  res.json({ ok: true });
});

// ---------------------------------------------------------------------------
// Bill Routes
// ---------------------------------------------------------------------------

apiRouter.get('/bills/next-number', (_req: AuthedRequest, res: Response) => {
  res.json({ nextBillNumber: peekNextBillNumber(), today: todayIso() });
});

apiRouter.get('/bills', (req: AuthedRequest, res: Response) => {
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  const orderStatus =
    typeof req.query.orderStatus === 'string' ? req.query.orderStatus.trim() : '';
  const paymentStatus =
    typeof req.query.paymentStatus === 'string' ? req.query.paymentStatus.trim() : '';
  const dateFrom = typeof req.query.dateFrom === 'string' ? req.query.dateFrom.trim() : '';
  const dateTo = typeof req.query.dateTo === 'string' ? req.query.dateTo.trim() : '';

  const clauses: string[] = [];
  const params: Array<string | number> = [];

  if (search) {
    const digitsOnly = search.replace(/\D/g, '');
    if (digitsOnly) {
      clauses.push(
        `(b.customer_name LIKE ? OR b.customer_mobile LIKE ? OR CAST(b.bill_number AS TEXT) LIKE ?)`
      );
      params.push(`%${search}%`, `%${digitsOnly}%`, `%${digitsOnly}%`);
    } else {
      clauses.push(`(b.customer_name LIKE ? OR b.customer_mobile LIKE ?)`);
      params.push(`%${search}%`, `%${search}%`);
    }
  }

  if (orderStatus && ALLOWED_ORDER_STATUSES.has(orderStatus as OrderStatus)) {
    clauses.push(`b.order_status = ?`);
    params.push(orderStatus);
  }

  if (paymentStatus && ['paid', 'unpaid', 'partial'].includes(paymentStatus)) {
    clauses.push(`b.payment_status = ?`);
    params.push(paymentStatus);
  }

  if (isIsoDate(dateFrom)) {
    clauses.push(`b.bill_date >= ?`);
    params.push(dateFrom);
  }

  if (isIsoDate(dateTo)) {
    clauses.push(`b.bill_date <= ?`);
    params.push(dateTo);
  }

  const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = db
    .prepare(
      `
      SELECT b.*, (SELECT COUNT(*) FROM bill_items bi WHERE bi.bill_id = b.id) AS item_count
      FROM bills b
      ${whereSql}
      ORDER BY b.bill_number DESC
      LIMIT 300
    `
    )
    .all(...params) as Array<Record<string, unknown>>;

  res.json({ bills: rows.map(mapBillSummary) });
});

apiRouter.get('/bills/:id', (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid bill ID.' });
    return;
  }
  const bill = loadBillDetail(id);
  if (!bill) {
    res.status(404).json({ error: 'Bill not found.' });
    return;
  }
  res.json({ bill });
});

apiRouter.post('/bills', (req: AuthedRequest, res: Response) => {
  const customerName =
    typeof req.body?.customerName === 'string' ? req.body.customerName.trim() : '';
  const customerMobile = normalizeMobile(req.body?.customerMobile);
  const customerAddress =
    typeof req.body?.customerAddress === 'string' ? req.body.customerAddress.trim() : '';
  const billDate = isIsoDate(req.body?.billDate) ? req.body.billDate : todayIso();
  const deliveryDate = req.body?.deliveryDate;
  const deliverySlot =
    typeof req.body?.deliverySlot === 'string' && req.body.deliverySlot.trim()
      ? req.body.deliverySlot.trim().slice(0, 60)
      : '';
  const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim().slice(0, 400) : '';
  const paymentMethod: PaymentMethod = ALLOWED_PAYMENT_METHODS.has(req.body?.paymentMethod)
    ? req.body.paymentMethod
    : 'cash';

  if (customerName.length < 2 || customerName.length > 120) {
    res.status(400).json({ error: 'Enter a valid customer name.' });
    return;
  }
  if (!customerMobile) {
    res.status(400).json({ error: 'Enter a valid 10-digit customer mobile number.' });
    return;
  }
  if (!isIsoDate(deliveryDate)) {
    res.status(400).json({ error: 'Select a valid delivery date.' });
    return;
  }
  if (deliveryDate < billDate) {
    res.status(400).json({ error: 'Delivery date cannot be earlier than the bill date.' });
    return;
  }

  const orderStatus: OrderStatus =
    typeof req.body?.orderStatus === 'string' &&
    ALLOWED_ORDER_STATUSES.has(req.body.orderStatus as OrderStatus) &&
    req.body.orderStatus !== 'cancelled'
      ? (req.body.orderStatus as OrderStatus)
      : 'pending';

  // Strictly recalculate every line item, subtotal, discount, total, and balance due on the server
  const calc = recalculateBillTotals({
    rawItems: req.body?.items,
    discountType: req.body?.discountType,
    discountValue: req.body?.discountValue,
    amountPaid: req.body?.amountPaid,
  });

  if (!calc.ok) {
    res.status(400).json({ error: calc.error });
    return;
  }

  const totals = calc.data;

  try {
    const newBillId = runInTransaction(() => {
      // Find or upsert customer by mobile number
      const existingCustomer = db
        .prepare(`SELECT id FROM customers WHERE mobile = ?`)
        .get(customerMobile) as { id: number } | undefined;

      let customerId: number;
      if (existingCustomer) {
        customerId = existingCustomer.id;
        db.prepare(
          `
          UPDATE customers
          SET name = ?, address = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
          WHERE id = ?
        `
        ).run(customerName, customerAddress.slice(0, 300), customerId);
      } else {
        const custInsert = db
          .prepare(`INSERT INTO customers (name, mobile, address) VALUES (?, ?, ?)`)
          .run(customerName, customerMobile, customerAddress.slice(0, 300));
        customerId = Number(custInsert.lastInsertRowid);
      }

      // Atomic monotonic bill number (never reused, starts at 10203)
      const billNumber = allocateNextBillNumber();

      const billInsert = db
        .prepare(
          `
          INSERT INTO bills (
            bill_number, customer_id, customer_name, customer_mobile, customer_address,
            bill_date, delivery_date, delivery_slot,
            subtotal, discount_type, discount_value, discount_amount,
            total_amount, amount_paid, balance_due,
            payment_status, order_status, notes,
            created_by_id, created_by_name
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `
        )
        .run(
          billNumber,
          customerId,
          customerName,
          customerMobile,
          customerAddress.slice(0, 300),
          billDate,
          deliveryDate,
          deliverySlot,
          totals.subtotal,
          totals.discountType,
          totals.discountValue,
          totals.discountAmount,
          totals.totalAmount,
          totals.amountPaid,
          totals.balanceDue,
          totals.paymentStatus,
          orderStatus,
          notes,
          req.user!.id,
          req.user!.fullName
        );

      const billId = Number(billInsert.lastInsertRowid);

      const insertItem = db.prepare(
        `
        INSERT INTO bill_items (bill_id, serial_no, garment_name, service_type, quantity, rate, amount)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `
      );
      for (const item of totals.items) {
        insertItem.run(
          billId,
          item.serialNo,
          item.garmentName,
          item.serviceType,
          item.quantity,
          item.rate,
          item.amount
        );
      }

      if (totals.amountPaid > 0) {
        db.prepare(
          `
          INSERT INTO payments (bill_id, amount, method, note, recorded_by_name)
          VALUES (?, ?, ?, ?, ?)
        `
        ).run(billId, totals.amountPaid, paymentMethod, 'Initial payment on bill creation', req.user!.fullName);
      }

      return billId;
    });

    const createdBill = loadBillDetail(newBillId);
    res.status(201).json({ bill: createdBill });
  } catch (err) {
    console.error('Create bill error:', err);
    res.status(500).json({ error: 'Failed to save bill. Please try again.' });
  }
});

apiRouter.patch('/bills/:id/status', (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  const orderStatus = req.body?.orderStatus as OrderStatus;

  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid bill ID.' });
    return;
  }
  if (!ALLOWED_ORDER_STATUSES.has(orderStatus)) {
    res.status(400).json({ error: 'Invalid order status.' });
    return;
  }

  const info = db
    .prepare(
      `
      UPDATE bills
      SET order_status = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
      WHERE id = ?
    `
    )
    .run(orderStatus, id);

  if (Number(info.changes) === 0) {
    res.status(404).json({ error: 'Bill not found.' });
    return;
  }

  res.json({ bill: loadBillDetail(id) });
});

apiRouter.post('/bills/:id/payments', (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid bill ID.' });
    return;
  }

  const amount = Number(req.body?.amount);
  const method: PaymentMethod = ALLOWED_PAYMENT_METHODS.has(req.body?.method)
    ? req.body.method
    : 'cash';
  const note = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 200) : '';

  if (!Number.isFinite(amount) || amount <= 0) {
    res.status(400).json({ error: 'Payment amount must be greater than zero.' });
    return;
  }

  try {
    const result = runInTransaction(() => {
      const billRow = db
        .prepare(`SELECT id, total_amount, amount_paid, order_status FROM bills WHERE id = ?`)
        .get(id) as
        | { id: number; total_amount: number; amount_paid: number; order_status: string }
        | undefined;

      if (!billRow) {
        return { error: 'Bill not found.', status: 404 as const };
      }
      if (billRow.order_status === 'cancelled') {
        return { error: 'Cannot record payment on a cancelled bill.', status: 400 as const };
      }

      const balance = roundMoney(Math.max(0, Number(billRow.total_amount) - Number(billRow.amount_paid)));
      if (balance <= 0) {
        return { error: 'This bill is already fully paid.', status: 400 as const };
      }
      if (amount > balance + 0.01) {
        return { error: `Amount exceeds remaining balance due (₹${balance.toFixed(2)}).`, status: 400 as const };
      }

      const applied = roundMoney(Math.min(balance, amount));
      db.prepare(
        `
        INSERT INTO payments (bill_id, amount, method, note, recorded_by_name)
        VALUES (?, ?, ?, ?, ?)
      `
      ).run(id, applied, method, note || 'Payment received', req.user!.fullName);

      const next = derivePaymentStatus(Number(billRow.total_amount), Number(billRow.amount_paid) + applied);
      db.prepare(
        `
        UPDATE bills
        SET amount_paid = ?, balance_due = ?, payment_status = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        WHERE id = ?
      `
      ).run(next.amountPaid, next.balanceDue, next.paymentStatus, id);

      return { ok: true as const };
    });

    if ('error' in result && result.error) {
      res.status(result.status ?? 400).json({ error: result.error });
      return;
    }

    res.json({ bill: loadBillDetail(id) });
  } catch (err) {
    console.error('Record payment error:', err);
    res.status(500).json({ error: 'Could not record payment.' });
  }
});

// ---------------------------------------------------------------------------
// Staff Management Routes (Owner Only)
// ---------------------------------------------------------------------------

apiRouter.get('/staff', requireOwner, (_req: AuthedRequest, res: Response) => {
  const rows = db
    .prepare(
      `SELECT id, username, full_name, role, is_active, created_at FROM users ORDER BY role ASC, created_at ASC`
    )
    .all() as Array<Record<string, unknown>>;

  res.json({
    users: rows.map((r) => ({
      id: Number(r.id),
      username: String(r.username),
      fullName: String(r.full_name),
      role: String(r.role) as 'owner' | 'staff',
      isActive: Number(r.is_active) === 1,
      createdAt: String(r.created_at),
    })),
  });
});

apiRouter.post('/staff', requireOwner, (req: AuthedRequest, res: Response) => {
  const fullName = typeof req.body?.fullName === 'string' ? req.body.fullName.trim() : '';
  const username =
    typeof req.body?.username === 'string' ? req.body.username.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const role = req.body?.role === 'owner' ? 'owner' : 'staff';

  if (fullName.length < 2 || fullName.length > 80) {
    res.status(400).json({ error: 'Enter a valid full name.' });
    return;
  }
  if (!/^[a-z0-9._-]{3,40}$/.test(username)) {
    res.status(400).json({
      error: 'Username must be 3–40 characters (letters, numbers, dots, underscores, or hyphens).',
    });
    return;
  }
  if (password.length < 6 || password.length > 128) {
    res.status(400).json({ error: 'Password must be at least 6 characters.' });
    return;
  }

  try {
    const hash = hashPassword(password);
    const insert = db
      .prepare(
        `INSERT INTO users (username, full_name, role, password_hash, is_active) VALUES (?, ?, ?, ?, 1)`
      )
      .run(username, fullName, role, hash);

    res.status(201).json({
      user: {
        id: Number(insert.lastInsertRowid),
        username,
        fullName,
        role,
        isActive: true,
        createdAt: new Date().toISOString(),
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg.includes('UNIQUE')) {
      res.status(409).json({ error: 'That username is already taken.' });
      return;
    }
    res.status(500).json({ error: 'Could not create staff account.' });
  }
});

apiRouter.patch('/staff/:id', requireOwner, (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid user ID.' });
    return;
  }

  const target = db.prepare(`SELECT id, role FROM users WHERE id = ?`).get(id) as
    | { id: number; role: string }
    | undefined;
  if (!target) {
    res.status(404).json({ error: 'Account not found.' });
    return;
  }

  if (typeof req.body?.isActive === 'boolean') {
    if (id === req.user!.id && req.body.isActive === false) {
      res.status(400).json({ error: 'You cannot deactivate your own active account.' });
      return;
    }
    db.prepare(`UPDATE users SET is_active = ? WHERE id = ?`).run(
      req.body.isActive ? 1 : 0,
      id
    );
    if (!req.body.isActive) {
      revokeUserSessions(id);
    }
  }

  if (typeof req.body?.newPassword === 'string' && req.body.newPassword.length > 0) {
    if (req.body.newPassword.length < 6 || req.body.newPassword.length > 128) {
      res.status(400).json({ error: 'New password must be at least 6 characters.' });
      return;
    }
    const newHash = hashPassword(req.body.newPassword);
    db.prepare(`UPDATE users SET password_hash = ? WHERE id = ?`).run(newHash, id);
    if (id !== req.user!.id) {
      revokeUserSessions(id);
    }
  }

  const row = db
    .prepare(`SELECT id, username, full_name, role, is_active, created_at FROM users WHERE id = ?`)
    .get(id) as Record<string, unknown>;

  res.json({
    user: {
      id: Number(row.id),
      username: String(row.username),
      fullName: String(row.full_name),
      role: String(row.role) as 'owner' | 'staff',
      isActive: Number(row.is_active) === 1,
      createdAt: String(row.created_at),
    },
  });
});
