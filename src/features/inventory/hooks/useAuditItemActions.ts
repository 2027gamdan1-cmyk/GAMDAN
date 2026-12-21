/**
 * واجهة موحّدة لإجراءات أصناف الجرد (إضافة / حذف) دون كود RHF الميّت.
 */
import type { Product } from '../types';
import type { AddItemToAudit, AuditItems, RemoveItemFromAudit } from '../utils/auditItemHelpers';
import { useAuditItemAddition } from './useAuditItemAddition';
import { useAuditItemRemoval, type AuditItemTarget } from './useAuditItemRemoval';

export type { AuditItemTarget };

export interface AuditItemActionsOptions {
  sessionId: string | undefined;
  isCompleted: boolean;
  warehouseId: string | undefined;
  displayItems?: AuditItems | undefined;
  liveQuantitiesRef?: React.RefObject<Map<string, number | null>>;
  syncItems: (items: AuditItems) => void;
  patchServerItemId?: ((productId: string, realId: string) => void) | undefined;
  forgetProductQuantity?: ((productId: string) => void) | undefined;
  onFocusExistingProduct?: ((productId: string) => void) | undefined;
  addItemToAudit: AddItemToAudit;
  removeItemFromAudit: RemoveItemFromAudit;
}

export interface AuditItemActionsReturn {
  filter: string;
  setFilter: (value: string) => void;
  showResults: boolean;
  setShowResults: (value: boolean) => void;
  itemToDelete: AuditItemTarget | null;
  setItemToDelete: (target: AuditItemTarget | null) => void;
  handleAddItem: (product: Product) => void;
  confirmRemoveItem: () => void;
  resetSearch: () => void;
}

export const useAuditItemActions = (
  options: AuditItemActionsOptions
): AuditItemActionsReturn => {
  const addition = useAuditItemAddition({
    sessionId: options.sessionId,
    isCompleted: options.isCompleted,
    warehouseId: options.warehouseId,
    displayItems: options.displayItems,
    ...(options.liveQuantitiesRef === undefined
      ? {}
      : { liveQuantitiesRef: options.liveQuantitiesRef }),
    syncItems: options.syncItems,
    patchServerItemId: options.patchServerItemId,
    onFocusExistingProduct: options.onFocusExistingProduct,
    addItemToAudit: options.addItemToAudit,
  });
  const removal = useAuditItemRemoval({
    sessionId: options.sessionId,
    displayItems: options.displayItems,
    ...(options.liveQuantitiesRef === undefined
      ? {}
      : { liveQuantitiesRef: options.liveQuantitiesRef }),
    syncItems: options.syncItems,
    forgetProductQuantity: options.forgetProductQuantity,
    removeItemFromAudit: options.removeItemFromAudit,
  });

  return { ...addition, ...removal };
};
