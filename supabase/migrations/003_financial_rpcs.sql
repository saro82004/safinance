-- ============================================================================
-- SA Finance & Loan Management System - Atomic Financial RPCs
-- ============================================================================

-- 1. Create Loan + Installment Schedule + Disbursement Ledger + Audit Log
CREATE OR REPLACE FUNCTION public.create_loan_with_schedule(
  p_customer_id UUID,
  p_loan_type TEXT,
  p_principal_amount NUMERIC,
  p_interest_rate NUMERIC,
  p_rate_basis TEXT,
  p_interest_method TEXT,
  p_duration INTEGER,
  p_start_date DATE,
  p_first_installment_date DATE,
  p_installment_amount NUMERIC,
  p_total_interest NUMERIC,
  p_total_repayment_amount NUMERIC,
  p_notes TEXT,
  p_schedule JSONB
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_id UUID := auth.uid();
  v_loan_id UUID;
  v_loan_code TEXT;
  v_item JSONB;
  v_schedule_sum NUMERIC(14, 2) := 0;
BEGIN
  IF NOT public.is_active_admin() THEN
    RAISE EXCEPTION 'Unauthorized: active admin required';
  END IF;

  IF p_loan_type = 'weekly' THEN
    v_loan_code := 'WL-' || LPAD(nextval('seq_weekly_loan_code')::TEXT, 4, '0');
  ELSIF p_loan_type = 'monthly' THEN
    v_loan_code := 'ML-' || LPAD(nextval('seq_monthly_loan_code')::TEXT, 4, '0');
  ELSE
    RAISE EXCEPTION 'Invalid loan_type: %', p_loan_type;
  END IF;

  -- Validate schedule sum matches total_repayment_amount
  SELECT COALESCE(SUM((elem->>'total_due')::NUMERIC), 0)
  INTO v_schedule_sum
  FROM jsonb_array_elements(p_schedule) AS elem;

  IF ABS(v_schedule_sum - p_total_repayment_amount) > 0.05 THEN
    RAISE EXCEPTION 'Installment schedule sum (%) does not match total repayment (%)', v_schedule_sum, p_total_repayment_amount;
  END IF;

  INSERT INTO public.loans (
    loan_code,
    customer_id,
    loan_type,
    principal_amount,
    interest_rate,
    rate_basis,
    interest_method,
    duration,
    start_date,
    first_installment_date,
    installment_amount,
    total_interest,
    total_repayment_amount,
    outstanding_amount,
    status,
    notes,
    created_by
  ) VALUES (
    v_loan_code,
    p_customer_id,
    p_loan_type,
    p_principal_amount,
    p_interest_rate,
    p_rate_basis,
    p_interest_method,
    p_duration,
    p_start_date,
    p_first_installment_date,
    p_installment_amount,
    p_total_interest,
    p_total_repayment_amount,
    p_total_repayment_amount,
    'active',
    p_notes,
    v_admin_id
  )
  RETURNING id INTO v_loan_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_schedule)
  LOOP
    INSERT INTO public.loan_installments (
      loan_id,
      customer_id,
      installment_number,
      due_date,
      principal_due,
      interest_due,
      total_due,
      status
    ) VALUES (
      v_loan_id,
      p_customer_id,
      (v_item->>'installment_number')::INTEGER,
      (v_item->>'due_date')::DATE,
      (v_item->>'principal_due')::NUMERIC,
      (v_item->>'interest_due')::NUMERIC,
      (v_item->>'total_due')::NUMERIC,
      'pending'
    );
  END LOOP;

  -- Record loan disbursement in finance_transactions
  INSERT INTO public.finance_transactions (
    transaction_date,
    transaction_type,
    direction,
    amount,
    reference_type,
    reference_id,
    description,
    created_by
  ) VALUES (
    p_start_date,
    'loan_disbursement',
    'outflow',
    p_principal_amount,
    'loan',
    v_loan_id,
    'Loan disbursement for ' || v_loan_code,
    v_admin_id
  );

  INSERT INTO public.audit_logs (
    actor_id,
    action,
    entity_type,
    entity_id,
    metadata
  ) VALUES (
    v_admin_id,
    'create_loan',
    'loan',
    v_loan_id,
    jsonb_build_object(
      'loan_code', v_loan_code,
      'loan_type', p_loan_type,
      'principal_amount', p_principal_amount,
      'total_repayment_amount', p_total_repayment_amount
    )
  );

  RETURN v_loan_id;
END;
$$;

-- 2. Record Loan Payment Atomically (Idempotent, Partial & Advance Payment Aware)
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
  v_remaining NUMERIC(14, 2);
  v_inst RECORD;
  v_inst_remaining NUMERIC(14, 2);
  v_apply NUMERIC(14, 2);
  v_interest_rem NUMERIC(14, 2);
  v_interest_apply NUMERIC(14, 2);
  v_principal_apply NUMERIC(14, 2);
  v_total_principal_applied NUMERIC(14, 2) := 0;
  v_total_interest_applied NUMERIC(14, 2) := 0;
  v_new_paid NUMERIC(14, 2);
  v_new_status TEXT;
  v_payment_id UUID;
  v_first_inst_id UUID := p_installment_id;
  v_new_outstanding NUMERIC(14, 2);
BEGIN
  IF NOT public.is_active_admin() THEN
    RAISE EXCEPTION 'Unauthorized: active admin required';
  END IF;

  IF p_payment_amount <= 0 THEN
    RAISE EXCEPTION 'Payment amount must be greater than zero';
  END IF;

  -- Idempotency check: return existing payment ID if already processed
  SELECT id INTO v_existing_payment_id
  FROM public.payments
  WHERE idempotency_key = p_idempotency_key;

  IF v_existing_payment_id IS NOT NULL THEN
    RETURN v_existing_payment_id;
  END IF;

  -- Lock the loan row for atomic balance update
  SELECT * INTO v_loan
  FROM public.loans
  WHERE id = p_loan_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Loan not found';
  END IF;

  IF v_loan.status IN ('completed', 'closed') OR v_loan.outstanding_amount <= 0 THEN
    RAISE EXCEPTION 'Loan is already completed or closed';
  END IF;

  IF p_payment_amount > v_loan.outstanding_amount THEN
    RAISE EXCEPTION 'Payment amount (%) exceeds outstanding balance (%)', p_payment_amount, v_loan.outstanding_amount;
  END IF;

  v_remaining := p_payment_amount;

  -- Allocate across installments: targeted installment first (if provided), then FIFO by installment_number
  FOR v_inst IN
    SELECT *
    FROM public.loan_installments
    WHERE loan_id = p_loan_id
      AND paid_amount < total_due
    ORDER BY
      CASE WHEN p_installment_id IS NOT NULL AND id = p_installment_id THEN 0 ELSE 1 END,
      installment_number ASC
    FOR UPDATE
  LOOP
    EXIT WHEN v_remaining <= 0;

    IF v_first_inst_id IS NULL THEN
      v_first_inst_id := v_inst.id;
    END IF;

    v_inst_remaining := v_inst.total_due - v_inst.paid_amount;
    v_apply := LEAST(v_remaining, v_inst_remaining);

    -- Allocate interest first, then principal within this installment
    v_interest_rem := GREATEST(0, v_inst.interest_due - v_inst.interest_paid);
    v_interest_apply := LEAST(v_apply, v_interest_rem);
    v_principal_apply := v_apply - v_interest_apply;

    v_new_paid := v_inst.paid_amount + v_apply;
    IF v_new_paid >= v_inst.total_due THEN
      v_new_status := 'paid';
    ELSE
      v_new_status := 'partial';
    END IF;

    UPDATE public.loan_installments
    SET
      paid_amount = v_new_paid,
      interest_paid = interest_paid + v_interest_apply,
      principal_paid = principal_paid + v_principal_apply,
      status = v_new_status,
      paid_at = CASE WHEN v_new_status = 'paid' THEN NOW() ELSE paid_at END
    WHERE id = v_inst.id;

    v_total_interest_applied := v_total_interest_applied + v_interest_apply;
    v_total_principal_applied := v_total_principal_applied + v_principal_apply;
    v_remaining := v_remaining - v_apply;
  END LOOP;

  -- Insert single payment record
  INSERT INTO public.payments (
    idempotency_key,
    customer_id,
    loan_id,
    installment_id,
    payment_date,
    payment_amount,
    principal_component,
    interest_component,
    payment_mode,
    transaction_reference,
    collected_by,
    remarks,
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
    p_payment_mode,
    NULLIF(TRIM(p_transaction_reference), ''),
    p_collected_by,
    NULLIF(TRIM(p_remarks), ''),
    'completed',
    v_admin_id
  )
  RETURNING id INTO v_payment_id;

  -- Update loan totals atomically
  v_new_outstanding := GREATEST(0, v_loan.outstanding_amount - p_payment_amount);

  UPDATE public.loans
  SET
    amount_collected = amount_collected + p_payment_amount,
    principal_collected = principal_collected + v_total_principal_applied,
    interest_collected = interest_collected + v_total_interest_applied,
    outstanding_amount = v_new_outstanding,
    status = CASE WHEN v_new_outstanding = 0 THEN 'completed' ELSE 'active' END,
    closed_at = CASE WHEN v_new_outstanding = 0 THEN NOW() ELSE closed_at END
  WHERE id = p_loan_id;

  -- Separate principal recovery vs interest income in finance_transactions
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
      'payment_mode', p_payment_mode
    )
  );

  RETURN v_payment_id;
END;
$$;

-- 3. Void / Reverse Payment Atomically (Never permanently delete payments)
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

  -- Reverse from most recently paid installments backwards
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
    v_rev_interest := v_rev_apply - v_rev_principal;
    v_new_paid := v_inst.paid_amount - v_rev_apply;

    UPDATE public.loan_installments
    SET
      paid_amount = v_new_paid,
      principal_paid = GREATEST(0, principal_paid - v_rev_principal),
      interest_paid = GREATEST(0, interest_paid - v_rev_interest),
      status = CASE
        WHEN v_new_paid = 0 AND due_date < CURRENT_DATE THEN 'overdue'
        WHEN v_new_paid = 0 THEN 'pending'
        ELSE 'partial'
      END,
      paid_at = CASE WHEN v_new_paid < total_due THEN NULL ELSE paid_at END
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
    outstanding_amount = LEAST(total_repayment_amount, outstanding_amount + v_payment.payment_amount),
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
