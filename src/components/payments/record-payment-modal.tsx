'use client';

import * as React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';
import type { Loan, LoanInstallment } from '@/types/database';
import { formatCurrency, toISODate } from '@/lib/utils';
import { Modal } from '@/components/ui/modal';
import { Button } from '@/components/ui/button';
import { Input, Label, Select, Textarea } from '@/components/ui/input';

const paymentSchema = z.object({
  payment_date: z.string().min(1, 'Payment date is required'),
  payment_amount: z.coerce.number().positive('Amount must be greater than 0'),
  payment_mode: z.enum(['Cash', 'UPI', 'Bank Transfer']),
  transaction_reference: z.string().trim().optional(),
  collected_by: z.string().trim().min(2, 'Collector name is required'),
  remarks: z.string().trim().optional(),
});

type PaymentFormValues = z.infer<typeof paymentSchema>;

export function RecordPaymentModal({
  open,
  onClose,
  loan,
  installment,
  onSuccess,
}: {
  open: boolean;
  onClose: () => void;
  loan: Loan | null;
  installment?: LoanInstallment | null;
  onSuccess: () => void;
}) {
  const [submitting, setSubmitting] = React.useState(false);
  const [idempotencyKey, setIdempotencyKey] = React.useState<string>(() => crypto.randomUUID());

  const suggestedAmount = React.useMemo(() => {
    if (!loan) return 0;
    if (installment) {
      const dueWithFine = Number(installment.total_due) + Number(installment.fine_amount ?? 0);
      return Math.max(0, dueWithFine - Number(installment.paid_amount));
    }
    return Math.min(Number(loan.installment_amount), Number(loan.outstanding_amount));
  }, [loan, installment]);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<PaymentFormValues>({
    resolver: zodResolver(paymentSchema) as never,
    defaultValues: {
      payment_date: toISODate(new Date()),
      payment_amount: suggestedAmount,
      payment_mode: 'Cash',
      transaction_reference: '',
      collected_by: 'Admin',
      remarks: '',
    },
  });

  React.useEffect(() => {
    if (open && loan) {
      setIdempotencyKey(crypto.randomUUID());
      reset({
        payment_date: toISODate(new Date()),
        payment_amount: Number(suggestedAmount.toFixed(2)),
        payment_mode: 'Cash',
        transaction_reference: '',
        collected_by: 'Admin',
        remarks: '',
      });
    }
  }, [open, loan, suggestedAmount, reset]);

  if (!loan) return null;

  const onSubmit = async (values: PaymentFormValues) => {
    if (values.payment_amount > Number(loan.outstanding_amount)) {
      toast.error(
        `Amount cannot exceed outstanding balance (${formatCurrency(loan.outstanding_amount)})`
      );
      return;
    }

    setSubmitting(true);
    const supabase = createClient();

    try {
      const { error } = await supabase.rpc('record_loan_payment', {
        p_loan_id: loan.id,
        p_installment_id: installment?.id ?? null,
        p_payment_date: values.payment_date,
        p_payment_amount: values.payment_amount,
        p_payment_mode: values.payment_mode,
        p_transaction_reference: values.transaction_reference || null,
        p_collected_by: values.collected_by,
        p_remarks: values.remarks || null,
        p_idempotency_key: idempotencyKey,
      });

      if (error) throw new Error(error.message);

      toast.success('Payment recorded & balances updated atomically');
      onSuccess();
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to record payment');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Record Payment — ${loan.loan_code}`}
      description={`Outstanding Balance: ${formatCurrency(loan.outstanding_amount)}${
        installment ? ` · Installment #${installment.installment_number}` : ''
      }`}
      maxWidthClass="max-w-lg"
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <div className="rounded-lg border border-blue-100 bg-blue-50/70 p-3 text-xs text-blue-900">
          Payments are allocated automatically in order: <strong>Overdue Fine</strong> →{' '}
          <strong>Interest</strong> → <strong>Principal</strong> inside a single database transaction.
        </div>
        {installment && Number(installment.fine_amount ?? 0) > 0 && (
          <div className="rounded-lg border border-red-200 bg-red-50/70 p-3 text-xs text-red-900 flex justify-between">
            <span>
              Installment: {formatCurrency(installment.total_due)} + Fine:{' '}
              <strong>{formatCurrency(installment.fine_amount)}</strong>
            </span>
            <span className="font-bold">
              Remaining: {formatCurrency(suggestedAmount)}
            </span>
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <Label>Payment Date *</Label>
            <Input type="date" {...register('payment_date')} />
            {errors.payment_date && (
              <p className="mt-1 text-xs text-red-600">{errors.payment_date.message}</p>
            )}
          </div>
          <div>
            <Label>Payment Amount (₹) *</Label>
            <Input type="number" step="0.01" min="0.01" {...register('payment_amount')} />
            {errors.payment_amount && (
              <p className="mt-1 text-xs text-red-600">{errors.payment_amount.message}</p>
            )}
          </div>

          <div>
            <Label>Payment Mode *</Label>
            <Select {...register('payment_mode')}>
              <option value="Cash">Cash</option>
              <option value="UPI">UPI</option>
              <option value="Bank Transfer">Bank Transfer</option>
            </Select>
          </div>
          <div>
            <Label>Transaction Reference</Label>
            <Input {...register('transaction_reference')} placeholder="UPI / UTR / Ref #" />
          </div>

          <div className="sm:col-span-2">
            <Label>Collected By *</Label>
            <Input {...register('collected_by')} placeholder="Admin or collector name" />
            {errors.collected_by && (
              <p className="mt-1 text-xs text-red-600">{errors.collected_by.message}</p>
            )}
          </div>

          <div className="sm:col-span-2">
            <Label>Remarks</Label>
            <Textarea {...register('remarks')} placeholder="Optional notes" />
          </div>
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
          <Button type="button" variant="outline" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button type="submit" variant="success" disabled={submitting}>
            {submitting ? 'Recording...' : 'Confirm Payment'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
