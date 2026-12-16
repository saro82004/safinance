import { startOfMonth, startOfWeek } from 'date-fns';
import { createClient } from '@/lib/supabase/server';
import type { Expense, FinanceTransaction } from '@/types/database';
import { toISODate } from '@/lib/utils';
import { ExpensesClient } from '@/components/expenses/expenses-client';

export default async function ExpensesPage() {
  const supabase = await createClient();
  const today = new Date();
  const todayISO = toISODate(today);
  const weekStartISO = toISODate(startOfWeek(today, { weekStartsOn: 1 }));
  const monthStartISO = toISODate(startOfMonth(today));

  const [{ data: expensesData }, { data: txData }, { data: loansData }] = await Promise.all([
    supabase.from('expenses').select('*').order('expense_date', { ascending: false }),
    supabase
      .from('finance_transactions')
      .select('*')
      .order('transaction_date', { ascending: false })
      .order('created_at', { ascending: false }),
    supabase.from('loans').select('outstanding_amount, amount_collected'),
  ]);

  const expenses = (expensesData ?? []) as Expense[];
  const transactions = (txData ?? []) as FinanceTransaction[];
  const loans = loansData ?? [];

  const sumByType = (type: FinanceTransaction['transaction_type']) =>
    transactions
      .filter((t) => t.transaction_type === type)
      .reduce((s, t) => s + Number(t.amount), 0);

  const totalCapital = sumByType('capital_in') - sumByType('capital_out');
  const loanDisbursements = sumByType('loan_disbursement');
  const principalRecovered = sumByType('principal_collection');
  const interestIncome = sumByType('interest_income');
  const totalExpenses = expenses.reduce((s, e) => s + Number(e.amount), 0);
  const totalCollections = loans.reduce((s, l) => s + Number(l.amount_collected), 0);
  const outstandingLoans = loans.reduce((s, l) => s + Number(l.outstanding_amount), 0);

  const interestTx = transactions.filter((t) => t.transaction_type === 'interest_income');
  const dailyIncome = interestTx
    .filter((t) => t.transaction_date === todayISO)
    .reduce((s, t) => s + Number(t.amount), 0);
  const weeklyIncome = interestTx
    .filter((t) => t.transaction_date >= weekStartISO)
    .reduce((s, t) => s + Number(t.amount), 0);
  const monthlyIncome = interestTx
    .filter((t) => t.transaction_date >= monthStartISO)
    .reduce((s, t) => s + Number(t.amount), 0);

  const inflows = transactions
    .filter((t) => t.direction === 'inflow')
    .reduce((s, t) => s + Number(t.amount), 0);
  const outflows = transactions
    .filter((t) => t.direction === 'outflow')
    .reduce((s, t) => s + Number(t.amount), 0);

  return (
    <ExpensesClient
      expenses={expenses}
      transactions={transactions}
      metrics={{
        totalCapital,
        loanDisbursements,
        principalRecovered,
        interestIncome,
        totalCollections,
        outstandingLoans,
        totalExpenses,
        dailyIncome,
        weeklyIncome,
        monthlyIncome,
        netCashFlow: inflows - outflows,
      }}
    />
  );
}
