-- ============================================================================
-- Add document_charge to loans and update create_loan_with_schedule RPC
-- ============================================================================

ALTER TABLE public.loans
  ADD COLUMN IF NOT EXISTS document_charge NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (document_charge >= 0);

-- Allow 'document_charge' in finance_transactions.transaction_type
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
      'expense',
      'payment_reversal'
    )
  );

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
  p_schedule JSONB,
  p_document_charge NUMERIC DEFAULT 0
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
  v_doc_charge NUMERIC(14, 2) := COALESCE(p_document_charge, 0);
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
    document_charge,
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
    v_doc_charge,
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

  IF v_doc_charge > 0 THEN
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
      'document_charge',
      'inflow',
      v_doc_charge,
      'loan',
      v_loan_id,
      'Document charge for ' || v_loan_code,
      v_admin_id
    );
  END IF;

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
      'document_charge', v_doc_charge,
      'total_repayment_amount', p_total_repayment_amount
    )
  );

  RETURN v_loan_id;
END;
$$;
