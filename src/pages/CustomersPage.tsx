import { useEffect, useState, type FormEvent } from 'react';
import { Search, UserPlus, Pencil, X } from 'lucide-react';
import { fetchCustomerBills, fetchCustomers, saveCustomer } from '../lib/store.ts';
import { formatDateShort, formatINR } from '../lib/format.ts';
import type { AuthUser, BillSummary, Customer } from '../types.ts';
import { OrderStatusText, PaymentStatusText } from '../components/StatusControls.tsx';

interface CustomersPageProps {
  currentUser: AuthUser;
  onOpenBill: (billId: string) => void;
  onNotify: (message: string, type?: 'success' | 'error') => void;
}

export function CustomersPage({ currentUser, onOpenBill, onNotify }: CustomersPageProps) {
  const [search, setSearch] = useState('');
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [address, setAddress] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const [historyCustomer, setHistoryCustomer] = useState<Customer | null>(null);
  const [historyBills, setHistoryBills] = useState<BillSummary[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  async function loadCustomers() {
    setLoading(true);
    try {
      const list = await fetchCustomers(search);
      setCustomers(list);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not load customers.', 'error');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const t = window.setTimeout(() => {
      void loadCustomers();
    }, 150);
    return () => window.clearTimeout(t);
  }, [search]);

  function openAdd() {
    setEditing(null);
    setName('');
    setMobile('');
    setAddress('');
    setNotes('');
    setFormOpen(true);
  }

  function openEdit(c: Customer) {
    setEditing(c);
    setName(c.name);
    setMobile(c.mobile);
    setAddress(c.address);
    setNotes(c.notes);
    setFormOpen(true);
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await saveCustomer(
        { name, mobile, address, notes },
        editing ? editing.id : null,
        currentUser
      );
      onNotify(editing ? 'Customer updated.' : 'Customer added.', 'success');
      setFormOpen(false);
      void loadCustomers();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not save customer.', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function openHistory(c: Customer) {
    setHistoryCustomer(c);
    setLoadingHistory(true);
    try {
      const list = await fetchCustomerBills(c.id);
      setHistoryBills(list);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not load history.', 'error');
    } finally {
      setLoadingHistory(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#18181B]">Customers</h1>
          <p className="text-sm text-[#52525B] mt-0.5">
            Saved customers auto-fill on new bills when you enter their mobile number.
          </p>
        </div>
        <button
          type="button"
          onClick={openAdd}
          className="h-10 px-4 flex items-center gap-2 text-sm font-semibold text-white bg-[#B91C1C] hover:bg-[#991B1B] rounded-lg transition-colors whitespace-nowrap"
        >
          <UserPlus className="w-4 h-4" />
          <span>Add Customer</span>
        </button>
      </div>

      <div className="bg-white border border-[#E4E4E7] rounded-xl p-4">
        <div className="relative max-w-md">
          <Search className="w-4 h-4 text-[#71717A] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, mobile, or address"
            className="w-full h-11 pl-10 pr-3 text-sm bg-white border border-[#D4D4D8] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#B91C1C]/20 focus:border-[#B91C1C]"
          />
        </div>
      </div>

      <div className="bg-white border border-[#E4E4E7] rounded-xl overflow-hidden">
        {loading && customers.length === 0 ? (
          <div className="p-12 text-center text-sm text-[#71717A]">Loading customers…</div>
        ) : customers.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-sm font-medium text-[#3F3F46]">No customers saved yet</p>
            <p className="text-xs text-[#71717A] mt-1">
              Customers are saved automatically when you create a bill, or you can add one now.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E4E4E7] bg-[#FAFAFA] text-xs text-[#52525B]">
                  <th className="py-2.5 px-4 text-left font-semibold">Customer</th>
                  <th className="py-2.5 px-4 text-left font-semibold hidden md:table-cell">Address</th>
                  <th className="py-2.5 px-4 text-right font-semibold">Bills</th>
                  <th className="py-2.5 px-4 text-right font-semibold hidden sm:table-cell">Spent</th>
                  <th className="py-2.5 px-4 text-right font-semibold">Due</th>
                  <th className="py-2.5 px-4 text-right font-semibold w-28">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F4F4F5]">
                {customers.map((c) => (
                  <tr key={c.id} className="hover:bg-[#FAFAFA]">
                    <td className="py-3 px-4">
                      <button
                        type="button"
                        onClick={() => void openHistory(c)}
                        className="text-left group"
                      >
                        <div className="font-medium text-[#18181B] group-hover:text-[#B91C1C]">
                          {c.name}
                        </div>
                        <div className="text-xs font-mono text-[#71717A] tabular-nums">
                          {c.mobile}
                        </div>
                      </button>
                    </td>
                    <td className="py-3 px-4 text-xs text-[#52525B] max-w-xs truncate hidden md:table-cell">
                      {c.address || '—'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">{c.billCount}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums hidden sm:table-cell">
                      {formatINR(c.totalSpent)}
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-mono tabular-nums ${
                        c.totalDue > 0 ? 'text-[#B91C1C] font-semibold' : 'text-[#71717A]'
                      }`}
                    >
                      {c.totalDue > 0 ? formatINR(c.totalDue) : '—'}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => void openHistory(c)}
                        className="text-xs font-semibold text-[#B91C1C] hover:underline mr-3"
                      >
                        Bills
                      </button>
                      <button
                        type="button"
                        onClick={() => openEdit(c)}
                        aria-label={`Edit ${c.name}`}
                        className="h-8 w-8 inline-flex items-center justify-center text-[#52525B] hover:text-[#18181B] hover:bg-[#F4F4F5] rounded-md align-middle"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add / Edit Modal */}
      {formOpen ? (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white border border-[#D4D4D8] rounded-xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E4E4E7] flex items-center justify-between">
              <h2 className="text-base font-bold text-[#18181B]">
                {editing ? 'Edit Customer' : 'Add Customer'}
              </h2>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="h-8 w-8 flex items-center justify-center text-[#52525B] hover:bg-[#F4F4F5] rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSave} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#3F3F46] mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full h-11 px-3 text-sm bg-white border border-[#D4D4D8] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#3F3F46] mb-1">
                  Mobile Number
                </label>
                <input
                  type="tel"
                  required
                  disabled={Boolean(editing)}
                  value={mobile}
                  onChange={(e) => setMobile(e.target.value)}
                  className="w-full h-11 px-3 text-sm font-mono bg-white border border-[#D4D4D8] rounded-lg disabled:bg-[#F4F4F5] disabled:text-[#71717A]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#3F3F46] mb-1">Address</label>
                <textarea
                  rows={2}
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-[#D4D4D8] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#3F3F46] mb-1">
                  Notes (Optional)
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full h-11 px-3 text-sm bg-white border border-[#D4D4D8] rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="h-10 px-4 text-sm font-medium text-[#3F3F46] bg-[#F4F4F5] hover:bg-[#E4E4E7] rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="h-10 px-4 text-sm font-semibold text-white bg-[#B91C1C] hover:bg-[#991B1B] disabled:opacity-60 rounded-lg"
                >
                  {saving ? 'Saving…' : 'Save Customer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* History Modal */}
      {historyCustomer ? (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white border border-[#D4D4D8] rounded-xl w-full max-w-lg max-h-[85vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E4E4E7] flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-[#18181B]">{historyCustomer.name}</h2>
                <p className="text-xs font-mono text-[#71717A] tabular-nums">
                  {historyCustomer.mobile} · {historyCustomer.address || 'No address saved'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryCustomer(null)}
                className="h-8 w-8 flex items-center justify-center text-[#52525B] hover:bg-[#F4F4F5] rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-[#F4F4F5]">
              {loadingHistory ? (
                <div className="p-10 text-center text-sm text-[#71717A]">Loading bills…</div>
              ) : historyBills.length === 0 ? (
                <div className="p-10 text-center text-sm text-[#71717A]">
                  No bills for this customer yet.
                </div>
              ) : (
                historyBills.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => {
                      setHistoryCustomer(null);
                      onOpenBill(b.id);
                    }}
                    className="w-full px-5 py-3.5 text-left hover:bg-[#FAFAFA] flex items-center justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-center gap-2 text-sm">
                        <span className="font-mono font-semibold text-[#B91C1C] tabular-nums">
                          #{b.billNumber}
                        </span>
                        <span className="text-xs text-[#71717A] tabular-nums">
                          {formatDateShort(b.billDate)}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 mt-1">
                        <OrderStatusText status={b.orderStatus} />
                        <span className="text-[#D4D4D8]">·</span>
                        <PaymentStatusText status={b.paymentStatus} />
                      </div>
                    </div>
                    <div className="text-right font-mono tabular-nums">
                      <div className="text-sm font-semibold text-[#18181B]">
                        {formatINR(b.totalAmount)}
                      </div>
                      {b.balanceDue > 0 ? (
                        <div className="text-xs text-[#B91C1C]">Due {formatINR(b.balanceDue)}</div>
                      ) : null}
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
