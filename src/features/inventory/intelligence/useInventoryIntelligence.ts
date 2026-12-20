import { useMemo } from 'react';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { useAuthStore } from '../../auth/store';
import { useBranchFilter } from '../../branches/hooks/useBranchFilter';
import { inventoryIntelligenceApi } from './inventoryIntelligenceApi';
import {
  summarizeDeadStock,
  type DeadStockItem,
  type InventoryIntelligenceSummary,
  type MarginAlertItem,
  type MarginAlertsResponse,
} from './inventoryIntelligenceUtils';

export interface MarginAlertTotals {
  totalAlerts: number;
  lossCount: number;
  breakevenCount: number;
  lowMarginCount: number;
}

export interface InventoryIntelligenceState {
  summary: InventoryIntelligenceSummary | null;
  reorderAlertTotalCount: number;
  deadStock: DeadStockItem[];
  deadStockSummary: { itemCount: number; totalUnits: number; totalCapitalValue: number };
  marginAlerts: MarginAlertItem[];
  marginTotals: MarginAlertTotals;
  lossCount: number;
  isLoadingSummary: boolean;
  isLoadingDeadStock: boolean;
  isLoadingMarginAlerts: boolean;
  isErrorSummary: boolean;
  isErrorDeadStock: boolean;
  isErrorMarginAlerts: boolean;
  isFetching: boolean;
  refetchAll: () => Promise<void>;
}

const EMPTY_DEAD_STOCK: DeadStockItem[] = [];
const EMPTY_MARGIN_ALERTS: MarginAlertItem[] = [];
const QUERY_DEFAULTS = { staleTime: 120_000, refetchOnWindowFocus: false } as const;

const extractMarginTotals = (data: MarginAlertsResponse | undefined): MarginAlertTotals => ({
  totalAlerts: data?.total_alerts ?? 0,
  lossCount: data?.loss_count ?? 0,
  breakevenCount: data?.breakeven_count ?? 0,
  lowMarginCount: data?.low_margin_count ?? 0,
});

const resolveReorderTotal = (summary: InventoryIntelligenceSummary | null): number => {
  if (summary === null) return 0;
  return summary.totals.reorder_alert_total_count;
};

const buildIntelState = (
  summaryQuery: UseQueryResult<InventoryIntelligenceSummary>,
  deadStockQuery: UseQueryResult<DeadStockItem[]>,
  marginAlertsQuery: UseQueryResult<MarginAlertsResponse>,
  deadStockSummary: { itemCount: number; totalUnits: number; totalCapitalValue: number }
): InventoryIntelligenceState => {
  const summary = summaryQuery.data ?? null;
  const marginTotals = extractMarginTotals(marginAlertsQuery.data);
  const isFetching = summaryQuery.isFetching || deadStockQuery.isFetching || marginAlertsQuery.isFetching;
  return {
    summary,
    reorderAlertTotalCount: resolveReorderTotal(summary),
    deadStock: deadStockQuery.data ?? EMPTY_DEAD_STOCK,
    deadStockSummary,
    marginAlerts: marginAlertsQuery.data?.items ?? EMPTY_MARGIN_ALERTS,
    marginTotals,
    lossCount: marginTotals.lossCount,
    isLoadingSummary: summaryQuery.isLoading,
    isLoadingDeadStock: deadStockQuery.isLoading,
    isLoadingMarginAlerts: marginAlertsQuery.isLoading,
    isErrorSummary: summaryQuery.isError,
    isErrorDeadStock: deadStockQuery.isError,
    isErrorMarginAlerts: marginAlertsQuery.isError,
    isFetching,
    refetchAll: async (): Promise<void> => {
      await Promise.all([summaryQuery.refetch(), deadStockQuery.refetch(), marginAlertsQuery.refetch()]);
    },
  };
};

export function useInventoryIntelligence(opts: {
  lookbackDays: number;
  deadStockDays: number;
  minMarginPct: number;
}): InventoryIntelligenceState {
  const companyId = useAuthStore(s => s.user?.company_id ?? '');
  const { branchId } = useBranchFilter();
  const branchKey = branchId ?? 'all';
  const enabled = companyId !== '';

  const summaryQuery = useQuery({
    queryKey: ['inventory_intelligence_summary', companyId, branchKey, opts.lookbackDays],
    queryFn: () => inventoryIntelligenceApi.fetchIntelligenceSummary(companyId, opts.lookbackDays, branchId),
    enabled,
    ...QUERY_DEFAULTS,
  });

  const deadStockQuery = useQuery({
    queryKey: ['inventory_intelligence_dead_stock', companyId, opts.deadStockDays],
    queryFn: () => inventoryIntelligenceApi.fetchDeadStock(companyId, opts.deadStockDays, 60, 0),
    enabled,
    ...QUERY_DEFAULTS,
  });

  const marginAlertsQuery = useQuery({
    queryKey: ['inventory_intelligence_margin_alerts', companyId, branchKey, opts.minMarginPct],
    queryFn: () => inventoryIntelligenceApi.fetchMarginAlerts(companyId, opts.minMarginPct, 80, branchId),
    enabled,
    ...QUERY_DEFAULTS,
  });

  const deadStock = deadStockQuery.data ?? EMPTY_DEAD_STOCK;
  const deadStockSummary = useMemo(() => summarizeDeadStock(deadStock), [deadStock]);
  return buildIntelState(summaryQuery, deadStockQuery, marginAlertsQuery, deadStockSummary);
}
