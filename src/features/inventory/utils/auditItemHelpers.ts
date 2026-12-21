/**
 * دوال مساعدة نقية لإجراءات أصناف الجرد (هوية الصنف / دمج المسودة / إضافة / حذف).
 * مصدر الحقيقة الوحيد لمنطق الصفوف النقي عبر جميع خطافات ومكونات الجرد.
 */
import type { Product } from '../types';
import { toCountedQuantity } from './auditQuantity';
import { firstFilled, toNumber, toText } from './valueCoercion';

export type AuditItems = Array<Record<string, unknown>>;

/** حمولة إضافة صنف إلى جلسة الجرد. */
export type AddItemToAudit = (
  payload: { sessionId: string; productId: string; expectedQuantity: number },
  options?: { onSuccess?: (result: unknown) => void; onError?: () => void }
) => void;

/** حمولة حذف صنف من جلسة الجرد. */
export type RemoveItemFromAudit = (
  payload: { itemId?: string; productId: string; sessionId: string },
  options?: { onSuccess?: () => void; onError?: () => void }
) => void;

/** هدف الحذف القادم من جدول الأصناف. */
export interface AuditItemIdentifier {
  id?: string;
  productId: string;
}

/** معرّف الصنف النصّي (product_id ثم id) — بلا تحويل ضمني لكائنات. */
export const itemProductId = (item: Record<string, unknown>): string =>
  firstFilled(toText(item.product_id), toText(item.id));

/** معرّف المنتج المتداخل في علاقة `products`. */
export const nestedProductId = (item: Record<string, unknown>): string => {
  const nested = item.products;
  if (nested === null || typeof nested !== 'object') return '';
  return toText((nested as Record<string, unknown>).id);
};

/** الهوية الكاملة لصف الجرد عبر جميع المصادر (product_id → products.id → id → audit_item_id). */
export const resolveAuditProductId = (item: Record<string, unknown>): string =>
  firstFilled(
    toText(item.product_id),
    nestedProductId(item),
    toText(item.id),
    toText(item.audit_item_id)
  );

/** هل الكميتان متساويتان بعد التطبيع (فراغ/NaN = غير مجرود)؟ */
export const isSameAuditQuantity = (left: unknown, right: unknown): boolean =>
  toCountedQuantity(left) === toCountedQuantity(right);

/** يطبّق خريطة الكميات الحيّة بمفتاح `product_id` فوق أي قائمة أصناف (لا يُغيّر المرجع إن لم يتغيّر شيء). */
export const applyLiveQuantities = (
  items: AuditItems,
  liveMap?: ReadonlyMap<string, number | null> | null
): AuditItems => {
  if (items.length === 0 || !liveMap || liveMap.size === 0) return items;
  let changed = false;
  const next = items.map(item => {
    const id = itemProductId(item);
    if (id === '' || !liveMap.has(id)) return item;
    const liveQty = liveMap.get(id) ?? null;
    if (isSameAuditQuantity(item.counted_quantity, liveQty)) return item;
    changed = true;
    return { ...item, counted_quantity: liveQty };
  });
  return changed ? next : items;
};

/**
 * يدمج كميات مسودة محلية فوق قائمة أساسية مع:
 * 1. الحفاظ الكامل على التفريغ الصريح (`null`) حتى لا يعود الرقم القديم من الخادم.
 * 2. الحفاظ على الأصناف المحلية/الجديدة غير الموجودة بعد في `baseList`.
 */
export const mergeDraftQuantities = (
  baseList: ReadonlyArray<Record<string, unknown>>,
  draftItems: ReadonlyArray<Record<string, unknown>>
): AuditItems => {
  if (draftItems.length === 0) return [...baseList];
  const mergedItems: AuditItems = [...baseList];

  const indexById = new Map<string, number>();
  mergedItems.forEach((item, idx) => {
    const id = itemProductId(item);
    if (id !== '') indexById.set(id, idx);
  });

  for (const rawDraft of draftItems) {
    const draftProductId = firstFilled(
      toText(rawDraft.productId),
      toText(rawDraft.product_id),
      toText(rawDraft.id)
    );
    if (draftProductId === '') continue;

    const hasCountedKey =
      Object.prototype.hasOwnProperty.call(rawDraft, 'countedQuantity') ||
      Object.prototype.hasOwnProperty.call(rawDraft, 'counted_quantity');
    const rawQty = Object.prototype.hasOwnProperty.call(rawDraft, 'countedQuantity')
      ? rawDraft.countedQuantity
      : rawDraft.counted_quantity;
    const draftCountedQty = hasCountedKey ? toCountedQuantity(rawQty) : undefined;

    const existingIndex = indexById.get(draftProductId);
    if (existingIndex !== undefined) {
      const existing = mergedItems.at(existingIndex);
      if (existing !== undefined && hasCountedKey) {
        mergedItems[existingIndex] = { ...existing, counted_quantity: draftCountedQty ?? null };
      }
    } else {
      indexById.set(draftProductId, mergedItems.length);
      mergedItems.push({
        ...rawDraft,
        product_id: draftProductId,
        counted_quantity: draftCountedQty ?? null,
      });
    }
  }

  return mergedItems;
};

/** الكمية المتوقّعة من توزيع المخازن أو من رصيد المنتج (مع عزل المستودع). */
export const resolveExpectedQuantity = (product: Product, warehouseId: string | undefined): number => {
  if (warehouseId !== undefined && warehouseId !== '') {
    const distribution = product.warehouse_distribution;
    if (distribution !== undefined && Array.isArray(distribution)) {
      const stock = distribution.find(w => w.warehouse_id === warehouseId);
      if (stock !== undefined) return toNumber(stock.quantity);
    }
    return 0;
  }
  return toNumber(product.stock_quantity);
};

/** يبني صنفاً متفائلاً (يظهر فوراً قبل تأكيد الخادم). */
export const buildOptimisticItem = (product: Product, expectedQuantity: number): Record<string, unknown> => {
  const displayName = firstFilled(product.name_ar, product.name, 'بدون اسم');
  return {
    product_id: product.id,
    expected_quantity: expectedQuantity,
    counted_quantity: null,
    products: {
      id: product.id,
      name: displayName,
      name_ar: displayName,
      sku: firstFilled(product.sku, '---'),
      part_number: product.part_number ?? null,
      brand: product.brand ?? null,
      size: product.size ?? null,
      category: firstFilled(toText((product as unknown as { category?: unknown }).category), 'عام'),
      cost_price: toNumber(product.cost_price),
      purchase_price: product.purchase_price === undefined ? null : toNumber(product.purchase_price),
    },
  };
};

/** يحذف الصنف المستهدف (بالمعرّف أو بمعرّف المنتج) من قائمة الجرد. */
export const removeTargetItem = (items: AuditItems, target: AuditItemIdentifier): AuditItems =>
  items.filter(item => {
    const sameRow =
      target.id === undefined || (item.id !== target.id && item.audit_item_id !== target.id);
    const sameProduct = target.productId === '' || itemProductId(item) !== target.productId;
    return sameRow && sameProduct;
  });

/** يثبّت معرّف الصنف الحقيقي القادم من الخادم على الصنف المتفائل. */
const applyServerId = (items: AuditItems, productId: string, realId: string): AuditItems =>
  items.map(item =>
    itemProductId(item) === productId || nestedProductId(item) === productId
      ? { ...item, id: realId, audit_item_id: realId }
      : item
  );

/** معرّف الصنف كما يعيده الخادم بعد الإضافة. */
const createdItemId = (result: unknown): string =>
  result !== null && typeof result === 'object'
    ? toText((result as Record<string, unknown>).id)
    : '';

/** يضيف منتجاً إلى الجلسة: تمرير الموجود إلى معالج التركيز أو إضافة متفائلة ثم تثبيت معرّف الخادم. */
export const addProductToSession = (options: {
  product: Product;
  sessionId: string;
  warehouseId: string | undefined;
  items: AuditItems;
  accumulateQuantity: (items: AuditItems, index: number, product: Product) => void;
  syncItems: (items: AuditItems) => void;
  resetSearch: () => void;
  showToast: (message: string, type: 'success' | 'info', opts: { hideAfter: number }) => void;
  addItemToAudit: AddItemToAudit;
  currentItemsAfterMutation: () => AuditItems;
  onServerIdCreated?: ((productId: string, realId: string) => void) | undefined;
}): void => {
  const { product, items, sessionId } = options;
  const existingIndex = items.findIndex(
    item => itemProductId(item) === product.id || nestedProductId(item) === product.id
  );
  if (existingIndex >= 0) {
    options.accumulateQuantity(items, existingIndex, product);
    return;
  }

  const expectedQuantity = resolveExpectedQuantity(product, options.warehouseId);
  options.syncItems([buildOptimisticItem(product, expectedQuantity), ...items]);
  options.resetSearch();
  const displayName = firstFilled(product.name_ar, product.name);
  options.showToast(`تمت إضافة "${displayName}" إلى مسودة الجرد`, 'success', { hideAfter: 1500 });

  options.addItemToAudit(
    { sessionId, productId: product.id, expectedQuantity },
    {
      onSuccess: (result: unknown) => {
        const realId = createdItemId(result);
        if (realId === '') return;
        if (options.onServerIdCreated) {
          options.onServerIdCreated(product.id, realId);
          return;
        }
        options.syncItems(applyServerId(options.currentItemsAfterMutation(), product.id, realId));
      },
      onError: () => {
        options.syncItems(
          options.currentItemsAfterMutation().filter(item => itemProductId(item) !== product.id)
        );
      },
    }
  );
};

/** حذف متفائل لصنف مع طلب حذفه من الخادم والتراجع عند الفشل. */
export const removeItemFromSession = (options: {
  target: AuditItemIdentifier;
  sessionId: string;
  currentItems: AuditItems;
  syncItems: (items: AuditItems) => void;
  onRemoved: () => void;
  onConfirmed?: (() => void) | undefined;
  removeItemFromAudit: RemoveItemFromAudit;
}): void => {
  const { target, sessionId, currentItems, syncItems, onRemoved, onConfirmed } = options;
  options.syncItems(removeTargetItem(currentItems, target));
  onRemoved();
  options.removeItemFromAudit(
    {
      ...(target.id === undefined ? {} : { itemId: target.id }),
      productId: target.productId,
      sessionId,
    },
    {
      onSuccess: () => {
        onConfirmed?.();
      },
      onError: () => {
        syncItems(currentItems);
      },
    }
  );
};
