'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { CreditCard, Pencil, Search, Wallet } from 'lucide-react';
import { differenceInCalendarDays, parseISO } from 'date-fns';
import type { Loan, LoanInstallment } from '@/types/database';
import { formatCurrency, formatDate, toISODate } from '@/lib/utils';
import { Badge, statusBadgeVariant } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { EmptyState } from '@/components/ui/states';
import { RecordPaymentModal } from '@/components/payments/record-payment-modal';
import { EditFineModal } from '@/components/loans/edit-fine-modal';
import { CustomerAvatar } from '@/components/customers/customer-avatar';

export type CollectionInstallment = LoanInstallment & {
  loans: Loan;
  customers: {
    id: string;
    customer_code: string;
    full_name: string;
    mobile_number: string;
    photo_path?: string | null;
  };
};

export function CollectionsClient({
  initialInstallments,
}: {
  initialInstallments: CollectionInstallment[];
}) {
  const router = useRouter();
  const [search, setSearch] = React.useState('');
  const [bucket, setBucket] = React.useState<
    'open' | 'overdue' | 'pending' | 'paid' | 'today' | 'upcoming' | 'all'
  >('open');
  const [loanTypeFilter, setLoanTypeFilter] = React.useState('all');
  const [paymentTarget, setPaymentTarget] = React.useState<{
    loan: Loan;
    installment: LoanInstallment;
  } | null>(null);
  const [editFineTarget, setEditFineTarget] = React.useState<CollectionInstallment | null>(null);

  const today = new Date();
  const todayISO = toISODate(today);

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return initialInstallments.filter((inst) => {
      const isPaid = inst.status === 'paid';
      const isOverdue = !isPaid && inst.due_date < todayISO;

      if (bucket === 'open' && isPaid) return false;
      if (bucket === 'overdue' && !isOverdue) return false;
      if (bucket === 'pending' && (isPaid || isOverdue)) return false;
      if (bucket === 'paid' && !isPaid) return false;
      if (bucket === 'today' && (isPaid || inst.due_date !== todayISO)) return false;
      if (bucket === 'upcoming' && (isPaid || inst.due_date <= todayISO)) return false;

      if (loanTypeFilter !== 'all' && inst.loans?.loan_type !== loanTypeFilter) return false;
      if (!q) return true;
      return (
        inst.customers?.full_name.toLowerCase().includes(q) ||
        inst.customers?.mobile_number.toLowerCase().includes(q) ||
        inst.loans?.loan_code.toLowerCase().includes(q)
      );
    });
  }, [initialInstallments, bucket, loanTypeFilter, search, todayISO]);

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-bold text-slate-900">Collections &amp; Overdue Queue</h2>
        <p className="text-xs text-slate-500">
          Track Paid, Pending, and Overdue installments with automatic &amp; manual fine management
        </p>
      </div>

      <Card className="p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <Input
              placeholder="Search customer, mobile, or loan ID..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
          <Select
            value={bucket}
            onChange={(e) =>
              setBucket(
                e.target.value as
                  | 'open'
                  | 'overdue'
                  | 'pending'
                  | 'paid'
                  | 'today'
                  | 'upcoming'
                  | 'all'
              )
            }
          >
            <option value="open">All Open (Pending + Overdue)</option>
            <option value="overdue">Overdue Only</option>
            <option value="pending">Pending Only</option>
            <option value="paid">Paid Only</option>
            <option value="today">Due Today</option>
            <option value="upcoming">Upcoming</option>
            <option value="all">All Installments</option>
          </Select>
          <Select value={loanTypeFilter} onChange={(e) => setLoanTypeFilter(e.target.value)}>
            <option value="all">All Loan Types</option>
            <option value="weekly">Weekly</option>
            <option value="monthly">Monthly</option>
          </Select>
        </div>
      </Card>

      {filtered.length === 0 ? (
        <EmptyState
          icon={Wallet}
          title="No matching installments"
          description="There are no installments matching your current filter."
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Customer</th>
                  <th className="px-4 py-3 font-semibold">Loan / Inst #</th>
                  <th className="px-4 py-3 font-semibold">Due Date</th>
                  <th className="px-4 py-3 text-right font-semibold">Inst. Due</th>
                  <th className="px-4 py-3 text-right font-semibold">Fine</th>
                  <th className="px-4 py-3 text-right font-semibold">Paid</th>
                  <th className="px-4 py-3 text-right font-semibold">Balance</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((inst) => {
                  const isOverdue = inst.status !== 'paid' && inst.due_date < todayISO;
                  const overdueDays = isOverdue
                    ? Math.max(0, differenceInCalendarDays(today, parseISO(inst.due_date)))
                    : 0;
                  const fineAmt = Number(inst.fine_amount ?? 0);
                  const balance = Math.max(
                    0,
                    Number(inst.total_due) + fineAmt - Number(inst.paid_amount)
                  );
                  return (
                    <tr key={inst.id} className={isOverdue ? 'bg-red-50/40' : 'hover:bg-slate-50/70'}>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <CustomerAvatar
                            photoPath={inst.customers?.photo_path}
                            name={inst.customers?.full_name ?? '—'}
                            size="sm"
                          />
                          <div>
                            <Link
                              href={`/customers/${inst.customer_id}`}
                              className="font-semibold text-slate-900 hover:text-blue-700 hover:underline"
                            >
                              {inst.customers?.full_name}
                            </Link>
                            <span className="block text-[11px] text-slate-400">
                              {inst.customers?.mobile_number}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span className="font-mono font-semibold text-slate-800">
                          {inst.loans?.loan_code}
                        </span>
                        <span className="ml-1.5 text-slate-500">#{inst.installment_number}</span>
                      </td>
                      <td className={`px-4 py-3 font-medium ${isOverdue ? 'text-red-600' : 'text-slate-700'}`}>
                        {formatDate(inst.due_date)}
                        {overdueDays > 0 && (
                          <span className="block text-[10px] font-bold text-red-600">
                            {overdueDays} day(s) overdue
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        {formatCurrency(inst.total_due)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        <span className={fineAmt > 0 ? 'font-semibold text-red-600' : 'text-slate-400'}>
                          {formatCurrency(fineAmt)}
                        </span>
                        {inst.fine_source !== 'none' && (
                          <span className="block text-[10px] uppercase text-slate-400">
                            {inst.fine_source}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-emerald-700">
                        {formatCurrency(inst.paid_amount)}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums text-slate-900">
                        {formatCurrency(balance)}
                      </td>
                      <td className="px-4 py-3">
                        <Badge
                          variant={isOverdue ? 'danger' : statusBadgeVariant(inst.status)}
                          className="capitalize"
                        >
                          {isOverdue ? 'Overdue' : inst.status}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex items-center justify-end gap-1">
                          {inst.status !== 'paid' && (
                            <>
                              <Button
                                size="sm"
                                variant="ghost"
                                title="Edit Overdue Fine"
                                onClick={() => setEditFineTarget(inst)}
                              >
                                <Pencil className="h-3.5 w-3.5 text-slate-600" />
                              </Button>
                              <Button
                                size="sm"
                                variant="success"
                                onClick={() => setPaymentTarget({ loan: inst.loans, installment: inst })}
                              >
                                <CreditCard className="h-3.5 w-3.5" /> Collect
                              </Button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <RecordPaymentModal
        open={Boolean(paymentTarget)}
        onClose={() => setPaymentTarget(null)}
        loan={paymentTarget?.loan ?? null}
        installment={paymentTarget?.installment ?? null}
        onSuccess={() => router.refresh()}
      />

      <EditFineModal
        open={Boolean(editFineTarget)}
        onClose={() => setEditFineTarget(null)}
        installment={editFineTarget}
        loanCode={editFineTarget?.loans?.loan_code}
        onSuccess={() => router.refresh()}
      />
    </div>
  );
}
