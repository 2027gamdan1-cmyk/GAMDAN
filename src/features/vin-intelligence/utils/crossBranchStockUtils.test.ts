import { describe, expect, it } from 'vitest';
import {
  groupCrossBranchStockByProduct,
  sumCrossBranchQuantity,
} from './crossBranchStockUtils';

describe('crossBranchStockUtils', () => {
  it('aggregates multiple warehouses per branch, filters non-positive rows, and sorts descending', () => {
    const grouped = groupCrossBranchStockByProduct([
      {
        productId: 'p1',
        branchId: 'b1',
        branchName: 'فرع وائل',
        warehouseId: 'w1',
        warehouseName: 'المحل',
        availableQuantity: 3,
      },
      {
        productId: 'p1',
        branchId: 'b1',
        branchName: 'فرع وائل',
        warehouseId: 'w2',
        warehouseName: 'المخزن',
        availableQuantity: 2,
      },
      {
        productId: 'p1',
        branchId: 'b2',
        branchName: 'فرع محمد',
        warehouseId: 'w3',
        warehouseName: 'الرئيسي',
        availableQuantity: 9,
      },
      {
        productId: 'p1',
        branchId: 'b3',
        branchName: 'فرع غمدان',
        warehouseId: 'w4',
        warehouseName: 'المحل',
        availableQuantity: 0,
      },
      {
        productId: 'p2',
        branchId: 'b2',
        branchName: 'فرع محمد',
        warehouseId: 'w3',
        warehouseName: 'الرئيسي',
        availableQuantity: -2,
      },
    ]);

    expect(grouped.p1).toHaveLength(2);
    expect(grouped.p1?.[0]?.branchId).toBe('b2');
    expect(grouped.p1?.[0]?.totalQuantity).toBe(9);
    expect(grouped.p1?.[1]?.branchId).toBe('b1');
    expect(grouped.p1?.[1]?.totalQuantity).toBe(5);
    expect(grouped.p1?.[1]?.warehouses).toHaveLength(2);
    expect(grouped.p2).toBeUndefined();
    expect(sumCrossBranchQuantity(grouped.p1)).toBe(14);
    expect(sumCrossBranchQuantity(undefined)).toBe(0);
  });

  it('returns an empty object for empty input', () => {
    expect(groupCrossBranchStockByProduct([])).toEqual({});
  });
});
