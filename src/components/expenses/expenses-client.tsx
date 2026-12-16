'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Plus, Landmark, Receipt, Upload, ExternalLink } from 'lucide-react';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';
import type { Expense, FinanceTransaction, PaymentMode } from '@/types/database';
import { formatCurrency, formatDate, toISODate } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Label, Select, Textarea } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';
import { Badge } from '@/components/ui/badge';

const EXPENSE_CATEGORIES = [
  'Office Rent',
  'Staff Salary',
  'Field Travel & Fuel',
  'Utilities & Internet',
  'Stationery & Printing',
  'Legal & Documentation',
  'Marketing',
  'Miscellaneous',
];

export function ExpensesClient({
  expenses,
  transactions,
  metrics,
}: {
  expenses: Expense[];
  transactions: FinanceTransaction[];
  metrics: {
    totalCapital: number;
    loanDisbursements: number;
    principalRecovered: number;
    interestIncome: number;
    totalCollections: number;
    outstandingLoans: number;
    totalExpenses: number;
    dailyIncome: number;
    weeklyIncome: number;
    monthlyIncome: number;
    netCashFlow: number;
  };
}) {
  const router = useRouter();
  const [expenseModalOpen, setExpenseModalOpen] = React.useState(false);
  const [capitalModalOpen, setCapitalModalOpen] = React.useState(false);
  const [saving, setSaving] = React.useState(false);

  // Expense form state
  const [category, setCategory] = React.useState(EXPENSE_CATEGORIES[0]);
  const [description, setDescription] = React.useState('');
  const [amount, setAmount] = React.useState('');
  const [expenseDate, setExpenseDate] = React.useState(toISODate(new Date()));
  const [paymentMode, setPaymentMode] = React.useState<PaymentMode>('Cash');
  const [remarks, setRemarks] = React.useState('');
  const [receiptFile, setReceiptFile] = React.useState<File | null>(null);

  // Capital form state
  const [capType, setCapType] = React.useState<'capital_in' | 'capital_out'>('capital_in');
  const [capAmount, setCapAmount] = React.useState('');
  const [capDate, setCapDate] = React.useState(toISODate(new Date()));
  const [capMode, setCapMode] = React.useState<PaymentMode>('Bank Transfer');
  const [capDesc, setCapDesc] = React.useState('');

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    const numAmt = parseFloat(amount);
    if (!numAmt || numAmt <= 0) {
      toast.error('Enter a valid expense amount');
      return;
    }

    setSaving(true);
    const supabase = createClient();

    try {
      let receiptPath: string | null = null;
      if (receiptFile) {
        const ext = receiptFile.name.split('.').pop()?.toLowerCase() || 'bin';
        receiptPath = `expenses/receipt_${Date.now()}.${ext}`;
        const { error: uploadErr } = await supabase.storage
          .from('finance-documents')
          .upload(receiptPath, receiptFile, { contentType: receiptFile.type });
        if (uploadErr) throw new Error(uploadErr.message);
      }

      const { data: exp, error: expErr } = await supabase
        .from('expenses')
        .insert({
          category,
          description: description.trim(),
          amount: numAmt,
          expense_date: expenseDate,
          payment_mode: paymentMode,
          receipt_path: receiptPath,
          remarks: remarks.trim() || null,
        })
        .select('id, expense_code')
        .single();

      if (expErr || !exp) throw new Error(expErr?.message || 'Failed to record expense');

      await supabase.from('finance_transactions').insert({
        transaction_date: expenseDate,
        transaction_type: 'expense',
        direction: 'outflow',
        amount: numAmt,
        payment_mode: paymentMode,
        reference_type: 'expense',
        reference_id: exp.id,
        description: `${exp.expense_code}: ${category} — ${description.trim()}`,
      });

      toast.success('Expense recorded');
      setExpenseModalOpen(false);
      setDescription('');
      setAmount('');
      setRemarks('');
      setReceiptFile(null);
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save expense');
    } finally {
      setSaving(false);
    }
  };

  const handleAddCapital = async (e: React.FormEvent) => {
    e.preventDefault();
    const numAmt = parseFloat(capAmount);
    if (!numAmt || numAmt <= 0) {
      toast.error('Enter a valid amount');
      return;
    }

    setSaving(true);
    const supabase = createClient();

    const { error } = await supabase.from('finance_transactions').insert({
      transaction_date: capDate,
      transaction_type: capType,
      direction: capType === 'capital_in' ? 'inflow' : 'outflow',
      amount: numAmt,
      payment_mode: capMode,
      reference_type: 'capital',
      description:
        capDesc.trim() ||
        (capType === 'capital_in' ? 'Capital injection' : 'Capital withdrawal'),
    });

    setSaving(false);
    if (error) {
      toast.error(error.message);
      return;
    }

    toast.success(capType === 'capital_in' ? 'Capital added' : 'Capital withdrawal recorded');
    setCapitalModalOpen(false);
    setCapAmount('');
    setCapDesc('');
    router.refresh();
  };

  const openSignedReceipt = async (path: string) => {
    const res = await fetch('/api/storage/signed-url', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path }),
    });
    const data = await res.json();
    if (data?.signedUrl) {
      window.open(data.signedUrl, '_blank', 'noopener,noreferrer');
    } else {
      toast.error('Unable to open receipt');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Finance &amp; Expense Management</h2>
          <p className="text-xs text-slate-500">
            Principal recovery is tracked separately from interest income and operating expenses
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setCapitalModalOpen(true)}>
            <Landmark className="h-4 w-4" /> Record Capital Entry
          </Button>
          <Button onClick={() => setExpenseModalOpen(true)}>
            <Plus className="h-4 w-4" /> Record Expense
          </Button>
        </div>
      </div>

      {/* Finance Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-slate-500">Net Capital Pool</p>
            <p className="mt-1 text-lg font-bold tabular-nums text-slate-900">
              {formatCurrency(metrics.totalCapital)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-slate-500">Total Loan Disbursements</p>
            <p className="mt-1 text-lg font-bold tabular-nums text-blue-700">
              {formatCurrency(metrics.loanDisbursements)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-slate-500">Principal Recovered</p>
            <p className="mt-1 text-lg font-bold tabular-nums text-slate-800">
              {formatCurrency(metrics.principalRecovered)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-slate-500">Total Interest Income (Profit)</p>
            <p className="mt-1 text-lg font-bold tabular-nums text-emerald-700">
              {formatCurrency(metrics.interestIncome)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-slate-500">Total Company Expenses</p>
            <p className="mt-1 text-lg font-bold tabular-nums text-red-600">
              {formatCurrency(metrics.totalExpenses)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-slate-500">Daily / Weekly / Monthly Interest</p>
            <p className="mt-1 text-xs font-semibold tabular-nums text-emerald-700">
              {formatCurrency(metrics.dailyIncome)} · {formatCurrency(metrics.weeklyIncome)} ·{' '}
              {formatCurrency(metrics.monthlyIncome)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-slate-500">Outstanding Loan Book</p>
            <p className="mt-1 text-lg font-bold tabular-nums text-amber-700">
              {formatCurrency(metrics.outstandingLoans)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-slate-500">Net Cash Flow (Inflows - Outflows)</p>
            <p
              className={`mt-1 text-lg font-bold tabular-nums ${
                metrics.netCashFlow >= 0 ? 'text-emerald-700' : 'text-red-600'
              }`}
            >
              {formatCurrency(metrics.netCashFlow)}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Expenses Table */}
      <Card className="overflow-hidden">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Receipt className="h-4 w-4 text-slate-500" /> Company Expenses
          </CardTitle>
        </CardHeader>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-y border-slate-200 bg-slate-50 text-slate-500">
              <tr>
                <th className="px-4 py-3 font-semibold">Expense ID</th>
                <th className="px-4 py-3 font-semibold">Date</th>
                <th className="px-4 py-3 font-semibold">Category</th>
                <th className="px-4 py-3 font-semibold">Description</th>
                <th className="px-4 py-3 font-semibold">Mode</th>
                <th className="px-4 py-3 text-right font-semibold">Amount</th>
                <th className="px-4 py-3 text-right font-semibold">Receipt</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {expenses.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                    No expenses recorded yet.
                  </td>
                </tr>
              ) : (
                expenses.map((exp) => (
                  <tr key={exp.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono font-semibold text-slate-800">
                      {exp.expense_code}
                    </td>
                    <td className="px-4 py-3 text-slate-600">{formatDate(exp.expense_date)}</td>
                    <td className="px-4 py-3">
                      <Badge>{exp.category}</Badge>
                    </td>
                    <td className="px-4 py-3 text-slate-800">
                      {exp.description}
                      {exp.remarks && <span className="block text-[11px] text-slate-400">{exp.remarks}</span>}
                    </td>
                    <td className="px-4 py-3">{exp.payment_mode}</td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums text-red-600">
                      {formatCurrency(exp.amount)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {exp.receipt_path ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => openSignedReceipt(exp.receipt_path!)}
                        >
                          <ExternalLink className="h-3.5 w-3.5" /> View
                        </Button>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Finance Ledger */}
      <Card className="overflow-hidden">
        <CardHeader>
          <CardTitle>Recent Finance Ledger Transactions</CardTitle>
        </CardHeader>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-y border-slate-200 bg-slate-50 text-slate-500">
              <tr>
                <th className="px-4 py-2.5 font-semibold">Date</th>
                <th className="px-4 py-2.5 font-semibold">Type</th>
                <th className="px-4 py-2.5 font-semibold">Description</th>
                <th className="px-4 py-2.5 text-right font-semibold">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {transactions.slice(0, 20).map((tx) => (
                <tr key={tx.id}>
                  <td className="px-4 py-2.5 text-slate-600">{formatDate(tx.transaction_date)}</td>
                  <td className="px-4 py-2.5 capitalize">
                    <Badge variant={tx.direction === 'inflow' ? 'success' : 'warning'}>
                      {tx.transaction_type.replace('_', ' ')}
                    </Badge>
                  </td>
                  <td className="px-4 py-2.5 text-slate-800">{tx.description}</td>
                  <td
                    className={`px-4 py-2.5 text-right font-semibold tabular-nums ${
                      tx.direction === 'inflow' ? 'text-emerald-700' : 'text-red-600'
                    }`}
                  >
                    {tx.direction === 'inflow' ? '+' : '-'}
                    {formatCurrency(tx.amount)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Record Expense Modal */}
      <Modal
        open={expenseModalOpen}
        onClose={() => setExpenseModalOpen(false)}
        title="Record Company Expense"
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleAddExpense} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <Label>Category *</Label>
              <Select value={category} onChange={(e) => setCategory(e.target.value)}>
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Amount (₹) *</Label>
              <Input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            </div>
            <div>
              <Label>Date *</Label>
              <Input
                type="date"
                required
                value={expenseDate}
                onChange={(e) => setExpenseDate(e.target.value)}
              />
            </div>
            <div>
              <Label>Payment Mode *</Label>
              <Select value={paymentMode} onChange={(e) => setPaymentMode(e.target.value as PaymentMode)}>
                <option value="Cash">Cash</option>
                <option value="UPI">UPI</option>
                <option value="Bank Transfer">Bank Transfer</option>
              </Select>
            </div>
            <div className="sm:col-span-2">
              <Label>Description *</Label>
              <Input
                required
                placeholder="e.g. Monthly office rent"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>
            <div className="sm:col-span-2">
              <Label>Remarks</Label>
              <Textarea value={remarks} onChange={(e) => setRemarks(e.target.value)} />
            </div>
            <div className="sm:col-span-2">
              <Label>Receipt Image / PDF (Optional)</Label>
              <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-2.5 text-xs text-slate-600 hover:bg-slate-100">
                <Upload className="h-4 w-4" />
                <span>{receiptFile ? receiptFile.name : 'Upload Receipt (Max 5MB)'}</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,application/pdf"
                  className="hidden"
                  onChange={(e) => setReceiptFile(e.target.files?.[0] ?? null)}
                />
              </label>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setExpenseModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Saving...' : 'Save Expense'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Capital Modal */}
      <Modal
        open={capitalModalOpen}
        onClose={() => setCapitalModalOpen(false)}
        title="Record Capital Entry"
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleAddCapital} className="space-y-4">
          <div>
            <Label>Entry Type</Label>
            <Select
              value={capType}
              onChange={(e) => setCapType(e.target.value as 'capital_in' | 'capital_out')}
            >
              <option value="capital_in">Capital Injection (+)</option>
              <option value="capital_out">Capital Withdrawal (-)</option>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Amount (₹) *</Label>
              <Input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={capAmount}
                onChange={(e) => setCapAmount(e.target.value)}
              />
            </div>
            <div>
              <Label>Date *</Label>
              <Input type="date" required value={capDate} onChange={(e) => setCapDate(e.target.value)} />
            </div>
          </div>
          <div>
            <Label>Payment Mode</Label>
            <Select value={capMode} onChange={(e) => setCapMode(e.target.value as PaymentMode)}>
              <option value="Bank Transfer">Bank Transfer</option>
              <option value="Cash">Cash</option>
              <option value="UPI">UPI</option>
            </Select>
          </div>
          <div>
            <Label>Description</Label>
            <Input
              placeholder="e.g. Initial business capital"
              value={capDesc}
              onChange={(e) => setCapDesc(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setCapitalModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Saving...' : 'Save Entry'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
