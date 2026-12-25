import { useEffect, useState } from 'react';
import { Search, FilePlus2 } from 'lucide-react';
import { fetchBills, updateBillStatus } from '../lib/store.ts';
import { formatDateShort, formatINR } from '../lib/format.ts';
import type { AppPage, BillSummary, OrderStatus } from '../types.ts';
import { OrderStatusText, PaymentStatusText } from '../components/StatusControls.tsx';

interface BillsPageProps {
  onNavigate: (page: AppPage) => void;
  onOpenBill: (billId: string) => void;
  refreshTick: number;
  onNotify: (message: string, type?: 'success' | 'error') => void;
}

export function BillsPage({ onNavigate, onOpenBill, refreshTick, onNotify }: BillsPageProps) {
  const [search, setSearch] = useState('');
  const [orderStatus, setOrderStatus] = useState<string>('');
  const [paymentStatus, setPaymentStatus] = useState<string>('');
  const [bills, setBills] = useState<BillSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function loadBills() {
    setLoading(true);
    setError(null);
    try {
      const list = await fetchBills({
        search,
        orderStatus,
        paymentStatus,
      });
      setBills(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load bills.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadBills();
    }, 150);
    return () => window.clearTimeout(timer);
  }, [search, orderStatus, paymentStatus, refreshTick]);

  async function handleQuickStatus(billId: string, billNumber: number, nextStatus: OrderStatus) {
    try {
      await updateBillStatus(billId, nextStatus);
      setBills((prev) =>
        prev.map((b) => (b.id === billId ? { ...b, orderStatus: nextStatus } : b))
      );
      onNotify(`Bill #${billNumber} marked ${nextStatus}.`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not update status.', 'error');
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#18181B]">All Bills</h1>
          <p className="text-sm text-[#52525B] mt-0.5 tabular-nums">
            Search by customer name, mobile number, or bill number.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('new-bill')}
          className="h-10 px-4 flex items-center gap-2 text-sm font-semibold text-white bg-[#B91C1C] hover:bg-[#991B1B] rounded-lg transition-colors whitespace-nowrap"
        >
          <FilePlus2 className="w-4 h-4" />
          <span>New Bill</span>
        </button>
      </div>

      {/* Filters Toolbar */}
      <div className="bg-white border border-[#E4E4E7] rounded-xl p-4 grid grid-cols-1 md:grid-cols-12 gap-3">
        <div className="md:col-span-6 relative">
          <Search className="w-4 h-4 text-[#71717A] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, mobile, or bill # (e.g. 10203)"
            className="w-full h-11 pl-10 pr-3 text-sm bg-white border border-[#D4D4D8] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#B91C1C]/20 focus:border-[#B91C1C]"
          />
        </div>
        <div className="md:col-span-3">
          <select
            aria-label="Filter by order status"
            value={orderStatus}
            onChange={(e) => setOrderStatus(e.target.value)}
            className="w-full h-11 px-3 text-sm bg-white border border-[#D4D4D8] rounded-lg"
          >
            <option value="">All Order Statuses</option>
            <option value="pending">Pending</option>
            <option value="processing">Processing</option>
            <option value="ready">Ready</option>
            <option value="delivered">Delivered</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </div>
        <div className="md:col-span-3">
          <select
            aria-label="Filter by payment status"
            value={paymentStatus}
            onChange={(e) => setPaymentStatus(e.target.value)}
            className="w-full h-11 px-3 text-sm bg-white border border-[#D4D4D8] rounded-lg"
          >
            <option value="">All Payment Statuses</option>
            <option value="unpaid">Unpaid</option>
            <option value="partial">Partially Paid</option>
            <option value="paid">Paid</option>
          </select>
        </div>
      </div>

      {error ? (
        <div
          role="alert"
          className="px-4 py-3 text-sm text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] rounded-lg break-words"
        >
          {error}
        </div>
      ) : null}

      <div className="bg-white border border-[#E4E4E7] rounded-xl overflow-hidden">
        {loading && bills.length === 0 ? (
          <div className="p-12 text-center text-sm text-[#71717A]">Loading bills…</div>
        ) : bills.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-sm font-medium text-[#3F3F46]">No matching bills found</p>
            <p className="text-xs text-[#71717A] mt-1">
              {search || orderStatus || paymentStatus
                ? 'Try clearing your search or filters.'
                : 'Create your first bill to start tracking orders.'}
            </p>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[#E4E4E7] bg-[#FAFAFA] text-xs text-[#52525B]">
                    <th className="py-2.5 px-4 text-left font-semibold">Bill #</th>
                    <th className="py-2.5 px-4 text-left font-semibold">Customer</th>
                    <th className="py-2.5 px-4 text-left font-semibold">Bill / Delivery</th>
                    <th className="py-2.5 px-4 text-left font-semibold">Order Status</th>
                    <th className="py-2.5 px-4 text-left font-semibold">Payment</th>
                    <th className="py-2.5 px-4 text-right font-semibold">Total</th>
                    <th className="py-2.5 px-4 text-right font-semibold">Balance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F4F4F5]">
                  {bills.map((bill) => (
                    <tr key={bill.id} className="hover:bg-[#FAFAFA] transition-colors">
                      <td
                        onClick={() => onOpenBill(bill.id)}
                        className="py-3 px-4 font-mono font-semibold text-[#B91C1C] tabular-nums cursor-pointer whitespace-nowrap"
                      >
                        #{bill.billNumber}
                      </td>
                      <td
                        onClick={() => onOpenBill(bill.id)}
                        className="py-3 px-4 cursor-pointer"
                      >
                        <div className="font-medium text-[#18181B]">{bill.customerName}</div>
                        <div className="text-xs font-mono text-[#71717A] tabular-nums">
                          {bill.customerMobile}
                        </div>
                      </td>
                      <td
                        onClick={() => onOpenBill(bill.id)}
                        className="py-3 px-4 text-xs text-[#52525B] tabular-nums cursor-pointer whitespace-nowrap"
                      >
                        <div>{formatDateShort(bill.billDate)}</div>
                        <div className="text-[#71717A]">Due {formatDateShort(bill.deliveryDate)}</div>
                      </td>
                      <td className="py-3 px-4">
                        <select
                          aria-label={`Order status for bill ${bill.billNumber}`}
                          value={bill.orderStatus}
                          onChange={(e) =>
                            void handleQuickStatus(
                              bill.id,
                              bill.billNumber,
                              e.target.value as OrderStatus
                            )
                          }
                          className="h-8 px-2 text-xs font-medium bg-white border border-[#D4D4D8] rounded-md"
                        >
                          <option value="pending">Pending</option>
                          <option value="processing">Processing</option>
                          <option value="ready">Ready</option>
                          <option value="delivered">Delivered</option>
                          <option value="cancelled">Cancelled</option>
                        </select>
                      </td>
                      <td
                        onClick={() => onOpenBill(bill.id)}
                        className="py-3 px-4 cursor-pointer"
                      >
                        <PaymentStatusText status={bill.paymentStatus} />
                      </td>
                      <td
                        onClick={() => onOpenBill(bill.id)}
                        className="py-3 px-4 text-right font-mono font-medium tabular-nums cursor-pointer whitespace-nowrap"
                      >
                        {formatINR(bill.totalAmount)}
                      </td>
                      <td
                        onClick={() => onOpenBill(bill.id)}
                        className={`py-3 px-4 text-right font-mono tabular-nums cursor-pointer whitespace-nowrap ${
                          bill.balanceDue > 0 ? 'text-[#B91C1C] font-semibold' : 'text-[#71717A]'
                        }`}
                      >
                        {bill.balanceDue > 0 ? formatINR(bill.balanceDue) : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Card List */}
            <div className="md:hidden divide-y divide-[#E4E4E7]">
              {bills.map((bill) => (
                <button
                  key={bill.id}
                  type="button"
                  onClick={() => onOpenBill(bill.id)}
                  className="w-full p-4 text-left hover:bg-[#FAFAFA] transition-colors space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="font-mono font-bold text-[#B91C1C] tabular-nums mr-2">
                        #{bill.billNumber}
                      </span>
                      <span className="font-semibold text-[#18181B]">{bill.customerName}</span>
                    </div>
                    <span className="font-mono font-bold text-[#18181B] tabular-nums shrink-0">
                      {formatINR(bill.totalAmount)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-xs text-[#71717A]">
                    <span className="font-mono tabular-nums">{bill.customerMobile}</span>
                    <span className="tabular-nums">Due {formatDateShort(bill.deliveryDate)}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <OrderStatusText status={bill.orderStatus} />
                      <span aria-hidden="true" className="text-[#D4D4D8]">·</span>
                      <PaymentStatusText status={bill.paymentStatus} />
                    </div>
                    {bill.balanceDue > 0 ? (
                      <span className="text-xs font-mono font-semibold text-[#B91C1C] tabular-nums">
                        Bal {formatINR(bill.balanceDue)}
                      </span>
                    ) : null}
                  </div>
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
