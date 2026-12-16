'use client';

import * as React from 'react';
import { addMonths, addWeeks, parseISO } from 'date-fns';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';
import type { Customer, LoanType } from '@/types/database';
import { calculateManualInterestSchedule } from '@/lib/loan-calculator';
import { formatCurrency, formatDate, round2, toISODate } from '@/lib/utils';
import { Modal } from '@/components/ui/modal';
import { Button } from '@/components/ui/button';
import { Input, Label, Select, Textarea } from '@/components/ui/input';

export function CreateLoanModal({
  open,
  onClose,
  loanType,
  customers,
  onSuccess,
}: {
  open: boolean;
  onClose: () => void;
  loanType: LoanType;
  customers: Customer[];
  onSuccess: () => void;
}) {
  const today = toISODate(new Date());
  const defaultFirstDue =
    loanType === 'weekly'
      ? toISODate(addWeeks(new Date(), 1))
      : toISODate(addMonths(new Date(), 1));

  const [customerId, setCustomerId] = React.useState('');
  const [principalAmount, setPrincipalAmount] = React.useState<string>('10000');
  const [documentCharge, setDocumentCharge] = React.useState<string>('400');
  const [interestAmount, setInterestAmount] = React.useState<string>('2000');
  const [duration, setDuration] = React.useState<string>('12');
  const [startDate, setStartDate] = React.useState(today);
  const [firstInstallmentDate, setFirstInstallmentDate] = React.useState(defaultFirstDue);
  const [notes, setNotes] = React.useState('');
  const [submitting, setSubmitting] = React.useState(false);

  React.useEffect(() => {
    if (open) {
      setCustomerId('');
      setPrincipalAmount('10000');
      setDocumentCharge('400');
      setInterestAmount('2000');
      setDuration('12');
      setStartDate(today);
      setFirstInstallmentDate(defaultFirstDue);
      setNotes('');
    }
  }, [open, loanType, today, defaultFirstDue]);

  const handlePrincipalChange = (val: string) => {
    setPrincipalAmount(val);
    const num = parseFloat(val);
    if (!Number.isNaN(num) && num >= 0) {
      // Automatically calculate 4% document charge (₹400 per ₹10,000) and 20% interest (₹2,000 per ₹10,000)
      setDocumentCharge(String(round2(num * 0.04)));
      setInterestAmount(String(round2(num * 0.2)));
    } else {
      setDocumentCharge('0');
      setInterestAmount('0');
    }
  };

  const handleStartDateChange = (val: string) => {
    setStartDate(val);
    if (!val) return;
    const parsed = parseISO(val);
    if (Number.isNaN(parsed.getTime())) return;
    const nextDue =
      loanType === 'weekly' ? addWeeks(parsed, 1) : addMonths(parsed, 1);
    setFirstInstallmentDate(toISODate(nextDue));
  };

  const calculation = React.useMemo(() => {
    return calculateManualInterestSchedule({
      loanType,
      principalAmount: parseFloat(principalAmount) || 0,
      totalInterestAmount: parseFloat(interestAmount) || 0,
      duration: parseInt(duration, 10) || 0,
      firstInstallmentDate,
    });
  }, [loanType, principalAmount, interestAmount, duration, firstInstallmentDate]);

  const parsedPrincipal = parseFloat(principalAmount) || 0;
  const parsedDocCharge = parseFloat(documentCharge) || 0;
  const netDisbursed = round2(Math.max(0, parsedPrincipal - parsedDocCharge));
  const activeCustomers = customers.filter((c) => c.status === 'active');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerId) {
      toast.error('Please select a customer');
      return;
    }
    if (parsedPrincipal <= 0 || parsedDocCharge < 0 || calculation.schedule.length === 0) {
      toast.error('Invalid loan calculation parameters');
      return;
    }

    const totalInt = parseFloat(interestAmount) || 0;
    const equivalentFlatPercent =
      parsedPrincipal > 0 ? round2((totalInt / parsedPrincipal) * 100) : 0;

    setSubmitting(true);
    const supabase = createClient();

    try {
      const { error } = await supabase.rpc('create_loan_with_schedule', {
        p_customer_id: customerId,
        p_loan_type: loanType,
        p_principal_amount: parsedPrincipal,
        p_document_charge: parsedDocCharge,
        p_interest_rate: equivalentFlatPercent,
        p_rate_basis: 'flat_total',
        p_interest_method: 'flat',
        p_duration: parseInt(duration, 10),
        p_start_date: startDate,
        p_first_installment_date: firstInstallmentDate,
        p_installment_amount: calculation.installmentAmount,
        p_total_interest: calculation.totalInterest,
        p_total_repayment_amount: calculation.totalRepaymentAmount,
        p_notes: notes || null,
        p_schedule: calculation.schedule.map((s) => ({
          installment_number: s.installment_number,
          due_date: s.due_date,
          principal_due: s.principal_due,
          interest_due: s.interest_due,
          total_due: s.total_due,
        })),
      });

      if (error) throw new Error(error.message);

      toast.success(
        `${loanType === 'weekly' ? 'Weekly' : 'Monthly'} loan created with ${
          calculation.schedule.length
        } installments`
      );
      onSuccess();
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to create loan');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Create ${loanType === 'weekly' ? 'Weekly' : 'Monthly'} Loan`}
      description="Auto-calculates 4% document charge (₹400 per ₹10,000) and interest for the loan term."
      maxWidthClass="max-w-4xl"
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="sm:col-span-2 lg:col-span-3">
            <Label>Select Active Customer *</Label>
            <Select value={customerId} onChange={(e) => setCustomerId(e.target.value)} required>
              <option value="">— Choose Customer —</option>
              {activeCustomers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.customer_code} · {c.full_name} ({c.mobile_number})
                </option>
              ))}
            </Select>
          </div>

          <div>
            <Label>Principal Amount (₹) *</Label>
            <Input
              type="number"
              min="100"
              step="1"
              required
              value={principalAmount}
              onChange={(e) => handlePrincipalChange(e.target.value)}
            />
          </div>

          <div>
            <Label>Document Charge (₹) *</Label>
            <Input
              type="number"
              min="0"
              step="0.01"
              required
              value={documentCharge}
              onChange={(e) => setDocumentCharge(e.target.value)}
            />
          </div>

          <div>
            <Label>Interest Amount (₹) *</Label>
            <Input
              type="number"
              min="0"
              step="0.01"
              required
              value={interestAmount}
              onChange={(e) => setInterestAmount(e.target.value)}
            />
          </div>

          <div>
            <Label>Duration ({loanType === 'weekly' ? 'Weeks' : 'Months'}) *</Label>
            <Input
              type="number"
              min="1"
              max="360"
              required
              value={duration}
              onChange={(e) => setDuration(e.target.value)}
            />
          </div>

          <div>
            <Label>Loan Start Date *</Label>
            <Input
              type="date"
              required
              value={startDate}
              onChange={(e) => handleStartDateChange(e.target.value)}
            />
          </div>

          <div>
            <Label>First Installment Date *</Label>
            <Input
              type="date"
              required
              value={firstInstallmentDate}
              onChange={(e) => setFirstInstallmentDate(e.target.value)}
            />
          </div>

          <div className="sm:col-span-2 lg:col-span-3">
            <Label>Notes</Label>
            <Textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional loan terms or notes"
              className="min-h-[38px]"
            />
          </div>
        </div>

        {/* Terms Summary Banner */}
        <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-3 lg:grid-cols-6">
          <div>
            <p className="text-[11px] font-medium text-slate-500">Principal Amount</p>
            <p className="mt-0.5 text-sm font-bold tabular-nums text-slate-900">
              {formatCurrency(parsedPrincipal)}
            </p>
          </div>
          <div>
            <p className="text-[11px] font-medium text-slate-500">Document Charge</p>
            <p className="mt-0.5 text-sm font-bold tabular-nums text-amber-700">
              {formatCurrency(parsedDocCharge)}
            </p>
          </div>
          <div>
            <p className="text-[11px] font-medium text-slate-500">Net Given to Customer</p>
            <p className="mt-0.5 text-sm font-bold tabular-nums text-[#142744]">
              {formatCurrency(netDisbursed)}
            </p>
          </div>
          <div>
            <p className="text-[11px] font-medium text-slate-500">Total Interest</p>
            <p className="mt-0.5 text-sm font-bold tabular-nums text-slate-900">
              {formatCurrency(calculation.totalInterest)}
            </p>
          </div>
          <div>
            <p className="text-[11px] font-medium text-slate-500">Total Repayment</p>
            <p className="mt-0.5 text-sm font-bold tabular-nums text-emerald-700">
              {formatCurrency(calculation.totalRepaymentAmount)}
            </p>
          </div>
          <div>
            <p className="text-[11px] font-medium text-slate-500">
              {loanType === 'weekly' ? 'Weekly' : 'Monthly'} EMI
            </p>
            <p className="mt-0.5 text-sm font-bold tabular-nums text-blue-700">
              {formatCurrency(calculation.installmentAmount)}
            </p>
          </div>
        </div>

        {/* Schedule Preview */}
        {calculation.schedule.length > 0 && (
          <div className="max-h-56 overflow-y-auto rounded-lg border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-3 py-2 font-semibold">#</th>
                  <th className="px-3 py-2 font-semibold">Due Date</th>
                  <th className="px-3 py-2 text-right font-semibold">Principal</th>
                  <th className="px-3 py-2 text-right font-semibold">Interest</th>
                  <th className="px-3 py-2 text-right font-semibold">Installment</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {calculation.schedule.map((row) => (
                  <tr key={row.installment_number}>
                    <td className="px-3 py-2 font-mono">{row.installment_number}</td>
                    <td className="px-3 py-2">{formatDate(row.due_date)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{formatCurrency(row.principal_due)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{formatCurrency(row.interest_due)}</td>
                    <td className="px-3 py-2 text-right font-semibold tabular-nums">
                      {formatCurrency(row.total_due)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
          <Button type="button" variant="outline" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button type="submit" disabled={submitting}>
            {submitting ? 'Creating Loan...' : 'Approve & Disburse Loan'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
