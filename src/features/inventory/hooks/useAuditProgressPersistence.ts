/**
 * حفظ تقدّم الجرد: قناة حفظ موحّدة ومتسلسلة إلى الخادم مع دعم وضع عدم الاتصال.
 *
 * Council Fixes:
 * - P0-5: يتحقّق من `missing_product_ids` ولا يمسح علامة `dirty` ولا يعرض «محفوظ» لأي صنف لم يتأكد في DB.
 * - P0-6: إعادة ضبط المؤقّت والصفّ والمرجع عند تغيّر `sessionId`.
 * - P1-1: يوفر `saveNowAsync()` حتى يمر الحفظ اليدوي وتعبئة المستودع والإغلاق من نفس صف الانتظار المتسلسل.
 * - P1-3: يضع فشل الشبكة في `syncStore` للمزامنة التلقائية لاحقاً.
 * - P1-4: يوفّر `markFinalized()` لمنع حفظ ما بعد الإغلاق على جلسة مكتملة، مع `.catch()` للحفظ عند المغادرة.
 * - P2-4: يحدّث `latestRef.current` فوراً أثناء الرسم (بلا تأخير Render واحد).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { inventoryService } from '../service';
import { useFeedbackStore } from '../../feedback/store';
import { syncStore } from '../../../core/lib/sync-store';
import { parseError } from '../../../core/utils/errorUtils';
import { computeItemsSignature } from '../utils/auditProgressSignature';
import { toCountedQuantity } from '../utils/auditQuantity';
import { applyLiveQuantities, itemProductId, type AuditItems } from '../utils/auditItemHelpers';

export type ServerSaveStatus = 'idle' | 'saving' | 'saved' | 'error';

export interface AuditProgressItem {
  id?: string;
  product_id: string;
  counted_quantity: number | null;
}

export interface UseAuditProgressPersistenceOptions {
  sessionId: string | undefined;
  isCompleted: boolean;
  displayItems: AuditItems;
  serverItems: AuditItems;
  updateItems: (items: AuditItems) => void;
  liveQuantitiesRef?: React.RefObject<Map<string, number | null>>;
  dirtyProductIdsRef?: React.RefObject<Set<string>>;
  lastSyncedRef: React.RefObject<string>;
}

export interface UseAuditProgressPersistenceReturn {
  prepareProgressItems: () => AuditProgressItem[];
  handleSaveProgress: () => void;
  scheduleAutoSaveProgress: () => void;
  saveNowAsync: () => Promise<boolean>;
  markFinalized: () => void;
  serverSaveStatus: ServerSaveStatus;
}

const buildProgressItems = (
  sourceList: AuditItems,
  liveMap?: ReadonlyMap<string, number | null> | null
): AuditProgressItem[] =>
  sourceList
    .map(item => {
      const productId = itemProductId(item);
      const rawCounted =
        productId !== '' && liveMap?.has(productId)
          ? liveMap.get(productId)
          : item.counted_quantity;

      const result: AuditProgressItem = {
        product_id: productId,
        counted_quantity: toCountedQuantity(rawCounted),
      };
      if (typeof item.id === 'string' && item.id.length > 0) result.id = item.id;
      return result;
    })
    .filter(item => item.product_id !== '');

const isNetworkFailure = (err: unknown): boolean => {
  if (!navigator.onLine) return true;
  if (err instanceof Error) {
    return (
      err.message.includes('Failed to fetch') ||
      (err as Error & { status?: number }).status === 0
    );
  }
  return false;
};

export const useAuditProgressPersistence = (
  options: UseAuditProgressPersistenceOptions
): UseAuditProgressPersistenceReturn => {
  const { showToast } = useFeedbackStore();
  const [serverSaveStatus, setServerSaveStatus] = useState<ServerSaveStatus>('idle');
  // تحديث متزامن أثناء الرسم لمنع قراءة لقطة قديمة عند النقر السريع أو beforeunload (P2-4)
  const latestRef = useRef(options);
  latestRef.current = options;

  const lastPersistedSignatureRef = useRef<string>('');
  const autoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inFlightRef = useRef(false);
  const finalizedRef = useRef(false);
  const queuedSaveRef = useRef<{ needed: boolean; force: boolean }>({ needed: false, force: false });
  const waitersRef = useRef<Array<(ok: boolean) => void>>([]);
  const requestSeqRef = useRef(0);
  const mountedRef = useRef(true);
  const prevSessionIdRef = useRef(options.sessionId);

  // إعادة ضبط كاملة عند تغيّر sessionId
  useEffect(() => {
    if (prevSessionIdRef.current === options.sessionId) return;
    prevSessionIdRef.current = options.sessionId;
    if (autoSaveTimerRef.current !== null) {
      clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
    lastPersistedSignatureRef.current = '';
    inFlightRef.current = false;
    finalizedRef.current = false;
    queuedSaveRef.current = { needed: false, force: false };
    waitersRef.current.forEach(resolve => resolve(false));
    waitersRef.current = [];
    setServerSaveStatus('idle');
  }, [options.sessionId]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (autoSaveTimerRef.current !== null) {
        clearTimeout(autoSaveTimerRef.current);
        autoSaveTimerRef.current = null;
      }
    };
  }, []);

  const prepareProgressItems = useCallback((): AuditProgressItem[] => {
    const { displayItems, serverItems, liveQuantitiesRef } = latestRef.current;
    const sourceList = displayItems.length > 0 ? displayItems : serverItems;
    return buildProgressItems(sourceList, liveQuantitiesRef?.current);
  }, []);

  const markFinalized = useCallback((): void => {
    finalizedRef.current = true;
    if (autoSaveTimerRef.current !== null) {
      clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
    queuedSaveRef.current = { needed: false, force: false };
  }, []);

  const resolveWaiters = useCallback((ok: boolean): void => {
    const pending = waitersRef.current;
    waitersRef.current = [];
    pending.forEach(resolve => resolve(ok));
  }, []);

  const executeServerSave = useCallback(
    (force = false, showSuccessToast = false): Promise<boolean> => {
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
      if (isCompleted || finalizedRef.current) return Promise.resolve(true);

      const sourceList = displayItems.length > 0 ? displayItems : serverItems;
      const mergedItems = applyLiveQuantities(sourceList, liveQuantitiesRef?.current);
      if (mergedItems.length === 0) return Promise.resolve(true);

      const serialized = computeItemsSignature(mergedItems);
      const hasDirty = (dirtyProductIdsRef?.current.size ?? 0) > 0;
      if (!force && !hasDirty && serialized === lastSyncedRef.current) {
        return Promise.resolve(true);
      }

      updateItems(mergedItems);
      if (sessionId === undefined) return Promise.resolve(true);
      if (!force && !hasDirty && serialized === lastPersistedSignatureRef.current) {
        return Promise.resolve(true);
      }

      if (inFlightRef.current) {
        queuedSaveRef.current = {
          needed: true,
          force: queuedSaveRef.current.force || force,
        };
        return new Promise<boolean>(resolve => {
          waitersRef.current.push(resolve);
        });
      }

      const itemsToSave = buildProgressItems(sourceList, liveQuantitiesRef?.current);
      if (itemsToSave.length === 0) return Promise.resolve(true);

      const hasNegative = itemsToSave.some(
        item => item.counted_quantity !== null && item.counted_quantity < 0
      );
      if (hasNegative) {
        if (mountedRef.current) setServerSaveStatus('error');
        showToast('لا يمكن حفظ كمية سالبة في الجرد — يرجى إدخال 0 أو أكثر', 'error');
        return Promise.resolve(false);
      }

      const sentSnapshot = new Map<string, number | null>();
      for (const item of itemsToSave) {
        sentSnapshot.set(item.product_id, item.counted_quantity);
      }

      inFlightRef.current = true;
      const seq = requestSeqRef.current + 1;
      requestSeqRef.current = seq;
      const activeSessionId = sessionId;
      if (mountedRef.current) setServerSaveStatus('saving');

      return inventoryService
        .saveAuditProgress({ sessionId: activeSessionId, items: itemsToSave })
        .then(
          result => {
            if (prevSessionIdRef.current !== activeSessionId) {
              resolveWaiters(false);
              return false;
            }
            const missingSet = new Set<string>(result?.missing_product_ids ?? []);
            const hasMissing = missingSet.size > 0;

            if (dirtyProductIdsRef?.current && liveQuantitiesRef?.current) {
              for (const [pid, sentQty] of sentSnapshot.entries()) {
                // لا نمسح dirty عن أي صنف لم يُسجَّل بعد في audit_items (P0-5)!
                if (missingSet.has(pid)) continue;
                const currentQty = liveQuantitiesRef.current.has(pid)
                  ? liveQuantitiesRef.current.get(pid) ?? null
                  : sentQty;
                if (currentQty === sentQty) {
                  dirtyProductIdsRef.current.delete(pid);
                }
              }
            }

            if (seq === requestSeqRef.current && !hasMissing) {
              lastSyncedRef.current = serialized;
              lastPersistedSignatureRef.current = serialized;
              if (mountedRef.current) setServerSaveStatus('saved');
              if (showSuccessToast) {
                showToast('تم حفظ التقدم بنجاح', 'success', { hideAfter: 2000 });
              }
            } else if (hasMissing && mountedRef.current) {
              setServerSaveStatus('saving');
            }
            return !hasMissing;
          },
          (err: unknown) => {
            if (isNetworkFailure(err)) {
              void syncStore.enqueue({
                mutationKey: ['inventory', 'save_audit_progress'],
                variables: { sessionId: activeSessionId, items: itemsToSave },
              });
              if (mountedRef.current) {
                setServerSaveStatus('saved');
                showToast('تم حفظ التقدم محلياً (وضع عدم الاتصال)', 'info');
              }
              return true;
            }
            if (mountedRef.current) {
              setServerSaveStatus('error');
              showToast(`تعذر حفظ تقدم الجرد: ${parseError(err).message}`, 'error');
            }
            return false;
          }
        )
        .finally(() => {
          inFlightRef.current = false;
          if (queuedSaveRef.current.needed && !finalizedRef.current && mountedRef.current) {
            const nextForce = queuedSaveRef.current.force;
            queuedSaveRef.current = { needed: false, force: false };
            void executeServerSave(nextForce).then(resolveWaiters);
          } else {
            resolveWaiters(true);
          }
        });
    },
    [showToast, resolveWaiters]
  );

  const handleSaveProgress = useCallback((): void => {
    void executeServerSave(false, false);
  }, [executeServerSave]);

  const saveNowAsync = useCallback((): Promise<boolean> => {
    return executeServerSave(true, true);
  }, [executeServerSave]);

  const scheduleAutoSaveProgress = useCallback((): void => {
    if (autoSaveTimerRef.current !== null) {
      clearTimeout(autoSaveTimerRef.current);
    }
    autoSaveTimerRef.current = setTimeout(() => {
      autoSaveTimerRef.current = null;
      void executeServerSave(false, false);
    }, 600);
  }, [executeServerSave]);

  // حفظ غير حاجز عند إغلاق المتصفح أو مغادرة الصفحة (يتوقف تماماً بعد الإغلاق النهائي)
  useEffect(() => {
    const persistOnLeave = (): void => {
      const { isCompleted, sessionId, displayItems, serverItems, updateItems, liveQuantitiesRef } =
        latestRef.current;
      if (isCompleted || finalizedRef.current) return;
      const sourceList = displayItems.length > 0 ? displayItems : serverItems;
      const mergedItems = applyLiveQuantities(sourceList, liveQuantitiesRef?.current);
      if (mergedItems.length === 0) return;
      updateItems(mergedItems);
      if (sessionId === undefined) return;
      const signature = computeItemsSignature(mergedItems);
      if (signature === lastPersistedSignatureRef.current) return;
      const itemsToSave = buildProgressItems(sourceList, liveQuantitiesRef?.current);
      if (itemsToSave.length === 0) return;
      lastPersistedSignatureRef.current = signature;
      void inventoryService
        .saveAuditProgress({ sessionId, items: itemsToSave })
        .catch(() => {
          // تمت كتابة المسودة في sessionStorage مسبقاً، نبتلع خطأ التفريغ فقط لمنع Unhandled Rejection
        });
    };

    window.addEventListener('beforeunload', persistOnLeave);
    return (): void => {
      window.removeEventListener('beforeunload', persistOnLeave);
      persistOnLeave();
    };
  }, []);

  return {
    prepareProgressItems,
    handleSaveProgress,
    scheduleAutoSaveProgress,
    saveNowAsync,
    markFinalized,
    serverSaveStatus,
  };
};
