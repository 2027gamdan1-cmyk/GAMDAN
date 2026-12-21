import { useEffect } from 'react';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { REALTIME_SUBSCRIBE_STATES } from '@supabase/supabase-js';
import { supabase } from '../../lib/supabaseClient';
import { invalidateByPreset, type InvalidationPreset } from '../../lib/invalidation';
import { useAuthStore } from '../../features/auth/store';
import { useConnectionStore } from '../../core/store/connectionStore';
import { logger } from '../../core/utils/logger';
import {
  fallbackPolls,
  getRealtimeGeneration,
  registryRef,
  teardownAllRealtimeSync,
  type FallbackPollState,
  type RealtimeChannel,
} from '../realtimeRegistry';

export { teardownAllRealtimeSync };

/**
 * Fallback polling: when the Realtime WebSocket drops silently, cached
 * financial data would otherwise go stale FOREVER (staleTime=5min,
 * refetchOnMount=false). While the channel is down we invalidate all
 * active queries every 60s so users keep seeing fresh data.
 */
const FALLBACK_POLL_BASE_MS = 60_000;
const FALLBACK_POLL_MAX_MS = 240_000;

/** Minimal shape of the postgres_changes payload this hook consumes. */
interface RealtimeChangePayload {
  table: string;
  eventType: string;
  new?: Record<string, unknown>;
  old?: Record<string, unknown>;
}

/**
 * One fallback-poll cycle while the Realtime channel is down.
 */
const pollNow = async (
  channelId: string,
  queryClient: QueryClient,
  state: FallbackPollState
): Promise<void> => {
  if (state.running) return;
  if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  const conn = useConnectionStore.getState();
  if (conn.isUnstable && conn.consecutiveFailures >= 3) return;

  state.running = true;
  try {
    await queryClient.refetchQueries({ type: 'active', stale: true });
  } catch {
    // `refetchQueries` resolves even when individual queries fail
  } finally {
    state.running = false;
    clearInterval(state.interval);
    // Do not reschedule if this poller was stopped or torn down while refetchQueries was in-flight
    if (fallbackPolls.get(channelId) !== state) return;
    const delay = Math.min(
      FALLBACK_POLL_BASE_MS * 2 ** Math.min(state.failures, 2),
      FALLBACK_POLL_MAX_MS
    );
    state.failures = Math.min(state.failures + 1, 10);
    state.interval = setInterval(() => void pollNow(channelId, queryClient, state), delay);
  }
};

const startFallbackPolling = (channelId: string, queryClient: QueryClient): void => {
  if (fallbackPolls.has(channelId)) return;
  const intervalSec = String(FALLBACK_POLL_BASE_MS / 1000);
  logger.debug(
    'Realtime',
    `Channel down — starting fallback polling (every ${intervalSec}s, active stale queries only)`
  );

  const state: FallbackPollState = {
    interval: setInterval(() => void pollNow(channelId, queryClient, state), FALLBACK_POLL_BASE_MS),
    running: false,
    failures: 0,
  };

  fallbackPolls.set(channelId, state);
};

const stopFallbackPolling = (channelId: string): void => {
  const state = fallbackPolls.get(channelId);
  if (state !== undefined) {
    clearInterval(state.interval);
    fallbackPolls.delete(channelId);
    logger.info('Realtime', '✅ Channel restored — fallback polling stopped');
  }
};

// Map database tables to invalidation presets.
const TABLE_PRESET_MAP = new Map<string, InvalidationPreset>([
  ['invoices', 'sale'],
  ['invoice_items', 'sale'],
  ['payments', 'bond'],
  ['payment_allocations', 'bond'],
  ['expenses', 'expense'],
  ['journal_entries', 'journal'],
  ['journal_entry_lines', 'journal'],
  ['accounts', 'account'],
  ['products', 'inventory'],
  ['product_stock', 'inventory'],
  ['inventory_transactions', 'inventory'],
  ['stock_transfers', 'inventory'],
  ['stock_transfer_items', 'inventory'],
  ['stock_transfer_requests', 'inventory'],
  ['purchase_quotation_shipments', 'purchase'],
  ['audit_sessions', 'inventory'],
  ['audit_items', 'inventory'],
  ['product_cross_references', 'inventory'],
  ['product_kit_items', 'inventory'],
  ['parties', 'party'],
  ['companies', 'settings'],
  ['product_categories', 'inventory'],
  ['warehouses', 'settings'],
  ['expense_categories', 'expense'],
  ['branches', 'settings'],
  ['fiscal_years', 'settings'],
  ['exchange_rates', 'settings'],
  ['supported_currencies', 'settings'],
  ['debt_followup_config', 'debts'],
  ['debt_payment_promises', 'debts'],
  ['debt_message_templates', 'debts'],
  ['debt_message_log', 'debts'],
  ['party_opening_balances', 'debts'],
  ['customer_activities', 'debts'],
  ['debt_reminder_queue', 'debts'],
  ['debt_cadence_steps', 'debts'],
  ['debt_opt_outs', 'debts'],
  ['daily_reconciliations', 'sale'],
]);

/**
 * Core company-scoped business tables subscribed on the main Realtime channel.
 * Subscribing explicitly per table + `company_id=eq.${companyId}` avoids wildcard
 * `schema: 'public'` subscriptions over 180+ tables (which caused WAL/RLS pressure
 * and frequent CHANNEL_ERROR drops on slow/unstable networks).
 */
const REALTIME_SUBSCRIBED_TABLES: readonly string[] = [
  'invoices',
  'payments',
  'expenses',
  'journal_entries',
  'products',
  'product_stock',
  'stock_transfers',
  'parties',
  'exchange_rates',
  'daily_reconciliations',
];

/**
 * تصنيف حدث الفاتورة إلى preset البيع/الشراء.
 * typeof بدل String() على كائن (يمنع «[object Object]»)،
 * وخارج المعالج لإبقاء تعقيده تحت الحد المسموح.
 */
const invoiceChangeKind = (payload: RealtimeChangePayload): 'purchase' | 'sale' | 'both' => {
  const rawType = payload.new?.type ?? payload.old?.type;
  const type = typeof rawType === 'string' ? rawType : '';
  if (type === 'purchase' || type === 'purchase_return') return 'purchase';
  if (type === 'sale' || type === 'sale_return') return 'sale';
  return 'both';
};

/** يبطل الاستعلامات المناسبة لتغيير فاتورة (بيع/شراء/غير محدَّد). */
const applyInvoiceInvalidation = (
  queryClient: QueryClient,
  payload: RealtimeChangePayload
): void => {
  const kind = invoiceChangeKind(payload);
  if (kind !== 'both') {
    invalidateByPreset(queryClient, kind, { primaryOnlyRefetch: true });
    return;
  }
  invalidateByPreset(queryClient, 'sale', { primaryOnlyRefetch: true });
  invalidateByPreset(queryClient, 'purchase', { primaryOnlyRefetch: true });
};

const channelTimersRegistry = new Map<string, Map<string, ReturnType<typeof setTimeout>>>();

const bindChannelListeners = (
  channel: RealtimeChannel,
  channelId: string,
  companyId: string,
  queryClient: QueryClient
): RealtimeChannel => {
  // Per-preset coalesce timers so multi-table DB transactions (invoice + stock + journal + party)
  // coalesce cleanly instead of aborting in-flight queries with rapid-fire invalidations.
  const pendingTimers = new Map<string, ReturnType<typeof setTimeout>>();
  channelTimersRegistry.set(channelId, pendingTimers);
  const COALESCE_MS = 1200;

  const schedulePresetInvalidation = (key: string, run: () => void): void => {
    const existing = pendingTimers.get(key);
    if (existing !== undefined) {
      clearTimeout(existing);
    }
    const timer = setTimeout(() => {
      pendingTimers.delete(key);
      run();
    }, COALESCE_MS);
    pendingTimers.set(key, timer);
  };

  const handleChange = (payload: RealtimeChangePayload): void => {
    useConnectionStore.getState().reportRealtimeEvent();

    const preset = TABLE_PRESET_MAP.get(payload.table);
    if (preset !== undefined) {
      const coalesceKey = payload.table === 'invoices' ? `invoices:${invoiceChangeKind(payload)}` : preset;
      schedulePresetInvalidation(coalesceKey, () => {
        logger.info('Realtime', `🔄 Sync: [${payload.table}] updated, refreshing...`);
        if (payload.table === 'invoices') {
          applyInvoiceInvalidation(queryClient, payload);
        } else {
          invalidateByPreset(queryClient, preset, { primaryOnlyRefetch: true });
        }
      });
    }
  };

  const companyFilter = `company_id=eq.${companyId}`;
  let boundChannel = channel;
  for (const table of REALTIME_SUBSCRIBED_TABLES) {
    boundChannel = boundChannel.on(
      'postgres_changes',
      { event: '*', schema: 'public', table, filter: companyFilter },
      handleChange
    );
  }
  return boundChannel;
};

const setupCompanyRealtimeChannel = (companyId: string, queryClient: QueryClient): void => {
  const channelId = `global-sync-${companyId}`;
  let registry = registryRef.__ALZ_CHANNELS__;
  if (!registry) {
    registry = new Map<string, RealtimeChannel>();
    registryRef.__ALZ_CHANNELS__ = registry;
  }

  if (registry.has(channelId)) return;

  logger.debug('Realtime', `🔌 Initializing semi-persistent channel for company [${companyId}]`);
  useConnectionStore.getState().setRealtimeStatus('connecting');

  const channel = bindChannelListeners(
    supabase.channel(channelId),
    channelId,
    companyId,
    queryClient
  );

  channel.subscribe((status, err) => {
    const { setRealtimeStatus } = useConnectionStore.getState();
    if (status === REALTIME_SUBSCRIBE_STATES.SUBSCRIBED) {
      logger.debug('Realtime', '✅ Realtime Connection Active');
      setRealtimeStatus('connected');
      stopFallbackPolling(channelId);
    } else if (status === REALTIME_SUBSCRIBE_STATES.CLOSED) {
      logger.debug('Realtime', `ℹ️ Realtime channel closed: ${status}`);
      setRealtimeStatus('disconnected');
    } else {
      logger.debug('Realtime', `Realtime channel status: ${status}`, {
        channel: channelId,
        reason: err?.message ?? 'unknown',
      });
      setRealtimeStatus('disconnected');
      // Only start fallback polling if channel stays down beyond a brief transient drop
      const genAtDisconnect = getRealtimeGeneration();
      setTimeout(() => {
        if (
          getRealtimeGeneration() === genAtDisconnect &&
          registry.has(channelId) &&
          useConnectionStore.getState().realtimeStatus !== 'connected'
        ) {
          startFallbackPolling(channelId, queryClient);
        }
      }, 6000);
    }
  });

  registry.set(channelId, channel);
};

export const useRealtimeSync = (): void => {
  const queryClient = useQueryClient();
  const { user } = useAuthStore();
  const companyId = user?.company_id;

  useEffect(() => {
    if (typeof companyId !== 'string' || companyId.length === 0) return;
    setupCompanyRealtimeChannel(companyId, queryClient);
    return () => {
      const channelId = `global-sync-${companyId}`;
      stopFallbackPolling(channelId);
      const pendingTimers = channelTimersRegistry.get(channelId);
      if (pendingTimers) {
        for (const timer of pendingTimers.values()) {
          clearTimeout(timer);
        }
        pendingTimers.clear();
        channelTimersRegistry.delete(channelId);
      }
      const channels = registryRef.__ALZ_CHANNELS__;
      const existing = channels?.get(channelId);
      if (existing && channels) {
        void supabase.removeChannel(existing).catch(() => undefined);
        channels.delete(channelId);
      }
    };
  }, [queryClient, companyId]);
};
