/**
 * useInventorySession — Manages active stocktake session items + 3-layer draft persistence.
 *
 * Council Fixes:
 * - P0-1: Accepts `liveQuantitiesRef` so beforeunload/unmount ALWAYS merges latest typed
 *         quantities synchronously before writing to sessionStorage or server draft.
 * - P0-3: Enrich effect preserves extra local/draft items and explicit `null` clears.
 * - P0-4: `restore()` uses functional updater `setItems(prev => ...)` (no stale closure).
 * - P0-6: Resets state/refs cleanly whenever `sessionId` changes.
 * - P1-2: `mergeWithServer` collects new rows in a separate array (no `indexByKey` shift bug)
 *         and preserves explicit `null` clears.
 * - Perf: Replaces `JSON.stringify` diffing with `computeItemsSignature`.
 */
import { useState, useEffect, useCallback, useRef } from 'react';
import {
  inventoryPersistence,
  type InventorySessionDraft,
} from '../services/inventoryPersistenceService';
import { useFeedbackStore } from '../../feedback/store';
import {
  applyLiveQuantities,
  isSameAuditQuantity,
  itemProductId,
  mergeDraftQuantities,
  type AuditItems,
} from '../utils/auditItemHelpers';
import { computeItemsSignature } from '../utils/auditProgressSignature';
import { toCountedQuantity } from '../utils/auditQuantity';

interface UseInventorySessionProps {
  sessionId: string;
  warehouseId?: string;
  initialItems: AuditItems;
  liveQuantitiesRef?: React.RefObject<Map<string, number | null>>;
  autoSave?: boolean;
  isCompleted?: boolean;
}

/** مقارنة محتوى أصناف الجرد (معرّف الصنف + الكمية المجرودة) بنفس الترتيب. */
const areAuditItemsEquivalent = (
  current: ReadonlyArray<Record<string, unknown>>,
  next: ReadonlyArray<Record<string, unknown>>
): boolean => {
  if (current === next) return true;
  if (current.length !== next.length) return false;
  for (let index = 0; index < current.length; index += 1) {
    const left = current.at(index);
    const right = next.at(index);
    if (left === undefined || right === undefined) return false;
    if (left === right) continue;
    if (itemProductId(left) !== itemProductId(right)) return false;
    if (!isSameAuditQuantity(left.counted_quantity, right.counted_quantity)) return false;
  }
  return true;
};

/** يدمج بيانات الخادم الأساسية داخل أصناف محلية مع حفظ الأصناف الإضافية والتفريغ الصريح (`null`). */
const enrichLocalWithServerMeta = (
  localItems: ReadonlyArray<Record<string, unknown>>,
  serverItems: ReadonlyArray<Record<string, unknown>>
): AuditItems => {
  const localById = new Map<string, Record<string, unknown>>();
  for (const item of localItems) {
    const key = itemProductId(item);
    if (key !== '') localById.set(key, item);
  }

  const seen = new Set<string>();
  const enriched: AuditItems = serverItems.map(serverItem => {
    const key = itemProductId(serverItem);
    if (key !== '') seen.add(key);
    const local = key !== '' ? localById.get(key) : undefined;
    if (local !== undefined && Object.prototype.hasOwnProperty.call(local, 'counted_quantity')) {
      return { ...serverItem, counted_quantity: toCountedQuantity(local.counted_quantity) };
    }
    return serverItem;
  });

  // الحفاظ على أي أصناف محلية/مضافة لم تصل بعد من الخادم
  const extraLocal = localItems.filter(item => {
    const key = itemProductId(item);
    return key !== '' && !seen.has(key);
  });

  return extraLocal.length > 0 ? [...extraLocal, ...enriched] : enriched;
};

export function useInventorySession({
  sessionId,
  warehouseId,
  initialItems,
  liveQuantitiesRef,
  autoSave = true,
  isCompleted = false,
}: UseInventorySessionProps) {
  const { showToast } = useFeedbackStore();
  const [items, setItems] = useState<AuditItems>(initialItems);
  const [isRestoring, setIsRestoring] = useState(!isCompleted);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const isDirtyRef = useRef(false);
  const finalizedRef = useRef(false);
  const lastSignatureRef = useRef<string>(computeItemsSignature(initialItems));
  const hasRestoredRef = useRef(false);
  const prevSessionIdRef = useRef(sessionId);

  const itemsRef = useRef(items);
  itemsRef.current = items;
  const liveRef = useRef(liveQuantitiesRef);
  liveRef.current = liveQuantitiesRef;

  const buildDraftRef = useRef<((currentItems: AuditItems) => InventorySessionDraft) | null>(null);

  // إعادة ضبط كاملة عند تغيّر sessionId على نفس مثيل المكوّن (جوال / تبويبات معطلة)
  useEffect(() => {
    if (prevSessionIdRef.current === sessionId) return;
    prevSessionIdRef.current = sessionId;
    setItems(initialItems);
    setIsRestoring(!isCompleted);
    setSaveStatus('idle');
    isDirtyRef.current = false;
    finalizedRef.current = false;
    hasRestoredRef.current = false;
    lastSignatureRef.current = computeItemsSignature(initialItems);
    itemsRef.current = initialItems;
  }, [sessionId, initialItems, isCompleted]);

  // مزامنة initialItems عند اكتمال جلب بيانات الخادم (مع حفظ الأصناف المحلية والتفريغ الصريح null)
  useEffect(() => {
    if (initialItems.length === 0) return;
    if (isCompleted) {
      setItems(initialItems);
      lastSignatureRef.current = computeItemsSignature(initialItems);
      return;
    }

    setItems(prev => {
      if (prev.length === 0 && !hasRestoredRef.current) {
        lastSignatureRef.current = computeItemsSignature(initialItems);
        return initialItems;
      }
      if (prev.some(item => !item.products)) {
        const enriched = enrichLocalWithServerMeta(prev, initialItems);
        lastSignatureRef.current = computeItemsSignature(enriched);
        return enriched;
      }
      return prev;
    });
  }, [initialItems, isCompleted]);

  // استعادة المسودة مرة واحدة لكل جلسة باستخدام updater دالي (بلا stale closure)
  useEffect(() => {
    if (isCompleted || !sessionId) {
      setIsRestoring(false);
      return;
    }
    if (hasRestoredRef.current) return;
    let mounted = true;
    const activeSessionId = sessionId;

    const restore = async () => {
      if (!mounted || hasRestoredRef.current || isCompleted) return;
      hasRestoredRef.current = true;
      try {
        const draft = await inventoryPersistence.restoreSession(activeSessionId);
        if (draft && mounted && prevSessionIdRef.current === activeSessionId) {
          setItems(prev => {
            const baseList = initialItems.length > 0 ? enrichLocalWithServerMeta(prev, initialItems) : prev;
            const merged = mergeDraftQuantities(
              baseList,
              draft.items as unknown as ReadonlyArray<Record<string, unknown>>
            );
            const withLive = applyLiveQuantities(merged, liveRef.current?.current);
            lastSignatureRef.current = computeItemsSignature(withLive);
            return withLive;
          });
          setSaveStatus('saved');
          showToast('تم استعادة بيانات الجلسة من الحفظ التلقائي', 'info');
        }
      } finally {
        if (mounted) {
          setIsRestoring(false);
        }
      }
    };

    const timer = setTimeout(
      () => {
        if (mounted && !hasRestoredRef.current) {
          void restore();
        }
      },
      initialItems.length > 0 ? 0 : 1000
    );

    if (initialItems.length > 0 && !hasRestoredRef.current) {
      clearTimeout(timer);
      void restore();
    }

    return () => {
      mounted = false;
      clearTimeout(timer);
    };
  }, [sessionId, showToast, initialItems, isCompleted]);

  // الاشتراك في حالة الحفظ الخاصة بهذه الجلسة حصراً
  useEffect(() => {
    return inventoryPersistence.subscribe(setSaveStatus, sessionId);
  }, [sessionId]);

  const buildDraft = useCallback(
    (currentItems: AuditItems): InventorySessionDraft => {
      const now = Date.now();
      const mergedItems = applyLiveQuantities(currentItems, liveRef.current?.current);
      const draft: InventorySessionDraft = {
        sessionId,
        items: mergedItems.map(item => ({
          productId: itemProductId(item),
          countedQuantity: toCountedQuantity(item.counted_quantity),
          timestamp: now,
          synced: false,
        })),
        lastSavedAt: now,
        isDirty: true,
      };
      if (warehouseId) draft.warehouseId = warehouseId;
      return draft;
    },
    [sessionId, warehouseId]
  );

  useEffect(() => {
    buildDraftRef.current = buildDraft;
  }, [buildDraft]);

  // حفظ تلقائي للمسودة عند تغيّر قائمة الأصناف باستخدام بصمة خفيفة بدل JSON.stringify
  useEffect(() => {
    if (!autoSave || isRestoring || isCompleted || finalizedRef.current) return;
    const merged = applyLiveQuantities(items, liveRef.current?.current);
    const sig = computeItemsSignature(merged);
    if (sig === lastSignatureRef.current) return;
    isDirtyRef.current = true;
    lastSignatureRef.current = sig;
    const draft = buildDraft(merged);
    inventoryPersistence.scheduleLocalSave(draft);
    void inventoryPersistence.saveToServer(draft);
  }, [items, autoSave, isRestoring, isCompleted, buildDraft]);

  // حفظ متزامن عند مغادرة الصفحة أو إخلاء التبويب (يدمج liveQuantitiesRef أولاً لمنع فقدان آخر ضغطة مفتاح!)
  useEffect(() => {
    const handleBeforeUnload = () => {
      const builder = buildDraftRef.current;
      if (!builder || !isDirtyRef.current || isCompleted || finalizedRef.current) return;
      void inventoryPersistence.forceSave(builder(itemsRef.current));
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      const builder = buildDraftRef.current;
      if (builder && isDirtyRef.current && !isCompleted && !finalizedRef.current) {
        const draft = builder(itemsRef.current);
        inventoryPersistence.saveLocalSync(draft);
        void inventoryPersistence.saveToServer(draft, { bypassThrottle: true });
      }
    };
  }, [isCompleted, sessionId]);

  const updateItems = useCallback((newItems: AuditItems) => {
    setItems(prev => (areAuditItemsEquivalent(prev, newItems) ? prev : newItems));
  }, []);

  const patchItemServerId = useCallback((productId: string, realId: string) => {
    if (!productId || !realId) return;
    setItems(prev => {
      let changed = false;
      const next = prev.map(item => {
        if (itemProductId(item) !== productId) return item;
        if (item.id === realId && item.audit_item_id === realId) return item;
        changed = true;
        return { ...item, id: realId, audit_item_id: realId };
      });
      if (changed) {
        itemsRef.current = next;
        return next;
      }
      return prev;
    });
  }, []);

  const markDirty = useCallback(() => {
    isDirtyRef.current = true;
  }, []);

  const markFinalized = useCallback(() => {
    finalizedRef.current = true;
    isDirtyRef.current = false;
  }, []);

  const clearSession = useCallback(() => {
    finalizedRef.current = true;
    isDirtyRef.current = false;
    hasRestoredRef.current = false;
    lastSignatureRef.current = '';
    setItems([]);
    inventoryPersistence.clearSession(sessionId);
  }, [sessionId]);

  const mergeWithServer = useCallback((serverItems: AuditItems) => {
    setItems(prev => {
      const merged = [...prev];
      const indexByKey = new Map<string, number>();
      merged.forEach((item, idx) => {
        const k = itemProductId(item);
        if (k !== '') indexByKey.set(k, idx);
      });

      const added: AuditItems = [];
      let didChange = false;

      for (const serverItem of serverItems) {
        const key = itemProductId(serverItem);
        const existingIdx = indexByKey.get(key);
        if (existingIdx !== undefined) {
          const existing = merged.at(existingIdx);
          if (existing !== undefined && (!existing.products || (!existing.id && serverItem.id))) {
            const hasLocalQty = Object.prototype.hasOwnProperty.call(existing, 'counted_quantity');
            const liveMap = liveRef.current?.current;
            const countedQty =
              key !== '' && liveMap?.has(key)
                ? liveMap.get(key) ?? null
                : hasLocalQty
                  ? toCountedQuantity(existing.counted_quantity)
                  : serverItem.counted_quantity;
            merged[existingIdx] = { ...serverItem, counted_quantity: countedQty };
            didChange = true;
          }
          continue;
        }
        added.push(serverItem);
        didChange = true;
      }

      if (!didChange) return prev;
      // إضافة الأصناف الجديدة دفعة واحدة دون إفساد فهارس indexByKey!
      const finalItems = added.length > 0 ? [...added, ...merged] : merged;
      lastSignatureRef.current = computeItemsSignature(finalItems);
      return finalItems;
    });
  }, []);

  return {
    items,
    updateItems,
    patchItemServerId,
    markDirty,
    markFinalized,
    clearSession,
    mergeWithServer,
    isRestoring,
    saveStatus,
  };
}
