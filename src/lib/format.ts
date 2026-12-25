import {
  BUSINESS_INFO,
  type BillDetail,
  type DiscountType,
  type OrderStatus,
  type PaymentMethod,
  type PaymentStatus,
  type ServiceType,
} from '../types.ts';

export function formatINR(value: number): string {
  const num = Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: num % 1 === 0 ? 0 : 2,
  }).format(num);
}

export function formatPlainNumber(value: number): string {
  const num = Number.isFinite(value) ? value : 0;
  return num % 1 === 0 ? String(num) : num.toFixed(2);
}

export function formatDateShort(isoDate: string | null | undefined): string {
  if (!isoDate) return '—';
  const date = new Date(isoDate.length === 10 ? `${isoDate}T00:00:00` : isoDate);
  if (Number.isNaN(date.getTime())) return isoDate;
  return date.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDateTime(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return isoDate;
  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function getServiceLabel(type: ServiceType): string {
  switch (type) {
    case 'dry_clean':
      return 'Dry Clean';
    case 'wash':
      return 'Wash';
    case 'press':
      return 'Press';
  }
}

export function getOrderStatusLabel(status: OrderStatus): string {
  switch (status) {
    case 'pending':
      return 'Pending';
    case 'processing':
      return 'Processing';
    case 'ready':
      return 'Ready';
    case 'delivered':
      return 'Delivered';
    case 'cancelled':
      return 'Cancelled';
  }
}

export function getPaymentStatusLabel(status: PaymentStatus): string {
  switch (status) {
    case 'paid':
      return 'Paid';
    case 'partial':
      return 'Partially Paid';
    case 'unpaid':
      return 'Unpaid';
  }
}

export function getPaymentMethodLabel(method: PaymentMethod): string {
  switch (method) {
    case 'cash':
      return 'Cash';
    case 'upi':
      return 'UPI';
    case 'card':
      return 'Card';
    case 'bank':
      return 'Bank Transfer';
  }
}

export function addDaysIso(baseIso: string, days: number): string {
  const d = new Date(`${baseIso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return baseIso;
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function roundMoney(val: number): number {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

export function previewBillTotals(
  items: Array<{ quantity: number; rate: number }>,
  discountType: DiscountType,
  discountValue: number,
  amountPaid: number
) {
  const subtotal = roundMoney(
    items.reduce((sum, item) => {
      const q = Number.isFinite(item.quantity) && item.quantity > 0 ? item.quantity : 0;
      const r = Number.isFinite(item.rate) && item.rate >= 0 ? item.rate : 0;
      return sum + roundMoney(q * r);
    }, 0)
  );
  const rawDiscVal = Number.isFinite(discountValue) && discountValue > 0 ? discountValue : 0;
  const rawDiscAmt =
    discountType === 'percent' ? (subtotal * Math.min(100, rawDiscVal)) / 100 : rawDiscVal;
  const discountAmount = roundMoney(Math.min(subtotal, Math.max(0, rawDiscAmt)));
  const totalAmount = roundMoney(Math.max(0, subtotal - discountAmount));
  const rawPaid = Number.isFinite(amountPaid) && amountPaid > 0 ? amountPaid : 0;
  const cleanPaid = roundMoney(Math.min(totalAmount, rawPaid));
  const balanceDue = roundMoney(Math.max(0, totalAmount - cleanPaid));
  const paymentStatus: PaymentStatus =
    totalAmount === 0 || balanceDue === 0 ? 'paid' : cleanPaid > 0 ? 'partial' : 'unpaid';

  return { subtotal, discountAmount, totalAmount, amountPaid: cleanPaid, balanceDue, paymentStatus };
}

export function buildWhatsAppUrl(bill: BillDetail): string {
  const digits = bill.customerMobile.replace(/\D/g, '');
  const phone = digits.length === 10 ? `91${digits}` : digits;
  const note = `Please find attached your Bill #${bill.billNumber} (PDF) from ${BUSINESS_INFO.name}.`;
  return `https://wa.me/${phone}?text=${encodeURIComponent(note)}`;
}
