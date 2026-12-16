export type AdminRole = 'super_admin' | 'admin' | 'staff';

export interface AdminProfile {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  role: AdminRole;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export type CustomerStatus = 'active' | 'inactive' | 'blacklisted';
export type Gender = 'Male' | 'Female' | 'Other';

export interface Customer {
  id: string;
  customer_code: string;
  full_name: string;
  father_or_husband_name: string | null;
  date_of_birth: string | null;
  gender: Gender | null;
  mobile_number: string;
  alternative_mobile_number: string | null;
  email: string | null;
  address: string;
  city: string | null;
  district: string | null;
  state: string | null;
  pin_code: string | null;
  aadhaar_last4: string | null;
  pan_number: string | null;
  photo_path: string | null;
  id_proof_path: string | null;
  address_proof_path: string | null;
  registration_date: string;
  status: CustomerStatus;
  notes: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export type LoanType = 'weekly' | 'monthly';
export type RateBasis = 'per_annum' | 'per_month' | 'per_week' | 'flat_total';
export type InterestMethod = 'flat' | 'reducing_balance';
export type LoanStatus = 'active' | 'completed' | 'overdue' | 'defaulted' | 'closed';

export interface Loan {
  id: string;
  loan_code: string;
  customer_id: string;
  loan_type: LoanType;
  principal_amount: number;
  document_charge: number;
  interest_rate: number;
  rate_basis: RateBasis;
  interest_method: InterestMethod;
  duration: number;
  start_date: string;
  first_installment_date: string;
  installment_amount: number;
  total_interest: number;
  total_repayment_amount: number;
  amount_collected: number;
  principal_collected: number;
  interest_collected: number;
  outstanding_amount: number;
  status: LoanStatus;
  notes: string | null;
  created_by: string | null;
  closed_at: string | null;
  created_at: string;
  updated_at: string;
  customers?: Pick<Customer, 'id' | 'customer_code' | 'full_name' | 'mobile_number' | 'photo_path'>;
}

export type InstallmentStatus = 'pending' | 'partial' | 'paid' | 'overdue';

export interface LoanInstallment {
  id: string;
  loan_id: string;
  customer_id: string;
  installment_number: number;
  due_date: string;
  principal_due: number;
  interest_due: number;
  total_due: number;
  principal_paid: number;
  interest_paid: number;
  paid_amount: number;
  status: InstallmentStatus;
  paid_at: string | null;
  created_at: string;
  updated_at: string;
}

export type PaymentMode = 'Cash' | 'UPI' | 'Bank Transfer';
export type PaymentStatus = 'completed' | 'voided';

export interface Payment {
  id: string;
  payment_code: string;
  receipt_number: string;
  idempotency_key: string;
  customer_id: string;
  loan_id: string;
  installment_id: string | null;
  payment_date: string;
  payment_amount: number;
  principal_component: number;
  interest_component: number;
  payment_mode: PaymentMode;
  transaction_reference: string | null;
  collected_by: string;
  remarks: string | null;
  status: PaymentStatus;
  voided_at: string | null;
  void_reason: string | null;
  voided_by: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  customers?: Pick<Customer, 'id' | 'customer_code' | 'full_name' | 'mobile_number' | 'photo_path'>;
  loans?: Pick<Loan, 'id' | 'loan_code' | 'loan_type'> & {
    duration?: number;
    outstanding_amount?: number;
    loan_installments?: { id: string; status: InstallmentStatus }[];
  };
  loan_installments?: { installment_number: number } | null;
}

export interface Expense {
  id: string;
  expense_code: string;
  category: string;
  description: string;
  amount: number;
  expense_date: string;
  payment_mode: PaymentMode;
  receipt_path: string | null;
  remarks: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export type FinanceTransactionType =
  | 'capital_in'
  | 'capital_out'
  | 'loan_disbursement'
  | 'principal_collection'
  | 'interest_income'
  | 'document_charge'
  | 'expense'
  | 'payment_reversal';

export interface FinanceTransaction {
  id: string;
  transaction_date: string;
  transaction_type: FinanceTransactionType;
  direction: 'inflow' | 'outflow';
  amount: number;
  payment_mode: string | null;
  reference_type: string | null;
  reference_id: string | null;
  description: string;
  created_by: string | null;
  created_at: string;
}

export type DocumentType =
  | 'customer_photo'
  | 'id_proof'
  | 'address_proof'
  | 'loan_agreement'
  | 'expense_receipt'
  | 'other';

export interface LoanDocument {
  id: string;
  customer_id: string;
  loan_id: string | null;
  document_type: DocumentType;
  file_name: string;
  storage_path: string;
  mime_type: string;
  file_size: number;
  uploaded_by: string | null;
  created_at: string;
}
