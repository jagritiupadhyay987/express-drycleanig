export type ServiceType = 'dry_clean' | 'wash' | 'press';
export type DiscountType = 'percent' | 'amount';
export type PaymentStatus = 'paid' | 'unpaid' | 'partial';
export type OrderStatus = 'pending' | 'processing' | 'ready' | 'delivered' | 'cancelled';
export type PaymentMethod = 'cash' | 'upi' | 'card' | 'bank';

export const ALLOWED_SERVICES: ReadonlySet<ServiceType> = new Set([
  'dry_clean',
  'wash',
  'press',
]);
export const ALLOWED_DISCOUNT_TYPES: ReadonlySet<DiscountType> = new Set(['percent', 'amount']);
export const ALLOWED_ORDER_STATUSES: ReadonlySet<OrderStatus> = new Set([
  'pending',
  'processing',
  'ready',
  'delivered',
  'cancelled',
]);
export const ALLOWED_PAYMENT_METHODS: ReadonlySet<PaymentMethod> = new Set([
  'cash',
  'upi',
  'card',
  'bank',
]);

export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function normalizeMobile(input: unknown): string | null {
  if (typeof input !== 'string' && typeof input !== 'number') {
    return null;
  }
  const digits = String(input).replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  if (digits.length === 11 && digits.startsWith('0')) {
    return digits.slice(1);
  }
  if (digits.length >= 10 && digits.length <= 15) {
    return digits;
  }
  return null;
}

export function isIsoDate(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(value);
}

export interface NormalizedBillItem {
  serialNo: number;
  garmentName: string;
  serviceType: ServiceType;
  quantity: number;
  rate: number;
  amount: number;
}

export interface RecalculatedBill {
  items: NormalizedBillItem[];
  subtotal: number;
  discountType: DiscountType;
  discountValue: number;
  discountAmount: number;
  totalAmount: number;
  amountPaid: number;
  balanceDue: number;
  paymentStatus: PaymentStatus;
}

export function recalculateBillTotals(params: {
  rawItems: unknown;
  discountType: unknown;
  discountValue: unknown;
  amountPaid: unknown;
}): { ok: true; data: RecalculatedBill } | { ok: false; error: string } {
  if (!Array.isArray(params.rawItems) || params.rawItems.length === 0) {
    return { ok: false, error: 'Add at least one garment item to the bill.' };
  }
  if (params.rawItems.length > 100) {
    return { ok: false, error: 'A single bill cannot exceed 100 line items.' };
  }

  const items: NormalizedBillItem[] = [];
  let subtotal = 0;

  for (let i = 0; i < params.rawItems.length; i += 1) {
    const raw = params.rawItems[i];
    if (!raw || typeof raw !== 'object') {
      return { ok: false, error: `Item #${i + 1} is invalid.` };
    }
    const obj = raw as Record<string, unknown>;
    const garmentName = typeof obj.garmentName === 'string' ? obj.garmentName.trim() : '';
    const serviceType = obj.serviceType as ServiceType;
    const quantity = Number(obj.quantity);
    const rate = Number(obj.rate);

    if (!garmentName || garmentName.length > 120) {
      return { ok: false, error: `Item #${i + 1}: enter a valid garment name.` };
    }
    if (!ALLOWED_SERVICES.has(serviceType)) {
      return { ok: false, error: `Item #${i + 1}: select Dry Clean, Wash, or Press.` };
    }
    if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 5000) {
      return { ok: false, error: `Item #${i + 1}: quantity must be greater than 0.` };
    }
    if (!Number.isFinite(rate) || rate < 0 || rate > 1000000) {
      return { ok: false, error: `Item #${i + 1}: rate must be a valid non-negative number.` };
    }

    const cleanQty = roundMoney(quantity);
    const cleanRate = roundMoney(rate);
    const amount = roundMoney(cleanQty * cleanRate);
    subtotal = roundMoney(subtotal + amount);

    items.push({
      serialNo: i + 1,
      garmentName,
      serviceType,
      quantity: cleanQty,
      rate: cleanRate,
      amount,
    });
  }

  const discountType: DiscountType = ALLOWED_DISCOUNT_TYPES.has(
    params.discountType as DiscountType
  )
    ? (params.discountType as DiscountType)
    : 'amount';

  const rawDiscountVal =
    params.discountValue === '' || params.discountValue === undefined || params.discountValue === null
      ? 0
      : Number(params.discountValue);

  if (!Number.isFinite(rawDiscountVal) || rawDiscountVal < 0) {
    return { ok: false, error: 'Discount must be a non-negative number.' };
  }

  if (discountType === 'percent' && rawDiscountVal > 100) {
    return { ok: false, error: 'Percentage discount cannot exceed 100%.' };
  }

  const discountValue = roundMoney(rawDiscountVal);
  const rawDiscountAmount =
    discountType === 'percent' ? (subtotal * discountValue) / 100 : discountValue;
  const discountAmount = roundMoney(Math.min(subtotal, Math.max(0, rawDiscountAmount)));
  const totalAmount = roundMoney(Math.max(0, subtotal - discountAmount));

  const rawPaid =
    params.amountPaid === '' || params.amountPaid === undefined || params.amountPaid === null
      ? 0
      : Number(params.amountPaid);

  if (!Number.isFinite(rawPaid) || rawPaid < 0) {
    return { ok: false, error: 'Amount paid must be a non-negative number.' };
  }

  const amountPaid = roundMoney(Math.min(totalAmount, rawPaid));
  const balanceDue = roundMoney(Math.max(0, totalAmount - amountPaid));

  let paymentStatus: PaymentStatus = 'unpaid';
  if (totalAmount === 0 || balanceDue === 0) {
    paymentStatus = 'paid';
  } else if (amountPaid > 0) {
    paymentStatus = 'partial';
  }

  return {
    ok: true,
    data: {
      items,
      subtotal,
      discountType,
      discountValue,
      discountAmount,
      totalAmount,
      amountPaid,
      balanceDue,
      paymentStatus,
    },
  };
}

export function derivePaymentStatus(totalAmount: number, amountPaid: number): {
  amountPaid: number;
  balanceDue: number;
  paymentStatus: PaymentStatus;
} {
  const cleanTotal = roundMoney(Math.max(0, totalAmount));
  const cleanPaid = roundMoney(Math.min(cleanTotal, Math.max(0, amountPaid)));
  const balanceDue = roundMoney(Math.max(0, cleanTotal - cleanPaid));
  let paymentStatus: PaymentStatus = 'unpaid';
  if (cleanTotal === 0 || balanceDue === 0) {
    paymentStatus = 'paid';
  } else if (cleanPaid > 0) {
    paymentStatus = 'partial';
  }
  return { amountPaid: cleanPaid, balanceDue, paymentStatus };
}
