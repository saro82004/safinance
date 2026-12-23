import { cache } from 'react';
import { redirect } from 'next/navigation';
import { createClient } from './server';
import type { AdminProfile } from '@/types/database';

export const getAuthenticatedAdmin = cache(async (): Promise<{
  userId: string;
  profile: AdminProfile;
} | null> => {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return null;
  }

  const { data: profile, error: profileError } = await supabase
    .from('admin_profiles')
    .select('*')
    .eq('id', user.id)
    .eq('is_active', true)
    .single();

  if (profileError || !profile) {
    return null;
  }

  return { userId: user.id, profile: profile as AdminProfile };
});

export async function requireAdmin() {
  const admin = await getAuthenticatedAdmin();
  if (!admin) {
    redirect('/login');
  }
  return admin;
}
