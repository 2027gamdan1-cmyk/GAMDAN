import { describe, expect, it } from 'vitest';
import {
  normalizeStatementDate,
  parseExchangeStatementRows,
  parseNumericCell,
} from './exchangeStatementParser';

describe('exchangeStatementParser', () => {
  it('normalizes Arabic-Indic digits, commas, and dates', () => {
    expect(parseNumericCell('١٬٥٠٠٫٥٠')).toBe(1500.5);
    expect(parseNumericCell('2,350.00')).toBe(2350);
    expect(normalizeStatementDate('٢٠٢٦/١٢/٠٥')).toBe('2026-12-05');
    expect(normalizeStatementDate('05/12/2026')).toBe('2026-12-05');
  });

  it('detects Arabic headers after title rows and parses debit/credit/balance', () => {
    const raw: unknown[][] = [
      ['صرافة العمقي - كشف حساب عميل'],
      [''],
      ['التاريخ', 'رقم المرجع', 'البيان', 'مدين', 'دائن', 'الرصيد'],
      ['2026-12-01', 'REF-1', 'إيداع حوالة', 0, 5000, 5000],
      ['2026-12-02', 'REF-2', 'تحويل لمورد', 1200, 0, 3800],
      ['', '', 'الإجمالي', 1200, 5000, ''],
    ];

    const parsed = parseExchangeStatementRows(raw);
    expect(parsed.entries).toHaveLength(2);
    expect(parsed.totalDebit).toBe(1200);
    expect(parsed.totalCredit).toBe(5000);
    expect(parsed.endingBalance).toBe(3800);
    expect(parsed.skippedRows).toBe(1);
    expect(parsed.entries[0]?.reference).toBe('REF-1');
  });

  it('throws a clear Arabic error when required columns are missing', () => {
    expect(() => parseExchangeStatementRows([['اسم', 'ملاحظات']])).toThrow(/أعمدة الكشف/);
  });
});
