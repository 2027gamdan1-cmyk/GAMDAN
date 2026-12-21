import type { Dispatch, MouseEvent, SetStateAction } from 'react';
import type { PartyType } from '../types';
import { logger } from '../../../core/utils/logger';

export interface PersistedStatementState {
  partyId: string;
  currency: string;
  startDate: string;
  endDate: string;
}

export const buildStatementStateKey = (
  companyId: string,
  partyType: PartyType,
  branchId?: string | null
): string =>
  `erp_last_statement_state_${companyId}_${partyType}${branchId ? `_${branchId}` : ''}`;

export const readPersistedStatementState = (key: string): PersistedStatementState | null => {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedStatementState>;
    return {
      partyId: typeof parsed.partyId === 'string' ? parsed.partyId : '',
      currency: typeof parsed.currency === 'string' && parsed.currency ? parsed.currency : 'ALL',
      startDate: typeof parsed.startDate === 'string' ? parsed.startDate : '',
      endDate: typeof parsed.endDate === 'string' ? parsed.endDate : '',
    };
  } catch {
    return null;
  }
};

export const writePersistedStatementState = (
  key: string,
  state: PersistedStatementState
): void => {
  try {
    if (!state.partyId) {
      localStorage.removeItem(key);
    } else {
      localStorage.setItem(key, JSON.stringify(state));
    }
  } catch {
    // ignore quota errors
  }
};

export const applyColorToKeys = (
  colorMap: Map<string, string>,
  keys: Array<string | undefined | null>,
  color: string | null
): void => {
  keys.forEach(key => {
    if (!key) return;
    if (color) {
      colorMap.set(key, color);
    } else {
      colorMap.delete(key);
    }
  });
};

export const toggleIdInSet = (
  setter: Dispatch<SetStateAction<Set<string>>>,
  id: string,
  e?: MouseEvent
): void => {
  e?.stopPropagation();
  setter(prev => {
    const next = new Set(prev);
    if (next.has(id)) {
      next.delete(id);
    } else {
      next.add(id);
    }
    return next;
  });
};

export const persistRowColors = (
  storageKey: string | null,
  colorMap: Map<string, string>
): void => {
  if (!storageKey) return;
  try {
    if (colorMap.size === 0) {
      localStorage.removeItem(storageKey);
    } else {
      localStorage.setItem(storageKey, JSON.stringify(Object.fromEntries(colorMap.entries())));
    }
  } catch (err) {
    logger.warn('StatementController', 'Failed to save statement row colors to storage', err);
  }
};
