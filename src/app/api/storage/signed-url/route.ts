import { NextResponse } from 'next/server';
import { getAuthenticatedAdmin } from '@/lib/supabase/auth';
import { createAdminServiceClient } from '@/lib/supabase/server';

export async function POST(request: Request) {
  const admin = await getAuthenticatedAdmin();
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { path } = (await request.json()) as { path?: string };
    if (!path || typeof path !== 'string' || path.includes('..')) {
      return NextResponse.json({ error: 'Invalid storage path' }, { status: 400 });
    }

    const serviceClient = createAdminServiceClient();
    const { data, error } = await serviceClient.storage
      .from('finance-documents')
      .createSignedUrl(path, 3600); // 1 hour expiry to maximize browser cache reuse

    if (error || !data?.signedUrl) {
      return NextResponse.json(
        { error: error?.message || 'Failed to generate signed URL' },
        { status: 400 }
      );
    }

    return NextResponse.json({ signedUrl: data.signedUrl });
  } catch {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }
}
