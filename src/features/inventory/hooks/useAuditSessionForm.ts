/**
 * إدارة حالة كميات جرد المخزون بمفتاح `product_id` (خالية تماماً من React Hook Form).
 *
 * Council Fixes:
 * - حُذف كود RHF الميت بالكامل (`useForm`, `useWatch`, `register`, `reset`, `getValues`).
 * - P0-6: إعادة ضبط الخرائط والحالة تلقائياً عند تغيّر `sessionId`.
 * - P0-9: حذف `watchedItems` fallback حتى لا تعود آخر قطعة محذوفة إلى الحياة!
 * - توحيد `applyLiveQuantities` من `utils/auditItemHelpers.ts`.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toCountedQuantity } from '../utils/auditQuantity';
import { applyLiveQuantities, itemProductId, type AuditItems } from '../utils/auditItemHelpers';
import { inventoryPersistence } from '../services/inventoryPersistenceService';

export interface UseAuditSessionFormOptions {
  sessionId?: string | undefined;
  warehouseId?: string | undefined;
  serverItems: AuditItems;
  sessionItems: AuditItems;
  liveQuantitiesRef?: React.RefObject<Map<string, number | null>>;
  isCompleted: boolean;
  isRestoring: boolean;
  updateItems: (items: AuditItems) => void;
  patchItemServerId?: ((productId: string, realId: string) => void) | undefined;
  markDirty?: (() => void) | undefined;
  mergeWithServer: (items: AuditItems) => void;
}

export interface UseAuditSessionFormReturn {
  displayItems: AuditItems;
  statsItems: AuditItems;
  quantitiesByProductId: Record<string, number | null>;
  syncItemsMutation: (items: AuditItems) => void;
  patchServerItemId: (productId: string, realId: string) => void;
  recordQuantityChange: (productId: string, quantity: number | null) => void;
  forgetProductQuantity: (productId: string) => void;
  liveQuantitiesRef: React.RefObject<Map<string, number | null>>;
  dirtyProductIdsRef: React.RefObject<Set<string>>;
  lastSyncedRef: React.RefObject<string>;
  hasUnsavedChanges: boolean;
}

export const useAuditSessionForm = ({
  sessionId,
  warehouseId,
  serverItems,
  sessionItems,
  liveQuantitiesRef: externalLiveQuantitiesRef,
  isCompleted,
  isRestoring,
  updateItems,
  patchItemServerId,
  markDirty,
  mergeWithServer,
}: UseAuditSessionFormOptions): UseAuditSessionFormReturn => {
  const lastSyncedRef = useRef<string>('');
  const internalLiveQuantitiesRef = useRef<Map<string, number | null>>(new Map());
  const liveQuantitiesRef = externalLiveQuantitiesRef ?? internalLiveQuantitiesRef;
  const dirtyProductIdsRef = useRef<Set<string>>(new Set());
  const hasLoadedServerItemsRef = useRef(false);
  const prevSessionIdRef = useRef(sessionId);
  const [liveQuantitiesState, setLiveQuantitiesState] = useState<Record<string, number | null>>({});

  // إعادة ضبط كاملة عند تغيّر sessionId على نفس المثيل
  useEffect(() => {
    if (prevSessionIdRef.current === sessionId) return;
    prevSessionIdRef.current = sessionId;
    lastSyncedRef.current = '';
    liveQuantitiesRef.current.clear();
    dirtyProductIdsRef.current.clear();
    hasLoadedServerItemsRef.current = false;
    setLiveQuantitiesState({});
  }, [sessionId]);

  // مزامنة التحديثات القادمة من الخادم بعد التحميل الأولي (بلا مسح للكميات الحيّة)
  useEffect(() => {
    if (serverItems.length === 0) return;
    if (!hasLoadedServerItemsRef.current) {
      hasLoadedServerItemsRef.current = true;
      return;
    }
    if (isCompleted || isRestoring) return;
    mergeWithServer(serverItems);
  }, [serverItems, isCompleted, isRestoring, mergeWithServer]);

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
    if (sessionId) {
      inventoryPersistence.removeLocalItemSync(sessionId, productId);
    }
    setLiveQuantitiesState(prev => {
      if (!Object.prototype.hasOwnProperty.call(prev, productId)) return prev;
      const next = { ...prev };
      delete next[productId];
      return next;
    });
  }, [sessionId]);

  const patchServerItemId = useCallback(
    (productId: string, realId: string): void => {
      if (productId === '' || realId === '') return;
      patchItemServerId?.(productId, realId);
    },
    [patchItemServerId]
  );

  const displayItems = useMemo(() => {
    if (isCompleted) return serverItems;
    // لا يوجد رجوع إلى لقطة RHF قديمة بعد الآن — حذف آخر صنف يُبقيه محذوفاً!
    return applyLiveQuantities(sessionItems, liveQuantitiesRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- liveQuantitiesState يعكس تغييرات المرجع
  }, [isCompleted, serverItems, sessionItems, liveQuantitiesState]);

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

  const statsItems = useMemo(() => {
    if (isCompleted || isRestoring) return displayItems;
    return applyLiveQuantities(displayItems, liveQuantitiesRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- liveQuantitiesState يضمن تحديث البلاطات لحظياً
  }, [isCompleted, isRestoring, displayItems, liveQuantitiesState]);

  const syncItemsMutation = useCallback(
    (items: AuditItems): void => {
      updateItems(applyLiveQuantities(items, liveQuantitiesRef.current));
    },
    [updateItems]
  );

  const hasUnsavedChanges = dirtyProductIdsRef.current.size > 0;

  return {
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
    hasUnsavedChanges,
  };
};
