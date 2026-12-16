import { NextResponse } from 'next/server';
import { createAdminServiceClient, createClient } from '@/lib/supabase/server';

export async function POST(request: Request) {
  try {
    const { identifier, password } = (await request.json()) as {
      identifier?: string;
      password?: string;
    };

    const cleanId = (identifier || '').trim();
    if (!cleanId || !password) {
      return NextResponse.json(
        { error: 'Name/Email and password are required.' },
        { status: 400 }
      );
    }

    const adminService = createAdminServiceClient();
    let emailToUse = cleanId;

    if (!cleanId.includes('@')) {
      const { data: matched } = await adminService
        .from('admin_profiles')
        .select('email, is_active')
        .or(`username.ilike.${cleanId},full_name.ilike.${cleanId}`)
        .eq('is_active', true)
        .limit(1)
        .maybeSingle();

      if (!matched?.email) {
        return NextResponse.json({ error: 'Invalid name or password.' }, { status: 401 });
      }
      emailToUse = matched.email;
    }

    const supabase = await createClient();
    const { data, error } = await supabase.auth.signInWithPassword({
      email: emailToUse,
      password,
    });

    if (error || !data.user) {
      return NextResponse.json(
        { error: error?.message || 'Invalid credentials.' },
        { status: 401 }
      );
    }

    const { data: profile, error: profileError } = await adminService
      .from('admin_profiles')
      .select('id, is_active, full_name')
      .eq('id', data.user.id)
      .single();

    if (profileError || !profile || !profile.is_active) {
      await supabase.auth.signOut();
      return NextResponse.json(
        { error: 'Access denied. This portal is restricted to authorized administrators.' },
        { status: 403 }
      );
    }

    return NextResponse.json({ ok: true, fullName: profile.full_name });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'An unexpected error occurred during sign in.';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
