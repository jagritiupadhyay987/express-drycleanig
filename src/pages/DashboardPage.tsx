import { useEffect, useState } from 'react';
import { FilePlus2, ArrowRight, RefreshCw, QrCode } from 'lucide-react';
import { fetchDashboardData } from '../lib/store.ts';
import { formatDateShort, formatINR } from '../lib/format.ts';
import type { AppPage, DashboardData } from '../types.ts';
import { OrderStatusText, PaymentStatusText } from '../components/StatusControls.tsx';

interface DashboardPageProps {
  onNavigate: (page: AppPage) => void;
  onOpenBill: (billId: string) => void;
  onOpenQr: () => void;
  refreshTick: number;
}

export function DashboardPage({ onNavigate, onOpenBill, onOpenQr, refreshTick }: DashboardPageProps) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function loadDashboard() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchDashboardData();
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load dashboard.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadDashboard();
  }, [refreshTick]);

  const maxSale = data ? Math.max(...data.sevenDaySales.map((d) => d.sales), 100) : 100;

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#18181B]">Dashboard</h1>
          <p className="text-sm text-[#52525B] mt-0.5 tabular-nums">
            {data
              ? `Next bill #${data.nextBillNumber} · ${formatDateShort(data.today)}`
              : 'Today’s overview for New Express Dry Cleaning'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenQr}
            className="h-10 px-3.5 flex items-center gap-2 text-sm font-semibold text-[#002E6E] bg-white border border-[#BFDBFE] hover:bg-[#EFF6FF] rounded-lg transition-colors whitespace-nowrap"
          >
            <QrCode className="w-4 h-4" />
            <span>Payment QR</span>
          </button>
          <button
            type="button"
            onClick={() => void loadDashboard()}
            className="h-10 px-3.5 flex items-center gap-2 text-sm font-medium text-[#3F3F46] bg-white border border-[#D4D4D8] hover:bg-[#F4F4F5] rounded-lg transition-colors whitespace-nowrap"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('new-bill')}
            className="h-10 px-4 flex items-center gap-2 text-sm font-semibold text-white bg-[#B91C1C] hover:bg-[#991B1B] rounded-lg transition-colors whitespace-nowrap"
          >
            <FilePlus2 className="w-4 h-4" />
            <span>New Bill</span>
          </button>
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

      {/* KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white border border-[#E4E4E7] rounded-xl p-4 sm:p-5">
          <div className="text-xs font-medium text-[#52525B]">Daily Sales</div>
          <div className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-[#18181B] mt-2">
            {loading && !data ? '—' : formatINR(data?.dailySales ?? 0)}
          </div>
          <div className="text-xs text-[#71717A] mt-1 tabular-nums">
            {data
              ? `${data.dailyBills} bill${data.dailyBills === 1 ? '' : 's'} · ${formatINR(data.dailyCollected)} collected`
              : 'Loading…'}
          </div>
        </div>

        <div className="bg-white border border-[#E4E4E7] rounded-xl p-4 sm:p-5">
          <div className="text-xs font-medium text-[#52525B]">Monthly Revenue</div>
          <div className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-[#18181B] mt-2">
            {loading && !data ? '—' : formatINR(data?.monthlyRevenue ?? 0)}
          </div>
          <div className="text-xs text-[#71717A] mt-1 tabular-nums">
            {data
              ? `${data.monthlyBills} bill${data.monthlyBills === 1 ? '' : 's'} this month`
              : 'Loading…'}
          </div>
        </div>

        <div className="bg-white border border-[#E4E4E7] rounded-xl p-4 sm:p-5">
          <div className="text-xs font-medium text-[#52525B]">Pending Orders</div>
          <div className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-[#18181B] mt-2">
            {loading && !data ? '—' : (data?.openOrders ?? 0)}
          </div>
          <div className="text-xs text-[#71717A] mt-1 tabular-nums">
            {data
              ? `${data.statusBreakdown.pending} pending · ${data.statusBreakdown.processing} processing · ${data.statusBreakdown.ready} ready`
              : 'Loading…'}
          </div>
        </div>

        <div className="bg-white border border-[#E4E4E7] rounded-xl p-4 sm:p-5">
          <div className="text-xs font-medium text-[#52525B]">Money Due</div>
          <div
            className={`text-xl sm:text-2xl font-bold font-mono tabular-nums mt-2 ${
              (data?.moneyDue ?? 0) > 0 ? 'text-[#B91C1C]' : 'text-[#15803D]'
            }`}
          >
            {loading && !data ? '—' : formatINR(data?.moneyDue ?? 0)}
          </div>
          <div className="text-xs text-[#71717A] mt-1 tabular-nums">
            {data
              ? `${data.unpaidBillsCount} bill${data.unpaidBillsCount === 1 ? '' : 's'} with balance`
              : 'Loading…'}
          </div>
        </div>
      </section>

      {/* 7-Day Sales Chart + Delivery Queue */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="lg:col-span-7 bg-white border border-[#E4E4E7] rounded-xl p-5">
          <div className="flex items-center justify-between gap-2 mb-5">
            <div>
              <h2 className="text-base font-semibold text-[#18181B]">Last 7 Days Sales</h2>
              <p className="text-xs text-[#71717A] mt-0.5">Daily bill totals excluding cancelled orders</p>
            </div>
            <span className="text-xs font-mono text-[#52525B] tabular-nums">
              {data
                ? formatINR(data.sevenDaySales.reduce((s, d) => s + d.sales, 0))
                : '₹0'}
            </span>
          </div>

          <div className="h-48 flex items-end justify-between gap-2 sm:gap-3 pt-4">
            {(data?.sevenDaySales ?? []).map((day) => {
              const pct = day.sales > 0 ? Math.max(8, Math.round((day.sales / maxSale) * 100)) : 2;
              const isToday = data?.today === day.date;
              return (
                <div key={day.date} className="flex-1 flex flex-col items-center gap-2 min-w-0">
                  <div className="text-[10px] sm:text-[11px] font-mono tabular-nums text-[#52525B] truncate max-w-full">
                    {day.sales > 0 ? formatINR(day.sales) : '—'}
                  </div>
                  <div className="w-full h-32 flex items-end justify-center">
                    <div
                      title={`${day.label}: ${formatINR(day.sales)} (${day.count} bills)`}
                      style={{ height: `${pct}%` }}
                      className={`w-full max-w-[44px] rounded-t-md transition-colors ${
                        day.sales === 0
                          ? 'bg-[#E4E4E7]'
                          : isToday
                            ? 'bg-[#B91C1C]'
                            : 'bg-[#27272A]'
                      }`}
                    />
                  </div>
                  <div
                    className={`text-[10px] sm:text-[11px] truncate max-w-full ${
                      isToday ? 'font-semibold text-[#B91C1C]' : 'text-[#71717A]'
                    }`}
                  >
                    {day.label}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <section className="lg:col-span-5 bg-white border border-[#E4E4E7] rounded-xl p-5 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-base font-semibold text-[#18181B]">Delivery Queue</h2>
              <p className="text-xs text-[#71717A] mt-0.5 tabular-nums">
                {data?.statusBreakdown.dueToday ?? 0} due today
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('bills')}
              className="text-xs font-semibold text-[#B91C1C] hover:underline flex items-center gap-1 whitespace-nowrap"
            >
              <span>All Bills</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {!data || data.deliveryQueue.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center py-10 text-center">
              <p className="text-sm font-medium text-[#3F3F46]">No open orders right now</p>
              <p className="text-xs text-[#71717A] mt-1">
                Orders marked pending, processing, or ready will appear here.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#F4F4F5] -mx-1">
              {data.deliveryQueue.map((bill) => (
                <button
                  key={bill.id}
                  type="button"
                  onClick={() => onOpenBill(bill.id)}
                  className="w-full px-2 py-3 flex items-center justify-between gap-3 text-left hover:bg-[#FAFAFA] rounded-lg transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-sm">
                      <span className="font-mono font-semibold text-[#B91C1C] tabular-nums">
                        #{bill.billNumber}
                      </span>
                      <span className="font-medium text-[#18181B] truncate">
                        {bill.customerName}
                      </span>
                    </div>
                    <div className="text-xs text-[#71717A] mt-0.5 tabular-nums">
                      Due {formatDateShort(bill.deliveryDate)} · {bill.itemCount} item
                      {bill.itemCount === 1 ? '' : 's'}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <OrderStatusText status={bill.orderStatus} />
                    <div className="text-xs font-mono tabular-nums text-[#3F3F46] mt-0.5">
                      {bill.balanceDue > 0 ? `Due ${formatINR(bill.balanceDue)}` : 'Paid'}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Recent Bills Table */}
      <section className="bg-white border border-[#E4E4E7] rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E4E4E7] flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-[#18181B]">Recent Bills</h2>
          <button
            type="button"
            onClick={() => onNavigate('bills')}
            className="text-xs font-semibold text-[#B91C1C] hover:underline whitespace-nowrap"
          >
            View All & Search
          </button>
        </div>

        {!data || data.recentBills.length === 0 ? (
          <div className="px-5 py-12 text-center">
            <p className="text-sm font-medium text-[#3F3F46]">No bills created yet</p>
            <p className="text-xs text-[#71717A] mt-1 mb-4">
              Your first bill will automatically receive number 10203.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('new-bill')}
              className="h-10 px-4 inline-flex items-center gap-2 text-sm font-semibold text-white bg-[#B91C1C] hover:bg-[#991B1B] rounded-lg transition-colors"
            >
              <FilePlus2 className="w-4 h-4" />
              <span>Create First Bill</span>
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E4E4E7] bg-[#FAFAFA] text-xs text-[#52525B]">
                  <th className="py-2.5 px-4 text-left font-semibold">Bill #</th>
                  <th className="py-2.5 px-4 text-left font-semibold">Customer</th>
                  <th className="py-2.5 px-4 text-left font-semibold hidden sm:table-cell">Date</th>
                  <th className="py-2.5 px-4 text-left font-semibold">Order</th>
                  <th className="py-2.5 px-4 text-left font-semibold hidden md:table-cell">Payment</th>
                  <th className="py-2.5 px-4 text-right font-semibold">Total</th>
                  <th className="py-2.5 px-4 text-right font-semibold hidden sm:table-cell">Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F4F4F5]">
                {data.recentBills.map((bill) => (
                  <tr
                    key={bill.id}
                    onClick={() => onOpenBill(bill.id)}
                    className="hover:bg-[#FAFAFA] cursor-pointer transition-colors"
                  >
                    <td className="py-3 px-4 font-mono font-semibold text-[#B91C1C] tabular-nums whitespace-nowrap">
                      #{bill.billNumber}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-[#18181B]">{bill.customerName}</div>
                      <div className="text-xs font-mono text-[#71717A] tabular-nums">
                        {bill.customerMobile}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs text-[#52525B] tabular-nums hidden sm:table-cell whitespace-nowrap">
                      {formatDateShort(bill.billDate)}
                    </td>
                    <td className="py-3 px-4">
                      <OrderStatusText status={bill.orderStatus} />
                    </td>
                    <td className="py-3 px-4 hidden md:table-cell">
                      <PaymentStatusText status={bill.paymentStatus} />
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-medium tabular-nums whitespace-nowrap">
                      {formatINR(bill.totalAmount)}
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-mono tabular-nums hidden sm:table-cell whitespace-nowrap ${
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
        )}
      </section>
    </div>
  );
}
