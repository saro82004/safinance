import ExcelJS from 'exceljs';
import { addDays, format, parseISO } from 'date-fns';
import type { CollectionInstallment } from '@/components/collections/collections-client';
import { round2 } from './utils';

export type CollectionBucketFilter =
  | 'open'
  | 'upcoming'
  | 'upcoming_overdue'
  | 'overdue'
  | 'pending'
  | 'paid'
  | 'all';

export function calculateCollectionRowAmounts(
  inst: CollectionInstallment,
  todayISO: string
): {
  amount: number;
  fineAmount: number;
  totalToCollect: number;
  isOverdue: boolean;
} {
  const isPaid = inst.status === 'paid';
  const isOverdue = !isPaid && inst.due_date < todayISO;

  if (isPaid) {
    return {
      amount: 0,
      fineAmount: 0,
      totalToCollect: 0,
      isOverdue: false,
    };
  }

  const finePaid = Number(inst.fine_paid ?? 0);
  const installmentPaid = Math.max(0, Number(inst.paid_amount ?? 0) - finePaid);
  const remainingInstallment = round2(Math.max(0, Number(inst.total_due ?? 0) - installmentPaid));

  // Include fine only for overdue installments or if a manual/policy fine already exists on the record
  const rawRemainingFine = round2(Math.max(0, Number(inst.fine_amount ?? 0) - finePaid));
  const fineAmount = isOverdue || inst.fine_source === 'manual' ? rawRemainingFine : 0;

  return {
    amount: remainingInstallment,
    fineAmount,
    totalToCollect: round2(remainingInstallment + fineAmount),
    isOverdue,
  };
}

export function filterCollectionInstallments(
  installments: CollectionInstallment[],
  {
    bucket,
    loanTypeFilter,
    search,
    todayISO,
  }: {
    bucket: CollectionBucketFilter;
    loanTypeFilter: string;
    search: string;
    todayISO: string;
  }
): CollectionInstallment[] {
  const q = search.trim().toLowerCase();
  const plus3ISO = format(addDays(parseISO(todayISO), 3), 'yyyy-MM-dd');

  return installments.filter((inst) => {
    const isPaid = inst.status === 'paid';
    const isOverdue = !isPaid && inst.due_date < todayISO;

    if (bucket === 'open' && isPaid) return false;
    if (bucket === 'overdue' && !isOverdue) return false;
    if (bucket === 'pending' && (isPaid || isOverdue)) return false;
    if (bucket === 'upcoming' && (isPaid || inst.due_date < todayISO || inst.due_date > plus3ISO))
      return false;
    if (bucket === 'upcoming_overdue' && (isPaid || inst.due_date > plus3ISO)) return false;
    if (bucket === 'paid' && !isPaid) return false;

    if (loanTypeFilter !== 'all' && inst.loans?.loan_type !== loanTypeFilter) return false;
    if (!q) return true;
    return (
      (inst.customers?.full_name ?? '').toLowerCase().includes(q) ||
      (inst.customers?.mobile_number ?? '').toLowerCase().includes(q) ||
      (inst.loans?.loan_code ?? '').toLowerCase().includes(q)
    );
  });
}

export async function exportCollectionsToExcel({
  rows,
  todayISO,
  bucketLabel,
  loanTypeLabel,
}: {
  rows: CollectionInstallment[];
  todayISO: string;
  bucketLabel: string;
  loanTypeLabel: string;
}) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'SA FINANCE';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet('Collection Report', {
    views: [{ state: 'frozen', ySplit: 5 }],
    pageSetup: {
      paperSize: 9, // A4
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
    },
  });

  // Title & Metadata rows
  sheet.mergeCells('A1:I1');
  const titleCell = sheet.getCell('A1');
  titleCell.value = 'SA FINANCE';
  titleCell.font = { name: 'Calibri', size: 16, bold: true, color: { argb: 'FF142744' } };
  titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
  sheet.getRow(1).height = 24;

  sheet.mergeCells('A2:I2');
  const subCell = sheet.getCell('A2');
  subCell.value = 'COLLECTION REPORT';
  subCell.font = { name: 'Calibri', size: 12, bold: true, color: { argb: 'FFB18B42' } };
  subCell.alignment = { horizontal: 'center', vertical: 'middle' };
  sheet.getRow(2).height = 20;

  sheet.mergeCells('A3:I3');
  const metaCell = sheet.getCell('A3');
  metaCell.value = `Generated Date: ${format(parseISO(todayISO), 'dd-MM-yyyy')}   |   Status: ${bucketLabel}   |   Loan Type: ${loanTypeLabel}   |   Records: ${rows.length}`;
  metaCell.font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FF475569' } };
  metaCell.alignment = { horizontal: 'center', vertical: 'middle' };
  sheet.getRow(3).height = 18;

  // Row 5: Exactly 9 columns
  const headers = [
    'S.No',
    'Customer Name',
    'Mobile Number',
    'Loan ID',
    'Installment Number',
    'Due Date',
    'Amount',
    'Fine Amount',
    'Total Amount to Collect',
  ];

  const headerRow = sheet.getRow(5);
  headerRow.values = headers;
  headerRow.height = 24;
  headerRow.eachCell((cell) => {
    cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF142744' } };
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    };
  });

  sheet.autoFilter = 'A5:I5';

  // Column widths & INR number format
  const widths = [8, 26, 16, 14, 18, 14, 16, 16, 22];
  widths.forEach((w, idx) => {
    sheet.getColumn(idx + 1).width = w;
  });

  const inrFormat = '₹#,##0.00';
  let sumAmount = 0;
  let sumFine = 0;
  let sumTotal = 0;

  rows.forEach((inst, idx) => {
    const calc = calculateCollectionRowAmounts(inst, todayISO);
    sumAmount = round2(sumAmount + calc.amount);
    sumFine = round2(sumFine + calc.fineAmount);
    sumTotal = round2(sumTotal + calc.totalToCollect);

    const rowIndex = 6 + idx;
    const row = sheet.getRow(rowIndex);
    row.values = [
      idx + 1,
      inst.customers?.full_name ?? '—',
      inst.customers?.mobile_number ?? '—',
      inst.loans?.loan_code ?? '—',
      inst.installment_number,
      format(parseISO(inst.due_date), 'dd-MM-yyyy'),
      calc.amount,
      calc.fineAmount,
      calc.totalToCollect,
    ];
    row.height = 20;

    row.eachCell((cell, colNum) => {
      cell.font = {
        name: 'Calibri',
        size: 10,
        bold: calc.isOverdue && colNum === 9,
        color: { argb: calc.isOverdue ? 'FF991B1B' : 'FF0F172A' },
      };
      if (calc.isOverdue) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEE2E2' } };
      } else if (idx % 2 === 1) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
      }
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
      };

      if (colNum === 1 || colNum === 5 || colNum === 6) {
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
      } else if (colNum >= 7) {
        cell.alignment = { horizontal: 'right', vertical: 'middle' };
        cell.numFmt = inrFormat;
      } else {
        cell.alignment = { horizontal: 'left', vertical: 'middle' };
      }
    });
  });

  // Total Row
  const totalRow = sheet.getRow(6 + rows.length);
  totalRow.values = ['', 'TOTAL', '', '', '', '', sumAmount, sumFine, sumTotal];
  totalRow.height = 22;
  totalRow.eachCell((cell, colNum) => {
    cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF142744' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
    cell.border = {
      top: { style: 'medium', color: { argb: 'FF94A3B8' } },
      bottom: { style: 'medium', color: { argb: 'FF94A3B8' } },
    };
    if (colNum >= 7) {
      cell.alignment = { horizontal: 'right', vertical: 'middle' };
      cell.numFmt = inrFormat;
    }
  });

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `SA_FINANCE_Collection_Report_${format(parseISO(todayISO), 'dd-MM-yyyy')}.xlsx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
