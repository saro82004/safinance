'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { CreditCard, FileSpreadsheet, Pencil, Search, Wallet } from 'lucide-react';
import { differenceInCalendarDays, parseISO } from 'date-fns';
import { toast } from 'sonner';
import type { Loan, LoanInstallment } from '@/types/database';
import { formatCurrency, formatDate, toISODate } from '@/lib/utils';
import {
  exportCollectionsToExcel,
  filterCollectionInstallments,
  type CollectionBucketFilter,
} from '@/lib/collections-excel';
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
  const [bucket, setBucket] = React.useState<CollectionBucketFilter>('open');
  const [loanTypeFilter, setLoanTypeFilter] = React.useState('all');
  const [exporting, setExporting] = React.useState(false);
  const [paymentTarget, setPaymentTarget] = React.useState<{
    loan: Loan;
    installment: LoanInstallment;
  } | null>(null);
  const [editFineTarget, setEditFineTarget] = React.useState<CollectionInstallment | null>(null);

  const today = new Date();
  const todayISO = toISODate(today);

  const filtered = React.useMemo(
    () =>
      filterCollectionInstallments(initialInstallments, {
        bucket,
        loanTypeFilter,
        search,
        todayISO,
      }),
    [initialInstallments, bucket, loanTypeFilter, search, todayISO]
  );

  const bucketLabels: Record<CollectionBucketFilter, string> = {
    open: 'All Open (Pending + Overdue)',
    upcoming: 'Upcoming (Next 3 Days)',
    overdue: 'Overdue',
    pending: 'Pending',
    paid: 'Paid',
    all: 'All',
  };

  const handleDownloadExcel = async () => {
    if (filtered.length === 0) {
      toast.error('No matching collection records to export');
      return;
    }
    setExporting(true);
    try {
      await exportCollectionsToExcel({
        rows: filtered,
        todayISO,
        bucketLabel: bucketLabels[bucket],
        loanTypeLabel:
          loanTypeFilter === 'all'
            ? 'All Loan Types'
            : loanTypeFilter === 'weekly'
              ? 'Weekly Loans'
              : 'Monthly Loans',
      });
      toast.success(`Exported ${filtered.length} record(s) to Excel`);
    } catch {
      toast.error('Failed to generate Excel file');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-bold text-slate-900">Collections &amp; Overdue Queue</h2>
        <p className="text-xs text-slate-500">
          Track Paid, Pending, and Overdue installments with automatic &amp; manual fine management
        </p>
      </div>

      <Card className="p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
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
            onChange={(e) => setBucket(e.target.value as CollectionBucketFilter)}
          >
            <option value="open">All Open (Pending + Overdue)</option>
            <option value="upcoming">Upcoming (Next 3 Days)</option>
            <option value="overdue">Overdue</option>
            <option value="pending">Pending</option>
            <option value="paid">Paid</option>
            <option value="all">All</option>
          </Select>
          <Select value={loanTypeFilter} onChange={(e) => setLoanTypeFilter(e.target.value)}>
            <option value="all">All Loan Types</option>
            <option value="weekly">Weekly</option>
            <option value="monthly">Monthly</option>
          </Select>
          <Button
            type="button"
            variant="outline"
            onClick={handleDownloadExcel}
            disabled={exporting}
            className="w-full"
          >
            <FileSpreadsheet className="h-4 w-4 text-emerald-700" />
            {exporting ? 'Generating...' : 'Download Excel'}
          </Button>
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
