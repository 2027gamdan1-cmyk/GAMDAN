/**
 * حذف صنف من جلسة الجرد (تحديث متفائل + تراجع عند فشل الخادم).
 * Council Fix (P0-7): يقرأ من `displayItems` المدمجة بـ `liveQuantitiesRef` فقط
 * (لا يقرأ أبداً لقطة RHF القديمة)، ولا يمسح كمية الصنف من الخرائط الحيّة إلا بعد نجاح الحذف.
 */
import { useCallback, useRef, useState } from 'react';
import {
  applyLiveQuantities,
  removeItemFromSession,
  type AuditItems,
  type RemoveItemFromAudit,
} from '../utils/auditItemHelpers';

export interface AuditItemTarget {
  id?: string;
  productId: string;
  name?: string;
}

export interface UseAuditItemRemovalOptions {
  sessionId: string | undefined;
  displayItems?: AuditItems | undefined;
  liveQuantitiesRef?: React.RefObject<Map<string, number | null>>;
  syncItems: (items: AuditItems) => void;
  forgetProductQuantity?: ((productId: string) => void) | undefined;
  removeItemFromAudit: RemoveItemFromAudit;
}

export interface UseAuditItemRemovalReturn {
  itemToDelete: AuditItemTarget | null;
  setItemToDelete: (target: AuditItemTarget | null) => void;
  confirmRemoveItem: () => void;
}

export const useAuditItemRemoval = ({
  sessionId,
  displayItems,
  liveQuantitiesRef,
  syncItems,
  forgetProductQuantity,
  removeItemFromAudit,
}: UseAuditItemRemovalOptions): UseAuditItemRemovalReturn => {
  const [itemToDelete, setItemToDelete] = useState<AuditItemTarget | null>(null);
  const displayItemsRef = useRef(displayItems);
  displayItemsRef.current = displayItems;

  const confirmRemoveItem = useCallback((): void => {
    if (itemToDelete === null || sessionId === undefined) return;
    const currentItems = applyLiveQuantities(
      displayItemsRef.current ?? [],
      liveQuantitiesRef?.current
    );
    const targetToDelete = itemToDelete;
    removeItemFromSession({
      target: targetToDelete,
      sessionId,
      currentItems,
      syncItems,
      onRemoved: () => {
        setItemToDelete(null);
      },
      onConfirmed: () => {
        forgetProductQuantity?.(targetToDelete.productId);
      },
      removeItemFromAudit,
    });
  }, [itemToDelete, sessionId, liveQuantitiesRef, syncItems, forgetProductQuantity, removeItemFromAudit]);

  return { itemToDelete, setItemToDelete, confirmRemoveItem };
};
