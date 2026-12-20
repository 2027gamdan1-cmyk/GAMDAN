import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuthStore } from '../../auth/store';
import { useBranchFilter } from '../../branches/hooks/useBranchFilter';
import { inventoryIntelligenceApi } from './inventoryIntelligenceApi';
import { summarizeDeadStock } from './inventoryIntelligenceUtils';

export function useInventoryIntelligence(opts: {
  lookbackDays: number;
  deadStockDays: number;
  minMarginPct: number;
}) {
  const user = useAuthStore(s => s.user);
  const companyId = user?.company_id ?? '';
  const { branchId } = useBranchFilter();

  const summaryQuery = useQuery({
    queryKey: ['inventory_intelligence_summary', companyId, branchId ?? 'all', opts.lookbackDays],
    queryFn: () =>
      inventoryIntelligenceApi.fetchIntelligenceSummary(companyId, opts.lookbackDays, branchId),
    enabled: Boolean(companyId),
    staleTime: 120_000,
    refetchOnWindowFocus: false,
  });

  const deadStockQuery = useQuery({
    queryKey: ['inventory_intelligence_dead_stock', companyId, opts.deadStockDays],
    queryFn: () => inventoryIntelligenceApi.fetchDeadStock(companyId, opts.deadStockDays, 60, 0),
    enabled: Boolean(companyId),
    staleTime: 120_000,
    refetchOnWindowFocus: false,
  });

  const marginAlertsQuery = useQuery({
    queryKey: ['inventory_intelligence_margin_alerts', companyId, opts.minMarginPct],
    queryFn: () => inventoryIntelligenceApi.fetchMarginAlerts(companyId, opts.minMarginPct, 80),
    enabled: Boolean(companyId),
    staleTime: 120_000,
    refetchOnWindowFocus: false,
  });

  const deadStockSummary = useMemo(
    () => summarizeDeadStock(deadStockQuery.data ?? []),
    [deadStockQuery.data]
  );

  const lossCount = useMemo(
    () => (marginAlertsQuery.data ?? []).filter(item => item.severity === 'loss').length,
    [marginAlertsQuery.data]
  );

  const refetchAll = async (): Promise<void> => {
    await Promise.all([
      summaryQuery.refetch(),
      deadStockQuery.refetch(),
      marginAlertsQuery.refetch(),
    ]);
  };

  return {
    summary: summaryQuery.data ?? null,
    deadStock: deadStockQuery.data ?? [],
    deadStockSummary,
    marginAlerts: marginAlertsQuery.data ?? [],
    lossCount,
    isLoadingSummary: summaryQuery.isLoading,
    isLoadingDeadStock: deadStockQuery.isLoading,
    isLoadingMarginAlerts: marginAlertsQuery.isLoading,
    isFetching:
      summaryQuery.isFetching || deadStockQuery.isFetching || marginAlertsQuery.isFetching,
    refetchAll,
  };
}
