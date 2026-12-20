import { describe, expect, it } from 'vitest';
import { buildBranchComparisonRows } from './branchComparisonUtils';

describe('branchComparisonUtils', () => {
  it('computes shares, margins, totals, and leaders sorted by sales descending', () => {
    const result = buildBranchComparisonRows([
      {
        branchId: 'b2',
        branchCode: 'B2',
        branchName: 'فرع محمد',
        isMain: false,
        sales: 4000,
        cogs: 2400,
        grossProfit: 1600,
        expenses: 200,
        receiptBonds: 1500,
        paymentBonds: 500,
        customerDebts: 10000,
        supplierDebts: 5000,
        invoiceCount: 20,
        lowStockCount: 3,
        outOfStockCount: 10,
      },
      {
        branchId: 'b1',
        branchCode: 'B1',
        branchName: 'فرع وائل',
        isMain: true,
        sales: 6000,
        cogs: 4200,
        grossProfit: 1800,
        expenses: 300,
        receiptBonds: 2500,
        paymentBonds: 1000,
        customerDebts: 20000,
        supplierDebts: 8000,
        invoiceCount: 35,
        lowStockCount: 5,
        outOfStockCount: 15,
      },
    ]);

    expect(result.rows.map(r => r.branchId)).toEqual(['b1', 'b2']);
    expect(result.rows[0]?.salesSharePct).toBe(60);
    expect(result.rows[0]?.grossMarginPct).toBe(30);
    expect(result.rows[0]?.netOperatingProfit).toBe(1500);
    expect(result.rows[1]?.salesSharePct).toBe(40);
    expect(result.rows[1]?.grossMarginPct).toBe(40);
    expect(result.topSalesBranchId).toBe('b1');
    expect(result.topMarginBranchId).toBe('b2');
    expect(result.totals.sales).toBe(10000);
    expect(result.totals.grossMarginPct).toBe(34);
    expect(result.totals.netOperatingProfit).toBe(2900);
    expect(result.totals.invoiceCount).toBe(55);
  });

  it('handles zero sales safely without NaN', () => {
    const result = buildBranchComparisonRows([
      {
        branchId: 'b1',
        branchCode: 'B1',
        branchName: 'فرع وائل',
        isMain: true,
        sales: 0,
        cogs: 0,
        grossProfit: 0,
        expenses: 100,
        receiptBonds: 0,
        paymentBonds: 0,
        customerDebts: 500,
        supplierDebts: 200,
        invoiceCount: 0,
        lowStockCount: 0,
        outOfStockCount: 0,
      },
    ]);

    expect(result.rows[0]?.salesSharePct).toBe(0);
    expect(result.rows[0]?.grossMarginPct).toBe(0);
    expect(result.rows[0]?.netOperatingProfit).toBe(-100);
    expect(result.topSalesBranchId).toBeNull();
    expect(result.topMarginBranchId).toBeNull();
  });

  it('excludes zero or negative gross margin branches from topMarginBranchId', () => {
    const result = buildBranchComparisonRows([
      {
        branchId: 'b1',
        branchCode: 'B1',
        branchName: 'فرع خاسر',
        isMain: true,
        sales: 5000,
        cogs: 5500,
        grossProfit: -500,
        expenses: 100,
        receiptBonds: 0,
        paymentBonds: 0,
        customerDebts: 0,
        supplierDebts: 0,
        invoiceCount: 10,
        lowStockCount: 0,
        outOfStockCount: 0,
      },
      {
        branchId: 'b2',
        branchCode: 'B2',
        branchName: 'فرع تعادل',
        isMain: false,
        sales: 3000,
        cogs: 3000,
        grossProfit: 0,
        expenses: 50,
        receiptBonds: 0,
        paymentBonds: 0,
        customerDebts: 0,
        supplierDebts: 0,
        invoiceCount: 5,
        lowStockCount: 0,
        outOfStockCount: 0,
      },
    ]);

    expect(result.topSalesBranchId).toBe('b1');
    expect(result.topMarginBranchId).toBeNull();
  });
});
