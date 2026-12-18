'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { ShieldCheck, KeyRound, SlidersHorizontal, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';
import type {
  AdminProfile,
  FinanceSettings,
  FineCalculationMethod,
  FineFrequency,
  FineType,
} from '@/types/database';
import { formatCurrency, toISODate } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Label, Select } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';

export function SettingsClient({
  currentAdmin,
  team,
  initialPolicy,
}: {
  currentAdmin: AdminProfile;
  team: AdminProfile[];
  initialPolicy: FinanceSettings | null;
}) {
  const router = useRouter();
  const [newPassword, setNewPassword] = React.useState('');
  const [confirmPassword, setConfirmPassword] = React.useState('');
  const [updating, setUpdating] = React.useState(false);

  // Fine policy state
  const [fineType, setFineType] = React.useState<FineType>(initialPolicy?.fine_type ?? 'percentage');
  const [fineValue, setFineValue] = React.useState<string>(
    String(initialPolicy?.fine_value ?? 1)
  );
  const [calcMethod, setCalcMethod] = React.useState<FineCalculationMethod>(
    initialPolicy?.calculation_method ?? 'on_overdue_principal'
  );
  const [graceDays, setGraceDays] = React.useState<string>(
    String(initialPolicy?.grace_period_days ?? 0)
  );
  const [frequency, setFrequency] = React.useState<FineFrequency>(
    initialPolicy?.frequency ?? 'one_time'
  );
  const [maxLimit, setMaxLimit] = React.useState<string>(
    initialPolicy?.max_fine_limit != null ? String(initialPolicy.max_fine_limit) : ''
  );
  const [effectiveDate, setEffectiveDate] = React.useState<string>(
    initialPolicy?.effective_date ?? toISODate(new Date())
  );
  const [savingPolicy, setSavingPolicy] = React.useState(false);
  const [syncingFines, setSyncingFines] = React.useState(false);

  const sampleOverdue = 10000;
  const parsedVal = parseFloat(fineValue) || 0;
  const sampleFine =
    fineType === 'percentage' ? (sampleOverdue * parsedVal) / 100 : parsedVal;

  const handleSavePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPolicy(true);
    const supabase = createClient();

    const payload = {
      fine_type: fineType,
      fine_value: parseFloat(fineValue) || 0,
      calculation_method: calcMethod,
      grace_period_days: Math.max(0, parseInt(graceDays, 10) || 0),
      frequency,
      max_fine_limit: maxLimit.trim() === '' ? null : Math.max(0, parseFloat(maxLimit) || 0),
      effective_date: effectiveDate,
      is_active: true,
      updated_by: currentAdmin.id,
    };

    try {
      if (initialPolicy?.id) {
        const { error } = await supabase
          .from('finance_settings')
          .update(payload)
          .eq('id', initialPolicy.id);
        if (error) throw new Error(error.message);
      } else {
        const { error } = await supabase.from('finance_settings').insert(payload);
        if (error) throw new Error(error.message);
      }
      toast.success('Overdue fine policy saved');
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save fine policy');
    } finally {
      setSavingPolicy(false);
    }
  };

  const handleSyncFines = async () => {
    setSyncingFines(true);
    const supabase = createClient();
    const { data, error } = await supabase.rpc('sync_overdue_fines', {
      p_customer_id: null,
      p_loan_id: null,
    });
    setSyncingFines(false);

    if (error) {
      toast.error(error.message);
      return;
    }

    const res = (data ?? { updated_count: 0, total_fine_added: 0 }) as {
      updated_count: number;
      total_fine_added: number;
    };
    toast.success(
      `Overdue sync complete: ${res.updated_count} installment(s) updated (${formatCurrency(
        res.total_fine_added
      )} added)`
    );
    router.refresh();
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      toast.error('Password must be at least 8 characters');
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error('Passwords do not match');
      return;
    }

    setUpdating(true);
    const supabase = createClient();
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    setUpdating(false);

    if (error) {
      toast.error(error.message);
      return;
    }

    toast.success('Password updated successfully');
    setNewPassword('');
    setConfirmPassword('');
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-bold text-slate-900">Admin Settings &amp; Fine Policy</h2>
        <p className="text-xs text-slate-500">
          Configure automatic overdue fine rules, manage your credentials, and review admins
        </p>
      </div>

      {/* Overdue Fine Policy Configuration */}
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              <SlidersHorizontal className="h-4 w-4 text-[#142744]" /> Overdue Fine Policy Configuration
            </CardTitle>
            <CardDescription>
              Configure automatic overdue fines without modifying source code (manual edits are never overwritten)
            </CardDescription>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleSyncFines}
            disabled={syncingFines}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncingFines ? 'animate-spin' : ''}`} />
            {syncingFines ? 'Syncing...' : 'Run Overdue Sync Now'}
          </Button>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSavePolicy} className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <Label>Fine Type</Label>
                <Select
                  value={fineType}
                  onChange={(e) => setFineType(e.target.value as FineType)}
                >
                  <option value="percentage">Percentage (%)</option>
                  <option value="fixed">Fixed Amount (₹)</option>
                </Select>
              </div>
              <div>
                <Label>{fineType === 'percentage' ? 'Fine Percentage (%)' : 'Fixed Fine Amount (₹)'}</Label>
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={fineValue}
                  onChange={(e) => setFineValue(e.target.value)}
                />
              </div>
              <div>
                <Label>Calculation Method</Label>
                <Select
                  value={calcMethod}
                  onChange={(e) => setCalcMethod(e.target.value as FineCalculationMethod)}
                >
                  <option value="on_overdue_principal">On Overdue Principal</option>
                  <option value="on_installment_balance">On Overdue Installment Balance</option>
                  <option value="on_loan_principal">On Total Loan Principal</option>
                </Select>
              </div>
              <div>
                <Label>Grace Period (Days)</Label>
                <Input
                  type="number"
                  min="0"
                  step="1"
                  required
                  value={graceDays}
                  onChange={(e) => setGraceDays(e.target.value)}
                />
              </div>
              <div>
                <Label>Fine Frequency</Label>
                <Select
                  value={frequency}
                  onChange={(e) => setFrequency(e.target.value as FineFrequency)}
                >
                  <option value="one_time">One-Time per Overdue Installment</option>
                  <option value="daily">Daily (Per Overdue Day)</option>
                </Select>
              </div>
              <div>
                <Label>Maximum Fine Limit (₹, Optional)</Label>
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="No limit"
                  value={maxLimit}
                  onChange={(e) => setMaxLimit(e.target.value)}
                />
              </div>
              <div>
                <Label>Effective Date</Label>
                <Input
                  type="date"
                  required
                  value={effectiveDate}
                  onChange={(e) => setEffectiveDate(e.target.value)}
                />
              </div>
              <div className="sm:col-span-2 flex items-end">
                <div className="w-full rounded-lg border border-amber-200 bg-amber-50/70 px-4 py-2.5 text-xs text-amber-900">
                  <strong>Policy Preview:</strong> For {formatCurrency(sampleOverdue)} overdue →{' '}
                  <strong>{formatCurrency(sampleFine)}</strong>{' '}
                  {frequency === 'daily' ? 'per overdue day' : 'one-time fine'} (after {graceDays || 0} grace day(s)).
                </div>
              </div>
            </div>
            <div className="flex justify-end">
              <Button type="submit" disabled={savingPolicy}>
                {savingPolicy ? 'Saving Policy...' : 'Save Fine Policy'}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-blue-700" /> Current Admin Session
            </CardTitle>
            <CardDescription>Verified via Supabase Auth &amp; admin_profiles</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <div className="flex justify-between border-b border-slate-100 pb-2">
              <span className="text-slate-500">Full Name</span>
              <span className="font-semibold text-slate-900">{currentAdmin.full_name}</span>
            </div>
            <div className="flex justify-between border-b border-slate-100 pb-2">
              <span className="text-slate-500">Email</span>
              <span className="font-medium text-slate-800">{currentAdmin.email}</span>
            </div>
            <div className="flex justify-between border-b border-slate-100 pb-2">
              <span className="text-slate-500">Role</span>
              <Badge variant="info" className="uppercase">
                {currentAdmin.role.replace('_', ' ')}
              </Badge>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Status</span>
              <Badge variant="success">Active</Badge>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-slate-600" /> Change Password
            </CardTitle>
            <CardDescription>Update your admin login password</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handlePasswordChange} className="space-y-3">
              <div>
                <Label>New Password</Label>
                <Input
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                />
              </div>
              <div>
                <Label>Confirm New Password</Label>
                <Input
                  type="password"
                  required
                  minLength={8}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                />
              </div>
              <Button type="submit" disabled={updating}>
                {updating ? 'Updating...' : 'Update Password'}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>

      <Card className="overflow-hidden">
        <CardHeader>
          <CardTitle>Authorized Administrators ({team.length})</CardTitle>
          <CardDescription>
            Only users listed as active in admin_profiles can access this portal
          </CardDescription>
        </CardHeader>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-y border-slate-200 bg-slate-50 text-slate-500">
              <tr>
                <th className="px-4 py-3 font-semibold">Name</th>
                <th className="px-4 py-3 font-semibold">Email</th>
                <th className="px-4 py-3 font-semibold">Role</th>
                <th className="px-4 py-3 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {team.map((member) => (
                <tr key={member.id}>
                  <td className="px-4 py-3 font-semibold text-slate-900">{member.full_name}</td>
                  <td className="px-4 py-3 text-slate-600">{member.email}</td>
                  <td className="px-4 py-3 uppercase text-slate-700">{member.role}</td>
                  <td className="px-4 py-3">
                    <Badge variant={member.is_active ? 'success' : 'danger'}>
                      {member.is_active ? 'Active' : 'Inactive'}
                    </Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
