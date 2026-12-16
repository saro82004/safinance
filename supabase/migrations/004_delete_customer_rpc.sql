-- ============================================================================
-- Allow deleting a customer if they have NO active/unpaid loans.
-- Preserves finance_transactions ledger and records an audit_logs entry.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.delete_customer_safe(p_customer_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_id UUID := auth.uid();
  v_customer RECORD;
  v_open_loans INTEGER;
BEGIN
  IF NOT public.is_active_admin() THEN
    RAISE EXCEPTION 'Unauthorized: active admin required';
  END IF;

  SELECT * INTO v_customer
  FROM public.customers
  WHERE id = p_customer_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Customer not found';
  END IF;

  SELECT COUNT(*) INTO v_open_loans
  FROM public.loans
  WHERE customer_id = p_customer_id
    AND (status NOT IN ('completed', 'closed') OR outstanding_amount > 0);

  IF v_open_loans > 0 THEN
    RAISE EXCEPTION 'Cannot delete customer with active or unpaid loans. Deactivate instead.';
  END IF;

  -- Remove completed loan records for this customer (finance_transactions ledger is preserved)
  DELETE FROM public.payments WHERE customer_id = p_customer_id;
  DELETE FROM public.loan_installments WHERE customer_id = p_customer_id;
  DELETE FROM public.loans WHERE customer_id = p_customer_id;
  DELETE FROM public.loan_documents WHERE customer_id = p_customer_id;
  DELETE FROM public.customers WHERE id = p_customer_id;

  INSERT INTO public.audit_logs (
    actor_id, action, entity_type, entity_id, metadata
  ) VALUES (
    v_admin_id,
    'delete_customer',
    'customer',
    p_customer_id,
    jsonb_build_object(
      'customer_code', v_customer.customer_code,
      'full_name', v_customer.full_name,
      'mobile_number', v_customer.mobile_number
    )
  );

  RETURN TRUE;
END;
$$;
