'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Plus, Search, Eye, CreditCard, CheckCircle2, CalendarClock, CalendarDays, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';
import type { Customer, Loan, LoanInstallment, LoanType } from '@/types/database';
import { formatCurrency, formatDate } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/input';
import { Badge, statusBadgeVariant } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/states';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { CreateLoanModal } from './create-loan-modal';
import { LoanDetailModal } from './loan-detail-modal';
import { RecordPaymentModal } from '@/components/payments/record-payment-modal';
import { CustomerAvatar } from '@/components/customers/customer-avatar';

export function LoansClient({
  loanType,
  initialLoans,
  customers,
}: {
  loanType: LoanType;
  initialLoans: Loan[];
  customers: Customer[];
}) {
  const router = useRouter();
  const [search, setSearch] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState('all');
  const [createOpen, setCreateOpen] = React.useState(false);
  const [detailLoan, setDetailLoan] = React.useState<Loan | null>(null);
  const [paymentTarget, setPaymentTarget] = React.useState<{
    loan: Loan;
    installment?: LoanInstallment | null;
  } | null>(null);
  const [closeTarget, setCloseTarget] = React.useState<Loan | null>(null);
  const [closing, setClosing] = React.useState(false);
  const [deleteTarget, setDeleteTarget] = React.useState<Loan | null>(null);
  const [deleting, setDeleting] = React.useState(false);

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return initialLoans.filter((l) => {
      if (statusFilter !== 'all' && l.status !== statusFilter) return false;
      if (!q) return true;
      return (
        l.loan_code.toLowerCase().includes(q) ||
        (l.customers?.full_name ?? '').toLowerCase().includes(q) ||
        (l.customers?.customer_code ?? '').toLowerCase().includes(q) ||
        (l.customers?.mobile_number ?? '').toLowerCase().includes(q)
      );
    });
  }, [initialLoans, search, statusFilter]);

  const handleCloseLoan = async () => {
    if (!closeTarget) return;
    setClosing(true);
    const supabase = createClient();
    const { error } = await supabase
      .from('loans')
      .update({ status: 'closed', closed_at: new Date().toISOString() })
      .eq('id', closeTarget.id);
    setClosing(false);

    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(`Loan ${closeTarget.loan_code} marked as closed`);
    setCloseTarget(null);
    router.refresh();
  };

  const handleDeleteLoan = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    const supabase = createClient();
    const { error } = await supabase.rpc('delete_completed_loan', {
      p_loan_id: deleteTarget.id,
    });
    setDeleting(false);

    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(`Loan ${deleteTarget.loan_code} deleted`);
    setDeleteTarget(null);
    router.refresh();
  };

  const label = loanType === 'weekly' ? 'Weekly' : 'Monthly';

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-bold text-slate-900">{label} Loans</h2>
          <p className="text-xs text-slate-500">
            Manage {loanType} loan disbursements, installment schedules, and collections
          </p>
        </div>
        <Button onClick={() => setCreateOpen(true)}>
          <Plus className="h-4 w-4" /> Create {label} Loan
        </Button>
      </div>

      <Card className="p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <Input
              placeholder="Search by loan ID, customer name, customer ID, or mobile..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
          <div className="w-full sm:w-44">
            <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="all">All Statuses</option>
              <option value="active">Active</option>
              <option value="completed">Completed</option>
              <option value="closed">Closed</option>
              <option value="overdue">Overdue</option>
            </Select>
          </div>
        </div>
      </Card>

      {filtered.length === 0 ? (
        <EmptyState
          icon={loanType === 'weekly' ? CalendarClock : CalendarDays}
          title={`No ${loanType} loans found`}
          description={`Create a new ${loanType} loan to automatically generate its installment schedule.`}
          action={
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" /> Create {label} Loan
            </Button>
          }
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Loan ID</th>
                  <th className="px-4 py-3 font-semibold">Customer</th>
                  <th className="px-4 py-3 font-semibold">Principal</th>
                  <th className="px-4 py-3 font-semibold">Doc Charge</th>
                  <th className="px-4 py-3 font-semibold">{label} EMI</th>
                  <th className="px-4 py-3 font-semibold">Duration</th>
                  <th className="px-4 py-3 font-semibold">Collected</th>
                  <th className="px-4 py-3 font-semibold">Outstanding</th>
                  <th className="px-4 py-3 font-semibold">Start Date</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((loan) => (
                  <tr key={loan.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono font-semibold text-blue-700">
                      {loan.loan_code}
                    </td>
                    <td className="px-4 py-3">
                      {loan.customers ? (
                        <div className="flex items-center gap-2">
                          <CustomerAvatar
                            photoPath={loan.customers.photo_path}
                            name={loan.customers.full_name}
                            size="sm"
                          />
                          <div>
                            <Link
                              href={`/customers/${loan.customer_id}`}
                              className="font-semibold text-slate-900 hover:text-blue-700 hover:underline"
                            >
                              {loan.customers.full_name}
                            </Link>
                            <span className="block text-[11px] text-slate-400">
                              {loan.customers.customer_code} · {loan.customers.mobile_number}
                            </span>
                          </div>
                        </div>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="px-4 py-3 tabular-nums font-medium text-slate-900">
                      {formatCurrency(loan.principal_amount)}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-amber-700">
                      {formatCurrency(loan.document_charge ?? 0)}
                    </td>
                    <td className="px-4 py-3 tabular-nums font-medium">
                      {formatCurrency(loan.installment_amount)}
                    </td>
                    <td className="px-4 py-3">
                      {loan.duration} {loanType === 'weekly' ? 'wks' : 'mos'}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-emerald-700">
                      {formatCurrency(loan.amount_collected)}
                    </td>
                    <td className="px-4 py-3 tabular-nums font-semibold text-amber-700">
                      {formatCurrency(loan.outstanding_amount)}
                    </td>
                    <td className="px-4 py-3 text-slate-600">{formatDate(loan.start_date)}</td>
                    <td className="px-4 py-3">
                      <Badge variant={statusBadgeVariant(loan.status)} className="capitalize">
                        {loan.status}
                      </Badge>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          title="View Schedule"
                          onClick={() => setDetailLoan(loan)}
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </Button>
                        {loan.outstanding_amount > 0 && loan.status !== 'closed' && (
                          <Button
                            variant="ghost"
                            size="sm"
                            title="Record Payment"
                            onClick={() => setPaymentTarget({ loan })}
                          >
                            <CreditCard className="h-3.5 w-3.5 text-emerald-600" />
                          </Button>
                        )}
                        {loan.outstanding_amount === 0 && loan.status === 'completed' && (
                          <Button
                            variant="ghost"
                            size="sm"
                            title="Close Completed Loan"
                            onClick={() => setCloseTarget(loan)}
                          >
                            <CheckCircle2 className="h-3.5 w-3.5 text-blue-600" />
                          </Button>
                        )}
                        {(loan.status === 'completed' || loan.status === 'closed') && (
                          <Button
                            variant="ghost"
                            size="sm"
                            title="Delete Completed Loan"
                            onClick={() => setDeleteTarget(loan)}
                          >
                            <Trash2 className="h-3.5 w-3.5 text-red-600" />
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

      <CreateLoanModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        loanType={loanType}
        customers={customers}
        onSuccess={() => router.refresh()}
      />

      <LoanDetailModal
        open={Boolean(detailLoan)}
        onClose={() => setDetailLoan(null)}
        loan={detailLoan}
        onRecordPayment={(loan, inst) => {
          setDetailLoan(null);
          setPaymentTarget({ loan, installment: inst });
        }}
      />

      <RecordPaymentModal
        open={Boolean(paymentTarget)}
        onClose={() => setPaymentTarget(null)}
        loan={paymentTarget?.loan ?? null}
        installment={paymentTarget?.installment ?? null}
        onSuccess={() => router.refresh()}
      />

      <ConfirmDialog
        open={Boolean(closeTarget)}
        onClose={() => setCloseTarget(null)}
        onConfirm={handleCloseLoan}
        loading={closing}
        destructive={false}
        title={`Close Loan ${closeTarget?.loan_code}?`}
        description="All installments are paid and outstanding balance is ₹0.00. Closing this loan marks it as finalized in loan history."
        confirmLabel="Close Loan"
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDeleteLoan}
        loading={deleting}
        destructive={true}
        title={`Delete Loan ${deleteTarget?.loan_code}?`}
        description="This permanently removes this completed loan and its installment/payment rows while preserving the finance ledger."
        confirmLabel="Delete Loan"
      />
    </div>
  );
}
