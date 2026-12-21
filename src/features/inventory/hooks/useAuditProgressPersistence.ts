/**
 * حفظ تقدّم الجرد: بناء طلب الحفظ + الحفظ الدوري + الحفظ الإجباري عند المغادرة.
 *
 * سبب وجود الملف: كان هذا الجزء داخل `useAuditSessionForm` فجعل الهوك الواحد
 * يتجاوز حدّ طول الدالة في ESLint. فصل «مزامنة النموذج» عن «حفظ التقدّم» يجعل
 * كل مسؤولية قابلة للاختبار وحدها.
 */
import { useCallback, useEffect, useRef } from 'react';
import type { UseFormReturn } from 'react-hook-form';
import { inventoryService } from '../service';
import { computeItemsSignature } from '../utils/auditProgressSignature';
import { toCountedQuantity } from '../utils/auditQuantity';
import { itemProductId } from '../utils/auditItemHelpers';
import type { AuditFormValues } from './useAuditSessionForm';

/** صنف واحد في طلب حفظ تقدّم الجرد. */
export interface AuditProgressItem {
  id?: string;
  product_id: string;
  counted_quantity: number | null;
}

export interface UseAuditProgressPersistenceOptions {
  sessionId: string | undefined;
  isCompleted: boolean;
  getValues: UseFormReturn<AuditFormValues>['getValues'];
  displayItems: Array<Record<string, unknown>>;
  serverItems: Array<Record<string, unknown>>;
  updateItems: (items: Array<Record<string, unknown>>) => void;
  liveQuantitiesRef?: React.RefObject<Map<string, number | null>>;
  dirtyProductIdsRef?: React.RefObject<Set<string>>;
  lastSyncedRef: React.RefObject<string>;
}

export interface UseAuditProgressPersistenceReturn {
  prepareProgressItems: () => AuditProgressItem[];
  handleSaveProgress: () => void;
  scheduleAutoSaveProgress: () => void;
  flushSaveNow: () => void;
}

/** يبني طلب الحفظ من خريطة product_id الحيّة ثم النموذج مع الرجوع لأصناف المصدر. */
const buildProgressItems = (
  formItems: Array<Record<string, unknown>>,
  sourceList: Array<Record<string, unknown>>,
  liveMap?: Map<string, number | null> | null
): AuditProgressItem[] =>
  sourceList.map((item, idx) => {
    const productId = itemProductId(item);
    const hasLive = productId !== '' && !!liveMap?.has(productId);
    const matchedById =
      productId !== ''
        ? formItems.find(formItem => itemProductId(formItem) === productId)
        : undefined;
    const byIndex = formItems.length === sourceList.length ? formItems.at(idx) : undefined;
    const matched =
      matchedById ??
      (byIndex !== undefined &&
      (itemProductId(byIndex) === '' || itemProductId(byIndex) === productId)
        ? byIndex
        : undefined);
    const formValue = matched?.counted_quantity;
    const rawCounted =
      hasLive && liveMap != null
        ? liveMap.get(productId)
        : formValue !== undefined && formValue !== ''
          ? formValue
          : item.counted_quantity;

    const result: AuditProgressItem = {
      product_id: productId,
      counted_quantity: toCountedQuantity(rawCounted),
    };
    if (typeof item.id === 'string' && item.id.length > 0) result.id = item.id;
    return result;
  });

/** يدمج الكميات المجرودة من خريطة product_id الحيّة والنموذج داخل أصناف المصدر الكاملة. */
const mergeFormQuantitiesIntoSource = (
  formItems: Array<Record<string, unknown>>,
  sourceList: Array<Record<string, unknown>>,
  liveMap?: Map<string, number | null> | null
): Array<Record<string, unknown>> => {
  if (sourceList.length === 0) return formItems;
  if (formItems.length === 0 && (!liveMap || liveMap.size === 0)) return sourceList;

  return sourceList.map((item, idx) => {
    const productId = itemProductId(item);
    if (productId !== '' && liveMap?.has(productId)) {
      return {
        ...item,
        counted_quantity: liveMap.get(productId) ?? null,
      };
    }
    const matchedById =
      productId !== ''
        ? formItems.find(formItem => itemProductId(formItem) === productId)
        : undefined;
    const byIndex = formItems.length === sourceList.length ? formItems.at(idx) : undefined;
    const matched =
      matchedById ??
      (byIndex !== undefined &&
      (itemProductId(byIndex) === '' || itemProductId(byIndex) === productId)
        ? byIndex
        : undefined);

    if (matched === undefined || matched.counted_quantity === undefined) {
      return item;
    }
    return {
      ...item,
      counted_quantity: toCountedQuantity(matched.counted_quantity),
    };
  });
};

/**
 * يحفظ التقدّم عند إغلاق المتصفح أو مغادرة الصفحة داخل التطبيق (SPA).
 * يُسجّل المستمع مرة واحدة، ويقرأ أحدث القيم من مرجع — فلا حفظ عند كل ضغطة مفتاح.
 */
const usePersistOnUnload = (
  latestRef: { current: UseAuditProgressPersistenceOptions },
  lastPersistedSignatureRef: { current: string },
  prepareProgressItems: () => AuditProgressItem[]
): void => {
  useEffect(() => {
    const persist = (toServer: boolean): void => {
      const { isCompleted, sessionId, getValues, displayItems, serverItems, updateItems, liveQuantitiesRef } =
        latestRef.current;
      if (isCompleted) return;
      const formItems = getValues('items');
      const sourceList = displayItems.length > 0 ? displayItems : serverItems;
      const mergedItems = mergeFormQuantitiesIntoSource(
        formItems,
        sourceList,
        liveQuantitiesRef?.current
      );
      if (mergedItems.length === 0) return;
      updateItems(mergedItems);
      if (!toServer || sessionId === undefined) return;
      // لا نُكرّر حفظ نفس المحتوى (يمنع الكتابة المزدوجة في وضع React StrictMode).
      const signature = computeItemsSignature(mergedItems);
      if (signature === lastPersistedSignatureRef.current) return;
      const itemsToSave = prepareProgressItems();
      if (itemsToSave.length === 0) return;
      lastPersistedSignatureRef.current = signature;
      void inventoryService.saveAuditProgress({ sessionId, items: itemsToSave });
    };

    const onBeforeUnload = (): void => {
      persist(true);
    };

    window.addEventListener('beforeunload', onBeforeUnload);
    return (): void => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      persist(true);
    };
  }, [latestRef, lastPersistedSignatureRef, prepareProgressItems]);
};

export const useAuditProgressPersistence = (
  options: UseAuditProgressPersistenceOptions
): UseAuditProgressPersistenceReturn => {
  const latestRef = useRef(options);
  const lastPersistedSignatureRef = useRef<string>('');
  const autoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    latestRef.current = options;
  });

  const prepareProgressItems = useCallback((): AuditProgressItem[] => {
    const { displayItems, serverItems, getValues, liveQuantitiesRef } = latestRef.current;
    const sourceList = displayItems.length > 0 ? displayItems : serverItems;
    return buildProgressItems(getValues('items'), sourceList, liveQuantitiesRef?.current);
  }, []);

  const executeServerSave = useCallback((force = false): void => {
    if (autoSaveTimerRef.current !== null) {
      clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }

    const {
      isCompleted,
      sessionId,
      getValues,
      displayItems,
      serverItems,
      updateItems,
      liveQuantitiesRef,
      dirtyProductIdsRef,
      lastSyncedRef,
    } = latestRef.current;
    if (isCompleted) return;
    const formItems = getValues('items');
    const sourceList = displayItems.length > 0 ? displayItems : serverItems;
    const mergedItems = mergeFormQuantitiesIntoSource(
      formItems,
      sourceList,
      liveQuantitiesRef?.current
    );
    if (mergedItems.length === 0) return;

    const serialized = computeItemsSignature(mergedItems);
    const hasDirty = (dirtyProductIdsRef?.current.size ?? 0) > 0;
    if (!force && !hasDirty && serialized === lastSyncedRef.current) return;

    updateItems(mergedItems);
    if (sessionId === undefined) return;
    if (!force && !hasDirty && serialized === lastPersistedSignatureRef.current) return;

    const itemsToSave = buildProgressItems(formItems, sourceList, liveQuantitiesRef?.current);
    if (itemsToSave.length === 0) return;

    const sentSnapshot = new Map<string, number | null>();
    for (const item of itemsToSave) {
      if (item.product_id) sentSnapshot.set(item.product_id, item.counted_quantity);
    }

    void Promise.resolve(
      inventoryService.saveAuditProgress({ sessionId, items: itemsToSave })
    ).then(
      () => {
        // نُثبّت البصمة ونُفرغ dirtyProductIds فقط بعد نجاح الحفظ الفعلي في الخادم،
        // وإذا غيّر المستخدم كمية أثناء الإرسال تبقى علامة التعديل محفوظة لحفظها لاحقاً.
        lastSyncedRef.current = serialized;
        lastPersistedSignatureRef.current = serialized;
        if (dirtyProductIdsRef?.current && liveQuantitiesRef?.current) {
          for (const [pid, sentQty] of sentSnapshot.entries()) {
            const currentQty = liveQuantitiesRef.current.has(pid)
              ? liveQuantitiesRef.current.get(pid) ?? null
              : sentQty;
            if (currentQty === sentQty) {
              dirtyProductIdsRef.current.delete(pid);
            }
          }
        }
      },
      () => {
        // عند فشل الشبكة لا نُثبّت البصمة حتى يُعاد الحفظ تلقائياً في المحاولة التالية.
      }
    );
  }, []);

  const handleSaveProgress = useCallback((): void => {
    executeServerSave(false);
  }, [executeServerSave]);

  const flushSaveNow = useCallback((): void => {
    executeServerSave(true);
  }, [executeServerSave]);

  const scheduleAutoSaveProgress = useCallback((): void => {
    if (autoSaveTimerRef.current !== null) {
      clearTimeout(autoSaveTimerRef.current);
    }
    autoSaveTimerRef.current = setTimeout(() => {
      autoSaveTimerRef.current = null;
      executeServerSave(false);
    }, 600);
  }, [executeServerSave]);

  useEffect(() => {
    return () => {
      if (autoSaveTimerRef.current !== null) {
        clearTimeout(autoSaveTimerRef.current);
        autoSaveTimerRef.current = null;
      }
    };
  }, []);

  // حفظ إجباري عند إغلاق المتصفح أو مغادرة الصفحة داخل التطبيق (SPA).
  usePersistOnUnload(latestRef, lastPersistedSignatureRef, prepareProgressItems);

  return { prepareProgressItems, handleSaveProgress, scheduleAutoSaveProgress, flushSaveNow };
};
