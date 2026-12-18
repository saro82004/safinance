'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Pencil, User, CalendarClock, CalendarDays, CreditCard, AlertCircle, History } from 'lucide-react';
import { differenceInCalendarDays, parseISO } from 'date-fns';
import type { Customer, Loan, LoanInstallment, OverdueFine, Payment } from '@/types/database';
import { formatCurrency, formatDate } from '@/lib/utils';
import { Badge, statusBadgeVariant } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { SecureDocumentPreview } from './secure-document-image';
import { CustomerFormModal } from './customer-form-modal';
import { EditFineModal } from '@/components/loans/edit-fine-modal';

type TabKey = 'profile' | 'weekly' | 'monthly' | 'payments' | 'installments' | 'fines';

export function CustomerDetailTabs({
  customer,
  loans,
  payments,
  installments,
  fineHistory = [],
}: {
  customer: Customer;
  loans: Loan[];
  payments: Payment[];
  installments: LoanInstallment[];
  fineHistory?: OverdueFine[];
}) {
  const router = useRouter();
  const [activeTab, setActiveTab] = React.useState<TabKey>('profile');
  const [editOpen, setEditOpen] = React.useState(false);
  const [editFineInst, setEditFineInst] = React.useState<LoanInstallment | null>(null);

  const weeklyLoans = loans.filter((l) => l.loan_type === 'weekly');
  const monthlyLoans = loans.filter((l) => l.loan_type === 'monthly');
  const today = new Date();
  const todayISO = today.toISOString().slice(0, 10);
  const openInstallments = installments.filter((i) => i.status !== 'paid');
  const loanMap = new Map(loans.map((l) => [l.id, l]));

  const tabs: { key: TabKey; label: string; count?: number; icon: React.ComponentType<{ className?: string }> }[] = [
    { key: 'profile', label: 'Profile & Documents', icon: User },
    { key: 'weekly', label: 'Weekly Loans', count: weeklyLoans.length, icon: CalendarClock },
    { key: 'monthly', label: 'Monthly Loans', count: monthlyLoans.length, icon: CalendarDays },
    { key: 'payments', label: 'Payment History', count: payments.length, icon: CreditCard },
    { key: 'installments', label: 'Upcoming & Overdue', count: openInstallments.length, icon: AlertCircle },
    { key: 'fines', label: 'Fine History', count: fineHistory.length, icon: History },
  ];

  const renderLoanTable = (list: Loan[]) => (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-xs">
        <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
          <tr>
            <th className="px-4 py-3 font-semibold">Loan ID</th>
            <th className="px-4 py-3 font-semibold">Principal</th>
            <th className="px-4 py-3 font-semibold">Total Repayment</th>
            <th className="px-4 py-3 font-semibold">Collected</th>
            <th className="px-4 py-3 font-semibold">Outstanding</th>
            <th className="px-4 py-3 font-semibold">Start Date</th>
            <th className="px-4 py-3 font-semibold">Status</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {list.length === 0 ? (
            <tr>
              <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                No loans found in this category.
              </td>
            </tr>
          ) : (
            list.map((loan) => (
              <tr key={loan.id} className="hover:bg-slate-50/70">
                <td className="px-4 py-3 font-mono font-semibold text-blue-700">
                  <Link
                    href={loan.loan_type === 'weekly' ? `/weekly-loans?loan=${loan.id}` : `/monthly-loans?loan=${loan.id}`}
                    className="hover:underline"
                  >
                    {loan.loan_code}
                  </Link>
                </td>
                <td className="px-4 py-3 tabular-nums">{formatCurrency(loan.principal_amount)}</td>
                <td className="px-4 py-3 tabular-nums">{formatCurrency(loan.total_repayment_amount)}</td>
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
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition cursor-pointer ${
                  active
                    ? 'bg-blue-700 text-white shadow-xs'
                    : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{tab.label}</span>
                {tab.count !== undefined && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] ${
                      active ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <Button variant="outline" size="sm" onClick={() => setEditOpen(true)}>
          <Pencil className="h-3.5 w-3.5" /> Edit Customer
        </Button>
      </div>

      {activeTab === 'profile' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle>Personal &amp; Contact Information</CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="grid grid-cols-1 gap-4 text-xs sm:grid-cols-2">
                <div>
                  <dt className="text-slate-400">Customer ID</dt>
                  <dd className="mt-0.5 font-mono font-semibold text-slate-900">{customer.customer_code}</dd>
                </div>
                <div>
                  <dt className="text-slate-400">Full Name</dt>
                  <dd className="mt-0.5 font-semibold text-slate-900">{customer.full_name}</dd>
                </div>
                <div>
                  <dt className="text-slate-400">Father / Husband Name</dt>
                  <dd className="mt-0.5 text-slate-800">{customer.father_or_husband_name || '—'}</dd>
                </div>
                <div>
                  <dt className="text-slate-400">Date of Birth / Gender</dt>
                  <dd className="mt-0.5 text-slate-800">
                    {formatDate(customer.date_of_birth)} · {customer.gender || '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-400">Mobile Number</dt>
                  <dd className="mt-0.5 font-mono text-slate-900">{customer.mobile_number}</dd>
                </div>
                <div>
                  <dt className="text-slate-400">Alternative Mobile</dt>
                  <dd className="mt-0.5 font-mono text-slate-800">
                    {customer.alternative_mobile_number || '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-400">Email</dt>
                  <dd className="mt-0.5 text-slate-800">{customer.email || '—'}</dd>
                </div>
                <div>
                  <dt className="text-slate-400">Registration Date</dt>
                  <dd className="mt-0.5 text-slate-800">{formatDate(customer.registration_date)}</dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-slate-400">Address</dt>
                  <dd className="mt-0.5 text-slate-800">
                    {customer.address}
                    {[customer.city, customer.district, customer.state, customer.pin_code]
                      .filter(Boolean)
                      .join(', ') && (
                      <span className="block text-slate-500">
                        {[customer.city, customer.district, customer.state, customer.pin_code]
                          .filter(Boolean)
                          .join(', ')}
                      </span>
                    )}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-400">Aadhaar (Last 4 Digits)</dt>
                  <dd className="mt-0.5 font-mono text-slate-800">
                    {customer.aadhaar_last4 ? `XXXX-XXXX-${customer.aadhaar_last4}` : '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-400">PAN Number</dt>
                  <dd className="mt-0.5 font-mono text-slate-800">{customer.pan_number || '—'}</dd>
                </div>
                {customer.notes && (
                  <div className="sm:col-span-2">
                    <dt className="text-slate-400">Notes</dt>
                    <dd className="mt-0.5 text-slate-800">{customer.notes}</dd>
                  </div>
                )}
              </dl>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Private KYC Documents</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <p className="mb-1.5 text-xs font-medium text-slate-600">Customer Photo</p>
                <SecureDocumentPreview path={customer.photo_path} label="Photo" className="h-36 w-full" />
              </div>
              <div>
                <p className="mb-1.5 text-xs font-medium text-slate-600">ID Proof</p>
                <SecureDocumentPreview path={customer.id_proof_path} label="ID Proof" className="h-32 w-full" />
              </div>
              <div>
                <p className="mb-1.5 text-xs font-medium text-slate-600">Customer Sign</p>
                <SecureDocumentPreview
                  path={customer.address_proof_path}
                  label="Customer Sign"
                  className="h-32 w-full"
                />
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {activeTab === 'weekly' && <Card className="overflow-hidden">{renderLoanTable(weeklyLoans)}</Card>}
      {activeTab === 'monthly' && <Card className="overflow-hidden">{renderLoanTable(monthlyLoans)}</Card>}

      {activeTab === 'payments' && (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Receipt #</th>
                  <th className="px-4 py-3 font-semibold">Date</th>
                  <th className="px-4 py-3 font-semibold">Mode</th>
                  <th className="px-4 py-3 font-semibold">Collected By</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 text-right font-semibold">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {payments.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                      No payments recorded for this customer.
                    </td>
                  </tr>
                ) : (
                  payments.map((p) => (
                    <tr key={p.id}>
                      <td className="px-4 py-3 font-mono font-medium text-slate-900">{p.receipt_number}</td>
                      <td className="px-4 py-3 text-slate-600">{formatDate(p.payment_date)}</td>
                      <td className="px-4 py-3">{p.payment_mode}</td>
                      <td className="px-4 py-3 text-slate-600">{p.collected_by}</td>
                      <td className="px-4 py-3">
                        <Badge variant={statusBadgeVariant(p.status)} className="capitalize">
                          {p.status}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums text-emerald-700">
                        {formatCurrency(p.payment_amount)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {activeTab === 'installments' && (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Loan / Inst #</th>
                  <th className="px-4 py-3 font-semibold">Due Date</th>
                  <th className="px-4 py-3 font-semibold">Overdue Days</th>
                  <th className="px-4 py-3 text-right font-semibold">Original Due</th>
                  <th className="px-4 py-3 text-right font-semibold">Fine</th>
                  <th className="px-4 py-3 text-right font-semibold">Paid</th>
                  <th className="px-4 py-3 text-right font-semibold">Remaining</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 text-right font-semibold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {openInstallments.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="px-4 py-8 text-center text-slate-400">
                      No upcoming or overdue installments.
                    </td>
                  </tr>
                ) : (
                  openInstallments.map((inst) => {
                    const isOverdue = inst.due_date < todayISO;
                    const overdueDays = isOverdue
                      ? Math.max(0, differenceInCalendarDays(today, parseISO(inst.due_date)))
                      : 0;
                    const fineAmt = Number(inst.fine_amount ?? 0);
                    const remaining = Number(inst.total_due) + fineAmt - Number(inst.paid_amount);
                    const loanObj = loanMap.get(inst.loan_id);
                    return (
                      <tr key={inst.id} className={isOverdue ? 'bg-red-50/40' : ''}>
                        <td className="px-4 py-3 font-mono font-medium">
                          {loanObj?.loan_code ?? '—'} #{inst.installment_number}
                        </td>
                        <td className={`px-4 py-3 font-medium ${isOverdue ? 'text-red-600' : 'text-slate-700'}`}>
                          {formatDate(inst.due_date)}
                        </td>
                        <td className={`px-4 py-3 font-bold ${overdueDays > 0 ? 'text-red-600' : 'text-slate-400'}`}>
                          {overdueDays > 0 ? `${overdueDays}d` : '0'}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums">{formatCurrency(inst.total_due)}</td>
                        <td className="px-4 py-3 text-right tabular-nums">
                          <span className={fineAmt > 0 ? 'font-semibold text-red-600' : 'text-slate-400'}>
                            {formatCurrency(fineAmt)}
                          </span>
                          {inst.fine_source !== 'none' && (
                            <span className="ml-1 text-[10px] uppercase text-slate-400">
                              ({inst.fine_source})
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-emerald-700">
                          {formatCurrency(inst.paid_amount)}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums font-semibold">
                          {formatCurrency(remaining)}
                        </td>
                        <td className="px-4 py-3">
                          <Badge variant={isOverdue ? 'danger' : statusBadgeVariant(inst.status)} className="capitalize">
                            {isOverdue ? 'Overdue' : inst.status}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setEditFineInst(inst)}
                          >
                            <Pencil className="h-3 w-3" /> Edit Fine
                          </Button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {activeTab === 'fines' && (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Date</th>
                  <th className="px-4 py-3 font-semibold">Loan / Inst #</th>
                  <th className="px-4 py-3 font-semibold">Type</th>
                  <th className="px-4 py-3 text-right font-semibold">Previous</th>
                  <th className="px-4 py-3 text-right font-semibold">Updated</th>
                  <th className="px-4 py-3 text-right font-semibold">Diff</th>
                  <th className="px-4 py-3 font-semibold">Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {fineHistory.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                      No fine history recorded for this customer.
                    </td>
                  </tr>
                ) : (
                  fineHistory.map((fh) => (
                    <tr key={fh.id}>
                      <td className="px-4 py-3 text-slate-600">{formatDate(fh.created_at)}</td>
                      <td className="px-4 py-3 font-mono font-medium">
                        {fh.loans?.loan_code ?? '—'} #{fh.loan_installments?.installment_number ?? '—'}
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={fh.fine_source === 'manual' ? 'purple' : 'warning'}>
                          {fh.fine_source === 'manual' ? 'Manually Modified' : 'Auto-generated'}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        {formatCurrency(fh.previous_fine_amount)}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums text-red-600">
                        {formatCurrency(fh.updated_fine_amount)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        {fh.difference_amount >= 0 ? '+' : ''}
                        {formatCurrency(fh.difference_amount)}
                      </td>
                      <td className="px-4 py-3 text-slate-600">{fh.reason || '—'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <CustomerFormModal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        customer={customer}
        onSuccess={() => router.refresh()}
      />

      <EditFineModal
        open={Boolean(editFineInst)}
        onClose={() => setEditFineInst(null)}
        installment={editFineInst}
        loanCode={editFineInst ? loanMap.get(editFineInst.loan_id)?.loan_code : undefined}
        onSuccess={() => router.refresh()}
      />
    </div>
  );
}
