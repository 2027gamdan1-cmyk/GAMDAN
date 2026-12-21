import { describe, it, expect } from 'vitest';
import {
  applyLiveQuantities,
  mergeDraftQuantities,
  resolveExpectedQuantity,
} from './auditItemHelpers';
import type { Product } from '../types';

describe('resolveExpectedQuantity', () => {
  const dummyProduct: Product = {
    id: 'prod-1',
    company_id: 'comp-1',
    name: 'بطارية 50 ايسي ديلكو اكتروني يمين R',
    name_ar: 'بطارية 50 ايسي ديلكو اكتروني يمين R',
    sku: '1011799',
    part_number: 'N50MFR',
    alternative_numbers: null,
    brand: 'ACDelco',
    category: 'بطاريات',
    size: null,
    specifications: null,
    stock_quantity: -79, // Total from other warehouses
    cost_price: 100,
    sale_price: 150,
    min_stock_level: 5,
    is_core: false,
    item_type: 'stock',
    unit: 'حبة',
    created_at: '2026-11-01',
    warehouse_distribution: [
      {
        warehouse_id: 'wh-wael',
        warehouse_name: 'المحل - فرع وائل',
        quantity: -79,
      },
    ],
  };

  it('returns 0 when warehouseId is provided but not in warehouse_distribution (prevents cross-branch leak)', () => {
    // When auditing 'wh-mohammed', it has no stock record, so it must return 0, NEVER -79
    const result = resolveExpectedQuantity(dummyProduct, 'wh-mohammed');
    expect(result).toBe(0);
  });

  it('returns exact warehouse stock when warehouseId exists in distribution', () => {
    const result = resolveExpectedQuantity(dummyProduct, 'wh-wael');
    expect(result).toBe(-79);
  });

  it('returns 0 when warehouseId is provided and warehouse_distribution is empty', () => {
    const productWithoutDist: Product = {
      ...dummyProduct,
      warehouse_distribution: [],
    };
    const result = resolveExpectedQuantity(productWithoutDist, 'wh-mohammed');
    expect(result).toBe(0);
  });

  it('falls back to stock_quantity only when warehouseId is undefined/empty', () => {
    const result = resolveExpectedQuantity(dummyProduct, undefined);
    expect(result).toBe(-79);

    const resultEmpty = resolveExpectedQuantity(dummyProduct, '');
    expect(resultEmpty).toBe(-79);
  });
});

describe('mergeDraftQuantities & applyLiveQuantities', () => {
  it('preserves explicit null clears from draft instead of resurrecting server quantities', () => {
    const base = [
      { product_id: 'p1', counted_quantity: 5, expected_quantity: 2 },
      { product_id: 'p2', counted_quantity: 3, expected_quantity: 1 },
    ];
    const draft = [{ productId: 'p1', countedQuantity: null }];
    const merged = mergeDraftQuantities(base, draft);
    expect(merged.find(i => i.product_id === 'p1')?.counted_quantity).toBeNull();
    expect(merged.find(i => i.product_id === 'p2')?.counted_quantity).toBe(3);
  });

  it('keeps extra local/draft products not yet returned from server', () => {
    const base = [{ product_id: 'p1', counted_quantity: 2 }];
    const draft = [{ productId: 'p-new', countedQuantity: 7 }];
    const merged = mergeDraftQuantities(base, draft);
    expect(merged).toHaveLength(2);
    expect(merged.find(i => i.product_id === 'p-new')?.counted_quantity).toBe(7);
  });

  it('applies liveQuantities map without mutating reference when unchanged', () => {
    const items = [{ product_id: 'p1', counted_quantity: 4 }];
    const sameMap = new Map<string, number | null>([['p1', 4]]);
    expect(applyLiveQuantities(items, sameMap)).toBe(items);

    const changedMap = new Map<string, number | null>([['p1', 9]]);
    const next = applyLiveQuantities(items, changedMap);
    expect(next[0]?.counted_quantity).toBe(9);
    expect(items[0]?.counted_quantity).toBe(4);
  });
});
