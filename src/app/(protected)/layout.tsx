import * as React from 'react';
import { requireAdmin } from '@/lib/supabase/auth';
import { AppShell } from '@/components/layout/app-shell';

export default async function ProtectedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { profile } = await requireAdmin();

  return <AppShell admin={profile}>{children}</AppShell>;
}
