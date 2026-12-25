import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Timestamp,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase.ts';
import { roundMoney } from './format.ts';
import {
  OWNER_EMAIL,
  type AccountStatus,
  type AuthUser,
  type BillDetail,
  type BillItem,
  type BillSummary,
  type Customer,
  type DashboardData,
  type GarmentRate,
  type OrderStatus,
  type PaymentMethod,
  type PaymentRecord,
  type PaymentStatus,
  type ServiceType,
} from '../types.ts';

const INITIAL_COUNTER_BASE = 10202; // First allocated bill is 10203

const DEFAULT_GARMENT_RATES: Array<{
  name: string;
  category: GarmentRate['category'];
  rateDryClean: number;
  rateWash: number;
  ratePress: number;
}> = [
  { name: 'Shirt', category: 'Everyday', rateDryClean: 70, rateWash: 40, ratePress: 20 },
  { name: 'T-Shirt', category: 'Everyday', rateDryClean: 60, rateWash: 35, ratePress: 15 },
  { name: 'Trouser / Pant', category: 'Everyday', rateDryClean: 80, rateWash: 45, ratePress: 20 },
  { name: 'Jeans', category: 'Everyday', rateDryClean: 90, rateWash: 50, ratePress: 25 },
  { name: 'Kurta', category: 'Ethnic', rateDryClean: 100, rateWash: 55, ratePress: 25 },
  { name: 'Pyjama', category: 'Ethnic', rateDryClean: 60, rateWash: 35, ratePress: 15 },
  { name: 'Suit (2 Piece)', category: 'Formal', rateDryClean: 280, rateWash: 180, ratePress: 70 },
  { name: 'Suit (3 Piece)', category: 'Formal', rateDryClean: 350, rateWash: 220, ratePress: 90 },
  { name: 'Blazer / Coat', category: 'Formal', rateDryClean: 220, rateWash: 140, ratePress: 55 },
  { name: 'Jacket / Windcheater', category: 'Winter', rateDryClean: 220, rateWash: 130, ratePress: 45 },
  { name: 'Sweater / Cardigan', category: 'Winter', rateDryClean: 130, rateWash: 80, ratePress: 35 },
  { name: 'Shawl', category: 'Winter', rateDryClean: 120, rateWash: 70, ratePress: 30 },
  { name: 'Saree (Plain / Cotton)', category: 'Ethnic', rateDryClean: 180, rateWash: 100, ratePress: 45 },
  { name: 'Saree (Silk / Heavy)', category: 'Ethnic', rateDryClean: 280, rateWash: 0, ratePress: 70 },
  { name: 'Lehenga / Gown', category: 'Ethnic', rateDryClean: 450, rateWash: 0, ratePress: 120 },
  { name: 'Dupatta / Stole', category: 'Ethnic', rateDryClean: 70, rateWash: 40, ratePress: 20 },
  { name: 'Sherwani', category: 'Ethnic', rateDryClean: 450, rateWash: 0, ratePress: 120 },
  { name: 'Blanket (Single)', category: 'Home', rateDryClean: 280, rateWash: 180, ratePress: 0 },
  { name: 'Blanket (Double)', category: 'Home', rateDryClean: 420, rateWash: 260, ratePress: 0 },
  { name: 'Quilt / Razai (Double)', category: 'Home', rateDryClean: 480, rateWash: 300, ratePress: 0 },
  { name: 'Bedsheet (Single)', category: 'Home', rateDryClean: 110, rateWash: 70, ratePress: 30 },
  { name: 'Bedsheet (Double)', category: 'Home', rateDryClean: 160, rateWash: 100, ratePress: 45 },
  { name: 'Curtain (Per Panel)', category: 'Home', rateDryClean: 180, rateWash: 120, ratePress: 40 },
  { name: 'Sofa Sheet / Cover (Set)', category: 'Home', rateDryClean: 350, rateWash: 220, ratePress: 60 },
  { name: 'Carpet (Per Sq. Ft.)', category: 'Home', rateDryClean: 35, rateWash: 25, ratePress: 0 },
];

export function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function normalizeMobile(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  return digits.slice(0, 15);
}

function clampStr(val: string | undefined | null, maxLen: number): string {
  return String(val ?? '').trim().slice(0, maxLen);
}

function clampMoney(val: number): number {
  if (!Number.isFinite(val) || val < 0) return 0;
  return Math.min(10000000, roundMoney(val));
}

function tsToIso(ts: unknown): string {
  if (ts && typeof ts === 'object' && 'toDate' in ts && typeof (ts as Timestamp).toDate === 'function') {
    return (ts as Timestamp).toDate().toISOString();
  }
  if (typeof ts === 'string') return ts;
  return new Date().toISOString();
}

function mapUserDoc(uid: string, data: Record<string, unknown>): AuthUser {
  const email = String(data.email ?? '');
  const role: 'owner' | 'staff' = data.role === 'owner' ? 'owner' : 'staff';
  const status: AccountStatus =
    data.status === 'active' || data.status === 'disabled' ? data.status : 'pending';
  return {
    id: uid,
    email,
    username: email,
    fullName: String(data.displayName ?? email.split('@')[0] ?? 'User'),
    role,
    status,
    isActive: status === 'active',
    createdAt: tsToIso(data.createdAt),
  };
}

function mapCustomerDoc(id: string, data: Record<string, unknown>): Customer {
  const lastDate = String(data.lastBillDate ?? '');
  return {
    id,
    name: String(data.name ?? ''),
    mobile: String(data.mobile ?? id),
    address: String(data.address ?? ''),
    notes: String(data.notes ?? ''),
    billCount: Number(data.billCount ?? 0),
    totalSpent: Number(data.totalSpent ?? 0),
    totalDue: Number(data.totalDue ?? 0),
    lastBillDate: lastDate.length === 10 ? lastDate : null,
    createdAt: tsToIso(data.createdAt),
  };
}

function mapRateDoc(id: string, data: Record<string, unknown>): GarmentRate {
  const cat = String(data.category ?? 'Everyday');
  const validCats: GarmentRate['category'][] = ['Everyday', 'Formal', 'Ethnic', 'Winter', 'Home', 'Other'];
  return {
    id,
    name: String(data.name ?? ''),
    category: validCats.includes(cat as GarmentRate['category'])
      ? (cat as GarmentRate['category'])
      : 'Everyday',
    rateDryClean: Number(data.rateDryClean ?? 0),
    rateWash: Number(data.rateWash ?? 0),
    ratePress: Number(data.ratePress ?? 0),
    isActive: Boolean(data.isActive ?? true),
    updatedAt: tsToIso(data.updatedAt),
  };
}

function mapBillSummary(id: string, data: Record<string, unknown>): BillSummary {
  return {
    id,
    billNumber: Number(data.billNumber ?? id),
    customerId: String(data.customerId ?? ''),
    customerName: String(data.customerName ?? ''),
    customerMobile: String(data.customerMobile ?? ''),
    customerAddress: String(data.customerAddress ?? ''),
    billDate: String(data.billDate ?? ''),
    deliveryDate: String(data.deliveryDate ?? ''),
    deliverySlot: String(data.deliverySlot ?? ''),
    subtotal: Number(data.subtotal ?? 0),
    discountType: data.discountType === 'percent' ? 'percent' : 'amount',
    discountValue: Number(data.discountValue ?? 0),
    discountAmount: Number(data.discountAmount ?? 0),
    totalAmount: Number(data.totalAmount ?? 0),
    amountPaid: Number(data.amountPaid ?? 0),
    balanceDue: Number(data.balanceDue ?? 0),
    paymentStatus: (data.paymentStatus as PaymentStatus) ?? 'unpaid',
    orderStatus: (data.orderStatus as OrderStatus) ?? 'pending',
    notes: String(data.notes ?? ''),
    itemCount: Number(data.itemCount ?? 0),
    createdByName: String(data.createdByName ?? ''),
    createdAt: tsToIso(data.createdAt),
  };
}

// ------------------------------------------------------------------
// Auth & Staff Accounts
// ------------------------------------------------------------------
export async function ensureUserAccount(fbUser: User): Promise<AuthUser> {
  const path = `users/${fbUser.uid}`;
  const ref = doc(db, 'users', fbUser.uid);
  const email = clampStr(fbUser.email, 200);
  const isOwnerByEmail = email.toLowerCase() === OWNER_EMAIL.toLowerCase() && fbUser.emailVerified;

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const mapped = mapUserDoc(snap.id, snap.data() as Record<string, unknown>);
      // Guarantee bootstrapped owner email is always treated as active owner
      if (isOwnerByEmail && (mapped.role !== 'owner' || mapped.status !== 'active')) {
        await updateDoc(ref, {
          role: 'owner',
          status: 'active',
          updatedAt: serverTimestamp(),
        });
        return { ...mapped, role: 'owner', status: 'active', isActive: true };
      }
      return mapped;
    }

    const displayName =
      clampStr(fbUser.displayName, 120) ||
      clampStr(email.split('@')[0], 120) ||
      'Shop User';

    const newAccount = {
      uid: fbUser.uid,
      email,
      displayName,
      role: isOwnerByEmail ? 'owner' : 'staff',
      status: isOwnerByEmail ? 'active' : 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await setDoc(ref, newAccount);
    return {
      id: fbUser.uid,
      email,
      username: email,
      fullName: displayName,
      role: isOwnerByEmail ? 'owner' : 'staff',
      status: isOwnerByEmail ? 'active' : 'pending',
      isActive: isOwnerByEmail,
      createdAt: new Date().toISOString(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function fetchStaffUsers(): Promise<AuthUser[]> {
  const path = 'users';
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapUserDoc(d.id, d.data() as Record<string, unknown>));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function updateStaffUser(
  uid: string,
  patch: { role?: 'owner' | 'staff'; status?: AccountStatus; displayName?: string }
): Promise<void> {
  const path = `users/${uid}`;
  try {
    const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (patch.role) payload.role = patch.role;
    if (patch.status) payload.status = patch.status;
    if (patch.displayName) payload.displayName = clampStr(patch.displayName, 120);
    await updateDoc(doc(db, 'users', uid), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

// ------------------------------------------------------------------
// Counter & Dashboard
// ------------------------------------------------------------------
export async function fetchNextBillNumber(): Promise<{ nextBillNumber: number; today: string }> {
  const path = 'counters/bill_number';
  try {
    const snap = await getDoc(doc(db, 'counters', 'bill_number'));
    const current = snap.exists() ? Number(snap.data().value ?? INITIAL_COUNTER_BASE) : INITIAL_COUNTER_BASE;
    return { nextBillNumber: current + 1, today: getTodayIso() };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

function getLast7Days(todayIso: string): Array<{ date: string; label: string }> {
  const result: Array<{ date: string; label: string }> = [];
  const base = new Date(`${todayIso}T00:00:00Z`);
  for (let i = 6; i >= 0; i -= 1) {
    const d = new Date(base);
    d.setUTCDate(base.getUTCDate() - i);
    const iso = d.toISOString().slice(0, 10);
    const label = d.toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      timeZone: 'UTC',
    });
    result.push({ date: iso, label });
  }
  return result;
}

export async function fetchDashboardData(): Promise<DashboardData> {
  const today = getTodayIso();
  const monthPrefix = today.slice(0, 7);

  try {
    const [{ nextBillNumber }, billsSnap] = await Promise.all([
      fetchNextBillNumber(),
      getDocs(query(collection(db, 'bills'), orderBy('billNumber', 'desc'), limit(300))),
    ]);

    const allBills = billsSnap.docs.map((d) =>
      mapBillSummary(d.id, d.data() as Record<string, unknown>)
    );
    const activeBills = allBills.filter((b) => b.orderStatus !== 'cancelled');

    const dailyBillsArr = activeBills.filter((b) => b.billDate === today);
    const monthlyBillsArr = activeBills.filter((b) => b.billDate.startsWith(monthPrefix));

    const dailySales = roundMoney(dailyBillsArr.reduce((s, b) => s + b.totalAmount, 0));
    const dailyCollected = roundMoney(dailyBillsArr.reduce((s, b) => s + b.amountPaid, 0));
    const monthlyRevenue = roundMoney(monthlyBillsArr.reduce((s, b) => s + b.totalAmount, 0));
    const monthlyCollected = roundMoney(monthlyBillsArr.reduce((s, b) => s + b.amountPaid, 0));

    const pending = activeBills.filter((b) => b.orderStatus === 'pending').length;
    const processing = activeBills.filter((b) => b.orderStatus === 'processing').length;
    const ready = activeBills.filter((b) => b.orderStatus === 'ready').length;
    const openBills = activeBills.filter(
      (b) => b.orderStatus === 'pending' || b.orderStatus === 'processing' || b.orderStatus === 'ready'
    );
    const dueToday = openBills.filter((b) => b.deliveryDate === today).length;

    const unpaidBills = activeBills.filter((b) => b.balanceDue > 0);
    const moneyDue = roundMoney(unpaidBills.reduce((s, b) => s + b.balanceDue, 0));

    const sevenDaySales = getLast7Days(today).map((day) => {
      const matching = activeBills.filter((b) => b.billDate === day.date);
      return {
        date: day.date,
        label: day.label,
        sales: roundMoney(matching.reduce((s, b) => s + b.totalAmount, 0)),
        count: matching.length,
      };
    });

    const deliveryQueue = [...openBills]
      .sort((a, b) => a.deliveryDate.localeCompare(b.deliveryDate))
      .slice(0, 6);

    return {
      today,
      nextBillNumber,
      dailySales,
      dailyCollected,
      dailyBills: dailyBillsArr.length,
      monthlyRevenue,
      monthlyCollected,
      monthlyBills: monthlyBillsArr.length,
      openOrders: openBills.length,
      statusBreakdown: { pending, processing, ready, dueToday },
      moneyDue,
      unpaidBillsCount: unpaidBills.length,
      sevenDaySales,
      recentBills: allBills.slice(0, 8),
      deliveryQueue,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'bills');
  }
}

// ------------------------------------------------------------------
// Customers
// ------------------------------------------------------------------
export async function fetchCustomers(search = ''): Promise<Customer[]> {
  const path = 'customers';
  try {
    const snap = await getDocs(query(collection(db, path), orderBy('updatedAt', 'desc'), limit(200)));
    const list = snap.docs.map((d) => mapCustomerDoc(d.id, d.data() as Record<string, unknown>));
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.mobile.includes(q.replace(/\D/g, '') || q) ||
        c.address.toLowerCase().includes(q)
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function lookupCustomerByMobile(rawMobile: string): Promise<{
  customer: Customer | null;
  matches: Customer[];
}> {
  const digits = normalizeMobile(rawMobile);
  if (digits.length < 4) return { customer: null, matches: [] };

  try {
    if (digits.length >= 10) {
      const exactSnap = await getDoc(doc(db, 'customers', digits));
      if (exactSnap.exists()) {
        return {
          customer: mapCustomerDoc(exactSnap.id, exactSnap.data() as Record<string, unknown>),
          matches: [],
        };
      }
    }

    const q = query(
      collection(db, 'customers'),
      where('mobile', '>=', digits),
      where('mobile', '<=', `${digits}\uf8ff`),
      limit(5)
    );
    const snap = await getDocs(q);
    const matches = snap.docs.map((d) => mapCustomerDoc(d.id, d.data() as Record<string, unknown>));
    return {
      customer: matches.find((m) => m.mobile === digits) ?? null,
      matches,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `customers/${digits}`);
  }
}

export async function saveCustomer(
  input: { name: string; mobile: string; address: string; notes: string },
  editingId: string | null,
  currentUser: AuthUser
): Promise<Customer> {
  const mobile = normalizeMobile(input.mobile);
  if (mobile.length < 10) {
    throw new Error('Please enter a valid 10-digit mobile number.');
  }
  const name = clampStr(input.name, 120);
  if (!name) {
    throw new Error('Customer name is required.');
  }
  const address = clampStr(input.address, 300);
  const notes = clampStr(input.notes, 300);

  const targetId = editingId ?? mobile;
  const ref = doc(db, 'customers', targetId);
  const path = `customers/${targetId}`;

  try {
    if (editingId) {
      await updateDoc(ref, {
        name,
        address,
        notes,
        updatedAt: serverTimestamp(),
      });
      const updated = await getDoc(ref);
      return mapCustomerDoc(updated.id, updated.data() as Record<string, unknown>);
    }

    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      throw new Error(`A customer with mobile ${mobile} already exists.`);
    }

    await setDoc(ref, {
      mobile,
      name,
      address,
      notes,
      billCount: 0,
      totalSpent: 0,
      totalDue: 0,
      lastBillDate: '',
      createdBy: currentUser.id,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    return {
      id: mobile,
      mobile,
      name,
      address,
      notes,
      billCount: 0,
      totalSpent: 0,
      totalDue: 0,
      lastBillDate: null,
      createdAt: new Date().toISOString(),
    };
  } catch (err) {
    if (err instanceof Error && (err.message.includes('already exists') || err.message.includes('valid 10-digit'))) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function fetchCustomerBills(customerId: string): Promise<BillSummary[]> {
  const path = 'bills';
  try {
    const q = query(
      collection(db, path),
      where('customerId', '==', customerId),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapBillSummary(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => b.billNumber - a.billNumber);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

// ------------------------------------------------------------------
// Garment Rates
// ------------------------------------------------------------------
export async function fetchRates(includeInactive = false): Promise<GarmentRate[]> {
  const path = 'garment_rates';
  try {
    const snap = await getDocs(query(collection(db, path), orderBy('name', 'asc'), limit(200)));
    const all = snap.docs.map((d) => mapRateDoc(d.id, d.data() as Record<string, unknown>));
    return includeInactive ? all : all.filter((r) => r.isActive);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveRate(
  input: {
    name: string;
    category: GarmentRate['category'];
    rateDryClean: number;
    rateWash: number;
    ratePress: number;
    isActive: boolean;
  },
  editingId: string | null,
  currentUser: AuthUser
): Promise<void> {
  const name = clampStr(input.name, 100);
  if (!name) throw new Error('Garment name is required.');

  const payloadBase = {
    name,
    category: input.category,
    rateDryClean: clampMoney(input.rateDryClean),
    rateWash: clampMoney(input.rateWash),
    ratePress: clampMoney(input.ratePress),
    isActive: Boolean(input.isActive),
    updatedBy: currentUser.id,
    updatedAt: serverTimestamp(),
  };

  try {
    if (editingId) {
      await updateDoc(doc(db, 'garment_rates', editingId), payloadBase);
    } else {
      const ref = doc(collection(db, 'garment_rates'));
      await setDoc(ref, {
        ...payloadBase,
        createdAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, editingId ? `garment_rates/${editingId}` : 'garment_rates');
  }
}

export async function deleteRate(rateId: string): Promise<void> {
  const path = `garment_rates/${rateId}`;
  try {
    await deleteDoc(doc(db, 'garment_rates', rateId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function seedDefaultRates(currentUser: AuthUser): Promise<number> {
  const path = 'garment_rates';
  try {
    const existingSnap = await getDocs(query(collection(db, path), limit(200)));
    const existingNames = new Set(
      existingSnap.docs.map((d) => String(d.data().name ?? '').trim().toLowerCase())
    );
    const toInsert = DEFAULT_GARMENT_RATES.filter((r) => !existingNames.has(r.name.toLowerCase()));
    if (toInsert.length === 0) return 0;

    const batch = writeBatch(db);
    for (const item of toInsert) {
      const ref = doc(collection(db, path));
      batch.set(ref, {
        name: item.name,
        category: item.category,
        rateDryClean: item.rateDryClean,
        rateWash: item.rateWash,
        ratePress: item.ratePress,
        isActive: true,
        updatedBy: currentUser.id,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
    return toInsert.length;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

// ------------------------------------------------------------------
// Bills
// ------------------------------------------------------------------
export async function fetchBills(filters: {
  search?: string;
  orderStatus?: string;
  paymentStatus?: string;
}): Promise<BillSummary[]> {
  const path = 'bills';
  try {
    const snap = await getDocs(query(collection(db, path), orderBy('billNumber', 'desc'), limit(250)));
    let list = snap.docs.map((d) => mapBillSummary(d.id, d.data() as Record<string, unknown>));

    if (filters.orderStatus) {
      list = list.filter((b) => b.orderStatus === filters.orderStatus);
    }
    if (filters.paymentStatus) {
      list = list.filter((b) => b.paymentStatus === filters.paymentStatus);
    }
    const q = filters.search?.trim().toLowerCase() ?? '';
    if (q) {
      const digits = q.replace(/\D/g, '');
      list = list.filter(
        (b) =>
          b.customerName.toLowerCase().includes(q) ||
          String(b.billNumber).includes(q) ||
          (digits.length > 0 && b.customerMobile.includes(digits))
      );
    }
    return list;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function fetchBillDetail(billId: string): Promise<BillDetail> {
  const path = `bills/${billId}`;
  try {
    const [billSnap, itemsSnap, paymentsSnap] = await Promise.all([
      getDoc(doc(db, 'bills', billId)),
      getDocs(query(collection(db, 'bills', billId, 'items'), orderBy('serialNo', 'asc'), limit(100))),
      getDocs(query(collection(db, 'bills', billId, 'payments'), orderBy('createdAt', 'desc'), limit(100))),
    ]);

    if (!billSnap.exists()) {
      throw new Error(`Bill #${billId} not found.`);
    }

    const summary = mapBillSummary(billSnap.id, billSnap.data() as Record<string, unknown>);
    const items: BillItem[] = itemsSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        serialNo: Number(data.serialNo ?? 1),
        garmentName: String(data.garmentName ?? ''),
        serviceType: (data.serviceType as ServiceType) ?? 'dry_clean',
        quantity: Number(data.quantity ?? 1),
        rate: Number(data.rate ?? 0),
        amount: Number(data.amount ?? 0),
      };
    });

    const payments: PaymentRecord[] = paymentsSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        amount: Number(data.amount ?? 0),
        method: (data.method as PaymentMethod) ?? 'cash',
        note: String(data.note ?? ''),
        recordedByName: String(data.recordedByName ?? ''),
        recordedAt: tsToIso(data.createdAt),
      };
    });

    return { ...summary, items, payments };
  } catch (err) {
    if (err instanceof Error && err.message.includes('not found')) throw err;
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export interface CreateBillInput {
  customerName: string;
  customerMobile: string;
  customerAddress: string;
  billDate: string;
  deliveryDate: string;
  discountType: 'amount' | 'percent';
  discountValue: number;
  amountPaid: number;
  paymentMethod: PaymentMethod;
  orderStatus: OrderStatus;
  notes: string;
  items: Array<{
    garmentName: string;
    serviceType: ServiceType;
    quantity: number;
    rate: number;
  }>;
}

export async function createBill(input: CreateBillInput, currentUser: AuthUser): Promise<BillDetail> {
  const customerMobile = normalizeMobile(input.customerMobile);
  if (customerMobile.length < 10) {
    throw new Error('Please enter a valid 10-digit customer mobile number.');
  }
  const customerName = clampStr(input.customerName, 120);
  if (!customerName) {
    throw new Error('Customer name is required.');
  }
  const customerAddress = clampStr(input.customerAddress, 300);

  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.billDate) || !/^\d{4}-\d{2}-\d{2}$/.test(input.deliveryDate)) {
    throw new Error('Please select valid bill and delivery dates.');
  }
  if (input.deliveryDate < input.billDate) {
    throw new Error('Delivery date cannot be earlier than the bill date.');
  }

  const normalizedItems = input.items
    .map((item, idx) => {
      const garmentName = clampStr(item.garmentName, 100);
      const quantity = roundMoney(Number(item.quantity));
      const rate = clampMoney(Number(item.rate));
      if (!garmentName) {
        throw new Error(`Item #${idx + 1}: Garment name is required.`);
      }
      if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 10000) {
        throw new Error(`Item #${idx + 1}: Quantity must be greater than 0.`);
      }
      const amount = roundMoney(quantity * rate);
      return {
        serialNo: idx + 1,
        garmentName,
        serviceType: item.serviceType,
        quantity,
        rate,
        amount,
      };
    });

  if (normalizedItems.length === 0 || normalizedItems.length > 100) {
    throw new Error('Add between 1 and 100 garment items to create a bill.');
  }

  const subtotal = roundMoney(normalizedItems.reduce((sum, item) => sum + item.amount, 0));
  const rawDiscVal = clampMoney(Number(input.discountValue) || 0);
  const rawDiscAmt =
    input.discountType === 'percent' ? (subtotal * Math.min(100, rawDiscVal)) / 100 : rawDiscVal;
  const discountAmount = roundMoney(Math.min(subtotal, Math.max(0, rawDiscAmt)));
  const totalAmount = roundMoney(Math.max(0, subtotal - discountAmount));

  const cleanPaid = roundMoney(Math.min(totalAmount, clampMoney(Number(input.amountPaid) || 0)));
  const balanceDue = roundMoney(Math.max(0, totalAmount - cleanPaid));
  const paymentStatus: PaymentStatus =
    totalAmount === 0 || balanceDue <= 0.009 ? 'paid' : cleanPaid > 0.009 ? 'partial' : 'unpaid';
  const notes = clampStr(input.notes, 500);
  const createdByName = clampStr(currentUser.fullName, 120) || 'Staff';
  const uid = auth.currentUser?.uid ?? currentUser.id;
  const isCancelled = input.orderStatus === 'cancelled';

  const counterRef = doc(db, 'counters', 'bill_number');
  const customerRef = doc(db, 'customers', customerMobile);

  try {
    const allocatedBillNumber = await runTransaction(db, async (tx) => {
      const [counterSnap, customerSnap] = await Promise.all([
        tx.get(counterRef),
        tx.get(customerRef),
      ]);

      const currentCounter = counterSnap.exists()
        ? Number(counterSnap.data().value ?? INITIAL_COUNTER_BASE)
        : INITIAL_COUNTER_BASE;
      const nextBillNumber = Math.round(currentCounter) + 1;
      const billId = String(nextBillNumber);
      const billRef = doc(db, 'bills', billId);

      // Increment monotonic counter
      tx.set(counterRef, {
        value: nextBillNumber,
        updatedAt: serverTimestamp(),
      });

      // Upsert customer snapshot + stats
      if (customerSnap.exists()) {
        const c = customerSnap.data();
        const prevCount = Number(c.billCount ?? 0);
        const prevSpent = Number(c.totalSpent ?? 0);
        const prevDue = Number(c.totalDue ?? 0);
        tx.update(customerRef, {
          name: customerName,
          address: customerAddress,
          billCount: prevCount + 1,
          totalSpent: roundMoney(prevSpent + (isCancelled ? 0 : totalAmount)),
          totalDue: roundMoney(prevDue + (isCancelled ? 0 : balanceDue)),
          lastBillDate: input.billDate,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(customerRef, {
          mobile: customerMobile,
          name: customerName,
          address: customerAddress,
          notes: '',
          billCount: 1,
          totalSpent: isCancelled ? 0 : totalAmount,
          totalDue: isCancelled ? 0 : balanceDue,
          lastBillDate: input.billDate,
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      // Create bill header
      tx.set(billRef, {
        billNumber: nextBillNumber,
        customerId: customerMobile,
        customerName,
        customerMobile,
        customerAddress,
        billDate: input.billDate,
        deliveryDate: input.deliveryDate,
        deliverySlot: '',
        subtotal,
        discountType: input.discountType,
        discountValue: rawDiscVal,
        discountAmount,
        totalAmount,
        amountPaid: cleanPaid,
        balanceDue,
        paymentStatus,
        orderStatus: input.orderStatus,
        notes,
        itemCount: normalizedItems.length,
        createdBy: uid,
        createdByName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      // Create line items subcollection
      for (const item of normalizedItems) {
        const itemId = `item_${String(item.serialNo).padStart(3, '0')}`;
        tx.set(doc(db, 'bills', billId, 'items', itemId), {
          billId,
          serialNo: item.serialNo,
          garmentName: item.garmentName,
          serviceType: item.serviceType,
          quantity: item.quantity,
          rate: item.rate,
          amount: item.amount,
          createdBy: uid,
          createdAt: serverTimestamp(),
        });
      }

      // Record initial payment receipt if paid/partial
      if (cleanPaid > 0) {
        tx.set(doc(db, 'bills', billId, 'payments', 'initial'), {
          billId,
          amount: cleanPaid,
          method: input.paymentMethod,
          note: paymentStatus === 'paid' ? 'Paid in full at billing' : 'Advance payment',
          recordedBy: uid,
          recordedByName: createdByName,
          createdAt: serverTimestamp(),
        });
      }

      return nextBillNumber;
    });

    return fetchBillDetail(String(allocatedBillNumber));
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'bills');
  }
}

export async function updateBillStatus(billId: string, nextStatus: OrderStatus): Promise<BillDetail> {
  const billRef = doc(db, 'bills', billId);
  try {
    await runTransaction(db, async (tx) => {
      const billSnap = await tx.get(billRef);
      if (!billSnap.exists()) throw new Error(`Bill #${billId} not found.`);
      const bill = billSnap.data();
      const prevStatus = bill.orderStatus as OrderStatus;
      if (prevStatus === nextStatus) return;

      const customerRef = doc(db, 'customers', String(bill.customerId));
      const customerSnap = await tx.get(customerRef);

      tx.update(billRef, {
        orderStatus: nextStatus,
        updatedAt: serverTimestamp(),
      });

      if (customerSnap.exists()) {
        const c = customerSnap.data();
        const totalAmt = Number(bill.totalAmount ?? 0);
        const balDue = Number(bill.balanceDue ?? 0);
        if (prevStatus !== 'cancelled' && nextStatus === 'cancelled') {
          tx.update(customerRef, {
            totalSpent: Math.max(0, roundMoney(Number(c.totalSpent ?? 0) - totalAmt)),
            totalDue: Math.max(0, roundMoney(Number(c.totalDue ?? 0) - balDue)),
            updatedAt: serverTimestamp(),
          });
        } else if (prevStatus === 'cancelled' && nextStatus !== 'cancelled') {
          tx.update(customerRef, {
            totalSpent: roundMoney(Number(c.totalSpent ?? 0) + totalAmt),
            totalDue: roundMoney(Number(c.totalDue ?? 0) + balDue),
            updatedAt: serverTimestamp(),
          });
        }
      }
    });

    return fetchBillDetail(billId);
  } catch (err) {
    if (err instanceof Error && err.message.includes('not found')) throw err;
    handleFirestoreError(err, OperationType.UPDATE, `bills/${billId}`);
  }
}

export async function recordBillPayment(
  billId: string,
  amount: number,
  method: PaymentMethod,
  note: string,
  currentUser: AuthUser
): Promise<BillDetail> {
  const cleanAmount = clampMoney(Number(amount));
  if (cleanAmount <= 0) {
    throw new Error('Payment amount must be greater than 0.');
  }
  const cleanNote = clampStr(note, 200);
  const uid = auth.currentUser?.uid ?? currentUser.id;
  const recordedByName = clampStr(currentUser.fullName, 120) || 'Staff';
  const billRef = doc(db, 'bills', billId);
  const payRef = doc(collection(db, 'bills', billId, 'payments'));

  try {
    await runTransaction(db, async (tx) => {
      const billSnap = await tx.get(billRef);
      if (!billSnap.exists()) throw new Error(`Bill #${billId} not found.`);
      const bill = billSnap.data();
      if (bill.orderStatus === 'cancelled') {
        throw new Error('Cannot record payment on a cancelled bill.');
      }

      const totalAmount = Number(bill.totalAmount ?? 0);
      const prevPaid = Number(bill.amountPaid ?? 0);
      const prevDue = Number(bill.balanceDue ?? 0);
      if (cleanAmount > prevDue + 0.01) {
        throw new Error(`Payment cannot exceed balance due (₹${prevDue}).`);
      }

      const nextPaid = roundMoney(Math.min(totalAmount, prevPaid + cleanAmount));
      const nextDue = roundMoney(Math.max(0, totalAmount - nextPaid));
      const nextPaymentStatus: PaymentStatus =
        nextDue <= 0.009 ? 'paid' : nextPaid > 0.009 ? 'partial' : 'unpaid';

      const customerRef = doc(db, 'customers', String(bill.customerId));
      const customerSnap = await tx.get(customerRef);

      tx.set(payRef, {
        billId,
        amount: cleanAmount,
        method,
        note: cleanNote,
        recordedBy: uid,
        recordedByName,
        createdAt: serverTimestamp(),
      });

      tx.update(billRef, {
        amountPaid: nextPaid,
        balanceDue: nextDue,
        paymentStatus: nextPaymentStatus,
        updatedAt: serverTimestamp(),
      });

      if (customerSnap.exists()) {
        const applied = roundMoney(nextPaid - prevPaid);
        tx.update(customerRef, {
          totalDue: Math.max(0, roundMoney(Number(customerSnap.data().totalDue ?? 0) - applied)),
          updatedAt: serverTimestamp(),
        });
      }
    });

    return fetchBillDetail(billId);
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('not found') ||
        err.message.includes('cancelled') ||
        err.message.includes('exceed balance'))
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `bills/${billId}/payments`);
  }
}
