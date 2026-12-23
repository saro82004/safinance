import { createClient } from '@/lib/supabase/server';
import type { Customer } from '@/types/database';
import { CustomersClient } from '@/components/customers/customers-client';

export default async function CustomersPage() {
  const supabase = await createClient();
  const { data } = await supabase
    .from('customers')
    .select(
      'id, customer_code, full_name, father_or_husband_name, date_of_birth, gender, mobile_number, alternative_mobile_number, email, address, city, district, state, pin_code, aadhaar_last4, pan_number, photo_path, id_proof_path, address_proof_path, registration_date, status, notes, created_at, updated_at'
    )
    .order('created_at', { ascending: false });

  return <CustomersClient initialCustomers={(data ?? []) as Customer[]} />;
}
