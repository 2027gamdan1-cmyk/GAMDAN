import { describe, expect, it } from 'vitest';
import {
  reconcileExchangeStatement,
  type SystemLedgerMovement,
} from './exchangeReconciliationMatcher';
import type { ExchangeStatementEntry } from './exchangeStatementParser';

describe('reconcileExchangeStatement', () => {
  it('classifies exact, fuzzy, exchange_only, system_only, and duplicate_suspect entries', () => {
    const system: SystemLedgerMovement[] = [
      { id: 's1', date: '2026-12-01', reference: '101', description: 'تحويل 1', debit: 1000, credit: 0, balance: 1000 },
      { id: 's2', date: '2026-12-04', reference: '102', description: 'تحويل 2', debit: 0, credit: 400, balance: 600 },
      { id: 's3', date: '2026-12-06', reference: '103', description: 'قيد بالنظام فقط', debit: 250, credit: 0, balance: 850 },
    ];

    const exchange: ExchangeStatementEntry[] = [
      { rowIndex: 2, date: '2026-12-01', description: 'مطابق تماماً', reference: 'EX-1', debit: 1000, credit: 0, balance: 1000 },
      { rowIndex: 3, date: '2026-12-05', description: 'فارق يوم واحد', reference: 'EX-2', debit: 0, credit: 400, balance: 600 },
      { rowIndex: 4, date: '2026-12-08', description: 'حوالة غير مقيدة', reference: 'EX-3', debit: 300, credit: 0, balance: 900 },
      { rowIndex: 5, date: '2026-12-08', description: 'حوالة مكررة', reference: 'EX-4', debit: 300, credit: 0, balance: 1200 },
    ];

    const res = reconcileExchangeStatement(system, exchange, { dateToleranceDays: 2 });

    expect(res.summary.matchedCount).toBe(2);
    expect(res.summary.exchangeOnlyCount).toBe(2);
    expect(res.summary.systemOnlyCount).toBe(1);
    expect(res.summary.duplicateSuspectCount).toBe(2);
    expect(res.summary.variance).toBe(350);

    const byStatus = new Map<string, number>();
    for (const r of res.rows) {
      byStatus.set(r.status, (byStatus.get(r.status) ?? 0) + 1);
    }
    expect(byStatus.get('matched_exact')).toBe(1);
    expect(byStatus.get('matched_fuzzy')).toBe(1);
    expect(byStatus.get('system_only')).toBe(1);
    expect(byStatus.get('duplicate_suspect')).toBe(2);
  });
});
