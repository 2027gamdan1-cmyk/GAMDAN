import { describe, expect, it } from 'vitest';
import {
  computeProfitLossWaterfall,
  isCogsAccountCode,
  resolveProfitLossPresetRange,
} from './profitLossMetrics';

describe('profitLossMetrics', () => {
  it('classifies COGS account codes identically to SQL report_profit_loss_detailed', () => {
    expect(isCogsAccountCode('5100')).toBe(true);
    expect(isCogsAccountCode('5110')).toBe(true);
    expect(isCogsAccountCode('31201')).toBe(true);
    expect(isCogsAccountCode('MZ-5100')).toBe(true);
    expect(isCogsAccountCode('MZ-3120')).toBe(true);
    expect(isCogsAccountCode('5300')).toBe(false);
    expect(isCogsAccountCode('5800')).toBe(false);
  });

  it('computes gross profit, operating expenses, net profit, and margins accurately', () => {
    const wf = computeProfitLossWaterfall({
      revenues: [{ id: 'r1', code: '4100', name: 'مبيعات', netBalance: 1000 }],
      expenses: [
        { id: 'e1', code: '5100', name: 'تكلفة مبيعات', netBalance: 600 },
        { id: 'e2', code: '5300', name: 'مصروفات إدارية', netBalance: 150 },
      ],
    });

    expect(wf.totalRevenues).toBe(1000);
    expect(wf.totalCogs).toBe(600);
    expect(wf.grossProfit).toBe(400);
    expect(wf.grossMarginPct).toBe(40);
    expect(wf.operatingExpenses).toBe(150);
    expect(wf.netProfit).toBe(250);
    expect(wf.netMarginPct).toBe(25);
    expect(wf.cogsItems).toHaveLength(1);
    expect(wf.operatingItems).toHaveLength(1);
  });

  it('resolves month, quarter, and year presets cleanly', () => {
    const fixed = new Date('2026-11-18T12:00:00Z');
    expect(resolveProfitLossPresetRange('month', fixed)).toEqual({
      fromDate: '2026-11-01',
      toDate: '2026-11-18',
    });
    expect(resolveProfitLossPresetRange('quarter', fixed)).toEqual({
      fromDate: '2026-10-01',
      toDate: '2026-11-18',
    });
    expect(resolveProfitLossPresetRange('year', fixed)).toEqual({
      fromDate: '2026-01-01',
      toDate: '2026-11-18',
    });
  });
});
