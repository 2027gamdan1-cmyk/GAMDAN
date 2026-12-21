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
  getValues: UseFormReturn<AuditFormValues>['getValues'],
  displayItems?: AuditItems,
  liveMap?: Map<string, number | null> | null
): AuditItems => {
  const formItems = getValues('items');
  if (!displayItems || displayItems.length === 0) return formItems;
  // المطابقة بمعرّف المنتج حصراً (خريطة الكميات الحيّة أولاً ثم النموذج).
  const formByProductId = new Map<string, Record<string, unknown>>();
  for (const f of formItems) {
    const fid = itemProductId(f);
    if (fid !== '') formByProductId.set(fid, f);
  }
  return displayItems.map((item, idx) => {
    const productId = itemProductId(item);
    if (productId !== '' && liveMap?.has(productId)) {
      return { ...item, counted_quantity: liveMap.get(productId) ?? null };
    }
    const matchedById = productId !== '' ? formByProductId.get(productId) : undefined;
    const byIdx = formItems.length === displayItems.length ? formItems.at(idx) : undefined;
    const matched =
      matchedById ??
      (byIdx !== undefined && (itemProductId(byIdx) === '' || itemProductId(byIdx) === productId)
        ? byIdx
        : undefined);
    const liveQty =
      matched !== undefined && matched.counted_quantity !== undefined && matched.counted_quantity !== ''
        ? toCountedQuantity(matched.counted_quantity)
        : null;
    if (liveQty === null) return item;
    return { ...item, counted_quantity: liveQty };
  });
};

export const useAuditItemAddition = ({
  sessionId,
  isCompleted,
  warehouseId,
  getValues,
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

  const resetSearch = useCallback((): void => {
    setFilter('');
    setShowResults(false);
  }, []);

  const handleAddItem = useCallback(
    (product: Product): void => {
      if (isCompleted || sessionId === undefined) return;
      const currentItems = getLiveItemsWithQuantities(
        getValues,
        displayItemsRef.current,
        liveQuantitiesRef?.current
      );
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
        addItemToAudit,
        onServerIdCreated: patchServerItemId,
        currentItemsAfterMutation: () =>
          getLiveItemsWithQuantities(getValues, displayItemsRef.current, liveQuantitiesRef?.current),
      });
    },
    [
      isCompleted,
      sessionId,
      warehouseId,
      getValues,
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
