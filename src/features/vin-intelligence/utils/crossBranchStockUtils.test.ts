import { describe, expect, it } from 'vitest';
import {
  groupCrossBranchStockByProduct,
  sumCrossBranchQuantity,
  type CrossBranchWarehouseStock,
} from './crossBranchStockUtils';

const SAMPLE_ROWS: CrossBranchWarehouseStock[] = [
  { productId: 'p1', branchId: 'b1', branchName: 'فرع وائل', warehouseId: 'w1', warehouseName: 'المحل', availableQuantity: 3 },
  { productId: 'p1', branchId: 'b1', branchName: 'فرع وائل', warehouseId: 'w2', warehouseName: 'المخزن', availableQuantity: 2 },
  { productId: 'p1', branchId: 'b2', branchName: 'فرع محمد', warehouseId: 'w3', warehouseName: 'الرئيسي', availableQuantity: 9 },
  { productId: 'p1', branchId: 'b3', branchName: 'فرع غمدان', warehouseId: 'w4', warehouseName: 'المحل', availableQuantity: 0 },
  { productId: 'p2', branchId: 'b2', branchName: 'فرع محمد', warehouseId: 'w3', warehouseName: 'الرئيسي', availableQuantity: -2 },
];

describe('crossBranchStockUtils', () => {
  it('aggregates multiple warehouses per branch and sorts descending', () => {
    const grouped = groupCrossBranchStockByProduct(SAMPLE_ROWS);
    const p1 = grouped.p1;

    expect(p1).toHaveLength(2);
    expect(p1[0]).toMatchObject({ branchId: 'b2', totalQuantity: 9 });
    expect(p1[1]).toMatchObject({ branchId: 'b1', totalQuantity: 5 });
    expect(p1[1]?.warehouses).toHaveLength(2);
  });

  it('filters non-positive rows and sums branch quantities safely', () => {
    const grouped = groupCrossBranchStockByProduct(SAMPLE_ROWS);

    expect(grouped.p2).toBeUndefined();
    expect(sumCrossBranchQuantity(grouped.p1)).toBe(14);
    expect(sumCrossBranchQuantity(undefined)).toBe(0);
  });

  it('returns an empty object for empty input', () => {
    expect(groupCrossBranchStockByProduct([])).toEqual({});
  });
});
