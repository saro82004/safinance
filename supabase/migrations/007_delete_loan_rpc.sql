-- ============================================================================
-- Allow deleting a completed or closed loan (with 0 outstanding balance).
-- Preserves finance_transactions ledger and records an audit_logs entry.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.delete_completed_loan(p_loan_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_id UUID := auth.uid();
  v_loan RECORD;
BEGIN
  IF NOT public.is_active_admin() THEN
    RAISE EXCEPTION 'Unauthorized: active admin required';
  END IF;

  SELECT * INTO v_loan
  FROM public.loans
  WHERE id = p_loan_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Loan not found';
  END IF;

  IF v_loan.status NOT IN ('completed', 'closed') OR v_loan.outstanding_amount > 0 THEN
    RAISE EXCEPTION 'Only completed or closed loans with zero balance can be deleted';
  END IF;

  DELETE FROM public.payments WHERE loan_id = p_loan_id;
  DELETE FROM public.loan_installments WHERE loan_id = p_loan_id;
  DELETE FROM public.loans WHERE id = p_loan_id;

  INSERT INTO public.audit_logs (
    actor_id, action, entity_type, entity_id, metadata
  ) VALUES (
    v_admin_id,
    'delete_loan',
    'loan',
    p_loan_id,
    jsonb_build_object(
      'loan_code', v_loan.loan_code,
      'loan_type', v_loan.loan_type,
      'principal_amount', v_loan.principal_amount
    )
  );

  RETURN TRUE;
END;
$$;
