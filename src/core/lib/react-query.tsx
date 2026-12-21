// ============================================
// إعداد React Query
// React Query Configuration
// ============================================

import type React from 'react';
import { type ReactNode, useEffect, useRef } from 'react';
import type { QueryClient } from '@tanstack/react-query';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { del } from 'idb-keyval';
import {
  queryClient as appQueryClient,
  persister,
  QUERY_PERSIST_MAX_AGE_MS,
  QUERY_PERSIST_BUSTER,
} from '../../lib/queryClient';
import { useNetworkStatus } from '../../lib/hooks/useNetworkStatus';
import {
  syncStore,
  SYNC_STORE_CHANGED_EVENT,
  SYNC_MANUAL_TRIGGER_EVENT,
} from './sync-store';
import { logger } from '../utils/logger';
import { invalidateByPreset } from '../../lib/invalidation';

// ------------------------------------------
// Query Keys
// ------------------------------------------
export const queryKeys = {
  // Auth
  auth: {
    me: ['auth', 'me'] as const,
    session: ['auth', 'session'] as const,
  },

  // Inventory
  inventory: {
    all: ['inventory'] as const,
    products: () => [...queryKeys.inventory.all, 'products'] as const,
    product: (id: string) => [...queryKeys.inventory.all, 'products', id] as const,
    categories: () => [...queryKeys.inventory.all, 'categories'] as const,
    warehouses: () => [...queryKeys.inventory.all, 'warehouses'] as const,
    stock: (warehouseId?: string) => [...queryKeys.inventory.all, 'stock', warehouseId] as const,
    movements: (productId?: string) =>
      [...queryKeys.inventory.all, 'movements', productId] as const,
  },

  // Sales
  sales: {
    all: ['sales'] as const,
    invoices: () => [...queryKeys.sales.all, 'invoices'] as const,
    invoice: (id: string) => [...queryKeys.sales.invoices(), id] as const,
    returns: () => [...queryKeys.sales.all, 'returns'] as const,
    stats: () => [...queryKeys.sales.all, 'stats'] as const,
    analytics: (period: string) => [...queryKeys.sales.all, 'analytics', period] as const,
  },

  // Purchases
  purchases: {
    all: ['purchases'] as const,
    invoices: () => [...queryKeys.purchases.all, 'invoices'] as const,
    invoice: (id: string) => [...queryKeys.purchases.invoices(), id] as const,
    returns: () => [...queryKeys.purchases.all, 'returns'] as const,
    stats: () => [...queryKeys.purchases.all, 'stats'] as const,
  },

  // Accounting
  accounting: {
    all: ['accounting'] as const,
    accounts: () => [...queryKeys.accounting.all, 'accounts'] as const,
    account: (id: string) => [...queryKeys.accounting.accounts(), id] as const,
    journals: () => [...queryKeys.accounting.all, 'journals'] as const,
    journal: (id: string) => [...queryKeys.accounting.journals(), id] as const,
    trialBalance: (date: string) => [...queryKeys.accounting.all, 'trial-balance', date] as const,
    balanceSheet: (date: string) => [...queryKeys.accounting.all, 'balance-sheet', date] as const,
    incomeStatement: (period: string) =>
      [...queryKeys.accounting.all, 'income-statement', period] as const,
  },

  // Parties (Customers/Suppliers)
  parties: {
    all: ['parties'] as const,
    customers: () => [...queryKeys.parties.all, 'customers'] as const,
    customer: (id: string) => [...queryKeys.parties.customers(), id] as const,
    suppliers: () => [...queryKeys.parties.all, 'suppliers'] as const,
    supplier: (id: string) => [...queryKeys.parties.suppliers(), id] as const,
    statement: (id: string, type: 'customer' | 'supplier') =>
      [...queryKeys.parties.all, 'statement', id, type] as const,
  },

  // Dashboard
  dashboard: {
    stats: ['dashboard', 'stats'] as const,
    recentActivity: ['dashboard', 'recent-activity'] as const,
    topProducts: ['dashboard', 'top-products'] as const,
    topCustomers: ['dashboard', 'top-customers'] as const,
    salesChart: (period: string) => ['dashboard', 'sales-chart', period] as const,
    inventoryChart: (period: string) => ['dashboard', 'inventory-chart', period] as const,
  },

  // Reports
  reports: {
    all: ['reports'] as const,
    inventory: (type: string) => ['reports', 'inventory', type] as const,
    financial: (type: string, period: string) => ['reports', 'financial', type, period] as const,
    tax: (period: string) => ['reports', 'tax', period] as const,
    cashFlow: (period: string) => ['reports', 'cash-flow', period] as const,
  },

  // Settings
  settings: {
    all: ['settings'] as const,
    company: ['settings', 'company'] as const,
    warehouses: ['settings', 'warehouses'] as const,
    currency: ['settings', 'currency'] as const,
    fiscalYear: ['settings', 'fiscal-year'] as const,
    taxDiscount: ['settings', 'tax-discount'] as const,
    notifications: ['settings', 'notifications'] as const,
    security: ['settings', 'security'] as const,
  },
} as const;

// ------------------------------------------
// React Query Provider Component
// ------------------------------------------
interface ReactQueryProviderProps {
  children: ReactNode;
  client?: QueryClient;
}

/**
 * Hook to manage background synchronization of pending mutations
 */
const MAX_SYNC_RETRIES = 5;
const SYNC_QUEUE_LOCK_NAME = 'alzhra-sync-queue-lock';

let activeSyncProcessing = false;
const syncProcessingListeners = new Set<(syncing: boolean) => void>();

function setSyncProcessingState(syncing: boolean): void {
  activeSyncProcessing = syncing;
  syncProcessingListeners.forEach(listener => {
    listener(syncing);
  });
}

export function isSyncQueueProcessing(): boolean {
  return activeSyncProcessing;
}

export function subscribeSyncQueueProcessing(
  listener: (syncing: boolean) => void
): () => void {
  syncProcessingListeners.add(listener);
  listener(activeSyncProcessing);
  return () => {
    syncProcessingListeners.delete(listener);
  };
}

const FATAL_SYNC_STATUSES = new Set([400, 403, 422]);

function extractSyncErrorMessage(err: unknown): string {
  if (err instanceof Error && err.message.trim() !== '') return err.message;
  if (err !== null && typeof err === 'object') {
    const rec = err as Record<string, unknown>;
    const msg = typeof rec.message === 'string' && rec.message.trim() !== '' ? rec.message.trim() : '';
    const details = typeof rec.details === 'string' && rec.details.trim() !== '' ? rec.details.trim() : '';
    if (msg && details) return `${msg} — ${details}`;
    if (msg) return msg;
    if (details) return details;
  }
  return 'Fatal validation error';
}

function isFatalSyncError(err: unknown): boolean {
  if (err === null || typeof err !== 'object') return false;
  if (err instanceof Error) {
    if (err.message.startsWith('CONFLICT:') || err.message.startsWith('No sync handler found')) {
      return true;
    }
  }
  const record = err as Record<string, unknown>;
  const status = Number(record.status ?? record.statusCode ?? 0);
  if (FATAL_SYNC_STATUSES.has(status)) return true;
  const code = typeof record.code === 'string' ? record.code : '';
  return code.startsWith('23') || code.startsWith('PGRST1') || code.startsWith('PGRST2');
}

async function withSyncQueueLock(task: () => Promise<void>): Promise<void> {
  const locksApi =
    typeof navigator !== 'undefined'
      ? (navigator as Navigator & { locks?: LockManager }).locks
      : undefined;
  if (locksApi !== undefined && typeof locksApi.request === 'function') {
    await locksApi.request(SYNC_QUEUE_LOCK_NAME, { ifAvailable: true }, async lock => {
      if (lock === null) return;
      await task();
    });
    return;
  }
  await task();
}

function withMutationIdempotency(
  variables: unknown,
  idempotencyKey: string | undefined
): unknown {
  if (variables === null || typeof variables !== 'object') return variables;
  const baseVars = variables as Record<string, unknown>;
  if (typeof idempotencyKey !== 'string' || idempotencyKey === '') return baseVars;
  return {
    ...baseVars,
    idempotency_key: baseVars.idempotency_key ?? idempotencyKey,
    idempotencyKey: baseVars.idempotencyKey ?? idempotencyKey,
  };
}

async function processSingleQueuedMutation(
  queryClient: QueryClient,
  mutation: Awaited<ReturnType<typeof syncStore.getPending>>[number],
  processSyncMutation: (
    key: readonly unknown[],
    vars: unknown,
    meta?: unknown
  ) => Promise<unknown>
): Promise<void> {
  if (mutation.retryCount >= MAX_SYNC_RETRIES) {
    await syncStore.moveToDeadLetter(
      mutation,
      `Exceeded ${String(MAX_SYNC_RETRIES)} retry attempts`
    );
    return;
  }
  try {
    const varsObj = withMutationIdempotency(
      mutation.variables,
      mutation.metadata?.idempotencyKey
    );
    await queryClient
      .getMutationCache()
      .build(queryClient, {
        mutationKey: mutation.mutationKey,
        mutationFn: async variables =>
          await processSyncMutation(mutation.mutationKey, variables, mutation.metadata),
      })
      .execute(varsObj);
    await syncStore.dequeue(mutation.id);
  } catch (error) {
    logger.error('SyncModule', `Sync failed for mutation ${mutation.id}`, error);
    if (isFatalSyncError(error)) {
      const errMsg = extractSyncErrorMessage(error);
      await syncStore.moveToDeadLetter(mutation, errMsg);
    } else {
      await syncStore.incrementRetry(mutation.id);
    }
  }
}

async function runSyncQueueBatch(queryClient: QueryClient): Promise<void> {
  const pending = await syncStore.getPending();
  if (pending.length === 0) return;

  setSyncProcessingState(true);
  logger.info('SyncModule', `Starting sync for ${String(pending.length)} pending operations...`);
  try {
    const { processSyncMutation } = await import('./sync-registry');
    const sorted = [...pending].sort((a, b) => a.timestamp - b.timestamp);
    for (const mutation of sorted) {
      await processSingleQueuedMutation(queryClient, mutation, processSyncMutation);
    }
    invalidateByPreset(queryClient, 'sale');
    invalidateByPreset(queryClient, 'purchase');
    invalidateByPreset(queryClient, 'bond');
    invalidateByPreset(queryClient, 'expense');
  } finally {
    setSyncProcessingState(false);
  }
}

const useSyncQueue = (queryClient: QueryClient): void => {
  const { isOnline } = useNetworkStatus();
  const isOnlineRef = useRef(isOnline);
  isOnlineRef.current = isOnline;
  const isProcessingRef = useRef(false);
  const needsRerunRef = useRef(false);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const scheduleRetryIfPending = async (): Promise<void> => {
    if (retryTimerRef.current !== null) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
    if (!isOnlineRef.current) return;
    const remaining = await syncStore.getPending();
    if (remaining.length === 0) return;
    const maxRetry = remaining.reduce((acc, item) => Math.max(acc, item.retryCount), 0);
    const delayMs = Math.min(30_000, 2_000 * Math.pow(2, Math.min(maxRetry, 4)));
    retryTimerRef.current = setTimeout(() => {
      retryTimerRef.current = null;
      if (isOnlineRef.current) {
        void processQueue();
      }
    }, delayMs);
  };

  const processQueue = async (): Promise<void> => {
    if (!isOnlineRef.current) return;
    if (isProcessingRef.current) {
      needsRerunRef.current = true;
      return;
    }
    await withSyncQueueLock(async () => {
      if (isProcessingRef.current) {
        needsRerunRef.current = true;
        return;
      }
      isProcessingRef.current = true;
      try {
        do {
          needsRerunRef.current = false;
          await runSyncQueueBatch(queryClient);
        } while (needsRerunRef.current && isOnlineRef.current);
      } finally {
        isProcessingRef.current = false;
        void scheduleRetryIfPending();
      }
    });
  };

  useEffect(() => {
    if (isOnline) {
      void processQueue();
    } else if (retryTimerRef.current !== null) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOnline]);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const handleStoreChanged = (event: Event): void => {
      const detail = (event as CustomEvent<{ source?: string }>).detail;
      const source = detail?.source ?? 'enqueue';
      // Ignore internal processor mutations (incrementRetry/dequeue/moveToDeadLetter)
      // so exponential backoff in scheduleRetryIfPending() actually runs!
      if (source !== 'enqueue' && source !== 'retry') return;
      if (isOnlineRef.current && !isProcessingRef.current) {
        void processQueue();
      } else if (isOnlineRef.current) {
        needsRerunRef.current = true;
      }
    };
    const handleManualTrigger = (): void => {
      if (retryTimerRef.current !== null) {
        clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
      if (!isOnlineRef.current) return;
      if (isProcessingRef.current) {
        needsRerunRef.current = true;
      } else {
        void processQueue();
      }
    };
    window.addEventListener(SYNC_STORE_CHANGED_EVENT, handleStoreChanged);
    window.addEventListener(SYNC_MANUAL_TRIGGER_EVENT, handleManualTrigger);
    return () => {
      window.removeEventListener(SYNC_STORE_CHANGED_EVENT, handleStoreChanged);
      window.removeEventListener(SYNC_MANUAL_TRIGGER_EVENT, handleManualTrigger);
      if (retryTimerRef.current !== null) {
        clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
};

// Persist ONLY static non-PII, non-balance metadata to IndexedDB so
// customer, vendor, ledger, balance, and invoice records never remain stale
// or exposed in plaintext client storage across sessions/branches.
const PERSISTED_ALLOWLIST_PREFIXES = new Set([
  'supported_currencies',
  'exchange_rates',
  'company',
  'company_profile',
  'branches',
  'warehouses',
  'product_categories',
  'inventory_categories',
  'expense_categories',
  'tax_rates',
  'user_preferences',
]);

const SyncQueueRunner: React.FC<{ client: QueryClient }> = ({ client }) => {
  useSyncQueue(client);
  return null;
};

const PERSIST_DEHYDRATE_OPTIONS = {
  shouldDehydrateQuery: (query: { state: { status: string }; queryKey: readonly unknown[] }) => {
    if (query.state.status !== 'success') return false;
    const rootKey = query.queryKey[0];
    return typeof rootKey === 'string' && PERSISTED_ALLOWLIST_PREFIXES.has(rootKey);
  },
};

const DEFAULT_PERSIST_OPTIONS = {
  persister,
  maxAge: QUERY_PERSIST_MAX_AGE_MS,
  buster: QUERY_PERSIST_BUSTER,
  dehydrateOptions: PERSIST_DEHYDRATE_OPTIONS,
};

export const ReactQueryProvider: React.FC<ReactQueryProviderProps> = ({ children, client }) => {
  // Single shared client + persister instance. This is THE client used by the
  // whole app (and by src/features/auth/store.ts on logout), so clearing it on
  // logout actually clears the persisted IndexedDB cache (`AL_ZAHRA_OFFLINE_CACHE`).
  const activeClient = client ?? appQueryClient;

  // One-time cleanup: drop the legacy IndexedDB cache key that predates the
  // unified persister — it may hold stale/cross-user data and must never be
  // restored again. Runs once per provider mount (cheap, idempotent).
  useEffect(() => {
    void del('alzhra-query-cache');
  }, []);

  return (
    <PersistQueryClientProvider
      client={activeClient}
      persistOptions={DEFAULT_PERSIST_OPTIONS}
    >
      <SyncQueueRunner client={activeClient} />
      {children}
    </PersistQueryClientProvider>
  );
};

// ------------------------------------------
// Query Hook Options (Legacy Types)
// ------------------------------------------
export interface UseQueryOptions<TData, _TError = Error> {
  enabled?: boolean;
  staleTime?: number;
  gcTime?: number;
  refetchOnWindowFocus?: boolean;
  refetchOnReconnect?: boolean;
  retry?: number | false;
  retryDelay?: (attemptIndex: number) => number;
  select?: (data: unknown) => TData;
  placeholderData?: unknown;
  initialData?: unknown;
}

export interface UseMutationOptions<TData, TError, TVariables, TContext> {
  onMutate?: (variables: TVariables) => Promise<TContext | undefined> | TContext | undefined;
  onError?: (error: TError, variables: TVariables, context?: TContext) => Promise<void> | undefined;
  onSettled?: (
    data: TData,
    error: TError | null,
    variables: TVariables,
    context?: TContext
  ) => Promise<void> | undefined;
  retry?: number | false;
  retryDelay?: (attemptIndex: number) => number;
}

// ------------------------------------------
// Utility Hooks
// ------------------------------------------
// NOTE: `useInvalidateQueries` (no-op stub) was removed — it silently did nothing.
// Use `queryClient.invalidateQueries({ queryKey })` directly instead.

export default queryKeys;
