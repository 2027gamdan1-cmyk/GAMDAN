import { describe, expect, it } from 'vitest';
import { getStatementKind } from './statementKinds';

const base = { debit: 0, credit: 0, type: '', reference_type: null, operation_type: '' };

describe('getStatementKind', () => {
  it('separates invoices, returns and vouchers', () => {
    expect(getStatementKind({ ...base, debit: 5, reference_type: 'sales_invoice' }).key).toBe('sales_invoice');
    expect(getStatementKind({ ...base, credit: 5, reference_type: 'sales_return' }).key).toBe('sales_return');
    expect(getStatementKind({ ...base, credit: 5, reference_type: 'purchase_return' }, 'supplier').key).toBe('purchase_return');
    expect(getStatementKind({ ...base, credit: 5, reference_type: 'purchase_invoice' }, 'supplier').key).toBe('purchase_invoice');
    expect(getStatementKind({ ...base, credit: 5, reference_type: 'receipt_voucher' }).key).toBe('receipt_voucher');
    expect(getStatementKind({ ...base, debit: 5, operation_type: 'سند صرف' }).key).toBe('payment_voucher');
    expect(getStatementKind({ ...base, credit: 5, reference_type: 'sales_invoice' }).key).toBe('invoice_payment');
    expect(getStatementKind({ ...base, debit: 5, reference_type: 'opening_balance' }).key).toBe('opening_balance');
    expect(getStatementKind({ ...base, debit: 300, reference_type: 'expense' }).key).toBe('expense');
    expect(getStatementKind({ ...base, credit: 300, reference_type: 'expense_void' }).key).toBe('reversal');
    expect(getStatementKind({ ...base, credit: 100, reference_type: 'payment_bond_void' }).key).toBe('reversal');
  });
});
