'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { CreditCard, Search, Wallet } from 'lucide-react';
import type { Loan, LoanInstallment } from '@/types/database';
import { formatCurrency, formatDate, toISODate } from '@/lib/utils';
import { Badge, statusBadgeVariant } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { EmptyState } from '@/components/ui/states';
import { RecordPaymentModal } from '@/components/payments/record-payment-modal';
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
  const [bucket, setBucket] = React.useState<'all' | 'overdue' | 'today' | 'upcoming'>('all');
  const [loanTypeFilter, setLoanTypeFilter] = React.useState('all');
  const [paymentTarget, setPaymentTarget] = React.useState<{
    loan: Loan;
    installment: LoanInstallment;
  } | null>(null);

  const todayISO = toISODate(new Date());

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return initialInstallments.filter((inst) => {
      if (bucket === 'overdue' && inst.due_date >= todayISO) return false;
      if (bucket === 'today' && inst.due_date !== todayISO) return false;
      if (bucket === 'upcoming' && inst.due_date <= todayISO) return false;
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
        <h2 className="text-lg font-bold text-slate-900">Collections Queue</h2>
        <p className="text-xs text-slate-500">
          Track overdue, due today, and upcoming weekly/monthly installments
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
            onChange={(e) => setBucket(e.target.value as 'all' | 'overdue' | 'today' | 'upcoming')}
          >
            <option value="all">All Open Installments</option>
            <option value="overdue">Overdue Only</option>
            <option value="today">Due Today</option>
            <option value="upcoming">Upcoming</option>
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
          title="No pending installments"
          description="There are no open installments matching your current filter."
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
                  <th className="px-4 py-3 text-right font-semibold">Total Due</th>
                  <th className="px-4 py-3 text-right font-semibold">Paid</th>
                  <th className="px-4 py-3 text-right font-semibold">Balance</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 text-right font-semibold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((inst) => {
                  const isOverdue = inst.due_date < todayISO;
                  const balance = Number(inst.total_due) - Number(inst.paid_amount);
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
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        {formatCurrency(inst.total_due)}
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
                        <Button
                          size="sm"
                          variant="success"
                          onClick={() => setPaymentTarget({ loan: inst.loans, installment: inst })}
                        >
                          <CreditCard className="h-3.5 w-3.5" /> Collect
                        </Button>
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
    </div>
  );
}
