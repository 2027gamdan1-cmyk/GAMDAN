/**
 * حفظ تقدّم الجرد: بناء طلب الحفظ + الحفظ الدوري + الحفظ الإجباري عند المغادرة.
 *
 * سبب وجود الملف: كان هذا الجزء داخل `useAuditSessionForm` فجعل الهوك الواحد
 * يتجاوز حدّ طول الدالة في ESLint. فصل «مزامنة النموذج» عن «حفظ التقدّم» يجعل
 * كل مسؤولية قابلة للاختبار وحدها.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { UseFormReturn } from 'react-hook-form';
import { inventoryService } from '../service';
import { useFeedbackStore } from '../../feedback/store';
import { parseError } from '../../../core/utils/errorUtils';
import { computeItemsSignature } from '../utils/auditProgressSignature';
import { toCountedQuantity } from '../utils/auditQuantity';
import { itemProductId } from '../utils/auditItemHelpers';
import type { AuditFormValues } from './useAuditSessionForm';

export type ServerSaveStatus = 'idle' | 'saving' | 'saved' | 'error';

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
  serverSaveStatus: ServerSaveStatus;
}

/** يبني طلب الحفظ من خريطة product_id الحيّة ثم أصناف المصدر (دون لقطة RHF قديمة). */
const buildProgressItems = (
  sourceList: Array<Record<string, unknown>>,
  liveMap?: Map<string, number | null> | null
): AuditProgressItem[] =>
  sourceList.map(item => {
    const productId = itemProductId(item);
    const hasLive = productId !== '' && !!liveMap?.has(productId);
    const rawCounted = hasLive && liveMap != null ? liveMap.get(productId) : item.counted_quantity;

    const result: AuditProgressItem = {
      product_id: productId,
      counted_quantity: toCountedQuantity(rawCounted),
    };
    if (typeof item.id === 'string' && item.id.length > 0) result.id = item.id;
    return result;
  });

/** يدمج الكميات المجرودة من خريطة product_id الحيّة داخل أصناف المصدر الكاملة. */
const mergeLiveQuantitiesIntoSource = (
  sourceList: Array<Record<string, unknown>>,
  liveMap?: Map<string, number | null> | null
): Array<Record<string, unknown>> => {
  if (sourceList.length === 0 || !liveMap || liveMap.size === 0) return sourceList;

  return sourceList.map(item => {
    const productId = itemProductId(item);
    if (productId !== '' && liveMap.has(productId)) {
      return {
        ...item,
        counted_quantity: liveMap.get(productId) ?? null,
      };
    }
    return item;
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
      const { isCompleted, sessionId, displayItems, serverItems, updateItems, liveQuantitiesRef } =
        latestRef.current;
      if (isCompleted) return;
      const sourceList = displayItems.length > 0 ? displayItems : serverItems;
      const mergedItems = mergeLiveQuantitiesIntoSource(sourceList, liveQuantitiesRef?.current);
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
  const { showToast } = useFeedbackStore();
  const [serverSaveStatus, setServerSaveStatus] = useState<ServerSaveStatus>('idle');
  const latestRef = useRef(options);
  const lastPersistedSignatureRef = useRef<string>('');
  const autoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // تسلسل الطلبات لمنع الكتابة العكسية (stale save #1 overwriting newer save #2)
  const inFlightRef = useRef(false);
  const queuedSaveRef = useRef<{ needed: boolean; force: boolean }>({ needed: false, force: false });
  const requestSeqRef = useRef(0);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    latestRef.current = options;
  });

  const prepareProgressItems = useCallback((): AuditProgressItem[] => {
    const { displayItems, serverItems, liveQuantitiesRef } = latestRef.current;
    const sourceList = displayItems.length > 0 ? displayItems : serverItems;
    return buildProgressItems(sourceList, liveQuantitiesRef?.current);
  }, []);

  const executeServerSave = useCallback(
    (force = false): void => {
      if (autoSaveTimerRef.current !== null) {
        clearTimeout(autoSaveTimerRef.current);
        autoSaveTimerRef.current = null;
      }

      const {
        isCompleted,
        sessionId,
        displayItems,
        serverItems,
        updateItems,
        liveQuantitiesRef,
        dirtyProductIdsRef,
        lastSyncedRef,
      } = latestRef.current;
      if (isCompleted) return;
      const sourceList = displayItems.length > 0 ? displayItems : serverItems;
      const mergedItems = mergeLiveQuantitiesIntoSource(sourceList, liveQuantitiesRef?.current);
      if (mergedItems.length === 0) return;

      const serialized = computeItemsSignature(mergedItems);
      const hasDirty = (dirtyProductIdsRef?.current.size ?? 0) > 0;
      if (!force && !hasDirty && serialized === lastSyncedRef.current) return;

      updateItems(mergedItems);
      if (sessionId === undefined) return;
      if (!force && !hasDirty && serialized === lastPersistedSignatureRef.current) return;

      // تسلسل الطلبات: لو كان هناك حفظ قيد التنفيذ، نؤجّل الحفظ التالي فور انتهائه
      // كي لا تصل طلبات قديمة بعد الأحدث فتعيد كتابة كمية سابقة في قاعدة البيانات.
      if (inFlightRef.current) {
        queuedSaveRef.current = {
          needed: true,
          force: queuedSaveRef.current.force || force,
        };
        return;
      }

      const itemsToSave = buildProgressItems(sourceList, liveQuantitiesRef?.current);
      if (itemsToSave.length === 0) return;

      // رفض مبكر للأرقام السالبة قبل إرسالها للخادم.
      const hasNegative = itemsToSave.some(
        item => item.counted_quantity !== null && item.counted_quantity < 0
      );
      if (hasNegative) {
        if (mountedRef.current) setServerSaveStatus('error');
        showToast('لا يمكن حفظ كمية سالبة في الجرد — يرجى إدخال 0 أو أكثر', 'error');
        return;
      }

      const sentSnapshot = new Map<string, number | null>();
      for (const item of itemsToSave) {
        if (item.product_id) sentSnapshot.set(item.product_id, item.counted_quantity);
      }

      inFlightRef.current = true;
      const seq = requestSeqRef.current + 1;
      requestSeqRef.current = seq;
      if (mountedRef.current) setServerSaveStatus('saving');

      void Promise.resolve(
        inventoryService.saveAuditProgress({ sessionId, items: itemsToSave })
      )
        .then(
          () => {
            if (seq === requestSeqRef.current) {
              lastSyncedRef.current = serialized;
              lastPersistedSignatureRef.current = serialized;
              if (mountedRef.current) setServerSaveStatus('saved');
            }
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
          (err: unknown) => {
            if (mountedRef.current) {
              setServerSaveStatus('error');
              showToast(`تعذر حفظ تقدم الجرد: ${parseError(err).message}`, 'error');
            }
          }
        )
        .finally(() => {
          inFlightRef.current = false;
          if (queuedSaveRef.current.needed && mountedRef.current) {
            const nextForce = queuedSaveRef.current.force;
            queuedSaveRef.current = { needed: false, force: false };
            executeServerSave(nextForce);
          }
        });
    },
    [showToast]
  );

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

  return {
    prepareProgressItems,
    handleSaveProgress,
    scheduleAutoSaveProgress,
    flushSaveNow,
    serverSaveStatus,
  };
};
