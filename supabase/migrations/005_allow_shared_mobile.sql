-- Allow multiple customer records to share a mobile number (e.g. family members)
DROP INDEX IF EXISTS public.idx_customers_mobile_unique;
CREATE INDEX IF NOT EXISTS idx_customers_mobile ON public.customers (mobile_number);
