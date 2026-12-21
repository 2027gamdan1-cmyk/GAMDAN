import { beforeEach, describe, expect, it, vi } from 'vitest';
import { addProductToSession } from '../utils/auditItemHelpers';
import { inventoryPersistence } from '../services/inventoryPersistenceService';
import type { Product } from '../types';

const makeProduct = (id: string, name: string, qty = 0): Product => ({
  id,
  company_id: 'comp-1',
  name,
  name_ar: name,
  sku: `SKU-${id}`,
  part_number: `PN-${id}`,
  alternative_numbers: null,
  brand: 'BMK',
  category: 'عام',
  size: null,
  specifications: null,
  stock_quantity: qty,
  cost_price: 50,
  sale_price: 80,
  min_stock_level: 1,
  is_core: false,
  item_type: 'stock',
  unit: 'pcs',
  created_at: '2026-12-22',
  warehouse_distribution: [{ warehouse_id: 'wh-1', warehouse_name: 'المحل', quantity: qty }],
});

describe('inventoryPersistence — عزل مسودات الجلسات وحفظ كل ضغطة مفتاح', () => {
  beforeEach(() => {
    sessionStorage.clear();
  });

  it('يعزل مسودتي جلستين مختلفتين ولا تمسح إحداهما الأخرى', () => {
    inventoryPersistence.upsertLocalQuantitySync('sess-A', 'wh-1', 'prod-1', 5);
    inventoryPersistence.upsertLocalQuantitySync('sess-B', 'wh-1', 'prod-2', 9);

    inventoryPersistence.clearSession('sess-A');

    expect(sessionStorage.getItem('inventory_session_draft_sess-A')).toBeNull();
    const rawB = sessionStorage.getItem('inventory_session_draft_sess-B');
    expect(rawB).not.toBeNull();
    const parsedB = JSON.parse(rawB!) as { items: Array<{ productId: string; countedQuantity: number }> };
    expect(parsedB.items).toEqual([
      expect.objectContaining({ productId: 'prod-2', countedQuantity: 9 }),
    ]);
  });

  it('يحدّث كمية نفس المنتج فوراً دون تكرار أو فقدان بقية الأصناف', () => {
    inventoryPersistence.upsertLocalQuantitySync('sess-1', 'wh-1', 'prod-1', 2);
    inventoryPersistence.upsertLocalQuantitySync('sess-1', 'wh-1', 'prod-2', 7);
    inventoryPersistence.upsertLocalQuantitySync('sess-1', 'wh-1', 'prod-1', 4);

    const raw = sessionStorage.getItem('inventory_session_draft_sess-1');
    const parsed = JSON.parse(raw!) as { items: Array<{ productId: string; countedQuantity: number }> };
    expect(parsed.items).toHaveLength(2);
    expect(parsed.items.find(i => i.productId === 'prod-1')?.countedQuantity).toBe(4);
    expect(parsed.items.find(i => i.productId === 'prod-2')?.countedQuantity).toBe(7);
  });

  it('لا تطمس كتابة قديمة متأخرة (saveLocalSync/removeLocalItemSync) كمية أحدث كُتبت لاحقاً', () => {
    const t0 = Date.now() - 1000;
    inventoryPersistence.upsertLocalQuantitySync('sess-ts', 'wh-1', 'prod-1', 5);
    // محاكاة وصول لقطة قديمة تحمل timestamp أقدم بقيمة null
    inventoryPersistence.saveLocalSync({
      sessionId: 'sess-ts',
      warehouseId: 'wh-1',
      items: [{ productId: 'prod-1', countedQuantity: null, timestamp: t0, synced: false }],
      lastSavedAt: t0,
      isDirty: true,
    });
    const raw = sessionStorage.getItem('inventory_session_draft_sess-ts');
    const parsed = JSON.parse(raw!) as { items: Array<{ productId: string; countedQuantity: number | null }> };
    expect(parsed.items.find(i => i.productId === 'prod-1')?.countedQuantity).toBe(5);

    inventoryPersistence.removeLocalItemSync('sess-ts', 'prod-1');
    const afterRemove = JSON.parse(
      sessionStorage.getItem('inventory_session_draft_sess-ts')!
    ) as { items: Array<unknown> };
    expect(afterRemove.items).toHaveLength(0);
  });
});

describe('addProductToSession — تثبيت معرّف الخادم دون إعادة ضبط الكميات', () => {
  it('يستدعي onServerIdCreated ولا يعيد استدعاء syncItems عند نجاح إضافة الصنف', () => {
    const syncItems = vi.fn();
    const onServerIdCreated = vi.fn();
    const addItemToAudit = vi.fn((_payload, opts) => {
      opts?.onSuccess?.({ id: 'server-row-99' });
    });

    addProductToSession({
      product: makeProduct('prod-new', 'بمب بترول', 2),
      sessionId: 'sess-1',
      warehouseId: 'wh-1',
      items: [{ product_id: 'prod-old', expected_quantity: 1, counted_quantity: 5 }],
      accumulateQuantity: vi.fn(),
      syncItems,
      resetSearch: vi.fn(),
      showToast: vi.fn(),
      addItemToAudit,
      onServerIdCreated,
      currentItemsAfterMutation: () => [],
    });

    // فقط مرة واحدة للإضافة المتفائلة، ولا يُعاد استدعاؤها عند رجوع الخادم!
    expect(syncItems).toHaveBeenCalledTimes(1);
    expect(onServerIdCreated).toHaveBeenCalledWith('prod-new', 'server-row-99');
  });

  it('يمرّر الصنف الموجود مسبقاً إلى accumulateQuantity دون استدعاء addItemToAudit', () => {
    const accumulateQuantity = vi.fn();
    const addItemToAudit = vi.fn();

    addProductToSession({
      product: makeProduct('prod-old', 'بمب بترول', 2),
      sessionId: 'sess-1',
      warehouseId: 'wh-1',
      items: [{ product_id: 'prod-old', expected_quantity: 2, counted_quantity: 2 }],
      accumulateQuantity,
      syncItems: vi.fn(),
      resetSearch: vi.fn(),
      showToast: vi.fn(),
      addItemToAudit,
      currentItemsAfterMutation: () => [],
    });

    expect(accumulateQuantity).toHaveBeenCalledTimes(1);
    expect(addItemToAudit).not.toHaveBeenCalled();
  });
});
