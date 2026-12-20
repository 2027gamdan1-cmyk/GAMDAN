export type BondType = 'receipt' | 'payment' | 'transfer';

export interface BondFormData {
  type: BondType;
  amount: number;
  currency_code: string;
  exchange_rate: number;
  foreign_amount?: number;
  date: string;
  payment_method: string;

  // الطرف الذي يدخل أو يخرج منه المبلغ (الصندوق أو البنك)
  cash_account_id: string;

  // الطرف المقابل في القيد المحاسبي
  counterparty_type: 'party' | 'account';
  counterparty_id: string;

  description: string;
  reference_number?: string;
  invoice_id?: string;
  commission_amount?: number;
  commission_account_id?: string;
  /** عملة التسوية في حساب العميل/المورد عند السداد بعملة مختلفة (مثلاً: سداد YER لحساب SAR) */
  settlement_currency_code?: string | undefined;
  /** المبلغ المخصوم من حساب العميل/المورد بعملة التسوية */
  settlement_amount?: number | undefined;
  /** سعر الصرف المعتمد وقت التسوية */
  settlement_exchange_rate?: number | undefined;
  branchId?: string | null;
  idempotency_key?: string;
}

export interface Bond {
  id: string;
  payment_number: string;
  date: string;
  description: string;
  amount: number;
  currency_code: string;
  type: BondType;
  party_id?: string | null;
  party_name?: string;
  party_phone?: string | null;
  party_type?: string | null;
  account_id?: string | null;
  account_name: string;
  account_code?: string | null;
  counterparty_account_id?: string | null;
  counterparty_account_name?: string | null;
  counterparty_account_code?: string | null;
  settlement_currency_code?: string | null;
  settlement_amount?: number | null;
  settlement_exchange_rate?: number | null;
  status: 'posted' | 'draft' | 'void';
  exchange_rate?: number;
  base_amount?: number;
  payment_method?: string;
  created_at?: string | null;
}
