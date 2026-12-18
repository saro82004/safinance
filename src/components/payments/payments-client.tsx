'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Plus, Search, Printer, Download, Ban, CreditCard } from 'lucide-react';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';
import type { Loan, Payment } from '@/types/database';
import { formatCurrency, formatDate } from '@/lib/utils';
import { downloadPaymentReceiptPDF } from '@/lib/receipt-pdf';
import { Button } from '@/components/ui/button';
import { Input, Label, Select } from '@/components/ui/input';
import { Badge, statusBadgeVariant } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Modal } from '@/components/ui/modal';
import { EmptyState } from '@/components/ui/states';
import { RecordPaymentModal } from './record-payment-modal';
import { CustomerAvatar } from '@/components/customers/customer-avatar';

export function PaymentsClient({
  initialPayments,
  activeLoans,
}: {
  initialPayments: Payment[];
  activeLoans: Loan[];
}) {
  const router = useRouter();
  const [search, setSearch] = React.useState('');
  const [loanTypeFilter, setLoanTypeFilter] = React.useState('all');
  const [fromDate, setFromDate] = React.useState('');
  const [toDate, setToDate] = React.useState('');
  const [selectLoanOpen, setSelectLoanOpen] = React.useState(false);
  const [selectedLoanForPay, setSelectedLoanForPay] = React.useState<Loan | null>(null);
  const [receiptPayment, setReceiptPayment] = React.useState<Payment | null>(null);
  const [printFormat, setPrintFormat] = React.useState<'a4' | 'thermal'>('a4');
  const [voidTarget, setVoidTarget] = React.useState<Payment | null>(null);
  const [voidReason, setVoidReason] = React.useState('');
  const [voiding, setVoiding] = React.useState(false);

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return initialPayments.filter((p) => {
      if (loanTypeFilter !== 'all' && p.loans?.loan_type !== loanTypeFilter) return false;
      if (fromDate && p.payment_date < fromDate) return false;
      if (toDate && p.payment_date > toDate) return false;
      if (!q) return true;
      return (
        p.payment_code.toLowerCase().includes(q) ||
        p.receipt_number.toLowerCase().includes(q) ||
        (p.customers?.full_name ?? '').toLowerCase().includes(q) ||
        (p.loans?.loan_code ?? '').toLowerCase().includes(q) ||
        (p.transaction_reference ?? '').toLowerCase().includes(q)
      );
    });
  }, [initialPayments, search, loanTypeFilter, fromDate, toDate]);

  const handleVoidPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!voidTarget || !voidReason.trim()) return;
    setVoiding(true);
    const supabase = createClient();

    const { error } = await supabase.rpc('void_loan_payment', {
      p_payment_id: voidTarget.id,
      p_reason: voidReason.trim(),
    });
    setVoiding(false);

    if (error) {
      toast.error(error.message);
      return;
    }

    toast.success(`Payment ${voidTarget.payment_code} voided & balances reversed`);
    setVoidTarget(null);
    setVoidReason('');
    router.refresh();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Payments &amp; Receipts</h2>
          <p className="text-xs text-slate-500">
            Automatic payment ledger with printable receipts and auditable reversals
          </p>
        </div>
        <Button onClick={() => setSelectLoanOpen(true)}>
          <Plus className="h-4 w-4" /> Record Payment
        </Button>
      </div>

      <Card className="p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative lg:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <Input
              placeholder="Search receipt #, payment ID, customer, loan ID..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
          <Select value={loanTypeFilter} onChange={(e) => setLoanTypeFilter(e.target.value)}>
            <option value="all">All Loan Types</option>
            <option value="weekly">Weekly Loans</option>
            <option value="monthly">Monthly Loans</option>
          </Select>
          <div className="flex items-center gap-2">
            <Input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              title="From Date"
            />
            <Input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              title="To Date"
            />
          </div>
        </div>
      </Card>

      {filtered.length === 0 ? (
        <EmptyState
          icon={CreditCard}
          title="No payments found"
          description="Record a loan payment or adjust your date and search filters."
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Payment / Receipt</th>
                  <th className="px-4 py-3 font-semibold">Customer</th>
                  <th className="px-4 py-3 font-semibold">Loan</th>
                  <th className="px-4 py-3 font-semibold">Date</th>
                  <th className="px-4 py-3 font-semibold">Mode</th>
                  <th className="px-4 py-3 font-semibold text-right">Amount</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <span className="font-mono font-semibold text-slate-900">{p.payment_code}</span>
                      <span className="block font-mono text-[11px] text-slate-400">
                        {p.receipt_number}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-900">
                      <div className="flex items-center gap-2">
                        <CustomerAvatar
                          photoPath={p.customers?.photo_path}
                          name={p.customers?.full_name ?? '—'}
                          size="sm"
                        />
                        <div>
                          <span>{p.customers?.full_name ?? '—'}</span>
                          <span className="block text-[11px] font-normal text-slate-400">
                            {p.customers?.customer_code}
                          </span>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span className="font-mono text-slate-800">{p.loans?.loan_code}</span>
                      <Badge
                        variant={statusBadgeVariant(p.loans?.loan_type ?? 'default')}
                        className="ml-1.5 capitalize"
                      >
                        {p.loans?.loan_type}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-slate-600">{formatDate(p.payment_date)}</td>
                    <td className="px-4 py-3">
                      <span>{p.payment_mode}</span>
                      {p.transaction_reference && (
                        <span className="block font-mono text-[10px] text-slate-400">
                          {p.transaction_reference}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums text-emerald-700">
                      {formatCurrency(p.payment_amount)}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={statusBadgeVariant(p.status)} className="capitalize">
                        {p.status}
                      </Badge>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          title="Print Receipt"
                          onClick={() => setReceiptPayment(p)}
                        >
                          <Printer className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          title="Download PDF Receipt"
                          onClick={() => downloadPaymentReceiptPDF(p)}
                        >
                          <Download className="h-3.5 w-3.5 text-blue-700" />
                        </Button>
                        {p.status === 'completed' && (
                          <Button
                            variant="ghost"
                            size="sm"
                            title="Void / Reverse Payment"
                            onClick={() => setVoidTarget(p)}
                          >
                            <Ban className="h-3.5 w-3.5 text-red-600" />
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Select Loan for Payment */}
      <Modal
        open={selectLoanOpen}
        onClose={() => setSelectLoanOpen(false)}
        title="Select Active Loan"
        description="Choose an active loan to record a payment"
        maxWidthClass="max-w-lg"
      >
        <div className="max-h-80 space-y-2 overflow-y-auto">
          {activeLoans.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">
              No active loans with outstanding balance.
            </p>
          ) : (
            activeLoans.map((loan) => (
              <button
                key={loan.id}
                type="button"
                onClick={() => {
                  setSelectLoanOpen(false);
                  setSelectedLoanForPay(loan);
                }}
                className="flex w-full items-center justify-between rounded-lg border border-slate-200 p-3 text-left hover:border-blue-400 hover:bg-blue-50/40 cursor-pointer"
              >
                <div>
                  <p className="font-mono text-xs font-bold text-blue-700">
                    {loan.loan_code} · {loan.customers?.full_name}
                  </p>
                  <p className="text-[11px] text-slate-500 capitalize">
                    {loan.loan_type} · EMI {formatCurrency(loan.installment_amount)}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-[11px] text-slate-400">Outstanding</p>
                  <p className="text-xs font-bold tabular-nums text-amber-700">
                    {formatCurrency(loan.outstanding_amount)}
                  </p>
                </div>
              </button>
            ))
          )}
        </div>
      </Modal>

      <RecordPaymentModal
        open={Boolean(selectedLoanForPay)}
        onClose={() => setSelectedLoanForPay(null)}
        loan={selectedLoanForPay}
        onSuccess={() => router.refresh()}
      />

      {/* Printable Receipt Modal */}
      <Modal
        open={Boolean(receiptPayment)}
        onClose={() => setReceiptPayment(null)}
        title={`Payment Receipt — ${receiptPayment?.receipt_number ?? ''}`}
        maxWidthClass={printFormat === 'thermal' ? 'max-w-sm' : 'max-w-xl'}
      >
        {receiptPayment && (() => {
          const snap = receiptPayment.receipt_snapshot;
          const isWeekly = (snap?.loan_type ?? receiptPayment.loans?.loan_type) === 'weekly';
          const unit = isWeekly ? 'Week' : 'Month';
          const unitPlural = isWeekly ? 'Weeks' : 'Months';
          const totalDuration = snap?.total_duration ?? receiptPayment.loans?.duration ?? 0;
          const instNum = snap?.installment_number ?? receiptPayment.loan_installments?.installment_number;
          const fineAmt = snap?.overdue_fine ?? receiptPayment.fine_component ?? 0;
          const fineType =
            snap?.fine_type && snap.fine_type !== 'none'
              ? snap.fine_type
              : fineAmt > 0
                ? 'Automatically Calculated'
                : 'None';
          const loanAmount = snap?.loan_amount ?? receiptPayment.loans?.principal_amount ?? 0;
          const instAmount = snap?.installment_amount ?? receiptPayment.loans?.installment_amount ?? 0;
          const prevOut =
            snap?.previous_outstanding ??
            Number(receiptPayment.payment_amount) + Number(receiptPayment.loans?.outstanding_amount ?? 0);
          const overduePrincipal = snap?.overdue_principal ?? receiptPayment.principal_component ?? 0;
          const totalPayable = snap?.total_payable ?? prevOut;
          const remainingBal =
            snap?.remaining_balance ?? receiptPayment.loans?.outstanding_amount ?? 0;
          const payStatus =
            snap?.payment_status ?? (remainingBal <= 0 ? 'Paid' : 'Partial Payment');
          const timeStr = receiptPayment.created_at
            ? new Date(receiptPayment.created_at).toLocaleTimeString('en-IN', {
                hour: '2-digit',
                minute: '2-digit',
              })
            : '';

          const handlePrint = () => {
            document.body.classList.add('printing-receipt');
            if (printFormat === 'thermal') {
              document.body.classList.add('thermal-80mm');
            } else {
              document.body.classList.remove('thermal-80mm');
            }
            window.print();
            setTimeout(() => {
              document.body.classList.remove('printing-receipt', 'thermal-80mm');
            }, 500);
          };

          return (
            <div className="space-y-4">
              <div className="no-print flex items-center justify-between rounded-lg bg-slate-100 p-2 text-xs">
                <span className="font-semibold text-slate-600 px-2">Print Format:</span>
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => setPrintFormat('a4')}
                    className={`rounded-md px-3 py-1 font-semibold cursor-pointer ${
                      printFormat === 'a4'
                        ? 'bg-[#142744] text-white'
                        : 'text-slate-600 hover:bg-white'
                    }`}
                  >
                    A4 Standard
                  </button>
                  <button
                    type="button"
                    onClick={() => setPrintFormat('thermal')}
                    className={`rounded-md px-3 py-1 font-semibold cursor-pointer ${
                      printFormat === 'thermal'
                        ? 'bg-[#142744] text-white'
                        : 'text-slate-600 hover:bg-white'
                    }`}
                  >
                    80mm Thermal
                  </button>
                </div>
              </div>

              <div className="print-receipt-area rounded-xl border border-slate-200 bg-white p-5 text-xs space-y-2.5">
                <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                  <div className="flex items-center gap-2.5">
                    <div className="sa-logo !h-9 !w-9 !text-sm">SA</div>
                    <div>
                      <h3 className="text-base font-bold text-[#142744]">SA FINANCE</h3>
                      <p className="text-[11px] text-slate-500">Official Payment Receipt</p>
                    </div>
                  </div>
                  <div className="text-right">
                    <p className="font-mono font-bold text-[#142744]">{receiptPayment.receipt_number}</p>
                    <p className="text-[11px] text-slate-500">
                      {formatDate(receiptPayment.payment_date)} {timeStr}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 border-b border-slate-100 pb-2.5">
                  <div>
                    <span className="text-slate-400">Customer:</span>{' '}
                    <strong className="text-slate-900">
                      {snap?.customer_name ?? receiptPayment.customers?.full_name}
                    </strong>
                  </div>
                  <div className="text-right">
                    <span className="text-slate-400">ID:</span>{' '}
                    <span className="font-mono">{snap?.customer_code ?? receiptPayment.customers?.customer_code}</span>
                  </div>
                  <div>
                    <span className="text-slate-400">Phone:</span>{' '}
                    <span className="font-mono">
                      {snap?.customer_phone ?? receiptPayment.customers?.mobile_number ?? '—'}
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="text-slate-400">Loan:</span>{' '}
                    <span className="font-mono font-semibold">
                      {snap?.loan_code ?? receiptPayment.loans?.loan_code}
                    </span>{' '}
                    ({formatCurrency(loanAmount)})
                  </div>
                  {totalDuration > 0 && (
                    <div>
                      <span className="text-slate-400">Total Term:</span>{' '}
                      <span>
                        {totalDuration} {unitPlural}
                      </span>
                    </div>
                  )}
                  {instNum && (
                    <div className="text-right">
                      <span className="text-slate-400">Paid {unit}:</span>{' '}
                      <strong className="text-[#142744]">
                        {unit} {instNum}
                      </strong>
                    </div>
                  )}
                </div>

                <div className="space-y-1.5">
                  <div className="flex justify-between">
                    <span className="text-slate-500">Installment Amount</span>
                    <span className="tabular-nums">{formatCurrency(instAmount)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Previous Outstanding</span>
                    <span className="tabular-nums">{formatCurrency(prevOut)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Overdue Principal</span>
                    <span className="tabular-nums">{formatCurrency(overduePrincipal)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Overdue Fine</span>
                    <span className={`tabular-nums font-semibold ${fineAmt > 0 ? 'text-red-600' : ''}`}>
                      {formatCurrency(fineAmt)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Fine Type</span>
                    <span className="text-slate-700">{fineType}</span>
                  </div>
                  <div className="flex justify-between border-t border-slate-100 pt-1.5 font-semibold">
                    <span>Total Payable</span>
                    <span className="tabular-nums">{formatCurrency(totalPayable)}</span>
                  </div>
                  <div className="flex justify-between text-sm font-bold text-emerald-700">
                    <span>Amount Received</span>
                    <span className="tabular-nums">{formatCurrency(receiptPayment.payment_amount)}</span>
                  </div>
                  <div className="flex justify-between font-semibold text-amber-700">
                    <span>Remaining Balance</span>
                    <span className="tabular-nums">{formatCurrency(remainingBal)}</span>
                  </div>
                </div>

                <div className="flex justify-between border-t border-slate-100 pt-2 text-[11px] text-slate-600">
                  <span>
                    Mode: <strong>{receiptPayment.payment_mode}</strong> · By:{' '}
                    <strong>{snap?.collected_by ?? receiptPayment.collected_by}</strong>
                  </span>
                  <span>
                    Status: <strong className="text-[#142744]">{payStatus}</strong>
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-6 pt-8 text-[11px] text-slate-500">
                  <div className="border-t border-slate-300 pt-1 text-center">Customer Signature</div>
                  <div className="border-t border-slate-300 pt-1 text-center">Authorized Signature</div>
                </div>
              </div>

              <div className="no-print flex justify-end gap-2">
                <Button variant="outline" onClick={handlePrint}>
                  <Printer className="h-4 w-4" /> Print ({printFormat === 'thermal' ? '80mm' : 'A4'})
                </Button>
                <Button onClick={() => downloadPaymentReceiptPDF(receiptPayment, printFormat)}>
                  <Download className="h-4 w-4" /> Download PDF
                </Button>
              </div>
            </div>
          );
        })()}
      </Modal>

      {/* Void Payment Modal */}
      <Modal
        open={Boolean(voidTarget)}
        onClose={() => setVoidTarget(null)}
        title={`Void Payment ${voidTarget?.payment_code ?? ''}`}
        description="Payments are never deleted. Voiding reverses installment & loan balances with an audit log."
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleVoidPayment} className="space-y-4">
          <div>
            <Label>Reason for Reversal *</Label>
            <Input
              required
              placeholder="e.g. Duplicate entry or bounced transfer"
              value={voidReason}
              onChange={(e) => setVoidReason(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setVoidTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="destructive" disabled={voiding}>
              {voiding ? 'Reversing...' : 'Confirm Void'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
