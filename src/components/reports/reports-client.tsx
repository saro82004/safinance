'use client';

import * as React from 'react';
import { FileSpreadsheet, FileText, Printer, Search } from 'lucide-react';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { Customer, Expense, Loan, LoanInstallment, Payment } from '@/types/database';
import { formatCurrency, formatDate, toISODate } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';

type ReportType =
  | 'daily_collection'
  | 'weekly_collection'
  | 'monthly_collection'
  | 'customer_wise_loan'
  | 'loan_wise_payment'
  | 'outstanding_balance'
  | 'overdue_payment'
  | 'completed_loan'
  | 'expense_report'
  | 'interest_income';

const REPORT_OPTIONS: { value: ReportType; label: string }[] = [
  { value: 'daily_collection', label: 'Daily Collection Report' },
  { value: 'weekly_collection', label: 'Weekly Collection Report' },
  { value: 'monthly_collection', label: 'Monthly Collection Report' },
  { value: 'customer_wise_loan', label: 'Customer-wise Loan Report' },
  { value: 'loan_wise_payment', label: 'Loan-wise Payment Report' },
  { value: 'outstanding_balance', label: 'Outstanding Balance Report' },
  { value: 'overdue_payment', label: 'Overdue Payment Report' },
  { value: 'completed_loan', label: 'Completed Loan Report' },
  { value: 'expense_report', label: 'Expense Report' },
  { value: 'interest_income', label: 'Interest Income Report' },
];

export function ReportsClient({
  customers,
  loans,
  payments,
  installments,
  expenses,
}: {
  customers: Customer[];
  loans: Loan[];
  payments: Payment[];
  installments: (LoanInstallment & {
    loans?: { loan_code: string; loan_type: string };
    customers?: { full_name: string; mobile_number: string };
  })[];
  expenses: Expense[];
}) {
  const [reportType, setReportType] = React.useState<ReportType>('daily_collection');
  const [fromDate, setFromDate] = React.useState('');
  const [toDate, setToDate] = React.useState('');
  const [search, setSearch] = React.useState('');

  const todayISO = toISODate(new Date());

  const { headers, rows, totalAmount } = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    const completedPayments = payments.filter((p) => p.status === 'completed');

    const inRange = (d: string) => {
      if (fromDate && d < fromDate) return false;
      if (toDate && d > toDate) return false;
      return true;
    };

    switch (reportType) {
      case 'daily_collection':
      case 'weekly_collection':
      case 'monthly_collection': {
        const list = completedPayments.filter((p) => {
          if (reportType === 'weekly_collection' && p.loans?.loan_type !== 'weekly') return false;
          if (reportType === 'monthly_collection' && p.loans?.loan_type !== 'monthly') return false;
          if (reportType === 'daily_collection' && !fromDate && !toDate && p.payment_date !== todayISO)
            return false;
          if (!inRange(p.payment_date)) return false;
          if (!q) return true;
          return (
            (p.customers?.full_name ?? '').toLowerCase().includes(q) ||
            (p.loans?.loan_code ?? '').toLowerCase().includes(q) ||
            p.receipt_number.toLowerCase().includes(q)
          );
        });
        return {
          headers: ['Date', 'Receipt #', 'Customer', 'Loan ID', 'Mode', 'Principal', 'Interest', 'Total'],
          rows: list.map((p) => [
            formatDate(p.payment_date),
            p.receipt_number,
            p.customers?.full_name ?? '—',
            p.loans?.loan_code ?? '—',
            p.payment_mode,
            Number(p.principal_component).toFixed(2),
            Number(p.interest_component).toFixed(2),
            Number(p.payment_amount).toFixed(2),
          ]),
          totalAmount: list.reduce((s, p) => s + Number(p.payment_amount), 0),
        };
      }

      case 'customer_wise_loan': {
        const list = customers.filter((c) => {
          if (!q) return true;
          return (
            c.full_name.toLowerCase().includes(q) ||
            c.customer_code.toLowerCase().includes(q) ||
            c.mobile_number.toLowerCase().includes(q)
          );
        });
        const mapped = list.map((c) => {
          const cLoans = loans.filter((l) => l.customer_id === c.id);
          const principal = cLoans.reduce((s, l) => s + Number(l.principal_amount), 0);
          const collected = cLoans.reduce((s, l) => s + Number(l.amount_collected), 0);
          const outstanding = cLoans.reduce((s, l) => s + Number(l.outstanding_amount), 0);
          return { c, count: cLoans.length, principal, collected, outstanding };
        });
        return {
          headers: ['Customer ID', 'Name', 'Mobile', 'Loans', 'Total Principal', 'Collected', 'Outstanding'],
          rows: mapped.map((m) => [
            m.c.customer_code,
            m.c.full_name,
            m.c.mobile_number,
            String(m.count),
            m.principal.toFixed(2),
            m.collected.toFixed(2),
            m.outstanding.toFixed(2),
          ]),
          totalAmount: mapped.reduce((s, m) => s + m.outstanding, 0),
        };
      }

      case 'loan_wise_payment': {
        const list = loans.filter((l) => {
          if (!inRange(l.start_date)) return false;
          if (!q) return true;
          return (
            l.loan_code.toLowerCase().includes(q) ||
            (l.customers?.full_name ?? '').toLowerCase().includes(q)
          );
        });
        return {
          headers: ['Loan ID', 'Type', 'Customer', 'Principal', 'Total Repayment', 'Collected', 'Outstanding', 'Status'],
          rows: list.map((l) => [
            l.loan_code,
            l.loan_type.toUpperCase(),
            l.customers?.full_name ?? '—',
            Number(l.principal_amount).toFixed(2),
            Number(l.total_repayment_amount).toFixed(2),
            Number(l.amount_collected).toFixed(2),
            Number(l.outstanding_amount).toFixed(2),
            l.status.toUpperCase(),
          ]),
          totalAmount: list.reduce((s, l) => s + Number(l.amount_collected), 0),
        };
      }

      case 'outstanding_balance': {
        const list = loans.filter((l) => {
          if (Number(l.outstanding_amount) <= 0) return false;
          if (!inRange(l.start_date)) return false;
          if (!q) return true;
          return (
            l.loan_code.toLowerCase().includes(q) ||
            (l.customers?.full_name ?? '').toLowerCase().includes(q)
          );
        });
        return {
          headers: ['Loan ID', 'Type', 'Customer', 'Mobile', 'Total Repayment', 'Collected', 'Outstanding'],
          rows: list.map((l) => [
            l.loan_code,
            l.loan_type.toUpperCase(),
            l.customers?.full_name ?? '—',
            l.customers?.mobile_number ?? '—',
            Number(l.total_repayment_amount).toFixed(2),
            Number(l.amount_collected).toFixed(2),
            Number(l.outstanding_amount).toFixed(2),
          ]),
          totalAmount: list.reduce((s, l) => s + Number(l.outstanding_amount), 0),
        };
      }

      case 'overdue_payment': {
        const list = installments.filter((i) => {
          if (i.status === 'paid' || i.due_date >= todayISO) return false;
          if (!inRange(i.due_date)) return false;
          if (!q) return true;
          return (
            (i.customers?.full_name ?? '').toLowerCase().includes(q) ||
            (i.loans?.loan_code ?? '').toLowerCase().includes(q)
          );
        });
        return {
          headers: ['Due Date', 'Loan ID', 'Inst #', 'Customer', 'Mobile', 'Total Due', 'Paid', 'Overdue Bal'],
          rows: list.map((i) => [
            formatDate(i.due_date),
            i.loans?.loan_code ?? '—',
            String(i.installment_number),
            i.customers?.full_name ?? '—',
            i.customers?.mobile_number ?? '—',
            Number(i.total_due).toFixed(2),
            Number(i.paid_amount).toFixed(2),
            (Number(i.total_due) - Number(i.paid_amount)).toFixed(2),
          ]),
          totalAmount: list.reduce((s, i) => s + (Number(i.total_due) - Number(i.paid_amount)), 0),
        };
      }

      case 'completed_loan': {
        const list = loans.filter((l) => {
          if (l.status !== 'completed' && l.status !== 'closed') return false;
          if (!inRange(l.start_date)) return false;
          if (!q) return true;
          return (
            l.loan_code.toLowerCase().includes(q) ||
            (l.customers?.full_name ?? '').toLowerCase().includes(q)
          );
        });
        return {
          headers: ['Loan ID', 'Type', 'Customer', 'Start Date', 'Principal', 'Interest Earned', 'Total Collected'],
          rows: list.map((l) => [
            l.loan_code,
            l.loan_type.toUpperCase(),
            l.customers?.full_name ?? '—',
            formatDate(l.start_date),
            Number(l.principal_amount).toFixed(2),
            Number(l.interest_collected).toFixed(2),
            Number(l.amount_collected).toFixed(2),
          ]),
          totalAmount: list.reduce((s, l) => s + Number(l.amount_collected), 0),
        };
      }

      case 'expense_report': {
        const list = expenses.filter((e) => {
          if (!inRange(e.expense_date)) return false;
          if (!q) return true;
          return (
            e.expense_code.toLowerCase().includes(q) ||
            e.category.toLowerCase().includes(q) ||
            e.description.toLowerCase().includes(q)
          );
        });
        return {
          headers: ['Expense ID', 'Date', 'Category', 'Description', 'Mode', 'Amount'],
          rows: list.map((e) => [
            e.expense_code,
            formatDate(e.expense_date),
            e.category,
            e.description,
            e.payment_mode,
            Number(e.amount).toFixed(2),
          ]),
          totalAmount: list.reduce((s, e) => s + Number(e.amount), 0),
        };
      }

      case 'interest_income': {
        const list = completedPayments.filter((p) => {
          if (Number(p.interest_component) <= 0) return false;
          if (!inRange(p.payment_date)) return false;
          if (!q) return true;
          return (
            (p.customers?.full_name ?? '').toLowerCase().includes(q) ||
            (p.loans?.loan_code ?? '').toLowerCase().includes(q)
          );
        });
        return {
          headers: ['Date', 'Receipt #', 'Loan ID', 'Customer', 'Principal Recovered', 'Interest Income'],
          rows: list.map((p) => [
            formatDate(p.payment_date),
            p.receipt_number,
            p.loans?.loan_code ?? '—',
            p.customers?.full_name ?? '—',
            Number(p.principal_component).toFixed(2),
            Number(p.interest_component).toFixed(2),
          ]),
          totalAmount: list.reduce((s, p) => s + Number(p.interest_component), 0),
        };
      }
    }
  }, [reportType, fromDate, toDate, search, customers, loans, payments, installments, expenses, todayISO]);

  const currentLabel = REPORT_OPTIONS.find((r) => r.value === reportType)?.label ?? 'Report';

  const exportExcel = () => {
    const ws = XLSX.utils.aoa_to_sheet([headers, ...rows]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Report');
    XLSX.writeFile(wb, `SA_Finance_${reportType}_${todayISO}.xlsx`);
  };

  const exportPDF = () => {
    const doc = new jsPDF({ orientation: 'landscape' });
    doc.setFontSize(14);
    doc.text(`SA Finance — ${currentLabel}`, 14, 18);
    doc.setFontSize(9);
    doc.text(`Generated: ${formatDate(todayISO)} · Total: INR ${totalAmount.toFixed(2)}`, 14, 25);

    autoTable(doc, {
      head: [headers],
      body: rows,
      startY: 30,
      styles: { fontSize: 8 },
      headStyles: { fillColor: [15, 23, 42] },
    });

    doc.save(`SA_Finance_${reportType}_${todayISO}.pdf`);
  };

  return (
    <div className="space-y-5">
      <div className="no-print flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Financial Reports</h2>
          <p className="text-xs text-slate-500">
            Live database reports with Excel, PDF, and Print export
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={exportExcel}>
            <FileSpreadsheet className="h-4 w-4 text-emerald-700" /> Excel
          </Button>
          <Button variant="outline" size="sm" onClick={exportPDF}>
            <FileText className="h-4 w-4 text-red-600" /> PDF
          </Button>
          <Button variant="outline" size="sm" onClick={() => window.print()}>
            <Printer className="h-4 w-4" /> Print
          </Button>
        </div>
      </div>

      <Card className="no-print p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Select value={reportType} onChange={(e) => setReportType(e.target.value as ReportType)}>
            {REPORT_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </Select>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <Input
              placeholder="Search records..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
          <Input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
          <Input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} />
        </div>
      </Card>

      <Card className="overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-3">
          <h3 className="text-sm font-bold text-slate-900">{currentLabel}</h3>
          <span className="text-xs font-semibold text-slate-700 tabular-nums">
            Records: {rows.length} · Summary Total: {formatCurrency(totalAmount)}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-white text-slate-500">
              <tr>
                {headers.map((h) => (
                  <th key={h} className="px-4 py-3 font-semibold">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={headers.length} className="px-4 py-10 text-center text-slate-400">
                    No matching records for this report and date range.
                  </td>
                </tr>
              ) : (
                rows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-slate-50/70">
                    {row.map((cell, cIdx) => (
                      <td key={cIdx} className="px-4 py-2.5 tabular-nums text-slate-800">
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
