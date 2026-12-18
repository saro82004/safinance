-- ============================================================================
-- 008: Automatic & Manual Overdue Fine Calculation and Management System
-- Preserves all existing customers, loans, installments, and payments.
-- ============================================================================

-- 1. finance_settings table (Admin-configurable fine policy)
CREATE TABLE IF NOT EXISTS public.finance_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  fine_type TEXT NOT NULL DEFAULT 'percentage' CHECK (fine_type IN ('percentage', 'fixed')),
  fine_value NUMERIC(14, 4) NOT NULL DEFAULT 1.0000 CHECK (fine_value >= 0),
  calculation_method TEXT NOT NULL DEFAULT 'on_overdue_principal' CHECK (
    calculation_method IN ('on_overdue_principal', 'on_installment_balance', 'on_loan_principal')
  ),
  grace_period_days INTEGER NOT NULL DEFAULT 0 CHECK (grace_period_days >= 0),
  frequency TEXT NOT NULL DEFAULT 'one_time' CHECK (frequency IN ('one_time', 'daily')),
  max_fine_limit NUMERIC(14, 2) CHECK (max_fine_limit IS NULL OR max_fine_limit >= 0),
  effective_date DATE NOT NULL DEFAULT CURRENT_DATE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  updated_by UUID REFERENCES public.admin_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_finance_settings_updated_at ON public.finance_settings;
CREATE TRIGGER trg_finance_settings_updated_at
  BEFORE UPDATE ON public.finance_settings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Seed default policy (1% one-time on overdue principal, 0 grace days) if empty
INSERT INTO public.finance_settings (
  fine_type, fine_value, calculation_method, grace_period_days, frequency, max_fine_limit, effective_date, is_active
)
SELECT 'percentage', 1.0000, 'on_overdue_principal', 0, 'one_time', NULL, CURRENT_DATE, TRUE
WHERE NOT EXISTS (SELECT 1 FROM public.finance_settings);

-- 2. Extend loan_installments for fine tracking & manual lock
ALTER TABLE public.loan_installments
  ADD COLUMN IF NOT EXISTS fine_amount NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (fine_amount >= 0),
  ADD COLUMN IF NOT EXISTS fine_paid NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (fine_paid >= 0),
  ADD COLUMN IF NOT EXISTS fine_source TEXT NOT NULL DEFAULT 'none' CHECK (fine_source IN ('none', 'auto', 'manual')),
  ADD COLUMN IF NOT EXISTS fine_locked BOOLEAN NOT NULL DEFAULT FALSE;

-- 3. Extend loans for fine totals
ALTER TABLE public.loans
  ADD COLUMN IF NOT EXISTS total_fine NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (total_fine >= 0),
  ADD COLUMN IF NOT EXISTS fine_collected NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (fine_collected >= 0);

-- 4. Extend payments for fine component & immutable receipt snapshot
ALTER TABLE public.payments
  ADD COLUMN IF NOT EXISTS fine_component NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (fine_component >= 0),
  ADD COLUMN IF NOT EXISTS receipt_snapshot JSONB;

-- 5. overdue_fines table (Permanent audit/history of auto & manual fine changes)
CREATE TABLE IF NOT EXISTS public.overdue_fines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  loan_id UUID NOT NULL REFERENCES public.loans(id) ON DELETE CASCADE,
  installment_id UUID NOT NULL REFERENCES public.loan_installments(id) ON DELETE CASCADE,
  action_type TEXT NOT NULL CHECK (action_type IN ('auto_applied', 'manual_edit', 'waived')),
  previous_fine_amount NUMERIC(14, 2) NOT NULL DEFAULT 0,
  updated_fine_amount NUMERIC(14, 2) NOT NULL DEFAULT 0,
  difference_amount NUMERIC(14, 2) NOT NULL DEFAULT 0,
  fine_source TEXT NOT NULL CHECK (fine_source IN ('auto', 'manual')),
  reason TEXT,
  admin_id UUID REFERENCES public.admin_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_overdue_fines_customer_id ON public.overdue_fines (customer_id);
CREATE INDEX IF NOT EXISTS idx_overdue_fines_loan_id ON public.overdue_fines (loan_id);
CREATE INDEX IF NOT EXISTS idx_overdue_fines_installment_id ON public.overdue_fines (installment_id);
CREATE INDEX IF NOT EXISTS idx_overdue_fines_created_at ON public.overdue_fines (created_at DESC);

-- 6. Allow 'fine_income' in finance_transactions
ALTER TABLE public.finance_transactions
  DROP CONSTRAINT IF EXISTS finance_transactions_transaction_type_check;

ALTER TABLE public.finance_transactions
  ADD CONSTRAINT finance_transactions_transaction_type_check CHECK (
    transaction_type IN (
      'capital_in',
      'capital_out',
      'loan_disbursement',
      'principal_collection',
      'interest_income',
      'document_charge',
      'fine_income',
      'expense',
      'payment_reversal'
    )
  );

-- 7. Enable RLS on new tables
ALTER TABLE public.finance_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.overdue_fines ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Active admins can manage finance settings" ON public.finance_settings;
CREATE POLICY "Active admins can manage finance settings"
  ON public.finance_settings FOR ALL
  TO authenticated
  USING (public.is_active_admin())
  WITH CHECK (public.is_active_admin());

DROP POLICY IF EXISTS "Active admins can view overdue fines" ON public.overdue_fines;
CREATE POLICY "Active admins can view overdue fines"
  ON public.overdue_fines FOR SELECT
  TO authenticated
  USING (public.is_active_admin());

DROP POLICY IF EXISTS "Active admins can insert overdue fines" ON public.overdue_fines;
CREATE POLICY "Active admins can insert overdue fines"
  ON public.overdue_fines FOR INSERT
  TO authenticated
  WITH CHECK (public.is_active_admin());

-- ============================================================================
-- 8. RPC: sync_overdue_fines
-- Automatically identifies overdue installments, updates status to 'overdue',
-- applies configured fine without duplicating or overwriting manual edits.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.sync_overdue_fines(
  p_customer_id UUID DEFAULT NULL,
  p_loan_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_id UUID := auth.uid();
  v_policy RECORD;
  v_inst RECORD;
  v_days_overdue INTEGER;
  v_base_amount NUMERIC(14, 2);
  v_unit_fine NUMERIC(14, 2);
  v_target_fine NUMERIC(14, 2);
  v_diff NUMERIC(14, 2);
  v_updated_count INTEGER := 0;
  v_total_added NUMERIC(14, 2) := 0;
BEGIN
  IF NOT public.is_active_admin() THEN
    RAISE EXCEPTION 'Unauthorized: active admin required';
  END IF;

  SELECT * INTO v_policy
  FROM public.finance_settings
  WHERE is_active = TRUE
  ORDER BY updated_at DESC
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('updated_count', 0, 'total_fine_added', 0);
  END IF;

  FOR v_inst IN
    SELECT
      li.*,
      l.principal_amount AS loan_principal,
      l.status AS loan_status
    FROM public.loan_installments li
    JOIN public.loans l ON l.id = li.loan_id
    WHERE li.status IN ('pending', 'partial', 'overdue')
      AND li.paid_amount < (li.total_due + li.fine_amount)
      AND l.status IN ('active', 'overdue')
      AND li.due_date < CURRENT_DATE
      AND (p_customer_id IS NULL OR li.customer_id = p_customer_id)
      AND (p_loan_id IS NULL OR li.loan_id = p_loan_id)
    FOR UPDATE OF li
  LOOP
    -- Mark installment as overdue if past due_date
    IF v_inst.status <> 'overdue' THEN
      UPDATE public.loan_installments
      SET status = 'overdue'
      WHERE id = v_inst.id;
    END IF;

    -- Skip fine calculation if within grace period, before effective_date, or manually locked
    v_days_overdue := (CURRENT_DATE - (v_inst.due_date + v_policy.grace_period_days));
    IF v_days_overdue <= 0 OR v_inst.due_date < v_policy.effective_date OR v_inst.fine_locked = TRUE THEN
      CONTINUE;
    END IF;

    -- Never duplicate a one-time fine if already auto-applied
    IF v_policy.frequency = 'one_time' AND v_inst.fine_source = 'auto' THEN
      CONTINUE;
    END IF;

    -- Determine base amount
    IF v_policy.calculation_method = 'on_overdue_principal' THEN
      v_base_amount := GREATEST(0, v_inst.principal_due - v_inst.principal_paid);
    ELSIF v_policy.calculation_method = 'on_installment_balance' THEN
      v_base_amount := GREATEST(0, v_inst.total_due - GREATEST(0, v_inst.paid_amount - v_inst.fine_paid));
    ELSE
      v_base_amount := v_inst.loan_principal;
    END IF;

    IF v_policy.fine_type = 'percentage' THEN
      v_unit_fine := ROUND(v_base_amount * (v_policy.fine_value / 100.0), 2);
    ELSE
      v_unit_fine := ROUND(v_policy.fine_value, 2);
    END IF;

    IF v_policy.frequency = 'daily' THEN
      v_target_fine := ROUND(v_unit_fine * v_days_overdue, 2);
    ELSE
      v_target_fine := v_unit_fine;
    END IF;

    IF v_policy.max_fine_limit IS NOT NULL AND v_policy.max_fine_limit > 0 THEN
      v_target_fine := LEAST(v_target_fine, v_policy.max_fine_limit);
    END IF;

    v_target_fine := GREATEST(v_target_fine, v_inst.fine_paid);

    IF v_target_fine > v_inst.fine_amount THEN
      v_diff := ROUND(v_target_fine - v_inst.fine_amount, 2);

      UPDATE public.loan_installments
      SET
        fine_amount = v_target_fine,
        fine_source = 'auto'
      WHERE id = v_inst.id;

      UPDATE public.loans
      SET
        total_fine = total_fine + v_diff,
        outstanding_amount = outstanding_amount + v_diff,
        status = CASE WHEN status = 'active' THEN 'overdue' ELSE status END
      WHERE id = v_inst.loan_id;

      INSERT INTO public.overdue_fines (
        customer_id, loan_id, installment_id,
        action_type, previous_fine_amount, updated_fine_amount, difference_amount,
        fine_source, reason, admin_id
      ) VALUES (
        v_inst.customer_id, v_inst.loan_id, v_inst.id,
        'auto_applied', v_inst.fine_amount, v_target_fine, v_diff,
        'auto',
        'Automatic ' || v_policy.frequency || ' overdue fine (' || v_days_overdue || 'd overdue)',
        v_admin_id
      );

      v_updated_count := v_updated_count + 1;
      v_total_added := v_total_added + v_diff;
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'updated_count', v_updated_count,
    'total_fine_added', v_total_added
  );
END;
$$;

-- ============================================================================
-- 9. RPC: manual_update_installment_fine
-- Allows authorized admins to increase, decrease, customize, or waive fines.
-- Locks the installment against auto-overwrite and logs permanent history.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.manual_update_installment_fine(
  p_installment_id UUID,
  p_new_fine NUMERIC,
  p_reason TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_id UUID := auth.uid();
  v_inst RECORD;
  v_loan RECORD;
  v_new_fine NUMERIC(14, 2);
  v_diff NUMERIC(14, 2);
  v_action TEXT;
BEGIN
  IF NOT public.is_active_admin() THEN
    RAISE EXCEPTION 'Unauthorized: active admin required';
  END IF;

  v_new_fine := ROUND(COALESCE(p_new_fine, 0), 2);
  IF v_new_fine < 0 THEN
    RAISE EXCEPTION 'Fine amount cannot be negative';
  END IF;

  SELECT * INTO v_inst
  FROM public.loan_installments
  WHERE id = p_installment_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Installment not found';
  END IF;

  IF v_new_fine < v_inst.fine_paid THEN
    RAISE EXCEPTION 'Fine cannot be reduced below already paid fine (%)', v_inst.fine_paid;
  END IF;

  SELECT * INTO v_loan
  FROM public.loans
  WHERE id = v_inst.loan_id
  FOR UPDATE;

  v_diff := ROUND(v_new_fine - v_inst.fine_amount, 2);
  v_action := CASE WHEN v_new_fine = 0 THEN 'waived' ELSE 'manual_edit' END;

  UPDATE public.loan_installments
  SET
    fine_amount = v_new_fine,
    fine_source = 'manual',
    fine_locked = TRUE,
    status = CASE
      WHEN paid_amount >= (total_due + v_new_fine) THEN 'paid'
      WHEN due_date < CURRENT_DATE THEN 'overdue'
      WHEN paid_amount > 0 THEN 'partial'
      ELSE 'pending'
    END
  WHERE id = v_inst.id;

  UPDATE public.loans
  SET
    total_fine = GREATEST(0, total_fine + v_diff),
    outstanding_amount = GREATEST(0, outstanding_amount + v_diff),
    status = CASE
      WHEN GREATEST(0, outstanding_amount + v_diff) = 0 THEN 'completed'
      WHEN status = 'completed' THEN 'active'
      ELSE status
    END,
    closed_at = CASE
      WHEN GREATEST(0, outstanding_amount + v_diff) = 0 THEN NOW()
      ELSE NULL
    END
  WHERE id = v_loan.id;

  INSERT INTO public.overdue_fines (
    customer_id, loan_id, installment_id,
    action_type, previous_fine_amount, updated_fine_amount, difference_amount,
    fine_source, reason, admin_id
  ) VALUES (
    v_inst.customer_id, v_inst.loan_id, v_inst.id,
    v_action, v_inst.fine_amount, v_new_fine, v_diff,
    'manual', COALESCE(NULLIF(TRIM(p_reason), ''), 'Manual admin adjustment'), v_admin_id
  );

  INSERT INTO public.audit_logs (
    actor_id, action, entity_type, entity_id, metadata
  ) VALUES (
    v_admin_id,
    'manual_fine_update',
    'loan_installment',
    v_inst.id,
    jsonb_build_object(
      'loan_code', v_loan.loan_code,
      'installment_number', v_inst.installment_number,
      'previous_fine', v_inst.fine_amount,
      'updated_fine', v_new_fine,
      'difference', v_diff,
      'reason', p_reason
    )
  );

  RETURN TRUE;
END;
$$;

-- ============================================================================
-- 10. Update record_loan_payment to allocate Fines + Interest + Principal
-- and store an immutable receipt_snapshot on the payment record.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.record_loan_payment(
  p_loan_id UUID,
  p_installment_id UUID,
  p_payment_date DATE,
  p_payment_amount NUMERIC,
  p_payment_mode TEXT,
  p_transaction_reference TEXT,
  p_collected_by TEXT,
  p_remarks TEXT,
  p_idempotency_key UUID
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_id UUID := auth.uid();
  v_existing_payment_id UUID;
  v_loan RECORD;
  v_customer RECORD;
  v_remaining NUMERIC(14, 2);
  v_inst RECORD;
  v_inst_total_due NUMERIC(14, 2);
  v_inst_remaining NUMERIC(14, 2);
  v_apply NUMERIC(14, 2);
  v_fine_rem NUMERIC(14, 2);
  v_fine_apply NUMERIC(14, 2);
  v_interest_rem NUMERIC(14, 2);
  v_interest_apply NUMERIC(14, 2);
  v_principal_apply NUMERIC(14, 2);
  v_total_fine_applied NUMERIC(14, 2) := 0;
  v_total_principal_applied NUMERIC(14, 2) := 0;
  v_total_interest_applied NUMERIC(14, 2) := 0;
  v_new_paid NUMERIC(14, 2);
  v_new_status TEXT;
  v_payment_id UUID;
  v_first_inst_id UUID := p_installment_id;
  v_first_inst_number INTEGER := NULL;
  v_first_inst_amount NUMERIC(14, 2) := 0;
  v_first_fine_source TEXT := 'none';
  v_overdue_principal NUMERIC(14, 2) := 0;
  v_overdue_fine NUMERIC(14, 2) := 0;
  v_new_outstanding NUMERIC(14, 2);
  v_snapshot JSONB;
BEGIN
  IF NOT public.is_active_admin() THEN
    RAISE EXCEPTION 'Unauthorized: active admin required';
  END IF;

  IF p_payment_amount <= 0 THEN
    RAISE EXCEPTION 'Payment amount must be greater than zero';
  END IF;

  SELECT id INTO v_existing_payment_id
  FROM public.payments
  WHERE idempotency_key = p_idempotency_key;

  IF v_existing_payment_id IS NOT NULL THEN
    RETURN v_existing_payment_id;
  END IF;

  SELECT * INTO v_loan
  FROM public.loans
  WHERE id = p_loan_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Loan not found';
  END IF;

  SELECT * INTO v_customer
  FROM public.customers
  WHERE id = v_loan.customer_id;

  IF v_loan.status IN ('completed', 'closed') OR v_loan.outstanding_amount <= 0 THEN
    RAISE EXCEPTION 'Loan is already completed or closed';
  END IF;

  IF p_payment_amount > v_loan.outstanding_amount THEN
    RAISE EXCEPTION 'Payment amount (%) exceeds outstanding balance (%)', p_payment_amount, v_loan.outstanding_amount;
  END IF;

  -- Snapshot overdue principal & fine before applying this payment
  SELECT
    COALESCE(SUM(GREATEST(0, principal_due - principal_paid)), 0),
    COALESCE(SUM(GREATEST(0, fine_amount - fine_paid)), 0)
  INTO v_overdue_principal, v_overdue_fine
  FROM public.loan_installments
  WHERE loan_id = p_loan_id
    AND paid_amount < (total_due + fine_amount)
    AND (due_date < CURRENT_DATE OR status = 'overdue' OR id = p_installment_id);

  v_remaining := p_payment_amount;

  FOR v_inst IN
    SELECT *
    FROM public.loan_installments
    WHERE loan_id = p_loan_id
      AND paid_amount < (total_due + fine_amount)
    ORDER BY
      CASE WHEN p_installment_id IS NOT NULL AND id = p_installment_id THEN 0 ELSE 1 END,
      installment_number ASC
    FOR UPDATE
  LOOP
    EXIT WHEN v_remaining <= 0;

    IF v_first_inst_id IS NULL OR v_first_inst_number IS NULL THEN
      v_first_inst_id := v_inst.id;
      v_first_inst_number := v_inst.installment_number;
      v_first_inst_amount := v_inst.total_due;
      v_first_fine_source := v_inst.fine_source;
    END IF;

    v_inst_total_due := v_inst.total_due + v_inst.fine_amount;
    v_inst_remaining := v_inst_total_due - v_inst.paid_amount;
    v_apply := LEAST(v_remaining, v_inst_remaining);

    -- Allocate Fine first, then Interest, then Principal
    v_fine_rem := GREATEST(0, v_inst.fine_amount - v_inst.fine_paid);
    v_fine_apply := LEAST(v_apply, v_fine_rem);

    v_interest_rem := GREATEST(0, v_inst.interest_due - v_inst.interest_paid);
    v_interest_apply := LEAST(v_apply - v_fine_apply, v_interest_rem);

    v_principal_apply := v_apply - v_fine_apply - v_interest_apply;

    v_new_paid := v_inst.paid_amount + v_apply;
    IF v_new_paid >= v_inst_total_due THEN
      v_new_status := 'paid';
    ELSE
      v_new_status := 'partial';
    END IF;

    UPDATE public.loan_installments
    SET
      paid_amount = v_new_paid,
      fine_paid = fine_paid + v_fine_apply,
      interest_paid = interest_paid + v_interest_apply,
      principal_paid = principal_paid + v_principal_apply,
      status = v_new_status,
      paid_at = CASE WHEN v_new_status = 'paid' THEN NOW() ELSE paid_at END
    WHERE id = v_inst.id;

    v_total_fine_applied := v_total_fine_applied + v_fine_apply;
    v_total_interest_applied := v_total_interest_applied + v_interest_apply;
    v_total_principal_applied := v_total_principal_applied + v_principal_apply;
    v_remaining := v_remaining - v_apply;
  END LOOP;

  v_new_outstanding := GREATEST(0, v_loan.outstanding_amount - p_payment_amount);

  v_snapshot := jsonb_build_object(
    'customer_name', v_customer.full_name,
    'customer_code', v_customer.customer_code,
    'customer_phone', v_customer.mobile_number,
    'loan_code', v_loan.loan_code,
    'loan_type', v_loan.loan_type,
    'loan_amount', v_loan.principal_amount,
    'total_duration', v_loan.duration,
    'installment_number', v_first_inst_number,
    'installment_amount', COALESCE(NULLIF(v_first_inst_amount, 0), v_loan.installment_amount),
    'previous_outstanding', v_loan.outstanding_amount,
    'overdue_principal', v_overdue_principal,
    'overdue_fine', v_total_fine_applied,
    'fine_charged_total', v_overdue_fine,
    'fine_type', CASE
      WHEN v_total_fine_applied = 0 AND v_overdue_fine = 0 THEN 'none'
      WHEN v_first_fine_source = 'manual' THEN 'Manually Modified'
      ELSE 'Automatically Calculated'
    END,
    'total_payable', v_loan.outstanding_amount,
    'amount_received', p_payment_amount,
    'remaining_balance', v_new_outstanding,
    'payment_status', CASE
      WHEN v_new_outstanding = 0 THEN 'Paid'
      WHEN p_payment_amount < v_loan.outstanding_amount THEN 'Partial Payment'
      ELSE 'Paid'
    END,
    'collected_by', p_collected_by
  );

  INSERT INTO public.payments (
    idempotency_key,
    customer_id,
    loan_id,
    installment_id,
    payment_date,
    payment_amount,
    principal_component,
    interest_component,
    fine_component,
    payment_mode,
    transaction_reference,
    collected_by,
    remarks,
    receipt_snapshot,
    status,
    created_by
  ) VALUES (
    p_idempotency_key,
    v_loan.customer_id,
    p_loan_id,
    v_first_inst_id,
    p_payment_date,
    p_payment_amount,
    v_total_principal_applied,
    v_total_interest_applied,
    v_total_fine_applied,
    p_payment_mode,
    NULLIF(TRIM(p_transaction_reference), ''),
    p_collected_by,
    NULLIF(TRIM(p_remarks), ''),
    v_snapshot,
    'completed',
    v_admin_id
  )
  RETURNING id INTO v_payment_id;

  UPDATE public.loans
  SET
    amount_collected = amount_collected + p_payment_amount,
    principal_collected = principal_collected + v_total_principal_applied,
    interest_collected = interest_collected + v_total_interest_applied,
    fine_collected = fine_collected + v_total_fine_applied,
    outstanding_amount = v_new_outstanding,
    status = CASE WHEN v_new_outstanding = 0 THEN 'completed' ELSE 'active' END,
    closed_at = CASE WHEN v_new_outstanding = 0 THEN NOW() ELSE closed_at END
  WHERE id = p_loan_id;

  IF v_total_principal_applied > 0 THEN
    INSERT INTO public.finance_transactions (
      transaction_date, transaction_type, direction, amount, payment_mode,
      reference_type, reference_id, description, created_by
    ) VALUES (
      p_payment_date, 'principal_collection', 'inflow', v_total_principal_applied, p_payment_mode,
      'payment', v_payment_id, 'Principal collection for ' || v_loan.loan_code, v_admin_id
    );
  END IF;

  IF v_total_interest_applied > 0 THEN
    INSERT INTO public.finance_transactions (
      transaction_date, transaction_type, direction, amount, payment_mode,
      reference_type, reference_id, description, created_by
    ) VALUES (
      p_payment_date, 'interest_income', 'inflow', v_total_interest_applied, p_payment_mode,
      'payment', v_payment_id, 'Interest income for ' || v_loan.loan_code, v_admin_id
    );
  END IF;

  IF v_total_fine_applied > 0 THEN
    INSERT INTO public.finance_transactions (
      transaction_date, transaction_type, direction, amount, payment_mode,
      reference_type, reference_id, description, created_by
    ) VALUES (
      p_payment_date, 'fine_income', 'inflow', v_total_fine_applied, p_payment_mode,
      'payment', v_payment_id, 'Overdue fine collection for ' || v_loan.loan_code, v_admin_id
    );
  END IF;

  INSERT INTO public.audit_logs (
    actor_id, action, entity_type, entity_id, metadata
  ) VALUES (
    v_admin_id,
    'record_payment',
    'payment',
    v_payment_id,
    jsonb_build_object(
      'loan_id', p_loan_id,
      'loan_code', v_loan.loan_code,
      'payment_amount', p_payment_amount,
      'principal_component', v_total_principal_applied,
      'interest_component', v_total_interest_applied,
      'fine_component', v_total_fine_applied,
      'payment_mode', p_payment_mode
    )
  );

  RETURN v_payment_id;
END;
$$;

-- ============================================================================
-- 11. Update void_loan_payment to also reverse fine_paid & fine_collected
-- ============================================================================
CREATE OR REPLACE FUNCTION public.void_loan_payment(
  p_payment_id UUID,
  p_reason TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_id UUID := auth.uid();
  v_payment RECORD;
  v_loan RECORD;
  v_rem NUMERIC(14, 2);
  v_inst RECORD;
  v_rev_apply NUMERIC(14, 2);
  v_rev_principal NUMERIC(14, 2);
  v_rev_interest NUMERIC(14, 2);
  v_rev_fine NUMERIC(14, 2);
  v_new_paid NUMERIC(14, 2);
BEGIN
  IF NOT public.is_active_admin() THEN
    RAISE EXCEPTION 'Unauthorized: active admin required';
  END IF;

  SELECT * INTO v_payment
  FROM public.payments
  WHERE id = p_payment_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payment not found';
  END IF;

  IF v_payment.status = 'voided' THEN
    RAISE EXCEPTION 'Payment is already voided';
  END IF;

  SELECT * INTO v_loan
  FROM public.loans
  WHERE id = v_payment.loan_id
  FOR UPDATE;

  v_rem := v_payment.payment_amount;

  FOR v_inst IN
    SELECT *
    FROM public.loan_installments
    WHERE loan_id = v_payment.loan_id
      AND paid_amount > 0
    ORDER BY installment_number DESC
    FOR UPDATE
  LOOP
    EXIT WHEN v_rem <= 0;

    v_rev_apply := LEAST(v_rem, v_inst.paid_amount);
    v_rev_principal := LEAST(v_rev_apply, v_inst.principal_paid);
    v_rev_interest := LEAST(v_rev_apply - v_rev_principal, v_inst.interest_paid);
    v_rev_fine := v_rev_apply - v_rev_principal - v_rev_interest;
    v_new_paid := v_inst.paid_amount - v_rev_apply;

    UPDATE public.loan_installments
    SET
      paid_amount = v_new_paid,
      principal_paid = GREATEST(0, principal_paid - v_rev_principal),
      interest_paid = GREATEST(0, interest_paid - v_rev_interest),
      fine_paid = GREATEST(0, fine_paid - v_rev_fine),
      status = CASE
        WHEN v_new_paid = 0 AND due_date < CURRENT_DATE THEN 'overdue'
        WHEN v_new_paid = 0 THEN 'pending'
        ELSE 'partial'
      END,
      paid_at = CASE WHEN v_new_paid < (total_due + fine_amount) THEN NULL ELSE paid_at END
    WHERE id = v_inst.id;

    v_rem := v_rem - v_rev_apply;
  END LOOP;

  UPDATE public.payments
  SET
    status = 'voided',
    voided_at = NOW(),
    void_reason = p_reason,
    voided_by = v_admin_id
  WHERE id = p_payment_id;

  UPDATE public.loans
  SET
    amount_collected = GREATEST(0, amount_collected - v_payment.payment_amount),
    principal_collected = GREATEST(0, principal_collected - v_payment.principal_component),
    interest_collected = GREATEST(0, interest_collected - v_payment.interest_component),
    fine_collected = GREATEST(0, fine_collected - COALESCE(v_payment.fine_component, 0)),
    outstanding_amount = LEAST(total_repayment_amount + total_fine, outstanding_amount + v_payment.payment_amount),
    status = 'active',
    closed_at = NULL
  WHERE id = v_payment.loan_id;

  INSERT INTO public.finance_transactions (
    transaction_date, transaction_type, direction, amount, payment_mode,
    reference_type, reference_id, description, created_by
  ) VALUES (
    CURRENT_DATE, 'payment_reversal', 'outflow', v_payment.payment_amount, v_payment.payment_mode,
    'payment', p_payment_id, 'Voided payment ' || v_payment.payment_code || ': ' || COALESCE(p_reason, 'No reason'), v_admin_id
  );

  INSERT INTO public.audit_logs (
    actor_id, action, entity_type, entity_id, metadata
  ) VALUES (
    v_admin_id, 'void_payment', 'payment', p_payment_id,
    jsonb_build_object('payment_code', v_payment.payment_code, 'reason', p_reason, 'amount', v_payment.payment_amount)
  );

  RETURN TRUE;
END;
$$;
