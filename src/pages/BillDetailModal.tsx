import { useEffect, useState, type FormEvent } from 'react';
import { X, Printer, Download, MessageCircle, PlusCircle, ExternalLink, QrCode } from 'lucide-react';
import { fetchBillDetail, recordBillPayment, updateBillStatus } from '../lib/store.ts';
import {
  buildWhatsAppUrl,
  formatDateTime,
  formatINR,
  getPaymentMethodLabel,
} from '../lib/format.ts';
import { createBillPdfFile, downloadBillPdf } from '../lib/pdf.ts';
import type { AuthUser, BillDetail, OrderStatus, PaymentMethod } from '../types.ts';
import { BillBookPreview } from '../components/BillBookPreview.tsx';
import { OrderStatusText, PaymentStatusText } from '../components/StatusControls.tsx';
import { QrPaymentModal } from '../components/QrPaymentModal.tsx';

interface BillDetailModalProps {
  billId: string | null;
  currentUser: AuthUser;
  onClose: () => void;
  onBillUpdated: () => void;
  onNotify: (message: string, type?: 'success' | 'error') => void;
}

export function BillDetailModal({
  billId,
  currentUser,
  onClose,
  onBillUpdated,
  onNotify,
}: BillDetailModalProps) {
  const [bill, setBill] = useState<BillDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [sharingPdf, setSharingPdf] = useState(false);
  const [showWaAttachLink, setShowWaAttachLink] = useState(false);
  const [showQrModal, setShowQrModal] = useState(false);

  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<PaymentMethod>('cash');
  const [payNote, setPayNote] = useState('');
  const [savingPayment, setSavingPayment] = useState(false);

  useEffect(() => {
    setShowWaAttachLink(false);
    if (!billId) {
      setBill(null);
      return;
    }
    setLoading(true);
    fetchBillDetail(billId)
      .then((res) => {
        setBill(res);
        setPayAmount(res.balanceDue > 0 ? String(res.balanceDue) : '');
      })
      .catch((err) => {
        onNotify(err instanceof Error ? err.message : 'Could not load bill.', 'error');
        onClose();
      })
      .finally(() => setLoading(false));
  }, [billId]);

  if (!billId) return null;

  async function handleDownloadPdf() {
    if (!bill) return;
    setDownloadingPdf(true);
    try {
      await downloadBillPdf(bill);
      onNotify(`PDF downloaded for Bill #${bill.billNumber}.`, 'success');
    } catch {
      onNotify('Could not generate PDF. Try again.', 'error');
    } finally {
      setDownloadingPdf(false);
    }
  }

  async function handleSendPdfOnWhatsApp() {
    if (!bill) return;
    setSharingPdf(true);
    try {
      const pdfFile = await createBillPdfFile(bill);
      const nav = navigator as Navigator & {
        canShare?: (data?: ShareData) => boolean;
      };

      if (typeof nav.share === 'function' && typeof nav.canShare === 'function' && nav.canShare({ files: [pdfFile] })) {
        try {
          await nav.share({
            files: [pdfFile],
            title: `Bill #${bill.billNumber} - New Express Dry Cleaning`,
          });
          onNotify(`Bill #${bill.billNumber} PDF ready to send.`, 'success');
          return;
        } catch (shareErr) {
          if (shareErr instanceof Error && shareErr.name === 'AbortError') {
            return;
          }
        }
      }

      await downloadBillPdf(bill);
      setShowWaAttachLink(true);
      onNotify(
        `Bill #${bill.billNumber} PDF downloaded — tap Open WhatsApp Chat and attach the PDF.`,
        'success'
      );
    } catch {
      onNotify('Could not prepare PDF for WhatsApp.', 'error');
    } finally {
      setSharingPdf(false);
    }
  }

  async function handleStatusChange(nextStatus: OrderStatus) {
    if (!bill) return;
    setUpdatingStatus(true);
    try {
      const updated = await updateBillStatus(bill.id, nextStatus);
      setBill(updated);
      onBillUpdated();
      onNotify(`Bill #${bill.billNumber} marked ${nextStatus}.`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not update status.', 'error');
    } finally {
      setUpdatingStatus(false);
    }
  }

  async function handleRecordPayment(e: FormEvent) {
    e.preventDefault();
    if (!bill) return;
    setSavingPayment(true);
    try {
      const updated = await recordBillPayment(
        bill.id,
        Number(payAmount),
        payMethod,
        payNote.trim(),
        currentUser
      );
      setBill(updated);
      setPayAmount(updated.balanceDue > 0 ? String(updated.balanceDue) : '');
      setPayNote('');
      onBillUpdated();
      onNotify('Payment recorded.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not record payment.', 'error');
    } finally {
      setSavingPayment(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Bill details"
    >
      <div className="bg-[#F6F6F4] w-full max-w-5xl max-h-[96vh] sm:rounded-xl border border-[#D4D4D8] flex flex-col overflow-hidden">
        {/* Top Modal Bar */}
        <div className="px-4 sm:px-6 py-3.5 bg-white border-b border-[#E4E4E7] flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5">
              <h2 className="text-base sm:text-lg font-bold text-[#18181B] font-mono tabular-nums">
                {bill ? `Bill #${bill.billNumber}` : 'Loading Bill…'}
              </h2>
              {bill ? <OrderStatusText status={bill.orderStatus} /> : null}
            </div>
            {bill ? (
              <p className="text-xs text-[#71717A] truncate">
                {bill.customerName} · {bill.customerMobile}
              </p>
            ) : null}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close bill view"
            className="h-9 w-9 flex items-center justify-center text-[#52525B] hover:text-[#18181B] hover:bg-[#F4F4F5] rounded-lg shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        {loading || !bill ? (
          <div className="p-16 text-center text-sm text-[#71717A]">Loading bill details…</div>
        ) : (
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Paper Bill Book Preview */}
            <div className="lg:col-span-8">
              <BillBookPreview bill={bill} />
            </div>

            {/* Action Panel */}
            <div className="lg:col-span-4 space-y-4">
              {/* Primary Actions: Print, PDF, WhatsApp PDF */}
              <div className="bg-white border border-[#E4E4E7] rounded-xl p-4 space-y-2.5">
                <h3 className="text-xs font-semibold text-[#52525B] mb-2">Share & Print</h3>
                <button
                  type="button"
                  disabled={downloadingPdf}
                  onClick={() => void handleDownloadPdf()}
                  className="w-full h-11 px-4 flex items-center justify-center gap-2 text-sm font-semibold text-white bg-[#B91C1C] hover:bg-[#991B1B] disabled:opacity-60 rounded-lg transition-colors"
                >
                  <Download className="w-4 h-4" />
                  <span>{downloadingPdf ? 'Preparing PDF…' : 'Download PDF Bill'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="w-full h-11 px-4 flex items-center justify-center gap-2 text-sm font-semibold text-[#18181B] bg-white border border-[#D4D4D8] hover:bg-[#F4F4F5] rounded-lg transition-colors"
                >
                  <Printer className="w-4 h-4" />
                  <span>Print Bill</span>
                </button>
                <button
                  type="button"
                  disabled={sharingPdf}
                  onClick={() => void handleSendPdfOnWhatsApp()}
                  className="w-full h-11 px-4 flex items-center justify-center gap-2 text-sm font-semibold text-white bg-[#15803D] hover:bg-[#166534] disabled:opacity-60 rounded-lg transition-colors"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>{sharingPdf ? 'Preparing PDF…' : 'Send PDF on WhatsApp'}</span>
                </button>

                {showWaAttachLink ? (
                  <a
                    href={buildWhatsAppUrl(bill)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full h-10 px-3 flex items-center justify-center gap-1.5 text-xs font-semibold text-[#166534] bg-[#F0FDF4] border border-[#BBF7D0] hover:bg-[#DCFCE7] rounded-lg transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Open WhatsApp Chat (attach PDF)</span>
                  </a>
                ) : (
                  <p className="text-[11px] text-[#71717A] leading-snug pt-0.5">
                    Sends the PDF directly on phones; on desktop, downloads the PDF so you can attach it in WhatsApp.
                  </p>
                )}
              </div>

              {/* Order Status Control */}
              <div className="bg-white border border-[#E4E4E7] rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-[#52525B]">Order Status</h3>
                  <OrderStatusText status={bill.orderStatus} />
                </div>
                <select
                  aria-label="Update order status"
                  disabled={updatingStatus}
                  value={bill.orderStatus}
                  onChange={(e) => void handleStatusChange(e.target.value as OrderStatus)}
                  className="w-full h-10 px-3 text-sm bg-white border border-[#D4D4D8] rounded-lg"
                >
                  <option value="pending">Pending</option>
                  <option value="processing">Processing</option>
                  <option value="ready">Ready</option>
                  <option value="delivered">Delivered</option>
                  <option value="cancelled">Cancelled (keeps bill # locked)</option>
                </select>
              </div>

              {/* Payment Update & History */}
              <div className="bg-white border border-[#E4E4E7] rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-[#52525B]">Payments</h3>
                  <PaymentStatusText status={bill.paymentStatus} />
                </div>

                <div className="text-xs flex justify-between tabular-nums">
                  <span className="text-[#52525B]">Balance Due</span>
                  <span
                    className={`font-mono font-bold ${
                      bill.balanceDue > 0 ? 'text-[#B91C1C]' : 'text-[#15803D]'
                    }`}
                  >
                    {formatINR(bill.balanceDue)}
                  </span>
                </div>

                {bill.balanceDue > 0 && bill.orderStatus !== 'cancelled' ? (
                  <form onSubmit={handleRecordPayment} className="space-y-2.5 pt-2 border-t border-[#F4F4F5]">
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="number"
                        required
                        min="1"
                        max={bill.balanceDue}
                        step="any"
                        value={payAmount}
                        onChange={(e) => setPayAmount(e.target.value)}
                        placeholder="Amount"
                        className="h-10 px-2.5 text-sm font-mono tabular-nums bg-white border border-[#D4D4D8] rounded-lg"
                      />
                      <select
                        value={payMethod}
                        onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
                        className="h-10 px-2 text-sm bg-white border border-[#D4D4D8] rounded-lg"
                      >
                        <option value="cash">Cash</option>
                        <option value="upi">UPI</option>
                        <option value="card">Card</option>
                        <option value="bank">Bank</option>
                      </select>
                    </div>
                    <input
                      type="text"
                      value={payNote}
                      onChange={(e) => setPayNote(e.target.value)}
                      placeholder="Note (optional)"
                      className="w-full h-9 px-2.5 text-xs bg-white border border-[#D4D4D8] rounded-lg"
                    />
                    <button
                      type="button"
                      onClick={() => setShowQrModal(true)}
                      className="w-full h-10 flex items-center justify-center gap-1.5 text-xs font-semibold text-[#002E6E] bg-[#EFF6FF] border border-[#BFDBFE] hover:bg-[#DBEAFE] rounded-lg transition-colors"
                    >
                      <QrCode className="w-3.5 h-3.5" />
                      <span>
                        Show Payment QR ({formatINR(Number(payAmount) > 0 ? Number(payAmount) : bill.balanceDue)})
                      </span>
                    </button>
                    <button
                      type="submit"
                      disabled={savingPayment}
                      className="w-full h-10 flex items-center justify-center gap-1.5 text-xs font-semibold text-white bg-[#18181B] hover:bg-[#27272A] disabled:opacity-60 rounded-lg transition-colors"
                    >
                      <PlusCircle className="w-3.5 h-3.5" />
                      <span>{savingPayment ? 'Saving…' : 'Record Payment'}</span>
                    </button>
                  </form>
                ) : null}

                {bill.payments.length > 0 ? (
                  <div className="pt-2 border-t border-[#F4F4F5] space-y-2">
                    {bill.payments.map((p) => (
                      <div key={p.id} className="text-xs flex justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-medium text-[#18181B]">
                            {getPaymentMethodLabel(p.method)}
                          </div>
                          <div className="text-[#71717A] truncate">
                            {formatDateTime(p.recordedAt)}
                          </div>
                        </div>
                        <div className="font-mono font-semibold text-[#15803D] tabular-nums shrink-0">
                          +{formatINR(p.amount)}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            </div>
          </div>
        )}
      </div>

      {bill ? (
        <QrPaymentModal
          open={showQrModal}
          onClose={() => setShowQrModal(false)}
          initialAmount={Number(payAmount) > 0 ? Number(payAmount) : bill.balanceDue}
          initialNote={`Bill ${bill.billNumber}`}
        />
      ) : null}
    </div>
  );
}
