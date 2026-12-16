-- ============================================================================
-- SA Finance & Loan Management System - Initial Schema
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Sequences for human-readable codes
CREATE SEQUENCE IF NOT EXISTS seq_customer_code START 1;
CREATE SEQUENCE IF NOT EXISTS seq_weekly_loan_code START 1;
CREATE SEQUENCE IF NOT EXISTS seq_monthly_loan_code START 1;
CREATE SEQUENCE IF NOT EXISTS seq_payment_code START 1;
CREATE SEQUENCE IF NOT EXISTS seq_receipt_number START 1;
CREATE SEQUENCE IF NOT EXISTS seq_expense_code START 1;

-- Updated-at trigger helper
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- 1. admin_profiles
CREATE TABLE IF NOT EXISTS public.admin_profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  phone TEXT,
  role TEXT NOT NULL DEFAULT 'admin' CHECK (role IN ('super_admin', 'admin', 'staff')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_admin_profiles_updated_at
  BEFORE UPDATE ON public.admin_profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 2. customers
CREATE TABLE IF NOT EXISTS public.customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_code TEXT UNIQUE NOT NULL DEFAULT ('CUS-' || LPAD(nextval('seq_customer_code')::TEXT, 4, '0')),
  full_name TEXT NOT NULL,
  father_or_husband_name TEXT,
  date_of_birth DATE,
  gender TEXT CHECK (gender IN ('Male', 'Female', 'Other')),
  mobile_number TEXT NOT NULL,
  alternative_mobile_number TEXT,
  email TEXT,
  address TEXT NOT NULL,
  city TEXT,
  district TEXT,
  state TEXT,
  pin_code TEXT,
  aadhaar_last4 TEXT CHECK (aadhaar_last4 IS NULL OR aadhaar_last4 = '' OR aadhaar_last4 ~ '^[0-9]{4}$'),
  pan_number TEXT CHECK (pan_number IS NULL OR pan_number = '' OR pan_number ~ '^[A-Z]{5}[0-9]{4}[A-Z]{1}$'),
  photo_path TEXT,
  id_proof_path TEXT,
  address_proof_path TEXT,
  registration_date DATE NOT NULL DEFAULT CURRENT_DATE,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive', 'blacklisted')),
  notes TEXT,
  created_by UUID REFERENCES public.admin_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_customers_mobile_unique ON public.customers (mobile_number);
CREATE INDEX IF NOT EXISTS idx_customers_status ON public.customers (status);
CREATE INDEX IF NOT EXISTS idx_customers_full_name ON public.customers (full_name);

CREATE TRIGGER trg_customers_updated_at
  BEFORE UPDATE ON public.customers
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 3. loans
CREATE TABLE IF NOT EXISTS public.loans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  loan_code TEXT UNIQUE NOT NULL,
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE RESTRICT,
  loan_type TEXT NOT NULL CHECK (loan_type IN ('weekly', 'monthly')),
  principal_amount NUMERIC(14, 2) NOT NULL CHECK (principal_amount > 0),
  interest_rate NUMERIC(7, 4) NOT NULL CHECK (interest_rate >= 0),
  rate_basis TEXT NOT NULL DEFAULT 'per_month' CHECK (rate_basis IN ('per_annum', 'per_month', 'per_week', 'flat_total')),
  interest_method TEXT NOT NULL CHECK (interest_method IN ('flat', 'reducing_balance')),
  duration INTEGER NOT NULL CHECK (duration > 0),
  start_date DATE NOT NULL,
  first_installment_date DATE NOT NULL,
  installment_amount NUMERIC(14, 2) NOT NULL CHECK (installment_amount > 0),
  total_interest NUMERIC(14, 2) NOT NULL CHECK (total_interest >= 0),
  total_repayment_amount NUMERIC(14, 2) NOT NULL CHECK (total_repayment_amount > 0),
  amount_collected NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (amount_collected >= 0),
  principal_collected NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (principal_collected >= 0),
  interest_collected NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (interest_collected >= 0),
  outstanding_amount NUMERIC(14, 2) NOT NULL CHECK (outstanding_amount >= 0),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'overdue', 'defaulted', 'closed')),
  notes TEXT,
  created_by UUID REFERENCES public.admin_profiles(id) ON DELETE SET NULL,
  closed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_loans_customer_id ON public.loans (customer_id);
CREATE INDEX IF NOT EXISTS idx_loans_loan_type ON public.loans (loan_type);
CREATE INDEX IF NOT EXISTS idx_loans_status ON public.loans (status);
CREATE INDEX IF NOT EXISTS idx_loans_start_date ON public.loans (start_date);

CREATE TRIGGER trg_loans_updated_at
  BEFORE UPDATE ON public.loans
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 4. loan_installments
CREATE TABLE IF NOT EXISTS public.loan_installments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  loan_id UUID NOT NULL REFERENCES public.loans(id) ON DELETE CASCADE,
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE RESTRICT,
  installment_number INTEGER NOT NULL CHECK (installment_number > 0),
  due_date DATE NOT NULL,
  principal_due NUMERIC(14, 2) NOT NULL CHECK (principal_due >= 0),
  interest_due NUMERIC(14, 2) NOT NULL CHECK (interest_due >= 0),
  total_due NUMERIC(14, 2) NOT NULL CHECK (total_due > 0),
  principal_paid NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (principal_paid >= 0),
  interest_paid NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (interest_paid >= 0),
  paid_amount NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (paid_amount >= 0),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'partial', 'paid', 'overdue')),
  paid_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (loan_id, installment_number)
);

CREATE INDEX IF NOT EXISTS idx_installments_loan_id ON public.loan_installments (loan_id);
CREATE INDEX IF NOT EXISTS idx_installments_customer_id ON public.loan_installments (customer_id);
CREATE INDEX IF NOT EXISTS idx_installments_due_date ON public.loan_installments (due_date);
CREATE INDEX IF NOT EXISTS idx_installments_status ON public.loan_installments (status);

CREATE TRIGGER trg_loan_installments_updated_at
  BEFORE UPDATE ON public.loan_installments
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 5. payments
CREATE TABLE IF NOT EXISTS public.payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_code TEXT UNIQUE NOT NULL DEFAULT ('PAY-' || LPAD(nextval('seq_payment_code')::TEXT, 5, '0')),
  receipt_number TEXT UNIQUE NOT NULL DEFAULT ('RCP-' || TO_CHAR(CURRENT_DATE, 'YYYY') || '-' || LPAD(nextval('seq_receipt_number')::TEXT, 5, '0')),
  idempotency_key UUID UNIQUE NOT NULL,
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE RESTRICT,
  loan_id UUID NOT NULL REFERENCES public.loans(id) ON DELETE RESTRICT,
  installment_id UUID REFERENCES public.loan_installments(id) ON DELETE SET NULL,
  payment_date DATE NOT NULL DEFAULT CURRENT_DATE,
  payment_amount NUMERIC(14, 2) NOT NULL CHECK (payment_amount > 0),
  principal_component NUMERIC(14, 2) NOT NULL DEFAULT 0,
  interest_component NUMERIC(14, 2) NOT NULL DEFAULT 0,
  payment_mode TEXT NOT NULL CHECK (payment_mode IN ('Cash', 'UPI', 'Bank Transfer')),
  transaction_reference TEXT,
  collected_by TEXT NOT NULL,
  remarks TEXT,
  status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('completed', 'voided')),
  voided_at TIMESTAMPTZ,
  void_reason TEXT,
  voided_by UUID REFERENCES public.admin_profiles(id) ON DELETE SET NULL,
  created_by UUID REFERENCES public.admin_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payments_customer_id ON public.payments (customer_id);
CREATE INDEX IF NOT EXISTS idx_payments_loan_id ON public.payments (loan_id);
CREATE INDEX IF NOT EXISTS idx_payments_payment_date ON public.payments (payment_date);
CREATE INDEX IF NOT EXISTS idx_payments_status ON public.payments (status);

CREATE TRIGGER trg_payments_updated_at
  BEFORE UPDATE ON public.payments
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 6. expenses
CREATE TABLE IF NOT EXISTS public.expenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  expense_code TEXT UNIQUE NOT NULL DEFAULT ('EXP-' || LPAD(nextval('seq_expense_code')::TEXT, 5, '0')),
  category TEXT NOT NULL,
  description TEXT NOT NULL,
  amount NUMERIC(14, 2) NOT NULL CHECK (amount > 0),
  expense_date DATE NOT NULL DEFAULT CURRENT_DATE,
  payment_mode TEXT NOT NULL CHECK (payment_mode IN ('Cash', 'UPI', 'Bank Transfer')),
  receipt_path TEXT,
  remarks TEXT,
  created_by UUID REFERENCES public.admin_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_expenses_date ON public.expenses (expense_date);
CREATE INDEX IF NOT EXISTS idx_expenses_category ON public.expenses (category);

CREATE TRIGGER trg_expenses_updated_at
  BEFORE UPDATE ON public.expenses
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 7. finance_transactions
CREATE TABLE IF NOT EXISTS public.finance_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  transaction_date DATE NOT NULL DEFAULT CURRENT_DATE,
  transaction_type TEXT NOT NULL CHECK (
    transaction_type IN (
      'capital_in',
      'capital_out',
      'loan_disbursement',
      'principal_collection',
      'interest_income',
      'expense',
      'payment_reversal'
    )
  ),
  direction TEXT NOT NULL CHECK (direction IN ('inflow', 'outflow')),
  amount NUMERIC(14, 2) NOT NULL CHECK (amount > 0),
  payment_mode TEXT,
  reference_type TEXT CHECK (reference_type IN ('capital', 'loan', 'payment', 'expense')),
  reference_id UUID,
  description TEXT NOT NULL,
  created_by UUID REFERENCES public.admin_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_finance_tx_date ON public.finance_transactions (transaction_date);
CREATE INDEX IF NOT EXISTS idx_finance_tx_type ON public.finance_transactions (transaction_type);

-- 8. loan_documents
CREATE TABLE IF NOT EXISTS public.loan_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  loan_id UUID REFERENCES public.loans(id) ON DELETE CASCADE,
  document_type TEXT NOT NULL CHECK (
    document_type IN ('customer_photo', 'id_proof', 'address_proof', 'loan_agreement', 'expense_receipt', 'other')
  ),
  file_name TEXT NOT NULL,
  storage_path TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  file_size INTEGER NOT NULL,
  uploaded_by UUID REFERENCES public.admin_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_loan_documents_customer_id ON public.loan_documents (customer_id);
CREATE INDEX IF NOT EXISTS idx_loan_documents_loan_id ON public.loan_documents (loan_id);

-- 9. audit_logs
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID REFERENCES public.admin_profiles(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id UUID,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON public.audit_logs (entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON public.audit_logs (created_at DESC);
