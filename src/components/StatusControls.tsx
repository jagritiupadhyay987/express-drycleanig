import type { OrderStatus, PaymentStatus } from '../types.ts';
import { getOrderStatusLabel, getPaymentStatusLabel } from '../lib/format.ts';

export function OrderStatusText({ status }: { status: OrderStatus }) {
  const colorClass =
    status === 'delivered'
      ? 'text-[#15803D]'
      : status === 'ready'
        ? 'text-[#0F766E]'
        : status === 'processing'
          ? 'text-[#B45309]'
          : status === 'cancelled'
            ? 'text-[#71717A] line-through'
            : 'text-[#B91C1C]';

  return (
    <span className={`text-xs font-semibold whitespace-nowrap ${colorClass}`}>
      {getOrderStatusLabel(status)}
    </span>
  );
}

export function PaymentStatusText({ status }: { status: PaymentStatus }) {
  const colorClass =
    status === 'paid'
      ? 'text-[#15803D]'
      : status === 'partial'
        ? 'text-[#B45309]'
        : 'text-[#B91C1C]';

  return (
    <span className={`text-xs font-semibold whitespace-nowrap ${colorClass}`}>
      {getPaymentStatusLabel(status)}
    </span>
  );
}
