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
    format: isThermal ? [226, 560] : 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = isThermal ? 12 : 36;
  const contentWidth = pageWidth - margin * 2;

  // Header
  doc.setFillColor(20, 39, 68);
  doc.rect(0, 0, pageWidth, isThermal ? 48 : 74, 'F');

  doc.setFillColor(199, 164, 90);
  doc.roundedRect(margin, isThermal ? 10 : 18, isThermal ? 24 : 34, isThermal ? 24 : 34, 5, 5, 'F');
  doc.setTextColor(20, 39, 68);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(isThermal ? 10 : 14);
  doc.text('SA', margin + (isThermal ? 5 : 7), isThermal ? 26 : 40);

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(isThermal ? 12 : 16);
  doc.text('SA FINANCE', margin + (isThermal ? 32 : 44), isThermal ? 23 : 34);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(isThermal ? 7 : 9);
  doc.text('Official Payment Receipt', margin + (isThermal ? 32 : 44), isThermal ? 35 : 49);

  if (!isThermal) {
    doc.text(`Receipt #: ${payment.receipt_number}`, pageWidth - margin, 34, { align: 'right' });
    doc.text(`Date: ${formatDate(payment.payment_date)}`, pageWidth - margin, 49, {
      align: 'right',
    });
  }

  const loanType = (snap?.loan_type ?? payment.loans?.loan_type ?? 'weekly').toLowerCase();
  const unit = loanType === 'weekly' ? 'Week' : 'Month';
  const totalDuration = snap?.total_duration ?? payment.loans?.duration ?? 0;
  const instNum = snap?.installment_number ?? payment.loan_installments?.installment_number;
  const fineAmt = snap?.overdue_fine ?? payment.fine_component ?? 0;
  const fineType = snap?.fine_type && snap.fine_type !== 'none' ? snap.fine_type : fineAmt > 0 ? 'Automatically Calculated' : 'None';
  const loanAmount = snap?.loan_amount ?? payment.loans?.principal_amount ?? 0;
  const instAmount = snap?.installment_amount ?? payment.loans?.installment_amount ?? 0;
  const prevOut = snap?.previous_outstanding ?? Number(payment.payment_amount) + Number(payment.loans?.outstanding_amount ?? 0);
  const overduePrincipal = snap?.overdue_principal ?? payment.principal_component ?? 0;
  const totalPayable = snap?.total_payable ?? prevOut;
  const remainingBal = snap?.remaining_balance ?? payment.loans?.outstanding_amount ?? 0;
  const payStatus = snap?.payment_status ?? (remainingBal <= 0 ? 'Paid' : 'Partial Payment');
  const timeStr = payment.created_at
    ? new Date(payment.created_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
    : '';

  const rows: [string, string][] = [
    ['Receipt No', payment.receipt_number],
    ['Payment ID', payment.payment_code],
    ['Date & Time', `${formatDate(payment.payment_date)} ${timeStr}`.trim()],
    ['Customer Name', snap?.customer_name ?? payment.customers?.full_name ?? '—'],
    ['Customer ID', snap?.customer_code ?? payment.customers?.customer_code ?? '—'],
    ['Phone', snap?.customer_phone ?? payment.customers?.mobile_number ?? '—'],
    ['Loan ID / Amount', `${snap?.loan_code ?? payment.loans?.loan_code ?? '—'} (${pdfCurrency(loanAmount)})`],
    ...(totalDuration > 0 ? [[`Total Loan Term`, `${totalDuration} ${unit}s`] as [string, string]] : []),
    ...(instNum ? [[`Paid ${unit}`, `${unit} ${instNum}`] as [string, string]] : []),
    ['Installment Amount', pdfCurrency(instAmount)],
    ['Previous Outstanding', pdfCurrency(prevOut)],
    ['Overdue Principal', pdfCurrency(overduePrincipal)],
    ['Overdue Fine', `${pdfCurrency(fineAmt)} (${fineType})`],
    ['Total Payable', pdfCurrency(totalPayable)],
    ['Amount Received', pdfCurrency(payment.payment_amount)],
    ['Remaining Balance', pdfCurrency(remainingBal)],
    ['Payment Method', payment.payment_mode],
    ['Payment Status', payStatus],
    ['Collected By', snap?.collected_by ?? payment.collected_by],
  ];

  let y = isThermal ? 64 : 102;
  const step = isThermal ? 18 : 23;
  doc.setTextColor(23, 36, 58);

  rows.forEach(([label, value], idx) => {
    if (idx % 2 === 0) {
      doc.setFillColor(248, 250, 252);
      doc.rect(margin - 4, y - (isThermal ? 10 : 14), contentWidth + 8, step - 2, 'F');
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(isThermal ? 7.5 : 9.5);
    doc.text(label, margin, y);
    doc.setFont('helvetica', 'normal');
    doc.text(value, pageWidth - margin, y, { align: 'right' });
    y += step;
  });

  // Signature lines
  y += isThermal ? 22 : 38;
  doc.setDrawColor(148, 163, 184);
  if (isThermal) {
    doc.line(margin, y, margin + 80, y);
    doc.line(pageWidth - margin - 80, y, pageWidth - margin, y);
    doc.setFontSize(7);
    doc.text('Customer Sign', margin, y + 10);
    doc.text('Authorized Sign', pageWidth - margin, y + 10, { align: 'right' });
  } else {
    doc.line(margin, y, margin + 150, y);
    doc.line(pageWidth - margin - 150, y, pageWidth - margin, y);
    doc.setFontSize(8.5);
    doc.text('Customer Signature', margin, y + 14);
    doc.text('Authorized Signature', pageWidth - margin, y + 14, { align: 'right' });
  }

  doc.save(`${payment.receipt_number}_${paperFormat}.pdf`);
}
