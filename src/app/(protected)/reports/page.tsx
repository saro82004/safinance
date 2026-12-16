import { createClient } from '@/lib/supabase/server';
import type { Customer, Expense, Loan, LoanInstallment, Payment } from '@/types/database';
import { ReportsClient } from '@/components/reports/reports-client';

export default async function ReportsPage() {
  const supabase = await createClient();

  const [
    { data: customers },
    { data: loans },
    { data: payments },
    { data: installments },
    { data: expenses },
  ] = await Promise.all([
    supabase.from('customers').select('*').order('full_name', { ascending: true }),
    supabase
      .from('loans')
      .select('*, customers(id, customer_code, full_name, mobile_number)')
      .order('created_at', { ascending: false }),
    supabase
      .from('payments')
      .select(
        '*, customers(id, customer_code, full_name, mobile_number), loans(id, loan_code, loan_type)'
      )
      .order('payment_date', { ascending: false }),
    supabase
      .from('loan_installments')
      .select('*, loans(loan_code, loan_type), customers(full_name, mobile_number)')
      .order('due_date', { ascending: true }),
    supabase.from('expenses').select('*').order('expense_date', { ascending: false }),
  ]);

  return (
    <ReportsClient
      customers={(customers ?? []) as Customer[]}
      loans={(loans ?? []) as Loan[]}
      payments={(payments ?? []) as Payment[]}
      installments={
        (installments ?? []) as (LoanInstallment & {
          loans?: { loan_code: string; loan_type: string };
          customers?: { full_name: string; mobile_number: string };
        })[]
      }
      expenses={(expenses ?? []) as Expense[]}
    />
  );
}
