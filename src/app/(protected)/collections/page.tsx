import { createClient } from '@/lib/supabase/server';
import { syncOverdueFinesIfStale } from '@/lib/overdue-sync';
import {
  CollectionsClient,
  type CollectionInstallment,
} from '@/components/collections/collections-client';

export default async function CollectionsPage() {
  const supabase = await createClient();
  await syncOverdueFinesIfStale(supabase);

  const { data } = await supabase
    .from('loan_installments')
    .select(
      '*, loans(id, loan_code, loan_type, principal_amount, installment_amount, outstanding_amount, status, duration), customers(id, customer_code, full_name, mobile_number, photo_path)'
    )
    .order('due_date', { ascending: true });

  return (
    <CollectionsClient initialInstallments={(data ?? []) as CollectionInstallment[]} />
  );
}
