# SA Finance — Setup & Deployment Guide

## 1. Environment Variables
Copy `.env.example` to `.env.local` and verify your Supabase credentials:
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SECRET_KEY` (server-side only — never expose to the client)
- `SUPABASE_JWKS_URL`

## 2. Database Migrations (Supabase SQL Editor)
Run the three SQL migration files in order inside your Supabase project's **SQL Editor**:
1. `supabase/migrations/001_initial_schema.sql` — Creates all 9 normalized tables, sequences, constraints, and indexes.
2. `supabase/migrations/002_rls_and_storage.sql` — Enables Row Level Security on all tables and creates the private `finance-documents` storage bucket with admin-only policies.
3. `supabase/migrations/003_financial_rpcs.sql` — Creates atomic PostgreSQL RPC functions (`create_loan_with_schedule`, `record_loan_payment`, `void_loan_payment`).

## 3. Create Your First Admin User
1. In **Supabase Dashboard → Authentication → Users**, click **Add user** (e.g., `admin@safinance.com`).
2. Copy the new user's UUID and insert their profile into `public.admin_profiles` via the SQL Editor:
```sql
INSERT INTO public.admin_profiles (id, full_name, email, role, is_active)
VALUES ('<AUTH_USER_UUID>', 'Super Admin', 'admin@safinance.com', 'super_admin', TRUE);
```
3. Sign in at `/login`.

## 4. Run Locally
```bash
npm install
npm run dev
```
