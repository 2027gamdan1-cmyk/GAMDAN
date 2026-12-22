import { createClient } from '@supabase/supabase-js';
import type { Database } from '../core/database.types';
import { logger } from '../core/utils/logger';
import { useConnectionStore } from '../core/store/connectionStore';
import { STORAGE_KEYS } from '../core/constants';

// تكوين الاتصال من متغيرات البيئة
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || '';
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || '';

// Feature flags — enabled by default unless explicitly set to 'false' at build time;
// runtime control is still enforced via system_platform_configs.feature_flags.ai_assistance.
export const AI_FEATURES_ENABLED = import.meta.env.VITE_ENABLE_AI_FEATURES !== 'false';

// ── Password-recovery intent ───────────────────────────────────────────────────
// A recovery link arrives as "#access_token=…&type=recovery". supabase-js parses
// that hash during client initialisation and dispatches PASSWORD_RECOVERY — but
// initialisation can complete before the auth store calls onAuthStateChange, so
// subscribing to the event alone is not reliable: the event is simply missed and
// the user lands on the dashboard instead of the change-password screen.
//
// This module body runs before createClient() below, so the hash is still intact.
// The store reads this flag once the session is established and routes from it.
export const PASSWORD_RECOVERY_INTENT: boolean =
  typeof window !== 'undefined' &&
  /(^|[#&?])type=recovery(&|$)/.test(window.location.hash || window.location.href);

// Validate URL format.
// لم يعد مقبولًا حصر النطاق في `*.supabase.co`: الاستضافة الذاتية (Supabase
// self-hosted) ونطاق مخصّص وهما بيئتان مدعومتان، إضافةً إلى Supabase CLI
// المحلي (http://127.0.0.1:54321) الذي كان يفشل هذا الفحص فيمنع التطوير محليًا.
// الضابط الأمني: https لأي مضيف، وhttp للمضيف المحلي فقط.
const LOCAL_HOSTNAMES = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

const isValidSupabaseUrl = (url: string): boolean => {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    if (parsed.hostname === '') return false;
    if (parsed.protocol === 'https:') return true;
    return parsed.protocol === 'http:' && LOCAL_HOSTNAMES.has(parsed.hostname);
  } catch {
    return false;
  }
};

// ── Configuration guard ────────────────────────────────────────────────────────
// The app MUST fail loudly when Supabase is not configured instead of silently
// running on a mock client (which returned empty data / fake success and hid
// real integration failures). The mock client is kept ONLY for unit tests.
export const SUPABASE_CONFIG_ERROR: string | null = (() => {
  if (!supabaseUrl || !supabaseAnonKey) {
    return 'لم يتم إعداد الاتصال بقاعدة البيانات.\nانسخ ملف .env.example إلى .env واملأ قيمتي VITE_SUPABASE_URL و VITE_SUPABASE_ANON_KEY.';
  }
  if (!isValidSupabaseUrl(supabaseUrl)) {
    return 'عنوان Supabase غير صالح. استخدم https://<project>.supabase.co أو نطاقك المخصّص (أو http://127.0.0.1:54321 للبيئة المحلية).';
  }
  return null;
})();

export const isSupabaseConfigured = SUPABASE_CONFIG_ERROR === null;

// Vitest runs with MODE='test' — the mock client is a unit-test-only fallback.
const isUnitTest = import.meta.env.MODE === 'test';

// ── Network circuit breaker ────────────────────────────────────────────────────
// When the Supabase host is unreachable (ISP outage, region issue, firewall),
// retrying EVERY in-flight request 3× turns a short hiccup into a self-sustaining
// request storm (thundering herd) that saturates the browser connection pool and
// delays recovery. After N consecutive network failures the circuit opens: every
// request fails fast (single attempt, no retry) until a request succeeds again.
const CIRCUIT_THRESHOLD = 3; // consecutive network failures before opening
const CIRCUIT_RESET_MS = 30_000; // cooldown before retries are allowed again
let consecutiveNetworkFailures = 0;
let circuitOpenedAt = 0;

const isCircuitOpen = (): boolean =>
  consecutiveNetworkFailures >= CIRCUIT_THRESHOLD &&
  Date.now() - circuitOpenedAt < CIRCUIT_RESET_MS;

const reportNetworkFailure = (): void => {
  consecutiveNetworkFailures += 1;
  if (consecutiveNetworkFailures === CIRCUIT_THRESHOLD) {
    circuitOpenedAt = Date.now();
    const conn = useConnectionStore.getState();
    if (conn.edgeAvailable) {
      conn.setConnectionMode('local_failover');
    }
    logger.warn(
      'Supabase',
      `⚠️ Circuit open — ${CIRCUIT_THRESHOLD} consecutive network failures; failing fast for ${CIRCUIT_RESET_MS / 1000}s`
    );
  }
};

const reportNetworkSuccess = (): void => {
  if (consecutiveNetworkFailures >= CIRCUIT_THRESHOLD) {
    logger.info('Supabase', '✅ Network recovered — circuit closed');
  }
  consecutiveNetworkFailures = 0;
  circuitOpenedAt = 0;
  useConnectionStore.getState().reportSuccess();
};

// Custom fetch with configurable timeout, leak-free AbortSignal merging,
// bounded idempotent-only retries, and circuit breaker
const DEFAULT_FETCH_TIMEOUT_MS = 20_000;
const READ_RPC_PATH_RE =
  /\/rest\/v1\/rpc\/(get_|report_|list_|calculate_|search_|fetch_|audit_|fn_canonical_)/i;

const resolveRequestTimeoutMs = (headers: HeadersInit | undefined): number => {
  if (!headers) return DEFAULT_FETCH_TIMEOUT_MS;
  const raw =
    typeof (headers as Headers).get === 'function'
      ? (headers as Headers).get('x-request-timeout-ms')
      : (headers as Record<string, string | undefined>)['x-request-timeout-ms'];
  const parsed = raw !== null && raw !== undefined ? Number(raw) : NaN;
  return Number.isFinite(parsed) && parsed >= 1000 && parsed <= 120_000
    ? parsed
    : DEFAULT_FETCH_TIMEOUT_MS;
};

const customFetch = async (
  url: RequestInfo | URL,
  options: RequestInit = {}
): Promise<Response> => {
  // Single transport retry for transient failures; React Query handles higher-level retries
  // so outages never multiply into 2×3 = 6+ redundant requests.
  const MAX_RETRIES = 1;
  let lastError: Error | unknown;

  const skipRetry = (() => {
    const headers = options.headers;
    if (headers && typeof (headers as Headers).get === 'function') {
      return (headers as Headers).get('x-skip-network-retry') === '1';
    }
    return (headers as Record<string, string> | undefined)?.['x-skip-network-retry'] === '1';
  })();

  const timeoutMs = resolveRequestTimeoutMs(options.headers);
  const method = (options.method ?? 'GET').toUpperCase();
  const urlStr = typeof url === 'string' ? url : (url as URL).toString();
  const isSafeTransientRetry =
    method === 'GET' ||
    method === 'HEAD' ||
    (method === 'POST' && READ_RPC_PATH_RE.test(urlStr));

  for (let i = 0; i <= MAX_RETRIES; i++) {
    const timeoutController = new AbortController();
    const timeoutId = setTimeout(() => {
      try {
        timeoutController.abort('timeout');
      } catch {
        /* ignore */
      }
    }, timeoutMs);

    // Merge external AbortSignal cleanly and always remove the listener to avoid leaks
    const externalSignal = options.signal;
    let onExternalAbort: (() => void) | null = null;
    if (externalSignal) {
      if (externalSignal.aborted) {
        clearTimeout(timeoutId);
        throw new DOMException('Request aborted', 'AbortError');
      }
      onExternalAbort = () => {
        try {
          timeoutController.abort(externalSignal.reason || 'signal-merge');
        } catch {
          /* ignore */
        }
      };
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }

    const cleanup = () => {
      clearTimeout(timeoutId);
      if (externalSignal && onExternalAbort) {
        externalSignal.removeEventListener('abort', onExternalAbort);
      }
    };

    try {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        throw new Error('network_offline');
      }

      const response = await fetch(url, {
        ...options,
        signal: timeoutController.signal,
      });
      cleanup();

      if (response.status >= 500) {
        const isGatewayError =
          response.status === 502 || response.status === 503 || response.status === 504;

        if (response.status === 504) {
          useConnectionStore.getState().reportTimeout();
        } else if (isGatewayError) {
          useConnectionStore.getState().reportFailure();
        }

        // Only open the global network circuit breaker on gateway outages (502/503/504).
        // SQL/application HTTP 500 (e.g. a single RPC hitting statement_timeout) must NOT
        // poison unrelated requests or force a 30s outage cascade.
        if (isGatewayError) {
          reportNetworkFailure();
        }

        // Retry transient 502/503/504 (e.g., PostgREST PGRST002 schema cache reload)
        // for idempotent GET/read-only RPC calls before surfacing an error to the caller.
        if (
          i < MAX_RETRIES &&
          !skipRetry &&
          !isCircuitOpen() &&
          isSafeTransientRetry &&
          isGatewayError
        ) {
          const backoff = (i + 1) * 600 + Math.random() * 250;
          await new Promise(resolve => setTimeout(resolve, backoff));
          continue;
        }
      } else {
        // Notify store of success only on non-5xx responses
        useConnectionStore.getState().reportSuccess();
        reportNetworkSuccess();
      }

      return response;
    } catch (error: unknown) {
      cleanup();

      const err = error as Error & { name: string; message: string; reason?: string };
      const isTimeout =
        err.name === 'AbortError' &&
        (err.message?.includes('timeout') || timeoutController.signal.reason === 'timeout');
      if (isTimeout) {
        useConnectionStore.getState().reportTimeout();
      } else if (err.name !== 'AbortError') {
        useConnectionStore.getState().reportFailure();
      }

      // Gracefully handle AbortErrors (token refresh, HMR, navigation away)
      if (err.name === 'AbortError') {
        if (externalSignal?.aborted || !isTimeout) {
          throw err;
        }
      }

      const errorMessage = err.message?.toLowerCase() || '';
      const isOffline = errorMessage === 'network_offline';
      const isNetworkError =
        isOffline ||
        errorMessage.includes('fetch') ||
        errorMessage.includes('network') ||
        errorMessage.includes('failed to fetch') ||
        errorMessage.includes('econnrefused') ||
        errorMessage.includes('etimedout') ||
        error instanceof TypeError;

      // Offline → fail fast; retrying an unreachable network is pure waste.
      if (isOffline) {
        reportNetworkFailure();
        lastError = err;
        break;
      }

      if (isNetworkError) {
        reportNetworkFailure();
      }

      // Retry ONLY idempotent reads/read-only RPCs while the circuit is closed
      // so a dropped connection never duplicates mutating financial POST requests.
      if (
        i < MAX_RETRIES &&
        isNetworkError &&
        isSafeTransientRetry &&
        !skipRetry &&
        !isCircuitOpen()
      ) {
        logger.warn(
          'Supabase',
          `Request failed (network instability), retrying ${i + 1}/${MAX_RETRIES}...`,
          {
            attempt: i + 1,
            url: urlStr,
            method,
          }
        );

        const backoff = Math.pow(2, i) * 700 + Math.random() * 300;
        await new Promise(resolve => setTimeout(resolve, backoff));
        continue;
      }

      lastError = err;
      break;
    }
  }

  throw lastError;
};

// Create a mock client for development without Supabase
const createMockClient = () => {
  return {
    from: () => ({
      select: () => Promise.resolve({ data: [], error: null }),
      insert: () => Promise.resolve({ data: null, error: null }),
      update: () => Promise.resolve({ data: null, error: null }),
      delete: () => Promise.resolve({ data: null, error: null }),
    }),
    auth: {
      getSession: () => Promise.resolve({ data: { session: null }, error: null }),
      getUser: () => Promise.resolve({ data: { user: null }, error: null }),
      signInWithPassword: () => Promise.resolve({ data: null, error: null }),
      signOut: () => Promise.resolve({ error: null }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => undefined } } }),
    },
    channel: () => ({
      on: () => ({
        subscribe: (cb?: (status: string) => void) => {
          cb?.('SUBSCRIBED');
          return { unsubscribe: () => undefined };
        },
      }),
    }),
  };
};

// Export typed supabase client.
//  - Configured: real client.
//  - Unit tests (MODE='test'): mock client (declared, not silent).
//  - Missing/invalid config OUTSIDE tests: a placeholder client that is NEVER
//    used at runtime — index.tsx renders a setup-error screen instead, so the
//    app cannot silently run on fake/empty data.
export const supabase: ReturnType<typeof createClient<Database>> = (() => {
  if (isSupabaseConfigured) {
    return createClient<Database>(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        storage: typeof window !== 'undefined' ? window.localStorage : undefined,
        storageKey: STORAGE_KEYS.AUTH_TOKEN,
      },
      global: {
        fetch: customFetch,
        headers: {
          'x-application-name': 'alzahra-smart-erp-v5-prod',
        },
      },
      db: {
        schema: 'public',
      },
      // Realtime channel configuration: 12s heartbeat stays well under ISP/NAT 25-30s
      // idle WebSocket timeouts and prevents the 28-second disconnect/reconnect loop.
      realtime: {
        timeout: 30000,
        heartbeatIntervalMs: 12000,
        reconnectAfterMs: (tries: number) =>
          [2000, 5000, 10000, 20000, 30000][Math.min(Math.max(tries - 1, 0), 4)] ?? 30000,
      },
    });
  }

  if (isUnitTest) {
    return createMockClient() as unknown as ReturnType<typeof createClient<Database>>;
  }

  // Unconfigured outside tests — placeholder client so the module graph stays
  // type-stable. It is never invoked because index.tsx blocks the app and
  // renders a clear setup-error screen instead.
  console.error('[Supabase] ' + (SUPABASE_CONFIG_ERROR ?? 'Configuration error'));
  return createClient<Database>('https://placeholder.supabase.co', 'placeholder-anon-key', {
    auth: { persistSession: false, autoRefreshToken: false },
  });
})();
