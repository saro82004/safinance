'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  LayoutDashboard,
  Users,
  CalendarClock,
  CalendarDays,
  CreditCard,
  Wallet,
  Receipt,
  BarChart3,
  Settings,
  LogOut,
  Menu,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';
import type { AdminProfile } from '@/types/database';
import { cn } from '@/lib/utils';

const NAV_ITEMS = [
  { href: '/dashboard', label: 'Overview', icon: LayoutDashboard },
  { href: '/customers', label: 'Customers', icon: Users },
  { href: '/weekly-loans', label: 'Weekly Loans', icon: CalendarClock },
  { href: '/monthly-loans', label: 'Monthly Loans', icon: CalendarDays },
  { href: '/payments', label: 'Payments', icon: CreditCard },
  { href: '/collections', label: 'Collections', icon: Wallet },
  { href: '/expenses', label: 'Finance & Expenses', icon: Receipt },
  { href: '/reports', label: 'Reports', icon: BarChart3 },
  { href: '/settings', label: 'Admin Accounts', icon: Settings },
];

export function AppShell({
  admin,
  children,
}: {
  admin: AdminProfile;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [loggingOut, setLoggingOut] = React.useState(false);
  const [navigatingTo, setNavigatingTo] = React.useState<string | null>(null);

  React.useEffect(() => {
    setNavigatingTo(null);
  }, [pathname]);

  const handleLogout = async () => {
    setLoggingOut(true);
    const supabase = createClient();
    await supabase.auth.signOut();
    toast.success('Signed out securely');
    router.push('/login');
    router.refresh();
  };

  const currentNav = NAV_ITEMS.find((item) => pathname.startsWith(item.href));
  const initial = (admin.full_name || 'A').charAt(0).toUpperCase();

  return (
    <div className="flex min-h-screen bg-[#f4f6fa]">
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Navy Sidebar matching SA Finance reference */}
      <aside
        className={cn(
          'no-print fixed inset-y-0 left-0 z-50 flex w-64 flex-col bg-[#142744] p-5 text-white transition-transform duration-200 lg:static lg:translate-x-0',
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        )}
      >
        <div className="mb-8 flex items-center justify-between">
          <Link href="/dashboard" className="flex items-center gap-3">
            <div className="sa-logo">SA</div>
            <b className="tracking-wide text-white">SA FINANCE</b>
          </Link>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="rounded-lg p-1 text-slate-300 hover:bg-white/10 lg:hidden"
            aria-label="Close sidebar"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <p className="sa-eyebrow mb-3 px-2">WORKSPACE</p>

        <nav className="flex-1 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const currentPath = navigatingTo ?? pathname;
            const active = currentPath === item.href || currentPath.startsWith(item.href + '/');
            return (
              <Link
                key={item.href}
                href={item.href}
                prefetch={true}
                onClick={() => {
                  setMobileOpen(false);
                  if (pathname !== item.href) {
                    setNavigatingTo(item.href);
                  }
                }}
                className={cn(
                  'flex w-full items-center gap-3 rounded-[9px] px-3 py-2.5 text-sm font-medium transition-colors',
                  active
                    ? 'bg-white/12 text-white font-semibold'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                )}
              >
                <Icon className="h-[18px] w-[18px] shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="mt-auto border-t border-white/10 pt-4">
          <div className="mb-2 px-2">
            <p className="truncate text-xs font-semibold text-white">{admin.full_name}</p>
            <p className="truncate text-[11px] uppercase tracking-wider text-[#c7a45a]">
              {admin.role.replace('_', ' ')}
            </p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            disabled={loggingOut}
            className="flex w-full items-center gap-3 rounded-[9px] px-3 py-2.5 text-sm font-medium text-slate-300 transition-colors hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <LogOut className="h-[18px] w-[18px] shrink-0" />
            <span>{loggingOut ? 'Signing out...' : 'Sign out'}</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        {navigatingTo && (
          <div className="no-print fixed top-0 left-0 right-0 z-50 h-0.5 bg-[#c7a45a] animate-pulse" />
        )}
        <header className="no-print sticky top-0 z-30 flex items-center justify-between border-b border-[#e8ebf0] bg-white px-6 py-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div>
              <p className="text-[11px] font-medium tracking-wider text-slate-400">
                SA FINANCE / ADMIN
              </p>
              <h1 className="text-xl font-bold text-[#142744]">
                {currentNav?.label ?? 'Overview'}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 text-sm">
            <span className="hidden font-medium text-slate-600 sm:inline">
              {admin.full_name}
            </span>
            <div className="sa-avatar">{initial}</div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 p-5 md:p-8">{children}</main>
      </div>
    </div>
  );
}
