import QRCode from 'qrcode';

export const UPI_CONFIG = {
  pa: 'neelamupadhyay@ptyes',
  pn: 'NEELAM UPADHYAY',
} as const;

export function buildUpiUri(amount?: number, note?: string): string {
  const parts: string[] = [
    `pa=${UPI_CONFIG.pa}`,
    `pn=${encodeURIComponent(UPI_CONFIG.pn)}`,
    'cu=INR',
  ];

  const cleanAmount =
    typeof amount === 'number' && Number.isFinite(amount) && amount > 0
      ? Math.round((amount + Number.EPSILON) * 100) / 100
      : 0;

  if (cleanAmount > 0) {
    parts.push(`am=${cleanAmount.toFixed(2)}`);
  }

  const cleanNote = (note || '').trim().slice(0, 60);
  if (cleanNote) {
    parts.push(`tn=${encodeURIComponent(cleanNote)}`);
  }

  return `upi://pay?${parts.join('&')}`;
}

export async function generateUpiQrDataUrl(
  amount?: number,
  note?: string,
  width = 280
): Promise<string> {
  const uri = buildUpiUri(amount, note);
  return QRCode.toDataURL(uri, {
    width,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#0A0A0A',
      light: '#FFFFFF',
    },
  });
}
