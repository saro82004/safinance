import { createClient } from '@/lib/supabase/server';
import type { Customer } from '@/types/database';
import { CustomersClient } from '@/components/customers/customers-client';

export default async function CustomersPage() {
  const supabase = await createClient();
  const { data } = await supabase
    .from('customers')
    .select('*')
    .order('created_at', { ascending: false });

  return <CustomersClient initialCustomers={(data ?? []) as Customer[]} />;
}
