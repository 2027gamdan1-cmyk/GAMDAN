/**
 * إضافة أصناف إلى جلسة الجرد (بدء البحث/المسح + منع النقر المزدوج + التركيز على الموجود دون +1).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useFeedbackStore } from '../../feedback/store';
import type { Product } from '../types';
import {
  addProductToSession,
  applyLiveQuantities,
  itemProductId,
  type AddItemToAudit,
  type AuditItems,
} from '../utils/auditItemHelpers';
import { firstFilled } from '../utils/valueCoercion';
import { toCountedQuantity } from '../utils/auditQuantity';

export interface UseAuditItemAdditionOptions {
  sessionId: string | undefined;
  isCompleted: boolean;
  warehouseId: string | undefined;
  displayItems?: AuditItems | undefined;
  liveQuantitiesRef?: React.RefObject<Map<string, number | null>>;
  syncItems: (items: AuditItems) => void;
  patchServerItemId?: ((productId: string, realId: string) => void) | undefined;
  onFocusExistingProduct?: ((productId: string) => void) | undefined;
  addItemToAudit: AddItemToAudit;
}

export interface UseAuditItemAdditionReturn {
  filter: string;
  setFilter: (value: string) => void;
  showResults: boolean;
  setShowResults: (value: boolean) => void;
  resetSearch: () => void;
  handleAddItem: (product: Product) => void;
}

export const useAuditItemAddition = ({
  sessionId,
  isCompleted,
  warehouseId,
  displayItems,
  liveQuantitiesRef,
  syncItems,
  patchServerItemId,
  onFocusExistingProduct,
  addItemToAudit,
}: UseAuditItemAdditionOptions): UseAuditItemAdditionReturn => {
  const { showToast } = useFeedbackStore();
  const [filter, setFilter] = useState('');
  const [showResults, setShowResults] = useState(false);
  const displayItemsRef = useRef(displayItems);
  displayItemsRef.current = displayItems;
  const pendingAddsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    pendingAddsRef.current.clear();
  }, [sessionId]);

  const resetSearch = useCallback((): void => {
    setFilter('');
    setShowResults(false);
  }, []);

  const handleAddItem = useCallback(
    (product: Product): void => {
      if (isCompleted || sessionId === undefined) return;
      if (pendingAddsRef.current.has(product.id)) {
        resetSearch();
        onFocusExistingProduct?.(product.id);
        return;
      }

      const currentItems = applyLiveQuantities(
        displayItemsRef.current ?? [],
        liveQuantitiesRef?.current
      );
      const alreadyInList = currentItems.some(item => itemProductId(item) === product.id);
      if (!alreadyInList) {
        pendingAddsRef.current.add(product.id);
      }

      const wrappedAddItem: AddItemToAudit = (payload, opts) => {
        addItemToAudit(payload, {
          onSuccess: result => {
            pendingAddsRef.current.delete(product.id);
            opts?.onSuccess?.(result);
          },
          onError: () => {
            pendingAddsRef.current.delete(product.id);
            opts?.onError?.();
          },
        });
      };

      addProductToSession({
        product,
        sessionId,
        warehouseId,
        items: currentItems,
        accumulateQuantity: (items, index, targetProduct) => {
          const existing = items.at(index);
          const pid = existing ? itemProductId(existing) : targetProduct.id;
          const liveQty =
            liveQuantitiesRef?.current?.has(pid) === true
              ? liveQuantitiesRef.current.get(pid) ?? null
              : toCountedQuantity(existing?.counted_quantity);
          const displayName = firstFilled(targetProduct.name_ar, targetProduct.name, 'الصنف');
          const qtyLabel = liveQty === null ? 'غير مجرود بعد' : String(liveQty);
          resetSearch();
          onFocusExistingProduct?.(pid);
          showToast(
            `الصنف "${displayName}" موجود مسبقاً في الجلسة (الكمية الحالية: ${qtyLabel}) — عدّلها يدوياً من صفّه`,
            'info',
            { hideAfter: 3000 }
          );
        },
        syncItems,
        resetSearch,
        showToast,
        addItemToAudit: wrappedAddItem,
        onServerIdCreated: patchServerItemId,
        currentItemsAfterMutation: () =>
          applyLiveQuantities(displayItemsRef.current ?? [], liveQuantitiesRef?.current),
      });
    },
    [
      isCompleted,
      sessionId,
      warehouseId,
      liveQuantitiesRef,
      syncItems,
      patchServerItemId,
      onFocusExistingProduct,
      resetSearch,
      showToast,
      addItemToAudit,
    ]
  );

  return { filter, setFilter, showResults, setShowResults, resetSearch, handleAddItem };
};
