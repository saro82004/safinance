'use client';

import * as React from 'react';
import { CreditCard, Loader2 } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import type { Loan, LoanInstallment, Payment } from '@/types/database';
import { formatCurrency, formatDate } from '@/lib/utils';
import { Modal } from '@/components/ui/modal';
import { Badge, statusBadgeVariant } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

export function LoanDetailModal({
  open,
  onClose,
  loan,
  onRecordPayment,
}: {
  open: boolean;
  onClose: () => void;
  loan: Loan | null;
  onRecordPayment: (loan: Loan, installment?: LoanInstallment) => void;
}) {
  const [installments, setInstallments] = React.useState<LoanInstallment[]>([]);
  const [payments, setPayments] = React.useState<Payment[]>([]);
  const [loading, setLoading] = React.useState(false);

  React.useEffect(() => {
    if (!open || !loan) return;
    let cancelled = false;
    setLoading(true);
    const supabase = createClient();

    Promise.all([
      supabase
        .from('loan_installments')
        .select('*')
        .eq('loan_id', loan.id)
        .order('installment_number', { ascending: true }),
      supabase
        .from('payments')
        .select('*')
        .eq('loan_id', loan.id)
        .order('payment_date', { ascending: false }),
    ])
      .then(([instRes, payRes]) => {
        if (cancelled) return;
        setInstallments((instRes.data ?? []) as LoanInstallment[]);
        setPayments((payRes.data ?? []) as Payment[]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, loan]);

  if (!loan) return null;

  const todayISO = new Date().toISOString().slice(0, 10);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`${loan.loan_code} — Installment Schedule & History`}
      description={`${loan.customers?.full_name ?? ''} · Total Interest: ${formatCurrency(loan.total_interest)}`}
      maxWidthClass="max-w-4xl"
    >
      <div className="space-y-5">
        <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-5">
          <div>
            <p className="text-[11px] text-slate-500">Principal</p>
            <p className="text-sm font-bold tabular-nums">{formatCurrency(loan.principal_amount)}</p>
          </div>
          <div>
            <p className="text-[11px] text-slate-500">Doc Charge</p>
            <p className="text-sm font-bold tabular-nums text-amber-700">
              {formatCurrency(loan.document_charge ?? 0)}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-500">Total Repayment</p>
            <p className="text-sm font-bold tabular-nums">{formatCurrency(loan.total_repayment_amount)}</p>
          </div>
          <div>
            <p className="text-[11px] text-slate-500">Collected</p>
            <p className="text-sm font-bold tabular-nums text-emerald-700">
              {formatCurrency(loan.amount_collected)}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-500">Outstanding</p>
            <p className="text-sm font-bold tabular-nums text-amber-700">
              {formatCurrency(loan.outstanding_amount)}
            </p>
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-10 text-slate-400">
            <Loader2 className="h-6 w-6 animate-spin" />
          </div>
        ) : (
          <>
            <div>
              <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
                Installment Schedule ({installments.length})
              </h4>
              <div className="max-h-64 overflow-y-auto rounded-lg border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 text-slate-500">
                    <tr>
                      <th className="px-3 py-2">#</th>
                      <th className="px-3 py-2">Due Date</th>
                      <th className="px-3 py-2 text-right">Total Due</th>
                      <th className="px-3 py-2 text-right">Paid</th>
                      <th className="px-3 py-2">Status</th>
                      <th className="px-3 py-2 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {installments.map((inst) => {
                      const isOverdue = inst.status !== 'paid' && inst.due_date < todayISO;
                      return (
                        <tr key={inst.id} className={isOverdue ? 'bg-red-50/40' : ''}>
                          <td className="px-3 py-2 font-mono">{inst.installment_number}</td>
                          <td className={`px-3 py-2 ${isOverdue ? 'font-semibold text-red-600' : ''}`}>
                            {formatDate(inst.due_date)}
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums">
                            {formatCurrency(inst.total_due)}
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums text-emerald-700">
                            {formatCurrency(inst.paid_amount)}
                          </td>
                          <td className="px-3 py-2">
                            <Badge
                              variant={isOverdue ? 'danger' : statusBadgeVariant(inst.status)}
                              className="capitalize"
                            >
                              {isOverdue ? 'Overdue' : inst.status}
                            </Badge>
                          </td>
                          <td className="px-3 py-2 text-right">
                            {inst.status !== 'paid' && loan.outstanding_amount > 0 && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => onRecordPayment(loan, inst)}
                              >
                                <CreditCard className="h-3 w-3" /> Pay
                              </Button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <div>
              <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
                Payment History ({payments.length})
              </h4>
              <div className="max-h-44 overflow-y-auto rounded-lg border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 text-slate-500">
                    <tr>
                      <th className="px-3 py-2">Receipt #</th>
                      <th className="px-3 py-2">Date</th>
                      <th className="px-3 py-2">Mode</th>
                      <th className="px-3 py-2">Status</th>
                      <th className="px-3 py-2 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {payments.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-3 py-6 text-center text-slate-400">
                          No payments recorded yet.
                        </td>
                      </tr>
                    ) : (
                      payments.map((p) => (
                        <tr key={p.id}>
                          <td className="px-3 py-2 font-mono">{p.receipt_number}</td>
                          <td className="px-3 py-2">{formatDate(p.payment_date)}</td>
                          <td className="px-3 py-2">{p.payment_mode}</td>
                          <td className="px-3 py-2">
                            <Badge variant={statusBadgeVariant(p.status)} className="capitalize">
                              {p.status}
                            </Badge>
                          </td>
                          <td className="px-3 py-2 text-right font-semibold tabular-nums text-emerald-700">
                            {formatCurrency(p.payment_amount)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
