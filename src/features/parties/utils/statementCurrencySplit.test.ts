import { describe, expect, it } from 'vitest';
import {
  buildCurrencyStatementFileName,
  splitStatementEntriesByCurrency,
} from './statementCurrencySplit';
import type { StatementMovement } from '../service';

const makeMovement = (overrides: Partial<StatementMovement>): StatementMovement => ({
  id: 'mov-1',
  date: '2026-12-19',
  type: 'sale_invoice',
  operation_type: 'فاتورة مبيعات',
  ref: 'INV-001',
  desc: 'مبيعات آجلة',
  debit: 0,
  credit: 0,
  balance: 0,
  currency: 'SAR',
  ...overrides,
});

describe('splitStatementEntriesByCurrency', () => {
  it('keeps single-currency statements unified and excludes opening rows from movement totals', () => {
    const movements: StatementMovement[] = [
      makeMovement({
        id: 'op-1',
        type: 'opening_balance',
        operation_type: 'رصيد افتتاحي',
        ref: 'OPENING',
        is_bf: 1,
        debit: 500,
        credit: 0,
        balance: 500,
        currency: 'SAR',
      }),
      makeMovement({
        id: 'inv-1',
        debit: 1000,
        credit: 0,
        balance: 1500,
        currency: 'SAR',
      }),
      makeMovement({
        id: 'pay-1',
        type: 'receipt',
        operation_type: 'سند قبض',
        ref: 'REC-1',
        debit: 0,
        credit: 300,
        balance: 1200,
        currency: 'SAR',
      }),
    ];

    const res = splitStatementEntriesByCurrency(movements, 'customer');
    expect(res.isDualOrMultiCurrency).toBe(false);
    expect(res.groups).toHaveLength(1);
    const sar = res.groups[0]!;
    expect(sar.currency).toBe('SAR');
    expect(sar.totalDebit).toBe(1000);
    expect(sar.totalCredit).toBe(300);
    expect(sar.finalBalance).toBe(1200);
    expect(sar.entries[0]?.is_opening).toBe(true);
    expect(sar.entries[1]?.is_opening).toBeUndefined();
  });

  it('splits dual SAR + YER movements strictly with SAR ordered first and server balances preserved', () => {
    const movements: StatementMovement[] = [
      makeMovement({
        id: 'yer-1',
        debit: 430000,
        credit: 0,
        balance: 430000,
        currency: 'YER',
      }),
      makeMovement({
        id: 'sar-1',
        debit: 2500,
        credit: 0,
        balance: 2500,
        currency: 'SAR',
      }),
      makeMovement({
        id: 'yer-2',
        type: 'receipt',
        operation_type: 'سند قبض',
        debit: 0,
        credit: 100000,
        balance: 330000,
        currency: 'YER',
      }),
      makeMovement({
        id: 'sar-2',
        type: 'receipt',
        operation_type: 'سند قبض',
        debit: 0,
        credit: 500,
        balance: 2000,
        currency: 'SAR',
      }),
    ];

    const res = splitStatementEntriesByCurrency(movements, 'customer');
    expect(res.isDualOrMultiCurrency).toBe(true);
    expect(res.groups.map(g => g.currency)).toEqual(['SAR', 'YER']);

    expect(res.groups[0]!.totalDebit).toBe(2500);
    expect(res.groups[0]!.totalCredit).toBe(500);
    expect(res.groups[0]!.finalBalance).toBe(2000);

    expect(res.groups[1]!.totalDebit).toBe(430000);
    expect(res.groups[1]!.totalCredit).toBe(100000);
    expect(res.groups[1]!.finalBalance).toBe(330000);
  });

  it('does NOT auto-split into 2 files when the second currency has a settled 0.00 balance', () => {
    const movements: StatementMovement[] = [
      makeMovement({ id: 'sar-1', debit: 10000, credit: 0, balance: 10000, currency: 'SAR' }),
      makeMovement({ id: 'yer-1', debit: 50000, credit: 0, balance: 50000, currency: 'YER' }),
      makeMovement({
        id: 'yer-2',
        type: 'receipt',
        operation_type: 'سند قبض',
        debit: 0,
        credit: 50000,
        balance: 0,
        currency: 'YER',
      }),
    ];

    const res = splitStatementEntriesByCurrency(movements, 'customer');
    expect(res.isDualOrMultiCurrency).toBe(false);
    expect(res.groups).toHaveLength(1);
    expect(res.groups[0]!.currency).toBe('SAR');
    expect(res.groups[0]!.finalBalance).toBe(10000);
  });
});

describe('buildCurrencyStatementFileName', () => {
  it('builds single-currency filename without currency suffix', () => {
    expect(buildCurrencyStatementFileName('أحمد صالح', 'SAR', 'xlsx', false, '2026-12-20')).toBe(
      'كشف_حساب_أحمد_صالح_2026-12-20.xlsx'
    );
  });

  it('builds distinct Arabic currency filenames for dual-currency statements', () => {
    expect(buildCurrencyStatementFileName('أحمد صالح', 'SAR', 'pdf', true, '2026-12-20')).toBe(
      'كشف_حساب_أحمد_صالح_ريال_سعودي_SAR_2026-12-20.pdf'
    );
    expect(buildCurrencyStatementFileName('أحمد صالح', 'YER', 'pdf', true, '2026-12-20')).toBe(
      'كشف_حساب_أحمد_صالح_ريال_يمني_YER_2026-12-20.pdf'
    );
  });
});
