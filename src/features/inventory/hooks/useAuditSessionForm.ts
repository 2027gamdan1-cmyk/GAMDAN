/**
 * إدارة نموذج جرد المخزون: مزامنة النموذج ↔ جلسة العمل ↔ الخادم.
 *
 * سبب وجود الملف: كانت هذه الكتلة (~130 سطراً: `useForm`، ثلاث `useEffect`
 * للمزامنة، حساب `displayItems`، بناء `prepareProgressItems`، والحفظ عند مغادرة
 * الصفحة) مكتوبة داخل `AuditSessionPage` فرفعت حجمها وتعقيدها فوق حدود المشروع.
 *
 * إصلاح مهم (العيب B4 في تقرير التدقيق): كان `watchedItems` يُقرأ بـ
 * `getValues('items')` **أثناء الرسم**، و`getValues` لا يشترك في تغييرات النموذج،
 * فكان الجدول يعرض لقطة قديمة بعد أول تعديل. الآن `useWatch` يعيد الرسم عند كل
 * تغيير فعلي في مصفوفة الأصناف.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useForm, useWatch, type UseFormRegister, type UseFormReturn } from 'react-hook-form';
import { computeItemsSignature } from '../utils/auditProgressSignature';
import { toCountedQuantity } from '../utils/auditQuantity';
import { itemProductId } from '../utils/auditItemHelpers';
import { inventoryPersistence } from '../services/inventoryPersistenceService';

export interface AuditFormValues {
  items: Array<Record<string, unknown>>;
}

export interface UseAuditSessionFormOptions {
  /** معرّف الجلسة لحفظ الكميات لحظياً في sessionStorage المعزول بالجلسة. */
  sessionId?: string | undefined;
  /** معرّف المستودع للمسودة المحلية. */
  warehouseId?: string | undefined;
  /** أصناف الجلسة كما وصلت من الخادم. */
  serverItems: Array<Record<string, unknown>>;
  /** أصناف المسودة المحلية (sessionStorage/الخادم). */
  sessionItems: Array<Record<string, unknown>>;
  isCompleted: boolean;
  isRestoring: boolean;
  updateItems: (items: Array<Record<string, unknown>>) => void;
  patchItemServerId?: ((productId: string, realId: string) => void) | undefined;
  markDirty?: (() => void) | undefined;
  mergeWithServer: (items: Array<Record<string, unknown>>) => void;
}

export interface UseAuditSessionFormReturn {
  register: UseFormRegister<AuditFormValues>;
  getValues: UseFormReturn<AuditFormValues>['getValues'];
  reset: UseFormReturn<AuditFormValues>['reset'];
  /** الأصناف المعروضة في الجدول (تتفاعل مع إضافة/حذف الأصناف والكميات الحيّة بمفتاح product_id). */
  displayItems: Array<Record<string, unknown>>;
  /**
   * أصناف محسوبة للإحصاءات فقط: نفس `displayItems` مع دمج الكميات الحيّة،
   * كي تتحدّث البلاطات (المجرود/المتبقي/الفروقات/الأثر المالي) لحظياً أثناء الكتابة.
   */
  statsItems: Array<Record<string, unknown>>;
  /** خريطة الكميات المجرودة مرتبطة بمعرّف المنتج product_id (مصدر الحقيقة للجدول المتحكَّم به). */
  quantitiesByProductId: Record<string, number | null>;
  /** يُستدعى بعد أي تعديل مباشر على قائمة الأصناف لتحديث الحالة والمسودة دون كبت حفظ الخادم. */
  syncItemsMutation: (items: Array<Record<string, unknown>>) => void;
  /** يثبّت معرّف الخادم للصنف الجديد دون المساس بكمياته أو إعادة ضبط النموذج. */
  patchServerItemId: (productId: string, realId: string) => void;
  /** يسجّل كمية المنتج فوراً في خريطة product_id و sessionStorage ويعلّم الصنف كغير محفوظ. */
  recordQuantityChange: (productId: string, quantity: number | null) => void;
  /** يزيل معرّف منتج من الخرائط الحيّة عند حذفه من الجلسة. */
  forgetProductQuantity: (productId: string) => void;
  /** مرجع حيّ لأحدث كميات كل منتج بمفتاح product_id. */
  liveQuantitiesRef: React.RefObject<Map<string, number | null>>;
  /** معرّفات المنتجات التي عُدّلت كميتها ولم تُؤكَّد من الخادم بعد. */
  dirtyProductIdsRef: React.RefObject<Set<string>>;
  /** بصمة آخر حفظ **مؤكَّد على الخادم** (مفصولة عن بصمة الحالة المحلية). */
  lastSyncedRef: React.RefObject<string>;
}

const FORM_DEFAULTS: AuditFormValues = { items: [] };

/** يدمج كميات المسودة المحلية على أصناف الخادم (المحلي أولاً بما في ذلك التفريغ الصريح null). */
const mergeDraftQuantities = (
  serverItems: Array<Record<string, unknown>>,
  sessionItems: Array<Record<string, unknown>>
): Array<Record<string, unknown>> => {
  if (sessionItems.length === 0) return serverItems;

  return serverItems.map(serverItem => {
    const serverProductId = serverItem.product_id ?? serverItem.id;
    const local = sessionItems.find(item => (item.product_id ?? item.id) === serverProductId);
    if (local !== undefined && Object.prototype.hasOwnProperty.call(local, 'counted_quantity')) {
      return { ...serverItem, counted_quantity: local.counted_quantity ?? null };
    }
    return serverItem;
  });
};

/** يطبّق خريطة الكميات الحيّة المرتبطة بـ product_id فوق أي قائمة أصناف (مقاوم لإعادة الترتيب وRealtime). */
const applyLiveQuantityMap = (
  items: Array<Record<string, unknown>>,
  liveMap: Map<string, number | null>
): Array<Record<string, unknown>> => {
  if (items.length === 0 || liveMap.size === 0) return items;
  let changed = false;
  const next = items.map(item => {
    const id = itemProductId(item);
    if (id === '' || !liveMap.has(id)) return item;
    const liveQty = liveMap.get(id) ?? null;
    if (isSameQuantity(item.counted_quantity, liveQty)) return item;
    changed = true;
    return { ...item, counted_quantity: liveQty };
  });
  return changed ? next : items;
};

/** يزامن النموذج مع ثلاث مصادر: البذرة الأولى، المسودة المحلية، وتحديثات الخادم. */
const useItemsSynchronization = ({
  serverItems,
  sessionItems,
  isCompleted,
  isRestoring,
  mergeWithServer,
  reset,
  liveQuantitiesRef,
  lastSyncedRef,
}: {
  serverItems: Array<Record<string, unknown>>;
  sessionItems: Array<Record<string, unknown>>;
  isCompleted: boolean;
  isRestoring: boolean;
  mergeWithServer: (items: Array<Record<string, unknown>>) => void;
  reset: UseFormReturn<AuditFormValues>['reset'];
  liveQuantitiesRef: React.RefObject<Map<string, number | null>>;
  lastSyncedRef: React.RefObject<string>;
}): void => {
  const hasLoadedServerItemsRef = useRef(false);

  useEffect(() => {
    if (serverItems.length === 0 || hasLoadedServerItemsRef.current) return;
    hasLoadedServerItemsRef.current = true;
    const itemsToReset = applyLiveQuantityMap(
      mergeDraftQuantities(serverItems, sessionItems),
      liveQuantitiesRef.current
    );
    lastSyncedRef.current = computeItemsSignature(itemsToReset);
    reset({ items: itemsToReset });
  }, [serverItems, sessionItems, reset, liveQuantitiesRef, lastSyncedRef]);

  useEffect(() => {
    if (isCompleted || sessionItems.length === 0) return;
    // نحتفظ بالبصمة المحلية فقط ولا نعيد reset() لحقول RHF لأن الجدول الآن متحكَّم به بالكامل بمفتاح product_id.
    const mergedWithLive = applyLiveQuantityMap(sessionItems, liveQuantitiesRef.current);
    const serialized = computeItemsSignature(mergedWithLive);
    if (serialized === lastSyncedRef.current) return;
    lastSyncedRef.current = serialized;
  }, [sessionItems, isCompleted, liveQuantitiesRef, lastSyncedRef]);

  useEffect(() => {
    if (isCompleted || isRestoring || serverItems.length === 0) return;
    if (!hasLoadedServerItemsRef.current) return;
    mergeWithServer(serverItems);
  }, [serverItems, isCompleted, isRestoring, mergeWithServer]);
};

/** هل الكميتان متساويتان بعد التطبيع (فراغ/NaN = غير مجرود)؟ */
const isSameQuantity = (left: unknown, right: unknown): boolean => {
  const a = toCountedQuantity(left);
  const b = toCountedQuantity(right);
  return a === b;
};

export const useAuditSessionForm = ({
  sessionId,
  warehouseId,
  serverItems,
  sessionItems,
  isCompleted,
  isRestoring,
  updateItems,
  patchItemServerId,
  markDirty,
  mergeWithServer,
}: UseAuditSessionFormOptions): UseAuditSessionFormReturn => {
  const { register, reset, getValues, control } = useForm<AuditFormValues>({
    defaultValues: FORM_DEFAULTS,
    shouldUnregister: false,
  });
  // بصمة آخر مزامنة **محلية** (مفصولة عن بصمة آخر حفظ مؤكّد على الخادم)
  const lastFormSignatureRef = useRef<string>('');
  // بصمة آخر حفظ **مؤكّد على الخادم** فقط (لا تُعدّلها إضافة صنف أو مزامنة محلية!)
  const lastSyncedRef = useRef<string>('');
  const liveQuantitiesRef = useRef<Map<string, number | null>>(new Map());
  const dirtyProductIdsRef = useRef<Set<string>>(new Set());
  const [liveQuantitiesState, setLiveQuantitiesState] = useState<Record<string, number | null>>({});

  const recordQuantityChange = useCallback(
    (productId: string, quantity: number | null): void => {
      if (productId === '') return;
      liveQuantitiesRef.current.set(productId, quantity);
      dirtyProductIdsRef.current.add(productId);
      markDirty?.();
      if (sessionId) {
        inventoryPersistence.upsertLocalQuantitySync(sessionId, warehouseId, productId, quantity);
      }
      setLiveQuantitiesState(prev => {
        if (Object.prototype.hasOwnProperty.call(prev, productId) && prev[productId] === quantity) {
          return prev;
        }
        return { ...prev, [productId]: quantity };
      });
    },
    [sessionId, warehouseId, markDirty]
  );

  const forgetProductQuantity = useCallback((productId: string): void => {
    if (productId === '') return;
    liveQuantitiesRef.current.delete(productId);
    dirtyProductIdsRef.current.delete(productId);
    setLiveQuantitiesState(prev => {
      if (!Object.prototype.hasOwnProperty.call(prev, productId)) return prev;
      const next = { ...prev };
      delete next[productId];
      return next;
    });
  }, []);

  const patchServerItemId = useCallback(
    (productId: string, realId: string): void => {
      if (productId === '' || realId === '') return;
      // تعديل معرّف الخادم فقط دون المساس بـ counted_quantity أو lastSyncedRef أو reset()!
      patchItemServerId?.(productId, realId);
    },
    [patchItemServerId]
  );

  useItemsSynchronization({
    serverItems,
    sessionItems,
    isCompleted,
    isRestoring,
    mergeWithServer,
    reset,
    liveQuantitiesRef,
    lastSyncedRef: lastFormSignatureRef,
  });

  const watchedItems = useWatch({ control, name: 'items' });

  const displayItems = useMemo(() => {
    if (isCompleted) return serverItems;
    const base = sessionItems.length > 0 ? sessionItems : watchedItems;
    return applyLiveQuantityMap(base, liveQuantitiesRef.current);
  }, [isCompleted, serverItems, sessionItems, watchedItems]);

  // خريطة الكميات النهائية بمفتاح product_id (الحيّ أولاً ثم القادم من القائمة)
  const quantitiesByProductId = useMemo(() => {
    const map: Record<string, number | null> = {};
    for (const item of displayItems) {
      const id = itemProductId(item);
      if (id === '') continue;
      map[id] = toCountedQuantity(item.counted_quantity);
    }
    for (const [id, qty] of Object.entries(liveQuantitiesState)) {
      map[id] = qty;
    }
    return map;
  }, [displayItems, liveQuantitiesState]);

  // الإحصاءات تقرأ من نفس خريطة product_id الحيّة المستخدمة في الجدول المتحكَّم به
  // (دون دمج لقطة React Hook Form القديمة التي لم تعد تسجّل حقول الجدول).
  const statsItems = useMemo(() => {
    if (isCompleted || isRestoring) return displayItems;
    return applyLiveQuantityMap(displayItems, liveQuantitiesRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- liveQuantitiesState يضمن إعادة حساب الإحصاءات فور كل ضغطة مفتاح
  }, [isCompleted, isRestoring, displayItems, liveQuantitiesState]);

  const syncItemsMutation = useCallback(
    (items: Array<Record<string, unknown>>): void => {
      // الاحتفاظ بجميع كميات المستخدم الحيّة للبنود، وعدم تحديث lastSyncedRef
      // هنا أبداً حتى لا يُكبت حفظ الكميات غير المرحّلة إلى الخادم!
      const merged = applyLiveQuantityMap(items, liveQuantitiesRef.current);
      lastFormSignatureRef.current = computeItemsSignature(merged);
      updateItems(merged);
    },
    [updateItems]
  );

  return {
    register,
    getValues,
    reset,
    displayItems,
    statsItems,
    quantitiesByProductId,
    syncItemsMutation,
    patchServerItemId,
    recordQuantityChange,
    forgetProductQuantity,
    liveQuantitiesRef,
    dirtyProductIdsRef,
    lastSyncedRef,
  };
};
