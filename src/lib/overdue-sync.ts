import { cookies } from 'next/headers';
import type { SupabaseClient } from '@supabase/supabase-js';

const SYNC_COOKIE = 'sa_fine_sync_ts';
const TEN_MINUTES_MS = 10 * 60 * 1000;

export async function syncOverdueFinesIfStale(supabase: SupabaseClient) {
  try {
    const cookieStore = await cookies();
    const last = Number(cookieStore.get(SYNC_COOKIE)?.value ?? 0);
    if (last && Date.now() - last < TEN_MINUTES_MS) {
      return;
    }

    await supabase.rpc('sync_overdue_fines', {
      p_customer_id: null,
      p_loan_id: null,
    });

    cookieStore.set(SYNC_COOKIE, String(Date.now()), {
      httpOnly: true,
      sameSite: 'lax',
      maxAge: 600,
    });
  } catch {
    // Ignore cookie mutation errors in read-only Server Component contexts
  }
}
