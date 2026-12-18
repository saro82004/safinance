import { requireAdmin } from '@/lib/supabase/auth';
import { createClient } from '@/lib/supabase/server';
import type { AdminProfile, FinanceSettings } from '@/types/database';
import { SettingsClient } from '@/components/settings/settings-client';

export default async function SettingsPage() {
  const { profile } = await requireAdmin();
  const supabase = await createClient();

  const [{ data: team }, { data: policy }] = await Promise.all([
    supabase.from('admin_profiles').select('*').order('created_at', { ascending: true }),
    supabase
      .from('finance_settings')
      .select('*')
      .eq('is_active', true)
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  return (
    <SettingsClient
      currentAdmin={profile}
      team={(team ?? []) as AdminProfile[]}
      initialPolicy={(policy ?? null) as FinanceSettings | null}
    />
  );
}
