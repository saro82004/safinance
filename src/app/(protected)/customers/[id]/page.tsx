import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { createClient } from '@/lib/supabase/server';
import type { Customer, Loan, LoanInstallment, OverdueFine, Payment } from '@/types/database';
import { formatCurrency } from '@/lib/utils';
import { Badge, statusBadgeVariant } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { CustomerDetailTabs } from '@/components/customers/customer-detail-tabs';
import { CustomerAvatar } from '@/components/customers/customer-avatar';

export default async function CustomerDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();
  await supabase.rpc('sync_overdue_fines', { p_customer_id: id, p_loan_id: null });

  const [
    { data: customer },
    { data: loans },
    { data: payments },
    { data: installments },
    { data: fineHistory },
  ] = await Promise.all([
    supabase.from('customers').select('*').eq('id', id).single(),
    supabase.from('loans').select('*').eq('customer_id', id).order('created_at', { ascending: false }),
    supabase.from('payments').select('*').eq('customer_id', id).order('payment_date', { ascending: false }),
    supabase.from('loan_installments').select('*').eq('customer_id', id).order('due_date', { ascending: true }),
    supabase
      .from('overdue_fines')
      .select('*, loans(id, loan_code, loan_type), loan_installments(installment_number, due_date)')
      .eq('customer_id', id)
      .order('created_at', { ascending: false }),
  ]);

  if (!customer) {
    notFound();
  }

  const loanList = (loans ?? []) as Loan[];
  const totalBorrowed = loanList.reduce((s, l) => s + Number(l.principal_amount), 0);
  const totalPaid = loanList.reduce((s, l) => s + Number(l.amount_collected), 0);
  const totalOutstanding = loanList.reduce((s, l) => s + Number(l.outstanding_amount), 0);
  const activeCount = loanList.filter((l) => l.status === 'active' || l.status === 'overdue').length;
  const completedCount = loanList.filter((l) => l.status === 'completed' || l.status === 'closed').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            href="/customers"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <CustomerAvatar photoPath={customer.photo_path} name={customer.full_name} size="lg" />
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-bold text-slate-900">{customer.full_name}</h2>
              <Badge variant={statusBadgeVariant(customer.status)} className="capitalize">
                {customer.status}
              </Badge>
            </div>
            <p className="text-xs text-slate-500">
              {customer.customer_code} · {customer.mobile_number}
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
        <Card>
          <CardContent className="p-4">
            <p className="text-[11px] font-medium text-slate-500">Total Loans</p>
            <p className="mt-1 text-lg font-bold text-slate-900">{loanList.length}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-[11px] font-medium text-slate-500">Active Loans</p>
            <p className="mt-1 text-lg font-bold text-emerald-700">{activeCount}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-[11px] font-medium text-slate-500">Completed Loans</p>
            <p className="mt-1 text-lg font-bold text-indigo-700">{completedCount}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-[11px] font-medium text-slate-500">Total Borrowed</p>
            <p className="mt-1 text-lg font-bold tabular-nums text-slate-900">
              {formatCurrency(totalBorrowed)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-[11px] font-medium text-slate-500">Total Paid</p>
            <p className="mt-1 text-lg font-bold tabular-nums text-emerald-700">
              {formatCurrency(totalPaid)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-[11px] font-medium text-slate-500">Outstanding</p>
            <p className="mt-1 text-lg font-bold tabular-nums text-amber-700">
              {formatCurrency(totalOutstanding)}
            </p>
          </CardContent>
        </Card>
      </div>

      <CustomerDetailTabs
        customer={customer as Customer}
        loans={loanList}
        payments={(payments ?? []) as Payment[]}
        installments={(installments ?? []) as LoanInstallment[]}
        fineHistory={(fineHistory ?? []) as OverdueFine[]}
      />
    </div>
  );
}
