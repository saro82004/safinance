-- ============================================================================
-- SA Finance & Loan Management System - RLS Policies & Private Storage
-- ============================================================================

-- Helper function: verify current authenticated user is an active admin
CREATE OR REPLACE FUNCTION public.is_active_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.admin_profiles
    WHERE id = auth.uid()
      AND is_active = TRUE
  );
$$;

-- Enable RLS on all 9 tables
ALTER TABLE public.admin_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.loans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.loan_installments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.finance_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.loan_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- Helper function: verify current authenticated user is an active super_admin
CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.admin_profiles
    WHERE id = auth.uid()
      AND is_active = TRUE
      AND role = 'super_admin'
  );
$$;

-- admin_profiles policies
CREATE POLICY "Admins can view admin profiles"
  ON public.admin_profiles FOR SELECT
  TO authenticated
  USING (id = auth.uid() OR public.is_active_admin());

CREATE POLICY "Super admins can manage admin profiles"
  ON public.admin_profiles FOR ALL
  TO authenticated
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());

-- customers policies
CREATE POLICY "Active admins can manage customers"
  ON public.customers FOR ALL
  TO authenticated
  USING (public.is_active_admin())
  WITH CHECK (public.is_active_admin());

-- loans policies
CREATE POLICY "Active admins can manage loans"
  ON public.loans FOR ALL
  TO authenticated
  USING (public.is_active_admin())
  WITH CHECK (public.is_active_admin());

-- loan_installments policies
CREATE POLICY "Active admins can manage installments"
  ON public.loan_installments FOR ALL
  TO authenticated
  USING (public.is_active_admin())
  WITH CHECK (public.is_active_admin());

-- payments policies (no hard deletes allowed via RLS; use void_loan_payment RPC)
CREATE POLICY "Active admins can view and insert payments"
  ON public.payments FOR SELECT
  TO authenticated
  USING (public.is_active_admin());

CREATE POLICY "Active admins can insert payments"
  ON public.payments FOR INSERT
  TO authenticated
  WITH CHECK (public.is_active_admin());

CREATE POLICY "Active admins can update payments"
  ON public.payments FOR UPDATE
  TO authenticated
  USING (public.is_active_admin())
  WITH CHECK (public.is_active_admin());

-- expenses policies
CREATE POLICY "Active admins can manage expenses"
  ON public.expenses FOR ALL
  TO authenticated
  USING (public.is_active_admin())
  WITH CHECK (public.is_active_admin());

-- finance_transactions policies
CREATE POLICY "Active admins can view and insert finance transactions"
  ON public.finance_transactions FOR SELECT
  TO authenticated
  USING (public.is_active_admin());

CREATE POLICY "Active admins can insert finance transactions"
  ON public.finance_transactions FOR INSERT
  TO authenticated
  WITH CHECK (public.is_active_admin());

-- loan_documents policies
CREATE POLICY "Active admins can manage loan documents"
  ON public.loan_documents FOR ALL
  TO authenticated
  USING (public.is_active_admin())
  WITH CHECK (public.is_active_admin());

-- audit_logs policies (append-only for admins)
CREATE POLICY "Active admins can view audit logs"
  ON public.audit_logs FOR SELECT
  TO authenticated
  USING (public.is_active_admin());

CREATE POLICY "Active admins can insert audit logs"
  ON public.audit_logs FOR INSERT
  TO authenticated
  WITH CHECK (public.is_active_admin());

-- ============================================================================
-- Private Storage Bucket: finance-documents
-- ============================================================================
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'finance-documents',
  'finance-documents',
  FALSE,
  5242880, -- 5 MB
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
)
ON CONFLICT (id) DO UPDATE SET
  public = FALSE,
  file_size_limit = 5242880,
  allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

-- Storage RLS policies on storage.objects
CREATE POLICY "Active admins can read private finance documents"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (bucket_id = 'finance-documents' AND public.is_active_admin());

CREATE POLICY "Active admins can upload private finance documents"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (bucket_id = 'finance-documents' AND public.is_active_admin());

CREATE POLICY "Active admins can update private finance documents"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (bucket_id = 'finance-documents' AND public.is_active_admin())
  WITH CHECK (bucket_id = 'finance-documents' AND public.is_active_admin());

CREATE POLICY "Active admins can delete private finance documents"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (bucket_id = 'finance-documents' AND public.is_active_admin());
