'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { CreditCard, Loader2, Pencil } from 'lucide-react';
import { differenceInCalendarDays, parseISO } from 'date-fns';
import { createClient } from '@/lib/supabase/client';
import type { Loan, LoanInstallment, OverdueFine, Payment } from '@/types/database';
import { formatCurrency, formatDate } from '@/lib/utils';
import { Modal } from '@/components/ui/modal';
import { Badge, statusBadgeVariant } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EditFineModal } from './edit-fine-modal';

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
  const router = useRouter();
  const [installments, setInstallments] = React.useState<LoanInstallment[]>([]);
  const [payments, setPayments] = React.useState<Payment[]>([]);
  const [fineHistory, setFineHistory] = React.useState<OverdueFine[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [editFineInst, setEditFineInst] = React.useState<LoanInstallment | null>(null);

  const loadDetails = React.useCallback(async (loanId: string) => {
    setLoading(true);
    const supabase = createClient();
    await supabase.rpc('sync_overdue_fines', { p_customer_id: null, p_loan_id: loanId });

    const [instRes, payRes, fineRes] = await Promise.all([
      supabase
        .from('loan_installments')
        .select('*')
        .eq('loan_id', loanId)
        .order('installment_number', { ascending: true }),
      supabase
        .from('payments')
        .select('*')
        .eq('loan_id', loanId)
        .order('payment_date', { ascending: false }),
      supabase
        .from('overdue_fines')
        .select('*, loan_installments(installment_number)')
        .eq('loan_id', loanId)
        .order('created_at', { ascending: false }),
    ]);

    setInstallments((instRes.data ?? []) as LoanInstallment[]);
    setPayments((payRes.data ?? []) as Payment[]);
    setFineHistory((fineRes.data ?? []) as OverdueFine[]);
    setLoading(false);
  }, []);

  React.useEffect(() => {
    if (!open || !loan) return;
    loadDetails(loan.id);
  }, [open, loan, loadDetails]);

  if (!loan) return null;

  const today = new Date();
  const todayISO = today.toISOString().slice(0, 10);
  const totalFineSum = installments.reduce((s, i) => s + Number(i.fine_amount ?? 0), 0);

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title={`${loan.loan_code} — Installment Schedule & Fines`}
        description={`${loan.customers?.full_name ?? ''} · Total Interest: ${formatCurrency(
          loan.total_interest
        )}`}
        maxWidthClass="max-w-4xl"
      >
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-6">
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
              <p className="text-sm font-bold tabular-nums">
                {formatCurrency(loan.total_repayment_amount)}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-500">Overdue Fines</p>
              <p className="text-sm font-bold tabular-nums text-red-600">
                {formatCurrency(totalFineSum)}
              </p>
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
                        <th className="px-3 py-2 text-right">Inst. Due</th>
                        <th className="px-3 py-2 text-right">Fine</th>
                        <th className="px-3 py-2 text-right">Total Payable</th>
                        <th className="px-3 py-2 text-right">Paid</th>
                        <th className="px-3 py-2">Status</th>
                        <th className="px-3 py-2 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {installments.map((inst) => {
                        const isOverdue = inst.status !== 'paid' && inst.due_date < todayISO;
                        const overdueDays = isOverdue
                          ? Math.max(0, differenceInCalendarDays(today, parseISO(inst.due_date)))
                          : 0;
                        const fineAmt = Number(inst.fine_amount ?? 0);
                        const totalPayable = Number(inst.total_due) + fineAmt;
                        return (
                          <tr key={inst.id} className={isOverdue ? 'bg-red-50/40' : ''}>
                            <td className="px-3 py-2 font-mono">{inst.installment_number}</td>
                            <td className={`px-3 py-2 ${isOverdue ? 'font-semibold text-red-600' : ''}`}>
                              {formatDate(inst.due_date)}
                              {overdueDays > 0 && (
                                <span className="ml-1.5 text-[10px] font-bold text-red-600">
                                  ({overdueDays}d)
                                </span>
                              )}
                            </td>
                            <td className="px-3 py-2 text-right tabular-nums">
                              {formatCurrency(inst.total_due)}
                            </td>
                            <td className="px-3 py-2 text-right tabular-nums">
                              <span className={fineAmt > 0 ? 'font-semibold text-red-600' : 'text-slate-400'}>
                                {formatCurrency(fineAmt)}
                              </span>
                              {inst.fine_source !== 'none' && (
                                <span className="ml-1 text-[10px] uppercase text-slate-400">
                                  ({inst.fine_source})
                                </span>
                              )}
                            </td>
                            <td className="px-3 py-2 text-right font-semibold tabular-nums">
                              {formatCurrency(totalPayable)}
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
                              <div className="flex items-center justify-end gap-1">
                                {inst.status !== 'paid' && (
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    title="Edit Overdue Fine"
                                    onClick={() => setEditFineInst(inst)}
                                  >
                                    <Pencil className="h-3 w-3 text-slate-600" />
                                  </Button>
                                )}
                                {inst.status !== 'paid' && loan.outstanding_amount > 0 && (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() => onRecordPayment(loan, inst)}
                                  >
                                    <CreditCard className="h-3 w-3" /> Pay
                                  </Button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {fineHistory.length > 0 && (
                <div>
                  <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Fine Modification History ({fineHistory.length})
                  </h4>
                  <div className="max-h-40 overflow-y-auto rounded-lg border border-slate-200">
                    <table className="w-full text-left text-xs">
                      <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 text-slate-500">
                        <tr>
                          <th className="px-3 py-2">Inst #</th>
                          <th className="px-3 py-2">Source</th>
                          <th className="px-3 py-2 text-right">Prev</th>
                          <th className="px-3 py-2 text-right">Updated</th>
                          <th className="px-3 py-2">Reason</th>
                          <th className="px-3 py-2">Date</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {fineHistory.map((fh) => (
                          <tr key={fh.id}>
                            <td className="px-3 py-2 font-mono">
                              #{fh.loan_installments?.installment_number ?? '—'}
                            </td>
                            <td className="px-3 py-2">
                              <Badge variant={fh.fine_source === 'manual' ? 'purple' : 'warning'}>
                                {fh.fine_source === 'manual' ? 'Manual' : 'Auto'}
                              </Badge>
                            </td>
                            <td className="px-3 py-2 text-right tabular-nums">
                              {formatCurrency(fh.previous_fine_amount)}
                            </td>
                            <td className="px-3 py-2 text-right font-semibold tabular-nums text-red-600">
                              {formatCurrency(fh.updated_fine_amount)}
                            </td>
                            <td className="px-3 py-2 text-slate-600">{fh.reason || '—'}</td>
                            <td className="px-3 py-2 text-slate-500">{formatDate(fh.created_at)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              <div>
                <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Payment History ({payments.length})
                </h4>
                <div className="max-h-40 overflow-y-auto rounded-lg border border-slate-200">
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

      <EditFineModal
        open={Boolean(editFineInst)}
        onClose={() => setEditFineInst(null)}
        installment={editFineInst}
        loanCode={loan.loan_code}
        onSuccess={() => {
          loadDetails(loan.id);
          router.refresh();
        }}
      />
    </>
  );
}
