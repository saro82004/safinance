import jsPDF from 'jspdf';
import type { Payment } from '@/types/database';
import { formatDate } from './utils';

function pdfCurrency(val: number): string {
  return `INR ${Number(val).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function downloadPaymentReceiptPDF(payment: Payment) {
  const doc = new jsPDF({ unit: 'pt', format: 'a5' });

  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, 420, 72, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(16);
  doc.setFont('helvetica', 'bold');
  doc.text('SA FINANCE', 28, 32);

  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.text('Official Loan Payment Receipt', 28, 48);
  doc.text(`Receipt #: ${payment.receipt_number}`, 260, 32);
  doc.text(`Date: ${formatDate(payment.payment_date)}`, 260, 48);

  doc.setTextColor(15, 23, 42);
  let y = 104;

  const isWeekly = payment.loans?.loan_type === 'weekly';
  const unit = isWeekly ? 'Week' : 'Month';
  const unitPlural = isWeekly ? 'Weeks' : 'Months';
  const totalDuration = payment.loans?.duration ?? 0;
  const instList = payment.loans?.loan_installments ?? [];
  const paidCount = instList.filter((i) => i.status === 'paid').length;
  const remainingCount = Math.max(0, totalDuration - paidCount);
  const instNum = payment.loan_installments?.installment_number;

  const rows: [string, string][] = [
    ['Payment ID', payment.payment_code],
    ['Customer Name', payment.customers?.full_name ?? '—'],
    ['Customer ID', payment.customers?.customer_code ?? '—'],
    ['Loan ID', payment.loans?.loan_code ?? '—'],
    ['Loan Type', (payment.loans?.loan_type ?? '—').toUpperCase()],
    ...(totalDuration > 0
      ? ([
          ['Total Loan Term', `${totalDuration} ${unitPlural}`],
          ...(instNum ? [[`Paid For`, `${unit} ${instNum} of ${totalDuration}`]] : []),
          [`${unitPlural} Status`, `${paidCount} Paid / ${remainingCount} Remaining`],
        ] as [string, string][])
      : []),
    ['Payment Mode', payment.payment_mode],
    ['Transaction Ref', payment.transaction_reference || '—'],
    ['Total Paid', pdfCurrency(payment.payment_amount)],
    ['Collected By', payment.collected_by],
    ['Status', payment.status.toUpperCase()],
  ];

  rows.forEach(([label, value], idx) => {
    if (idx % 2 === 0) {
      doc.setFillColor(248, 250, 252);
      doc.rect(24, y - 13, 372, 22, 'F');
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text(label, 32, y);
    doc.setFont('helvetica', 'normal');
    doc.text(value, 180, y);
    y += 24;
  });

  if (payment.remarks) {
    y += 6;
    doc.setFont('helvetica', 'bold');
    doc.text('Remarks:', 32, y);
    doc.setFont('helvetica', 'normal');
    doc.text(payment.remarks, 90, y, { maxWidth: 295 });
  }

  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text('This is a system-generated receipt from SA Finance Admin Portal.', 28, 560);

  doc.save(`${payment.receipt_number}.pdf`);
}
