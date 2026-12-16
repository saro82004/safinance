'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Eye, EyeOff } from 'lucide-react';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';
import { Button } from '@/components/ui/button';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [showPassword, setShowPassword] = React.useState(false);
  const [loading, setLoading] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setLoading(true);

    try {
      const supabase = createClient();
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (error || !data.user) {
        setErrorMsg(error?.message || 'Invalid email or password.');
        setLoading(false);
        return;
      }

      const { data: profile, error: profileError } = await supabase
        .from('admin_profiles')
        .select('id, is_active, full_name')
        .eq('id', data.user.id)
        .single();

      if (profileError || !profile || !profile.is_active) {
        await supabase.auth.signOut();
        setErrorMsg('Access denied. This portal is restricted to authorized administrators.');
        setLoading(false);
        return;
      }

      toast.success(`Welcome back, ${profile.full_name}`);
      router.push('/dashboard');
      router.refresh();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'An unexpected error occurred during sign in.';
      setErrorMsg(msg);
      setLoading(false);
    }
  };

  return (
    <div className="grid min-h-screen bg-white lg:grid-cols-2">
      {/* Left Navy Brand Panel */}
      <div className="hidden flex-col justify-between bg-[#142744] p-14 text-white lg:flex">
        <div className="flex items-center gap-3">
          <div className="sa-logo">SA</div>
          <b className="tracking-wide text-white">SA FINANCE</b>
        </div>
        <div>
          <p className="sa-eyebrow">FINANCE MANAGEMENT PORTAL</p>
          <h1 className="mt-4 text-5xl font-bold leading-tight text-white">
            Clarity, control and confidence.
          </h1>
          <p className="mt-5 max-w-md text-slate-300">
            Manage customer records, weekly &amp; monthly loans, and payments in one secure workspace.
          </p>
        </div>
        <small className="text-slate-400">Administrator access only</small>
      </div>

      {/* Right Sign In Form */}
      <form onSubmit={handleSubmit} className="m-auto w-full max-w-md p-8">
        <div className="sa-logo mb-7 lg:hidden">SA</div>
        <p className="sa-eyebrow">WELCOME BACK</p>
        <h2 className="mt-2 mb-7 text-3xl font-bold text-[#142744]">Admin sign in</h2>

        <label className="mb-1 block text-xs font-bold text-[#46546a]">Admin Email</label>
        <input
          type="email"
          required
          autoComplete="email"
          placeholder="admin@safinance.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="mb-4 w-full rounded-[9px] border border-[#dce1e9] bg-white px-3 py-2.5 text-sm outline-none focus:border-[#142744]"
        />

        <div className="mb-1 flex items-center justify-between">
          <label className="block text-xs font-bold text-[#46546a]">Password</label>
          <Link href="/forgot-password" className="text-xs font-semibold text-[#142744] hover:underline">
            Forgot password?
          </Link>
        </div>
        <div className="relative mb-4">
          <input
            type={showPassword ? 'text' : 'password'}
            required
            autoComplete="current-password"
            placeholder="••••••••"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full rounded-[9px] border border-[#dce1e9] bg-white px-3 py-2.5 pr-10 text-sm outline-none focus:border-[#142744]"
          />
          <button
            type="button"
            onClick={() => setShowPassword((s) => !s)}
            className="absolute right-3 top-3 text-slate-400 hover:text-slate-700"
            aria-label="Toggle password visibility"
          >
            {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        </div>

        {errorMsg && <p className="mb-3 rounded-lg bg-red-50 p-2.5 text-xs text-red-700">{errorMsg}</p>}

        <Button type="submit" className="h-11 w-full justify-center" disabled={loading}>
          {loading ? 'Signing in...' : 'Sign in securely'}
        </Button>

        <p className="mt-5 text-center text-xs text-slate-400">Customer login is not available.</p>
      </form>
    </div>
  );
}
