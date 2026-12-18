import { createClient } from '@/lib/supabase/server';
import {
  CollectionsClient,
  type CollectionInstallment,
} from '@/components/collections/collections-client';

export default async function CollectionsPage() {
  const supabase = await createClient();
  await supabase.rpc('sync_overdue_fines', { p_customer_id: null, p_loan_id: null });

  const { data } = await supabase
    .from('loan_installments')
    .select(
      '*, loans(*), customers(id, customer_code, full_name, mobile_number, photo_path)'
    )
    .order('due_date', { ascending: true });

  return (
    <CollectionsClient initialInstallments={(data ?? []) as CollectionInstallment[]} />
  );
}
