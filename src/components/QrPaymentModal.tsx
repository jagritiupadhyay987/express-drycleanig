import { useEffect, useState } from 'react';
import { X, Copy, Check } from 'lucide-react';
import { generateUpiQrDataUrl, UPI_CONFIG } from '../lib/upi.ts';
import { formatINR } from '../lib/format.ts';

interface QrPaymentModalProps {
  open: boolean;
  onClose: () => void;
  initialAmount?: number;
  initialNote?: string;
}

export function QrPaymentModal({
  open,
  onClose,
  initialAmount = 0,
  initialNote = '',
}: QrPaymentModalProps) {
  const [amountInput, setAmountInput] = useState(initialAmount > 0 ? String(initialAmount) : '');
  const [noteInput, setNoteInput] = useState(initialNote);
  const [qrUrl, setQrUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (open) {
      setAmountInput(initialAmount > 0 ? String(initialAmount) : '');
      setNoteInput(initialNote);
      setCopied(false);
    }
  }, [open, initialAmount, initialNote]);

  const numericAmount = Number(amountInput) || 0;

  useEffect(() => {
    if (!open) return;
    let active = true;
    generateUpiQrDataUrl(numericAmount > 0 ? numericAmount : undefined, noteInput, 400)
      .then((url) => {
        if (active) setQrUrl(url);
      })
      .catch(() => {
        if (active) setQrUrl('');
      });
    return () => {
      active = false;
    };
  }, [open, numericAmount, noteInput]);

  if (!open) return null;

  async function handleCopyUpi() {
    try {
      await navigator.clipboard.writeText(UPI_CONFIG.pa);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard may be restricted in some preview frames
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="UPI Payment QR Scanner"
    >
      <div className="bg-white border border-[#D4D4D8] rounded-xl w-full max-w-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E4E4E7] flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-[#18181B]">Payment QR Scanner</h2>
            <p className="text-xs text-[#71717A]">{UPI_CONFIG.pn}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close QR modal"
            className="h-8 w-8 flex items-center justify-center text-[#52525B] hover:bg-[#F4F4F5] rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="grid grid-cols-1 gap-3">
            <div>
              <label
                htmlFor="qr-amount-input"
                className="block text-xs font-semibold text-[#3F3F46] mb-1"
              >
                Amount to Receive (₹)
              </label>
              <input
                id="qr-amount-input"
                type="number"
                min="0"
                step="any"
                autoFocus
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                placeholder="Enter amount (e.g. 350)"
                className="w-full h-11 px-3 text-base font-mono font-semibold tabular-nums bg-white border border-[#D4D4D8] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#B91C1C]/20 focus:border-[#B91C1C]"
              />
            </div>
            <div>
              <label
                htmlFor="qr-note-input"
                className="block text-xs font-semibold text-[#3F3F46] mb-1"
              >
                Note / Bill No. (Optional)
              </label>
              <input
                id="qr-note-input"
                type="text"
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
                placeholder="e.g. Bill 10203"
                className="w-full h-10 px-3 text-sm bg-white border border-[#D4D4D8] rounded-lg"
              />
            </div>
          </div>

          <div className="bg-[#FAFAFA] border border-[#E4E4E7] rounded-xl p-5 flex flex-col items-center text-center">
            <div className="border-4 border-[#002E6E] rounded-xl p-2.5 bg-white">
              {qrUrl ? (
                <img
                  src={qrUrl}
                  alt={`UPI QR code for ${numericAmount > 0 ? formatINR(numericAmount) : 'payment'}`}
                  className="w-56 h-56 object-contain"
                />
              ) : (
                <div className="w-56 h-56 flex items-center justify-center text-xs text-[#71717A]">
                  Generating QR…
                </div>
              )}
            </div>

            <div className="mt-3 text-base font-bold text-[#18181B] font-mono tabular-nums">
              {numericAmount > 0
                ? `Scan to pay ${formatINR(numericAmount)}`
                : 'Scan to pay any amount'}
            </div>
            <div className="text-[11px] text-[#52525B] mt-0.5">
              Scan with Paytm, PhonePe, Google Pay, or any UPI app
            </div>

            <div className="mt-3 w-full flex items-center justify-between gap-2 px-3 py-2 bg-white border border-[#E4E4E7] rounded-lg">
              <span className="text-xs font-mono text-[#3F3F46] truncate">{UPI_CONFIG.pa}</span>
              <button
                type="button"
                onClick={() => void handleCopyUpi()}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#18181B] hover:text-[#B91C1C] shrink-0"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#15803D]" />
                    <span className="text-[#15803D]">Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
