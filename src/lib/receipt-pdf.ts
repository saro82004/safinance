import jsPDF from 'jspdf';
import type { Payment } from '@/types/database';
import { formatDate } from './utils';

function pdfCurrency(val: number): string {
  return `INR ${Number(val || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function downloadPaymentReceiptPDF(
  payment: Payment,
  paperFormat: 'a4' | 'thermal' = 'a4'
) {
  const snap = payment.receipt_snapshot;
  const isThermal = paperFormat === 'thermal';
  const doc = new jsPDF({
    unit: 'pt',
    format: isThermal ? [226, 460] : 'a5',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = isThermal ? 14 : 28;
  const contentWidth = pageWidth - margin * 2;

  // Dark Navy Header matching reference image
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, isThermal ? 52 : 72, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(isThermal ? 12 : 16);
  doc.setFont('helvetica', 'bold');
  doc.text('SA FINANCE', margin, isThermal ? 24 : 32);

  doc.setFontSize(isThermal ? 7.5 : 9);
  doc.setFont('helvetica', 'normal');
  doc.text('Official Loan Payment Receipt', margin, isThermal ? 38 : 48);

  if (!isThermal) {
    doc.text(`Receipt #: ${payment.receipt_number}`, pageWidth - margin, 32, { align: 'right' });
    doc.text(`Date: ${formatDate(payment.payment_date)}`, pageWidth - margin, 48, { align: 'right' });
  }

  const loanType = (snap?.loan_type ?? payment.loans?.loan_type ?? 'weekly').toLowerCase();
  const unit = loanType === 'weekly' ? 'Week' : 'Month';
  const unitPlural = loanType === 'weekly' ? 'Weeks' : 'Months';
  const totalDuration = snap?.total_duration ?? payment.loans?.duration ?? 0;
  const instNum = snap?.installment_number ?? payment.loan_installments?.installment_number;
  const fineAmt = Number(snap?.overdue_fine ?? payment.fine_component ?? 0);

  const rows: [string, string][] = [
    ...(isThermal
      ? ([
          ['Receipt No', payment.receipt_number],
          ['Date', formatDate(payment.payment_date)],
        ] as [string, string][])
      : []),
    ['Payment ID', payment.payment_code],
    ['Customer Name', snap?.customer_name ?? payment.customers?.full_name ?? '—'],
    ['Customer ID', snap?.customer_code ?? payment.customers?.customer_code ?? '—'],
    ['Loan ID', snap?.loan_code ?? payment.loans?.loan_code ?? '—'],
    ['Loan Type', loanType.toUpperCase()],
    ...(totalDuration > 0
      ? ([
          ['Total Loan Term', `${totalDuration} ${unitPlural}`],
          ...(instNum ? [[`Paid ${unit}`, `${unit} ${instNum}`]] : []),
        ] as [string, string][])
      : []),
    ['Payment Mode', payment.payment_mode],
    ['Transaction Ref', payment.transaction_reference || '—'],
    ...(fineAmt > 0 ? [['Overdue Fine', pdfCurrency(fineAmt)] as [string, string]] : []),
    ['Total Paid', pdfCurrency(payment.payment_amount)],
    ['Collected By', snap?.collected_by ?? payment.collected_by],
    ['Status', payment.status.toUpperCase()],
  ];

  doc.setTextColor(15, 23, 42);
  let y = isThermal ? 72 : 104;
  const step = isThermal ? 20 : 24;
  const valX = isThermal ? pageWidth - margin : 180;

  rows.forEach(([label, value], idx) => {
    if (idx % 2 === 0) {
      doc.setFillColor(248, 250, 252);
      doc.rect(margin - 4, y - 13, contentWidth + 8, step - 2, 'F');
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(isThermal ? 8 : 9);
    doc.text(label, margin + 4, y);
    doc.setFont('helvetica', 'normal');
    if (isThermal) {
      doc.text(value, valX, y, { align: 'right' });
    } else {
      doc.text(value, valX, y);
    }
    y += step;
  });

  doc.setFontSize(isThermal ? 7 : 8);
  doc.setTextColor(100, 116, 139);
  doc.text(
    'This is a system-generated receipt from SA Finance Admin Portal.',
    margin,
    isThermal ? y + 20 : 540
  );

  doc.save(`${payment.receipt_number}.pdf`);
}
