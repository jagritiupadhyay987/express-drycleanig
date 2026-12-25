import { useEffect, useState } from 'react';
import { BUSINESS_INFO, type BillDetail } from '../types.ts';
import {
  formatDateShort,
  formatPlainNumber,
  getOrderStatusLabel,
  getPaymentStatusLabel,
  getServiceLabel,
} from '../lib/format.ts';
import { generateUpiQrDataUrl, UPI_CONFIG } from '../lib/upi.ts';

interface BillBookPreviewProps {
  bill: BillDetail;
  compact?: boolean;
}

export function BillBookPreview({ bill, compact = false }: BillBookPreviewProps) {
  const minRows = compact ? 6 : 10;
  const paddedRows = Math.max(bill.items.length, minRows);
  const hasDiscount = bill.discountAmount > 0;
  const showQr = bill.balanceDue > 0 && bill.orderStatus !== 'cancelled' && !compact;
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  useEffect(() => {
    if (!showQr) {
      setQrDataUrl('');
      return;
    }
    let active = true;
    generateUpiQrDataUrl(bill.balanceDue, `Bill ${bill.billNumber}`, 180)
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [showQr, bill.balanceDue, bill.billNumber]);

  return (
    <div
      id={compact ? undefined : 'printable-bill'}
      className="bg-white text-[#18181B] border border-[#27272A] mx-auto w-full max-w-[620px] select-text"
    >
      {/* Top bill strip */}
      <div className="px-4 pt-3 pb-2.5 border-b border-[#27272A]">
        <div className="flex items-start justify-between gap-3 text-[11px] text-[#52525B] mb-1">
          <img
            src="/assets/aistudio/new_express_logo_hd.png"
            alt={BUSINESS_INFO.name}
            referrerPolicy="no-referrer"
            className={`${compact ? 'h-10' : 'h-12'} w-auto object-contain object-left shrink-0`}
          />
          <div className="text-right shrink-0 pt-0.5">
            <div className="font-medium text-[#3F3F46]">Cash / Credit Bill</div>
            <div className="font-mono tabular-nums mt-0.5">
              Ph: {BUSINESS_INFO.phones.join(', ')}
            </div>
          </div>
        </div>

        <h2
          className="text-center font-bold text-[#B91C1C] tracking-wide uppercase leading-tight"
          style={{
            fontFamily: 'var(--font-serif-bill)',
            fontSize: compact ? '1.25rem' : '1.65rem',
          }}
        >
          {BUSINESS_INFO.name}
        </h2>

        <p className="text-center text-xs text-[#27272A] mt-1">{BUSINESS_INFO.address}</p>
        <p className="text-center text-xs font-semibold text-[#B91C1C] mt-0.5">
          {BUSINESS_INFO.tagline}
        </p>
      </div>

      {/* Bill number & date strip */}
      <div className="grid grid-cols-3 gap-2 px-4 py-2 border-b border-[#27272A] text-xs items-center">
        <div>
          <span className="text-[#52525B] mr-1">Bill No.</span>
          <span className="font-mono font-semibold text-sm text-[#B91C1C] tabular-nums">
            {bill.billNumber}
          </span>
        </div>
        <div className="text-center tabular-nums">
          <span className="text-[#52525B] mr-1">Date:</span>
          <span className="font-medium text-[#18181B]">{formatDateShort(bill.billDate)}</span>
        </div>
        <div className="text-right tabular-nums">
          <span className="text-[#52525B] mr-1">Delivery:</span>
          <span className="font-medium text-[#18181B]">{formatDateShort(bill.deliveryDate)}</span>
        </div>
      </div>

      {/* Customer details */}
      <div className="px-4 py-2 border-b border-[#27272A] text-xs space-y-1">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <span className="font-semibold text-[#27272A] mr-1.5">Name:</span>
            <span className="text-[#18181B]">{bill.customerName}</span>
          </div>
          <div className="font-mono tabular-nums">
            <span className="font-sans font-semibold text-[#27272A] mr-1.5">Mobile:</span>
            <span>{bill.customerMobile}</span>
          </div>
        </div>
        <div>
          <span className="font-semibold text-[#27272A] mr-1.5">Address:</span>
          <span className="text-[#27272A]">{bill.customerAddress || '—'}</span>
        </div>
      </div>

      {/* Bordered paper bill table */}
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr className="bg-[#F4F3F0] border-b border-[#27272A]">
              <th className="py-1.5 px-2 border-r border-[#27272A] w-11 text-center font-semibold">
                S.No.
              </th>
              <th className="py-1.5 px-2 border-r border-[#27272A] text-left font-semibold">
                Garment
              </th>
              <th className="py-1.5 px-2 border-r border-[#27272A] w-20 text-center font-semibold">
                Type
              </th>
              <th className="py-1.5 px-2 border-r border-[#27272A] w-12 text-center font-semibold">
                Qty
              </th>
              <th className="py-1.5 px-2 border-r border-[#27272A] w-16 text-right font-semibold">
                Rate
              </th>
              <th className="py-1.5 px-2 w-24 text-right font-semibold">Amount (₹)</th>
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: paddedRows }).map((_, idx) => {
              const item = bill.items[idx];
              return (
                <tr key={idx} className="border-b border-[#D4D4D8] h-7">
                  <td className="py-1 px-2 border-r border-[#27272A] text-center font-mono tabular-nums text-[#52525B]">
                    {item ? item.serialNo : ''}
                  </td>
                  <td className="py-1 px-2 border-r border-[#27272A] text-[#18181B]">
                    {item ? item.garmentName : ''}
                  </td>
                  <td className="py-1 px-2 border-r border-[#27272A] text-center text-[#3F3F46] whitespace-nowrap">
                    {item ? getServiceLabel(item.serviceType) : ''}
                  </td>
                  <td className="py-1 px-2 border-r border-[#27272A] text-center font-mono tabular-nums">
                    {item ? formatPlainNumber(item.quantity) : ''}
                  </td>
                  <td className="py-1 px-2 border-r border-[#27272A] text-right font-mono tabular-nums">
                    {item ? formatPlainNumber(item.rate) : ''}
                  </td>
                  <td className="py-1 px-2 text-right font-mono tabular-nums font-medium">
                    {item ? formatPlainNumber(item.amount) : ''}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Totals & status */}
      <div className="grid grid-cols-1 sm:grid-cols-12 border-t border-[#27272A]">
        <div className="sm:col-span-7 p-3 text-xs flex items-start justify-between gap-3 border-b sm:border-b-0 sm:border-r border-[#27272A]">
          <div className="space-y-1 min-w-0">
            <div>
              <span className="text-[#52525B]">Order Status: </span>
              <span className="font-semibold text-[#18181B]">
                {getOrderStatusLabel(bill.orderStatus)}
              </span>
            </div>
            <div>
              <span className="text-[#52525B]">Payment Status: </span>
              <span className="font-semibold text-[#18181B]">
                {getPaymentStatusLabel(bill.paymentStatus)}
              </span>
            </div>
            {bill.notes ? (
              <p className="text-[#3F3F46] pt-1">
                <span className="font-medium">Note:</span> {bill.notes}
              </p>
            ) : null}
          </div>

          {showQr && qrDataUrl ? (
            <div className="shrink-0 flex flex-col items-center text-center border border-[#D4D4D8] rounded p-1.5 bg-white">
              <img
                src={qrDataUrl}
                alt={`Scan to pay Rs.${formatPlainNumber(bill.balanceDue)}`}
                className="w-16 h-16 object-contain"
              />
              <div className="text-[9px] font-bold text-[#002E6E] mt-0.5 leading-tight tabular-nums">
                Pay ₹{formatPlainNumber(bill.balanceDue)}
              </div>
              <div className="text-[8px] text-[#52525B] leading-tight">
                {UPI_CONFIG.pa}
              </div>
            </div>
          ) : null}
        </div>

        <div className="sm:col-span-5 p-3 text-xs space-y-1 tabular-nums">
          <div className="flex justify-between">
            <span className="text-[#52525B]">Subtotal</span>
            <span className="font-mono">₹{formatPlainNumber(bill.subtotal)}</span>
          </div>
          {hasDiscount ? (
            <div className="flex justify-between">
              <span className="text-[#52525B]">
                Discount
                {bill.discountType === 'percent'
                  ? ` (${formatPlainNumber(bill.discountValue)}%)`
                  : ''}
              </span>
              <span className="font-mono">-₹{formatPlainNumber(bill.discountAmount)}</span>
            </div>
          ) : null}
          <div className="flex justify-between pt-1.5 mt-1 border-t border-[#A1A1AA] font-semibold text-sm text-[#B91C1C]">
            <span>Grand Total</span>
            <span className="font-mono">₹{formatPlainNumber(bill.totalAmount)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#52525B]">Amount Paid</span>
            <span className="font-mono">₹{formatPlainNumber(bill.amountPaid)}</span>
          </div>
          <div
            className={`flex justify-between font-semibold ${
              bill.balanceDue > 0 ? 'text-[#B91C1C]' : 'text-[#15803D]'
            }`}
          >
            <span>Balance Due</span>
            <span className="font-mono">₹{formatPlainNumber(bill.balanceDue)}</span>
          </div>
        </div>
      </div>

      {/* Signatures */}
      <div className="grid grid-cols-2 gap-6 px-6 pt-8 pb-3 border-t border-[#27272A] text-[11px] text-[#3F3F46]">
        <div className="text-center">
          <div className="border-t border-[#52525B] pt-1.5">Customer Signature</div>
        </div>
        <div className="text-center">
          <div className="text-[10px] text-[#71717A] -mt-5 mb-3">
            For {BUSINESS_INFO.name}
          </div>
          <div className="border-t border-[#52525B] pt-1.5">Authorised Signature</div>
        </div>
      </div>
    </div>
  );
}
