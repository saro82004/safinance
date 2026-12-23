import { createClient } from '@/lib/supabase/server';
import type { Customer, Loan } from '@/types/database';
import { LoansClient } from '@/components/loans/loans-client';

export default async function MonthlyLoansPage() {
  const supabase = await createClient();
  const [{ data: loans }, { data: customers }] = await Promise.all([
    supabase
      .from('loans')
      .select('*, customers(id, customer_code, full_name, mobile_number, photo_path)')
      .eq('loan_type', 'monthly')
      .order('created_at', { ascending: false }),
    supabase
      .from('customers')
      .select('id, customer_code, full_name, mobile_number, status')
      .order('full_name', { ascending: true }),
  ]);

  return (
    <LoansClient
      loanType="monthly"
      initialLoans={(loans ?? []) as Loan[]}
      customers={(customers ?? []) as Customer[]}
    />
  );
}
