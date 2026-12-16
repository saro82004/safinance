import Link from 'next/link';
import {
  Users,
  Briefcase,
  Activity,
  CheckCircle2,
  IndianRupee,
  TrendingUp,
  Wallet,
  CalendarCheck,
  CalendarClock,
  CalendarDays,
  AlertCircle,
  ArrowRight,
} from 'lucide-react';
import {
  startOfWeek,
  endOfWeek,
  startOfMonth,
  endOfMonth,
  subWeeks,
  subMonths,
  format,
  parseISO,
} from 'date-fns';
import { createClient } from '@/lib/supabase/server';
import { formatCurrency, formatDate, toISODate } from '@/lib/utils';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge, statusBadgeVariant } from '@/components/ui/badge';
import {
  DashboardCharts,
  type WeeklyChartPoint,
  type MonthlyChartPoint,
  type DistributionPoint,
  type OutstandingChartPoint,
} from '@/components/dashboard/dashboard-charts';
import { CustomerAvatar } from '@/components/customers/customer-avatar';

export default async function DashboardPage() {
  const supabase = await createClient();
  const today = new Date();
  const todayISO = toISODate(today);
  const sixMonthsAgoISO = toISODate(startOfMonth(subMonths(today, 5)));

  const [
    { count: totalCustomers },
    { data: loansData },
    { data: paymentsData },
    { data: overdueInstallments },
  ] = await Promise.all([
    supabase.from('customers').select('*', { count: 'exact', head: true }),
    supabase
      .from('loans')
      .select(
        'id, loan_code, loan_type, principal_amount, total_repayment_amount, amount_collected, outstanding_amount, status'
      ),
    supabase
      .from('payments')
      .select('id, payment_code, payment_date, payment_amount, payment_mode, status, customers(full_name, photo_path), loans(loan_code, loan_type)')
      .eq('status', 'completed')
      .gte('payment_date', sixMonthsAgoISO)
      .order('payment_date', { ascending: false }),
    supabase
      .from('loan_installments')
      .select('id, due_date, total_due, paid_amount, status, loans(id, loan_code, loan_type), customers(id, full_name, mobile_number, photo_path)')
      .in('status', ['pending', 'partial', 'overdue'])
      .lt('due_date', todayISO)
      .order('due_date', { ascending: true })
      .limit(8),
  ]);

  const loans = loansData ?? [];
  const payments = paymentsData ?? [];
  const overdueList = overdueInstallments ?? [];

  // Accurate aggregate metrics from DB
  const weeklyLoans = loans.filter((l) => l.loan_type === 'weekly');
  const monthlyLoans = loans.filter((l) => l.loan_type === 'monthly');

  const totalLoans = loans.length;
  const activeLoans = loans.filter((l) => l.status === 'active' || l.status === 'overdue').length;
  const completedLoans = loans.filter((l) => l.status === 'completed' || l.status === 'closed').length;
  const totalLoanAmount = loans.reduce((s, l) => s + Number(l.principal_amount), 0);
  const weeklyCollection = weeklyLoans.reduce((s, l) => s + Number(l.amount_collected), 0);
  const monthlyCollection = monthlyLoans.reduce((s, l) => s + Number(l.amount_collected), 0);
  const totalCollected = weeklyCollection + monthlyCollection;
  const totalOutstanding = loans.reduce((s, l) => s + Number(l.outstanding_amount), 0);

  const todaysCollection = payments
    .filter((p) => p.payment_date === todayISO)
    .reduce((s, p) => s + Number(p.payment_amount), 0);

  // Overdue installments total count
  const { count: overdueCount } = await supabase
    .from('loan_installments')
    .select('*', { count: 'exact', head: true })
    .in('status', ['pending', 'partial', 'overdue'])
    .lt('due_date', todayISO);

  const getPaymentLoanType = (p: (typeof payments)[number]) => {
    const loanObj = Array.isArray(p.loans) ? p.loans[0] : p.loans;
    return (loanObj as { loan_type?: string } | null)?.loan_type;
  };

  // Build Weekly Chart Data (Last 8 weeks - Weekly Loans)
  const weeklyData: WeeklyChartPoint[] = [];
  for (let i = 7; i >= 0; i--) {
    const wStart = startOfWeek(subWeeks(today, i), { weekStartsOn: 1 });
    const wEnd = endOfWeek(subWeeks(today, i), { weekStartsOn: 1 });
    const wStartStr = toISODate(wStart);
    const wEndStr = toISODate(wEnd);
    const amount = payments
      .filter(
        (p) =>
          getPaymentLoanType(p) === 'weekly' &&
          p.payment_date >= wStartStr &&
          p.payment_date <= wEndStr
      )
      .reduce((s, p) => s + Number(p.payment_amount), 0);
    weeklyData.push({ week: format(wStart, 'dd MMM'), amount });
  }

  // Build Monthly Chart Data (Last 6 months - Monthly Loans)
  const monthlyData: MonthlyChartPoint[] = [];
  for (let i = 5; i >= 0; i--) {
    const mStart = startOfMonth(subMonths(today, i));
    const mEnd = endOfMonth(subMonths(today, i));
    const mStartStr = toISODate(mStart);
    const mEndStr = toISODate(mEnd);
    const amount = payments
      .filter(
        (p) =>
          getPaymentLoanType(p) === 'monthly' &&
          p.payment_date >= mStartStr &&
          p.payment_date <= mEndStr
      )
      .reduce((s, p) => s + Number(p.payment_amount), 0);
    monthlyData.push({ month: format(mStart, 'MMM yy'), amount });
  }

  const distributionData: DistributionPoint[] = [
    {
      name: 'Weekly Loans',
      value: weeklyLoans.length,
      amount: weeklyLoans.reduce((s, l) => s + Number(l.principal_amount), 0),
      color: '#1d4ed8',
    },
    {
      name: 'Monthly Loans',
      value: monthlyLoans.length,
      amount: monthlyLoans.reduce((s, l) => s + Number(l.principal_amount), 0),
      color: '#6366f1',
    },
  ];

  const outstandingData: OutstandingChartPoint[] = [
    {
      name: 'Weekly Book',
      collected: weeklyLoans.reduce((s, l) => s + Number(l.amount_collected), 0),
      outstanding: weeklyLoans.reduce((s, l) => s + Number(l.outstanding_amount), 0),
    },
    {
      name: 'Monthly Book',
      collected: monthlyLoans.reduce((s, l) => s + Number(l.amount_collected), 0),
      outstanding: monthlyLoans.reduce((s, l) => s + Number(l.outstanding_amount), 0),
    },
  ];

  const kpis = [
    { label: 'Total Customers', value: String(totalCustomers ?? 0), icon: Users, tone: 'blue' },
    { label: 'Total Loans', value: String(totalLoans), icon: Briefcase, tone: 'slate' },
    { label: 'Active Loans', value: String(activeLoans), icon: Activity, tone: 'emerald' },
    { label: 'Completed Loans', value: String(completedLoans), icon: CheckCircle2, tone: 'indigo' },
    { label: 'Total Loan Amount', value: formatCurrency(totalLoanAmount), icon: IndianRupee, tone: 'blue' },
    { label: 'Total Amount Collected', value: formatCurrency(totalCollected), icon: TrendingUp, tone: 'emerald' },
    { label: 'Outstanding Balance', value: formatCurrency(totalOutstanding), icon: Wallet, tone: 'amber' },
    { label: "Today's Collection", value: formatCurrency(todaysCollection), icon: CalendarCheck, tone: 'emerald' },
    { label: 'Weekly Collection', value: formatCurrency(weeklyCollection), icon: CalendarClock, tone: 'blue' },
    { label: 'Monthly Collection', value: formatCurrency(monthlyCollection), icon: CalendarDays, tone: 'indigo' },
    { label: 'Overdue Installments', value: String(overdueCount ?? 0), icon: AlertCircle, tone: 'red' },
  ] as const;

  const toneStyles: Record<string, string> = {
    blue: 'bg-blue-50 text-blue-700',
    emerald: 'bg-emerald-50 text-emerald-700',
    amber: 'bg-amber-50 text-amber-700',
    indigo: 'bg-indigo-50 text-indigo-700',
    red: 'bg-red-50 text-red-700',
    slate: 'bg-slate-100 text-slate-700',
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="sa-eyebrow">AUTOMATIC TRACKING SNAPSHOT</p>
        <h2 className="mt-1 text-2xl font-bold text-[#142744]">Good day, Administrator</h2>
      </div>

      {/* KPI Cards Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <Card key={kpi.label} className="transition-shadow hover:shadow-sm">
              <CardContent className="flex items-center justify-between p-5">
                <div>
                  <p className="text-xs font-medium text-slate-500">{kpi.label}</p>
                  <p className="mt-1.5 text-xl font-bold tracking-tight text-slate-900 tabular-nums">
                    {kpi.value}
                  </p>
                </div>
                <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${toneStyles[kpi.tone]}`}>
                  <Icon className="h-5 w-5" />
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Charts */}
      <DashboardCharts
        weeklyData={weeklyData}
        monthlyData={monthlyData}
        distributionData={distributionData}
        outstandingData={outstandingData}
      />

      {/* Bottom Tables: Overdue Installments + Recent Payments */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Overdue Installments</CardTitle>
              <p className="text-xs text-slate-500">Installments past due date requiring follow-up</p>
            </div>
            <Link
              href="/collections"
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline"
            >
              View all <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-y border-slate-100 bg-slate-50 text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Customer</th>
                    <th className="px-4 py-2.5 font-medium">Loan</th>
                    <th className="px-4 py-2.5 font-medium">Due Date</th>
                    <th className="px-4 py-2.5 text-right font-medium">Balance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {overdueList.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-4 py-8 text-center text-slate-400">
                        No overdue installments right now.
                      </td>
                    </tr>
                  ) : (
                    overdueList.map((inst) => {
                      const cust = Array.isArray(inst.customers) ? inst.customers[0] : inst.customers;
                      const loan = Array.isArray(inst.loans) ? inst.loans[0] : inst.loans;
                      const bal = Number(inst.total_due) - Number(inst.paid_amount);
                      return (
                        <tr key={inst.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3 font-medium text-slate-900">
                            <div className="flex items-center gap-2">
                              <CustomerAvatar
                                photoPath={(cust as { photo_path?: string | null } | null)?.photo_path}
                                name={cust?.full_name ?? '—'}
                                size="sm"
                              />
                              <div>
                                {cust?.full_name ?? '—'}
                                <span className="block text-[11px] font-normal text-slate-400">
                                  {cust?.mobile_number}
                                </span>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <span className="font-mono text-xs text-slate-700">{loan?.loan_code}</span>
                          </td>
                          <td className="px-4 py-3 text-red-600 font-medium">
                            {formatDate(parseISO(inst.due_date))}
                          </td>
                          <td className="px-4 py-3 text-right font-semibold tabular-nums text-slate-900">
                            {formatCurrency(bal)}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Recent Payments</CardTitle>
              <p className="text-xs text-slate-500">Latest completed collections across all loans</p>
            </div>
            <Link
              href="/payments"
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline"
            >
              View all <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-y border-slate-100 bg-slate-50 text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Payment</th>
                    <th className="px-4 py-2.5 font-medium">Customer</th>
                    <th className="px-4 py-2.5 font-medium">Mode</th>
                    <th className="px-4 py-2.5 text-right font-medium">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {payments.slice(0, 8).length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-4 py-8 text-center text-slate-400">
                        No payments recorded yet.
                      </td>
                    </tr>
                  ) : (
                    payments.slice(0, 8).map((p) => {
                      const cust = Array.isArray(p.customers) ? p.customers[0] : p.customers;
                      const loan = Array.isArray(p.loans) ? p.loans[0] : p.loans;
                      return (
                        <tr key={p.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3">
                            <span className="font-mono font-medium text-slate-800">{p.payment_code}</span>
                            <span className="block text-[11px] text-slate-400">
                              {formatDate(p.payment_date)} · {loan?.loan_code}
                            </span>
                          </td>
                          <td className="px-4 py-3 font-medium text-slate-800">
                            <div className="flex items-center gap-2">
                              <CustomerAvatar
                                photoPath={(cust as { photo_path?: string | null } | null)?.photo_path}
                                name={cust?.full_name ?? '—'}
                                size="sm"
                              />
                              <span>{cust?.full_name ?? '—'}</span>
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <Badge variant={statusBadgeVariant('active')}>{p.payment_mode}</Badge>
                          </td>
                          <td className="px-4 py-3 text-right font-semibold tabular-nums text-emerald-700">
                            {formatCurrency(p.payment_amount)}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
