import { createClient } from '@/lib/supabase/server';
import type { Loan, Payment } from '@/types/database';
import { PaymentsClient } from '@/components/payments/payments-client';

export default async function PaymentsPage() {
  const supabase = await createClient();
  const [{ data: payments }, { data: activeLoans }] = await Promise.all([
    supabase
      .from('payments')
      .select(
        '*, customers(id, customer_code, full_name, mobile_number, photo_path), loans(id, loan_code, loan_type, principal_amount, installment_amount, duration, outstanding_amount, loan_installments(id, status)), loan_installments(installment_number)'
      )
      .order('payment_date', { ascending: false })
      .order('created_at', { ascending: false }),
    supabase
      .from('loans')
      .select('*, customers(id, customer_code, full_name, mobile_number)')
      .gt('outstanding_amount', 0)
      .in('status', ['active', 'overdue'])
      .order('loan_code', { ascending: true }),
  ]);

  return (
    <PaymentsClient
      initialPayments={(payments ?? []) as Payment[]}
      activeLoans={(activeLoans ?? []) as Loan[]}
    />
  );
}
