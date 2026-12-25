import { jsPDF } from 'jspdf';
import { BUSINESS_INFO, type BillDetail } from '../types.ts';
import {
  formatDateShort,
  formatPlainNumber,
  getOrderStatusLabel,
  getPaymentStatusLabel,
  getServiceLabel,
} from './format.ts';
import { generateUpiQrDataUrl, UPI_CONFIG } from './upi.ts';

const LOGO_URL = '/assets/aistudio/new_express_logo_hd.png';

let cachedLogoDataUrl: string | null = null;

async function loadLogoDataUrl(): Promise<string | null> {
  if (cachedLogoDataUrl) return cachedLogoDataUrl;
  try {
    const res = await fetch(LOGO_URL);
    if (!res.ok) return null;
    const blob = await res.blob();
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error('Failed to read logo'));
      reader.readAsDataURL(blob);
    });
    cachedLogoDataUrl = dataUrl;
    return dataUrl;
  } catch {
    return null;
  }
}

export async function buildBillPdfDoc(bill: BillDetail): Promise<jsPDF> {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a5',
  });

  const logoDataUrl = await loadLogoDataUrl();

  const pageW = doc.internal.pageSize.getWidth(); // 148mm
  const pageH = doc.internal.pageSize.getHeight(); // 210mm
  const margin = 8;
  const contentW = pageW - margin * 2;

  // Outer bill book frame
  doc.setDrawColor(35, 35, 35);
  doc.setLineWidth(0.5);
  doc.rect(margin, margin, contentW, pageH - margin * 2);

  // Header top row: crisp logo on left, Bill label & phone on right
  if (logoDataUrl) {
    doc.addImage(logoDataUrl, 'PNG', margin + 3, margin + 2.2, 26, 12.2, undefined, 'FAST');
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.4);
  doc.setTextColor(70, 70, 70);
  doc.text('CASH / CREDIT BILL', pageW - margin - 3, margin + 6, { align: 'right' });
  doc.text(`Ph: ${BUSINESS_INFO.phones.join(', ')}`, pageW - margin - 3, margin + 9.8, {
    align: 'right',
  });

  // Red business name
  doc.setFont('times', 'bold');
  doc.setFontSize(16.8);
  doc.setTextColor(185, 28, 28); // Crimson red #B91C1C
  doc.text(BUSINESS_INFO.name.toUpperCase(), pageW / 2, margin + 19.5, {
    align: 'center',
  });

  // Address & tagline
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.7);
  doc.setTextColor(40, 40, 40);
  doc.text(BUSINESS_INFO.address, pageW / 2, margin + 24, { align: 'center' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.6);
  doc.setTextColor(185, 28, 28);
  doc.text(BUSINESS_INFO.tagline, pageW / 2, margin + 28.2, { align: 'center' });

  // Header divider
  let y = margin + 31;
  doc.setDrawColor(35, 35, 35);
  doc.setLineWidth(0.35);
  doc.line(margin, y, pageW - margin, y);

  // Meta strip: Bill No / Date / Delivery Date
  const metaH = 10;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(25, 25, 25);
  doc.text('Bill No.:', margin + 3, y + 6.4);
  doc.setTextColor(185, 28, 28);
  doc.setFontSize(10.5);
  doc.text(`${bill.billNumber}`, margin + 18, y + 6.5);

  doc.setTextColor(25, 25, 25);
  doc.setFontSize(8);
  doc.setFont('helvetica', 'normal');
  doc.text(`Date: ${formatDateShort(bill.billDate)}`, pageW / 2, y + 6.4, {
    align: 'center',
  });
  doc.text(
    `Delivery: ${formatDateShort(bill.deliveryDate)}`,
    pageW - margin - 3,
    y + 6.4,
    { align: 'right' }
  );

  y += metaH;
  doc.setDrawColor(35, 35, 35);
  doc.line(margin, y, pageW - margin, y);

  // Customer Details block
  doc.setTextColor(25, 25, 25);
  doc.setFontSize(8.2);
  doc.setFont('helvetica', 'bold');
  doc.text('Name:', margin + 3, y + 5.5);
  doc.setFont('helvetica', 'normal');
  doc.text(bill.customerName, margin + 15, y + 5.5);

  doc.setFont('helvetica', 'bold');
  doc.text('Mobile:', pageW - margin - 38, y + 5.5);
  doc.setFont('helvetica', 'normal');
  doc.text(bill.customerMobile, pageW - margin - 24, y + 5.5);

  doc.setFont('helvetica', 'bold');
  doc.text('Address:', margin + 3, y + 10.8);
  doc.setFont('helvetica', 'normal');
  const addressText = bill.customerAddress || '—';
  const addressLines = doc.splitTextToSize(addressText, contentW - 22);
  doc.text(addressLines[0] ?? '—', margin + 18, y + 10.8);

  y += 13.5;
  doc.line(margin, y, pageW - margin, y);

  // Table Columns: S.No. | Garment | Type | Qty | Rate | Amount
  const cols = [
    { key: 'sno', label: 'S.No.', w: 12, align: 'center' as const },
    { key: 'garment', label: 'Garment', w: 50, align: 'left' as const },
    { key: 'type', label: 'Type', w: 22, align: 'center' as const },
    { key: 'qty', label: 'Qty', w: 12, align: 'center' as const },
    { key: 'rate', label: 'Rate', w: 16, align: 'right' as const },
    { key: 'amount', label: 'Amount (Rs.)', w: 20, align: 'right' as const },
  ];

  // Header row background
  const headerH = 7.5;
  doc.setFillColor(246, 244, 242);
  doc.rect(margin, y, contentW, headerH, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.6);
  doc.setTextColor(25, 25, 25);

  let cx = margin;
  for (const col of cols) {
    if (cx > margin) {
      doc.line(cx, y, cx, y + headerH);
    }
    const tx =
      col.align === 'center' ? cx + col.w / 2 : col.align === 'right' ? cx + col.w - 2 : cx + 2;
    doc.text(col.label, tx, y + 5, { align: col.align });
    cx += col.w;
  }

  y += headerH;

  // Body rows
  const rowH = 6.6;
  const maxRowsSpace = pageH - margin - 52 - y;
  const maxVisibleRows = Math.max(bill.items.length, Math.min(11, Math.floor(maxRowsSpace / rowH)));
  const totalTableH = maxVisibleRows * rowH;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);

  for (let i = 0; i < maxVisibleRows; i += 1) {
    const ry = y + i * rowH;
    const item = bill.items[i];

    doc.setDrawColor(195, 195, 195);
    doc.setLineWidth(0.2);
    doc.line(margin, ry + rowH, pageW - margin, ry + rowH);

    if (item) {
      let rx = margin;
      const values = [
        String(item.serialNo),
        item.garmentName.slice(0, 28),
        getServiceLabel(item.serviceType),
        formatPlainNumber(item.quantity),
        formatPlainNumber(item.rate),
        formatPlainNumber(item.amount),
      ];
      cols.forEach((col, ci) => {
        const tx =
          col.align === 'center' ? rx + col.w / 2 : col.align === 'right' ? rx + col.w - 2 : rx + 2;
        doc.setTextColor(25, 25, 25);
        doc.text(values[ci], tx, ry + 4.6, { align: col.align });
        rx += col.w;
      });
    }
  }

  // Vertical column borders spanning full table height
  doc.setDrawColor(35, 35, 35);
  doc.setLineWidth(0.3);
  cx = margin;
  for (let i = 0; i < cols.length - 1; i += 1) {
    cx += cols[i].w;
    doc.line(cx, y, cx, y + totalTableH);
  }
  doc.line(margin, y + totalTableH, pageW - margin, y + totalTableH);

  y += totalTableH;

  // Totals & Status section
  const hasDiscount = bill.discountAmount > 0;
  const showQr = bill.balanceDue > 0 && bill.orderStatus !== 'cancelled';
  const totalsBoxH = showQr ? 32 : hasDiscount ? 29 : 24;
  const totalsStartY = y;
  const splitX = margin + contentW - 56;
  doc.line(splitX, totalsStartY, splitX, totalsStartY + totalsBoxH);

  // Left side: Order & Payment status + optional Notes + Dynamic UPI QR scanner
  const leftTextMaxW = showQr ? splitX - margin - 34 : splitX - margin - 6;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.8);
  doc.setTextColor(40, 40, 40);
  doc.text(`Order Status: ${getOrderStatusLabel(bill.orderStatus)}`, margin + 3, totalsStartY + 6);
  doc.text(
    `Payment: ${getPaymentStatusLabel(bill.paymentStatus)}`,
    margin + 3,
    totalsStartY + 11.4
  );

  if (bill.notes) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(80, 80, 80);
    const noteLines = doc.splitTextToSize(`Note: ${bill.notes}`, leftTextMaxW);
    doc.text(noteLines.slice(0, 2), margin + 3, totalsStartY + 17);
  }

  if (showQr) {
    try {
      const qrDataUrl = await generateUpiQrDataUrl(
        bill.balanceDue,
        `Bill ${bill.billNumber}`,
        220
      );
      const qrSize = 21;
      const qrX = splitX - qrSize - 3.5;
      const qrY = totalsStartY + 2.5;
      doc.setDrawColor(190, 190, 190);
      doc.setLineWidth(0.2);
      doc.rect(qrX - 1, qrY - 1, qrSize + 2, qrSize + 2);
      doc.addImage(qrDataUrl, 'PNG', qrX, qrY, qrSize, qrSize, undefined, 'FAST');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.1);
      doc.setTextColor(0, 46, 110);
      doc.text(
        `Scan & Pay Rs.${formatPlainNumber(bill.balanceDue)}`,
        qrX + qrSize / 2,
        qrY + qrSize + 3.4,
        { align: 'center' }
      );
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(5.2);
      doc.setTextColor(85, 85, 85);
      doc.text(UPI_CONFIG.pa, qrX + qrSize / 2, qrY + qrSize + 6.2, { align: 'center' });
    } catch {
      // Skip QR gracefully if generation fails
    }
  }

  // Right side: Subtotal / optional Discount / Total / Paid / Balance Due
  const drawTotalRow = (
    label: string,
    val: string,
    rowY: number,
    bold = false,
    color: [number, number, number] = [25, 25, 25]
  ) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(bold ? 8.8 : 7.8);
    doc.setTextColor(color[0], color[1], color[2]);
    doc.text(label, splitX + 2.5, rowY);
    doc.text(val, pageW - margin - 2.5, rowY, { align: 'right' });
  };

  let ty = totalsStartY + 5.6;
  drawTotalRow('Subtotal', `Rs.${formatPlainNumber(bill.subtotal)}`, ty);

  if (hasDiscount) {
    ty += 5;
    const discLabel =
      bill.discountType === 'percent'
        ? `Discount (${formatPlainNumber(bill.discountValue)}%)`
        : 'Discount';
    drawTotalRow(discLabel, `-Rs.${formatPlainNumber(bill.discountAmount)}`, ty);
  }

  doc.setDrawColor(160, 160, 160);
  doc.line(splitX, ty + 2.2, pageW - margin, ty + 2.2);

  ty += 7;
  drawTotalRow('Grand Total', `Rs.${formatPlainNumber(bill.totalAmount)}`, ty, true, [
    185, 28, 28,
  ]);
  ty += 4.9;
  drawTotalRow('Amount Paid', `Rs.${formatPlainNumber(bill.amountPaid)}`, ty);
  ty += 4.8;
  drawTotalRow(
    'Balance Due',
    `Rs.${formatPlainNumber(bill.balanceDue)}`,
    ty,
    bill.balanceDue > 0,
    bill.balanceDue > 0 ? [185, 28, 28] : [22, 101, 52]
  );

  y = totalsStartY + totalsBoxH;
  doc.setDrawColor(35, 35, 35);
  doc.setLineWidth(0.3);
  doc.line(margin, y, pageW - margin, y);

  // Signatures footer
  const sigY = pageH - margin - 6;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.4);
  doc.setTextColor(60, 60, 60);

  doc.setDrawColor(110, 110, 110);
  doc.line(margin + 6, sigY - 5, margin + 46, sigY - 5);
  doc.text('Customer Signature', margin + 26, sigY, { align: 'center' });

  doc.line(pageW - margin - 48, sigY - 5, pageW - margin - 6, sigY - 5);
  doc.text('Authorised Signature', pageW - margin - 27, sigY, { align: 'center' });

  doc.setFontSize(6.6);
  doc.setTextColor(120, 120, 120);
  doc.text(`For ${BUSINESS_INFO.name}`, pageW - margin - 27, sigY - 12, { align: 'center' });

  return doc;
}

export function getBillPdfFileName(bill: BillDetail): string {
  return `Bill-${bill.billNumber}-New-Express-Dry-Cleaning.pdf`;
}

export async function downloadBillPdf(bill: BillDetail): Promise<void> {
  const doc = await buildBillPdfDoc(bill);
  doc.save(getBillPdfFileName(bill));
}

export async function createBillPdfFile(bill: BillDetail): Promise<File> {
  const doc = await buildBillPdfDoc(bill);
  const blob = doc.output('blob');
  return new File([blob], getBillPdfFileName(bill), { type: 'application/pdf' });
}
