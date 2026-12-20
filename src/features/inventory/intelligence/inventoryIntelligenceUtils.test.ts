import { describe, expect, it } from 'vitest';
import {
  classifyMarginAlert,
  computeSuggestedReorderQty,
  summarizeDeadStock,
} from './inventoryIntelligenceUtils';

describe('inventoryIntelligenceUtils', () => {
  it('computes suggested reorder quantity from velocity and preserves negative stock deficit', () => {
    // 90 sold over 90 days => 1/day => 30 cover needed; avail 0 => order 30
    expect(
      computeSuggestedReorderQty({
        netQtyLookback: 90,
        lookbackDays: 90,
        availQty: 0,
        minStockLevel: 0,
        targetCoverDays: 30,
      })
    ).toBe(30);
    // negative stock adds its backorder deficit (60 - (-5) = 65)
    expect(
      computeSuggestedReorderQty({
        netQtyLookback: 60,
        lookbackDays: 30,
        availQty: -5,
        minStockLevel: 10,
        targetCoverDays: 30,
      })
    ).toBe(65);
    // min stock level wins over lower demand
    expect(
      computeSuggestedReorderQty({
        netQtyLookback: 5,
        lookbackDays: 90,
        availQty: 2,
        minStockLevel: 15,
        targetCoverDays: 30,
      })
    ).toBe(13);
    // adequate stock returns 0
    expect(
      computeSuggestedReorderQty({
        netQtyLookback: 30,
        lookbackDays: 90,
        availQty: 25,
        minStockLevel: 5,
        targetCoverDays: 30,
      })
    ).toBe(0);
    // zero demand and zero minStock returns 0
    expect(
      computeSuggestedReorderQty({
        netQtyLookback: 0,
        lookbackDays: 90,
        availQty: 0,
        minStockLevel: 0,
        targetCoverDays: 30,
      })
    ).toBe(0);
  });

  it('classifies margin alerts accurately', () => {
    expect(classifyMarginAlert(120, 100, 10)).toEqual({
      marginPct: -20,
      profitPerUnit: -20,
      severity: 'loss',
    });
    expect(classifyMarginAlert(100, 100, 10)).toEqual({
      marginPct: 0,
      profitPerUnit: 0,
      severity: 'breakeven',
    });
    expect(classifyMarginAlert(95, 100, 10)).toEqual({
      marginPct: 5,
      profitPerUnit: 5,
      severity: 'low_margin',
    });
    expect(classifyMarginAlert(70, 100, 10)).toEqual({
      marginPct: 30,
      profitPerUnit: 30,
      severity: 'healthy',
    });
  });

  it('summarizes dead stock totals safely', () => {
    expect(
      summarizeDeadStock([
        {
          id: '1',
          sku: 'A',
          part_number: null,
          name_ar: 'قطعة أ',
          stock_quantity: 10,
          cost_price: 50,
          total_value: 500,
          last_sale_date: null,
          days_since_last_sale: null,
        },
        {
          id: '2',
          sku: 'B',
          part_number: '123',
          name_ar: 'قطعة ب',
          stock_quantity: 5,
          cost_price: 20,
          total_value: 100,
          last_sale_date: '2026-01-01',
          days_since_last_sale: 350,
        },
      ])
    ).toEqual({
      itemCount: 2,
      totalUnits: 15,
      totalCapitalValue: 600,
    });
  });
});
