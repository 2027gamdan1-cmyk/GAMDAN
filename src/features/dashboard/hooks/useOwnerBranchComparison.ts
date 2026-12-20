import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuthStore } from '../../auth/store';
import { useBranchFilter } from '../../branches/hooks/useBranchFilter';
import { useBranches } from '../../settings/hooks';
import {
  branchComparisonApi,
  type BranchDescriptor,
} from '../api/branchComparisonApi';
import { formatLocalDate } from '../../../core/utils/dateUtils';
import { getPeriodDates, type DashboardPeriod } from '../types';

export function useOwnerBranchComparison(period: DashboardPeriod) {
  const user = useAuthStore(s => s.user);
  const companyId = user?.company_id ?? '';
  const { canSwitchBranches } = useBranchFilter();
  const branchesQuery = useBranches();

  const activeBranches = useMemo<BranchDescriptor[]>(() => {
    const raw = (branchesQuery as { data?: unknown })?.data ?? branchesQuery;
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((b): b is Record<string, unknown> => b !== null && typeof b === 'object' && (b as { status?: string }).status === 'active')
      .map(b => ({
        id: String(b.id ?? ''),
        code: typeof b.code === 'string' ? b.code : null,
        name: String(b.name ?? 'فرع'),
        is_main: Boolean(b.is_main),
      }))
      .filter(b => b.id !== '');
  }, [branchesQuery]);

  const { dateFrom, dateTo } = useMemo(() => getPeriodDates(period), [period]);
  const branchIdsKey = useMemo(
    () => activeBranches.map(b => b.id).sort().join(','),
    [activeBranches]
  );

  const isEligible = Boolean(companyId) && canSwitchBranches && activeBranches.length > 1;

  const query = useQuery({
    queryKey: ['owner_branch_comparison', companyId, period, branchIdsKey],
    queryFn: () =>
      branchComparisonApi.fetchBranchesComparison(companyId, activeBranches, {
        dateFrom,
        dateTo: dateTo ?? formatLocalDate(),
      }),
    enabled: isEligible,
    staleTime: 3 * 60 * 1000,
    refetchOnWindowFocus: false,
  });

  return {
    isEligible,
    data: query.data ?? null,
    isLoading: query.isLoading,
    isFetching: query.isFetching,
    refetch: query.refetch,
  };
}
