import { createClient } from '@/lib/supabase/server';
import {
  CollectionsClient,
  type CollectionInstallment,
} from '@/components/collections/collections-client';

export default async function CollectionsPage() {
  const supabase = await createClient();
  const { data } = await supabase
    .from('loan_installments')
    .select(
      '*, loans(*), customers(id, customer_code, full_name, mobile_number, photo_path)'
    )
    .in('status', ['pending', 'partial', 'overdue'])
    .order('due_date', { ascending: true });

  return (
    <CollectionsClient initialInstallments={(data ?? []) as CollectionInstallment[]} />
  );
}
