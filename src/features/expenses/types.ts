export type ExpenseStatus = 'draft' | 'posted' | 'paid' | 'void';

export type ExpenseCategoryGroup = 'rent' | 'payroll' | 'operating' | 'freight' | 'owner_draw';

export interface ExpenseCategory {
  id: string;
  name: string;
  description?: string | null;
  is_system: boolean;
  color?: string | null;
  account_id?: string | null;
  branch_id?: string | null;
  category_group?: ExpenseCategoryGroup | string;
  default_amount?: number | null;
  default_currency?: string | null;
  is_archived?: boolean;
}

export interface Expense {
  id: string;
  category_id: string;
  category_name?: string;
  category_group?: ExpenseCategoryGroup | string;
  voucher_number?: string | null;
  description: string;
  amount: number;
  currency_code: string;
  exchange_rate: number;
  /** عامل التحويل من supported_currencies: 'divide' للريال اليمني، 'multiply' لغيره */
  exchange_operator?: string | null;
  expense_date: string;
  status: ExpenseStatus;
  payment_method: 'cash' | 'bank' | 'credit';
  is_recurring: boolean;
  frequency?: 'daily' | 'weekly' | 'monthly' | 'yearly';
  recurring_end_date?: string;
  created_at?: string;
  branch_id?: string | null;
  is_journal_sourced?: boolean;
  party_id?: string | null;
  party_name?: string | null;
  is_chargeable_to_party?: boolean;
  party_charge_direction?: 'debit_party' | 'credit_party' | null;
}

export interface ExpenseFormData {
  category_id: string;
  voucher_number?: string;
  description: string;
  amount: number;
  currency_code: string;
  exchange_rate: number;
  expense_date: string;
  status: ExpenseStatus;
  payment_method: 'cash' | 'bank' | 'credit';
  is_recurring: boolean;
  frequency?: 'daily' | 'weekly' | 'monthly' | 'yearly';
  recurring_end_date?: string;
  branch_id?: string | null;
  payment_account_id?: string | null;
  confirm_large_sar?: boolean;
  idempotency_key?: string;
  party_id?: string | null;
  is_chargeable_to_party?: boolean;
  party_charge_direction?: 'debit_party' | 'credit_party' | null;
}

export interface ExpenseCategorySummary {
  name: string;
  value: number;
  color: string;
}

export interface ExpenseStats {
  totalExpenses: number;
  paidExpenses: number;
  pendingExpenses: number;
  ownerDrawings?: number;
  categoriesCount: number;
  totalExpensesYER?: number;
  totalExpensesSAR?: number;
}
