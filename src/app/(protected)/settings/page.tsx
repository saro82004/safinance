import { requireAdmin } from '@/lib/supabase/auth';
import { createClient } from '@/lib/supabase/server';
import type { AdminProfile } from '@/types/database';
import { SettingsClient } from '@/components/settings/settings-client';

export default async function SettingsPage() {
  const { profile } = await requireAdmin();
  const supabase = await createClient();
  const { data: team } = await supabase
    .from('admin_profiles')
    .select('*')
    .order('created_at', { ascending: true });

  return <SettingsClient currentAdmin={profile} team={(team ?? []) as AdminProfile[]} />;
}
