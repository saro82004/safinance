'use client';

import * as React from 'react';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';
import type { LoanInstallment } from '@/types/database';
import { formatCurrency } from '@/lib/utils';
import { Modal } from '@/components/ui/modal';
import { Button } from '@/components/ui/button';
import { Input, Label, Textarea } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';

export function EditFineModal({
  open,
  onClose,
  installment,
  loanCode,
  onSuccess,
}: {
  open: boolean;
  onClose: () => void;
  installment: LoanInstallment | null;
  loanCode?: string;
  onSuccess: () => void;
}) {
  const [newFine, setNewFine] = React.useState('0');
  const [reason, setReason] = React.useState('');
  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    if (open && installment) {
      setNewFine(String(Number(installment.fine_amount ?? 0)));
      setReason('');
      setConfirmOpen(false);
    }
  }, [open, installment]);

  if (!installment) return null;

  const currentFine = Number(installment.fine_amount ?? 0);
  const finePaid = Number(installment.fine_paid ?? 0);
  const parsedNewFine = parseFloat(newFine);

  const handleRequestSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (Number.isNaN(parsedNewFine) || parsedNewFine < 0) {
      toast.error('Enter a valid non-negative fine amount');
      return;
    }
    if (parsedNewFine < finePaid) {
      toast.error(`Fine cannot be less than already paid fine (${formatCurrency(finePaid)})`);
      return;
    }
    if (!reason.trim()) {
      toast.error('Please provide a reason for modifying the fine');
      return;
    }
    setConfirmOpen(true);
  };

  const handleConfirmSave = async () => {
    setSaving(true);
    const supabase = createClient();
    const { error } = await supabase.rpc('manual_update_installment_fine', {
      p_installment_id: installment.id,
      p_new_fine: parsedNewFine,
      p_reason: reason.trim(),
    });
    setSaving(false);

    if (error) {
      toast.error(error.message);
      setConfirmOpen(false);
      return;
    }

    toast.success(
      parsedNewFine === 0
        ? 'Fine waived and outstanding balance updated'
        : `Fine updated to ${formatCurrency(parsedNewFine)} and locked from auto-overwrite`
    );
    setConfirmOpen(false);
    onSuccess();
    onClose();
  };

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title={`Edit Overdue Fine — ${loanCode ?? ''} #${installment.installment_number}`}
        description="Manual fine changes update the outstanding balance immediately and are never overwritten by automatic sync."
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleRequestSave} className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs space-y-1.5">
            <div className="flex justify-between">
              <span className="text-slate-500">Original Installment</span>
              <span className="font-semibold tabular-nums">
                {formatCurrency(installment.total_due)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Current Fine</span>
              <span className="font-bold tabular-nums text-red-600">
                {formatCurrency(currentFine)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Fine Source</span>
              <Badge variant={installment.fine_source === 'manual' ? 'purple' : 'warning'}>
                {installment.fine_source === 'manual'
                  ? 'Manually Modified'
                  : installment.fine_source === 'auto'
                    ? 'Auto-generated'
                    : 'No Fine'}
              </Badge>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <Label className="mb-0">New Fine Amount (₹) *</Label>
              <button
                type="button"
                onClick={() => setNewFine(String(finePaid))}
                className="text-[11px] font-semibold text-blue-700 hover:underline cursor-pointer"
              >
                {finePaid === 0 ? 'Waive Fine (₹0)' : `Set to Paid (${formatCurrency(finePaid)})`}
              </button>
            </div>
            <Input
              type="number"
              step="0.01"
              min={finePaid}
              required
              value={newFine}
              onChange={(e) => setNewFine(e.target.value)}
            />
          </div>

          <div>
            <Label>Reason for Change *</Label>
            <Textarea
              required
              placeholder="e.g. Customer requested waiver / Custom late fee agreed"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit">Save Changes</Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={handleConfirmSave}
        loading={saving}
        destructive={false}
        title="Confirm Fine Modification?"
        description={`Change fine from ${formatCurrency(currentFine)} to ${formatCurrency(
          Number.isNaN(parsedNewFine) ? 0 : parsedNewFine
        )}? This will immediately recalculate the loan outstanding balance and record an audit entry.`}
        confirmLabel="Confirm & Save"
      />
    </>
  );
}
