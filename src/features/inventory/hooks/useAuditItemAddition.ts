/**
 * إضافة أصناف إلى جلسة الجرد (بدء البحث/المسح + مجمّع الباركود).
 *
 * سبب وجود الملف: كان هذا الجزء مع حذف الأصناف في هوك واحد (‏~95 سطراً) يتجاوز
 * حدّ طول الدالة، ولهذا فُصل: هذا الهوك يملك حالة البحث، وهوك
 * `useAuditItemRemoval` يملك حالة الحذف.
 */
import { useCallback, useRef, useState } from 'react';
import type { UseFormReturn } from 'react-hook-form';
import { useFeedbackStore } from '../../feedback/store';
import type { Product } from '../types';
import {
  addProductToSession,
  itemProductId,
  type AddItemToAudit,
  type AuditItems,
} from '../utils/auditItemHelpers';
import { firstFilled } from '../utils/valueCoercion';
import { toCountedQuantity } from '../utils/auditQuantity';
import type { AuditFormValues } from './useAuditSessionForm';

export interface UseAuditItemAdditionOptions {
  sessionId: string | undefined;
  isCompleted: boolean;
  warehouseId: string | undefined;
  getValues: UseFormReturn<AuditFormValues>['getValues'];
  displayItems?: AuditItems | undefined;
  liveQuantitiesRef?: React.RefObject<Map<string, number | null>>;
  syncItems: (items: AuditItems) => void;
  patchServerItemId?: ((productId: string, realId: string) => void) | undefined;
  /** يُستدعى عند اختيار صنف موجود مسبقاً للتركيز على صفّه بدل زيادة كميته تلقائياً. */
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

const getLiveItemsWithQuantities = (
  displayItems?: AuditItems,
  liveMap?: Map<string, number | null> | null
): AuditItems => {
  if (!displayItems || displayItems.length === 0) return [];
  if (!liveMap || liveMap.size === 0) return displayItems;
  // المطابقة بمعرّف المنتج حصراً من خريطة الكميات الحيّة (دون قراءة لقطة RHF قديمة).
  return displayItems.map(item => {
    const productId = itemProductId(item);
    if (productId !== '' && liveMap.has(productId)) {
      return { ...item, counted_quantity: liveMap.get(productId) ?? null };
    }
    return item;
  });
};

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
  // قفل لحظي يمنع النقر المزدوج من إضافة نفس الصنف مرتين قبل إعادة رسم React.
  const pendingAddsRef = useRef<Set<string>>(new Set());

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

      const currentItems = getLiveItemsWithQuantities(
        displayItemsRef.current,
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
          // منع الزيادة التلقائية الصامتة (+1) التي كانت تحوّل الكمية 2 إلى 3 أو 4
          // عند النقر أو البحث عن صنف موجود مسبقاً. بدلاً من ذلك نركّز على صفّه للتعديل اليدوي.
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
          getLiveItemsWithQuantities(displayItemsRef.current, liveQuantitiesRef?.current),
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
