/**
 * Canonical `staleTime` tiers for React Query hooks across the ERP.
 * Keeps cache freshness predictable and eliminates ad-hoc magic timeouts.
 */
export const QUERY_STALE_TIMES = {
  /** Rarely changing metadata: currencies, tax rates, company profile, branches. */
  STATIC: 30 * 60 * 1000,
  /** Reference lists: warehouses, categories, chart of accounts, suppliers dropdown. */
  REFERENCE: 10 * 60 * 1000,
  /** Catalog & summary views: products list, dashboards, analytics. */
  CATALOG: 2 * 60 * 1000,
  /** Operational lists: invoices, bonds, transfers, statements. */
  OPERATIONAL: 60 * 1000,
  /** Fast-changing collaborative/live data: audit items, transfer requests, alerts. */
  REALTIME: 30 * 1000,
} as const;

/**
 * Safely attaches an `AbortSignal` to a Supabase/PostgREST builder when supported,
 * while staying compatible with minimal unit-test mocks that omit `.abortSignal()`.
 */
export function withAbortSignal<TQuery>(
  query: TQuery,
  signal?: AbortSignal | null
): TQuery {
  if (!signal) return query;
  const candidate = query as { abortSignal?: (sig: AbortSignal) => TQuery };
  return typeof candidate.abortSignal === 'function'
    ? candidate.abortSignal(signal)
    : query;
}

/**
 * Builds a canonical scope identifier for React Query `meta` so `placeholderData`
 * never flashes rows/KPIs from a previously selected company or branch.
 * `extraScope` (e.g. a dashboard period) can tighten the scope further.
 */
export function buildQueryScopeMeta(
  companyId?: string | null,
  branchId?: string | null,
  extraScope?: string | null
): { scopeToken: string } {
  const base = `${companyId ?? ''}:${branchId ?? 'all'}`;
  return {
    scopeToken: extraScope != null && extraScope !== '' ? `${base}:${extraScope}` : base,
  };
}

/**
 * React Query v5 `placeholderData` guard: preserves `previousData` only while the
 * active `(companyId, branchId)` scope matches the previous query's `meta.scopeToken`.
 */
export function keepPreviousDataIfSameScope(
  companyId?: string | null,
  branchId?: string | null,
  extraScope?: string | null
): <T>(
  previousData: T | undefined,
  previousQuery?: { meta?: Record<string, unknown> | undefined }
) => T | undefined {
  const base = `${companyId ?? ''}:${branchId ?? 'all'}`;
  const expectedToken = extraScope != null && extraScope !== '' ? `${base}:${extraScope}` : base;
  return <T>(
    previousData: T | undefined,
    previousQuery?: { meta?: Record<string, unknown> | undefined }
  ): T | undefined => {
    if (previousData === undefined || previousQuery === undefined) return undefined;
    const prevToken = (previousQuery.meta as { scopeToken?: string } | undefined)?.scopeToken;
    return prevToken === expectedToken ? previousData : undefined;
  };
}
