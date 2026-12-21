import { resolveMovementDocumentAction } from './movementDocumentUtils';

export interface DocTypeMeta {
  label: string;
  badge: string;
}

export interface MovementSelectedProduct {
  id: string;
  name_ar?: string | undefined;
  sku?: string | undefined;
  part_number?: string | null | undefined;
  brand?: string | null | undefined;
}

export interface MovementsStats {
  count: number;
  totalIn: number;
  totalOut: number;
  net: number;
}

/** Format inventory movement timestamps consistently across tables and Excel exports. */
export const formatMovementDateTime = (dateValue: string | Date): string =>
  new Date(dateValue).toLocaleString('en-GB', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });

/** Resolve display label and badge styling using the canonical movementDocumentUtils source. */
export const getDocTypeMeta = (docType: string): DocTypeMeta => {
  const action = resolveMovementDocumentAction({ doc_type: docType });
  return {
    label: action.kind === 'none' && docType && docType !== 'adjustment' ? docType : action.badgeLabel,
    badge: action.badgeClass,
  };
};
