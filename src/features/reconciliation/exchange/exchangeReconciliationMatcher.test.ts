import { describe, expect, it } from 'vitest';
import {
  reconcileExchangeStatement,
  type SystemLedgerMovement,
} from './exchangeReconciliationMatcher';
import type { ExchangeStatementEntry } from './exchangeStatementParser';

describe('reconcileExchangeStatement', () => {
  it('matches mirror-image bank/exchange conventions (credit↔debit) and separates duplicate_suspect cleanly', () => {
    // ERP Asset Account: debit = inflow (+), credit = outflow (-)
    const system: SystemLedgerMovement[] = [
      { id: 's1', date: '2026-12-01', reference: '101', description: 'إيداع مبيعات', debit: 1000, credit: 0, balance: 1000 },
      { id: 's2', date: '2026-12-04', reference: '102', description: 'صرف لمورد', debit: 0, credit: 400, balance: 600 },
      { id: 's3', date: '2026-12-06', reference: '103', description: 'قيد بالنظام فقط', debit: 250, credit: 0, balance: 850 },
    ];

    // Exchange Statement: credit (دائن) = inflow (+), debit (مدين) = outflow (-)
    const exchange: ExchangeStatementEntry[] = [
      { rowIndex: 2, date: '2026-12-01', description: 'مطابق تماماً (إيداع)', reference: 'EX-1', debit: 0, credit: 1000, balance: 1000 },
      { rowIndex: 3, date: '2026-12-05', description: 'فارق يوم واحد (سحب)', reference: 'EX-2', debit: 400, credit: 0, balance: 600 },
      { rowIndex: 4, date: '2026-12-08', description: 'حوالة غير مقيدة', reference: 'EX-3', debit: 0, credit: 300, balance: 900 },
      { rowIndex: 5, date: '2026-12-08', description: 'حوالة مكررة', reference: 'EX-4', debit: 0, credit: 300, balance: 1200 },
    ];

    const res = reconcileExchangeStatement(system, exchange, { dateToleranceDays: 2 });

    expect(res.summary.matchedCount).toBe(2);
    expect(res.summary.exchangeOnlyCount).toBe(0);
    expect(res.summary.systemOnlyCount).toBe(1);
    expect(res.summary.duplicateSuspectCount).toBe(2);
    expect(res.summary.variance).toBe(350);
    expect(res.summary.systemNet).toBe(850);
    expect(res.summary.exchangeNet).toBe(1200);

    const byStatus = new Map<string, number>();
    for (const r of res.rows) {
      byStatus.set(r.status, (byStatus.get(r.status) ?? 0) + 1);
    }
    expect(byStatus.get('matched_exact')).toBe(1);
    expect(byStatus.get('matched_fuzzy')).toBe(1);
    expect(byStatus.get('system_only')).toBe(1);
    expect(byStatus.get('duplicate_suspect')).toBe(2);
  });

  it('does NOT falsely match an ERP deposit (debit) against a bank withdrawal (debit)', () => {
    const system: SystemLedgerMovement[] = [
      { id: 's1', date: '2026-12-01', reference: '101', description: 'إيداع', debit: 1500, credit: 0, balance: 1500 },
    ];
    const exchange: ExchangeStatementEntry[] = [
      { rowIndex: 2, date: '2026-12-01', description: 'سحب من الحساب', reference: 'EX-W', debit: 1500, credit: 0, balance: -1500 },
    ];

    const res = reconcileExchangeStatement(system, exchange);
    expect(res.summary.matchedCount).toBe(0);
    expect(res.summary.exchangeOnlyCount).toBe(1);
    expect(res.summary.systemOnlyCount).toBe(1);
    expect(res.summary.variance).toBe(-3000);
  });
});
