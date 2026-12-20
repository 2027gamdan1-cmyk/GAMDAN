import { useMemo } from 'react';
import { useQuery, type QueryObserverResult } from '@tanstack/react-query';
import { useAuthStore } from '../../auth/store';
import { useBranchFilter } from '../../branches/hooks/useBranchFilter';
import { useBranches, useCompany } from '../../settings/hooks';
import { branchComparisonApi, type BranchDescriptor } from '../api/branchComparisonApi';
import { formatLocalDate } from '../../../core/utils/dateUtils';
import { getPeriodDates, type DashboardPeriod } from '../types';
import type { BranchComparisonResult } from '../utils/branchComparisonUtils';

export interface OwnerBranchComparisonState {
  isEligible: boolean;
  baseCurrency: string;
  data: BranchComparisonResult | null;
  isLoading: boolean;
  isFetching: boolean;
  isError: boolean;
  refetch: () => Promise<QueryObserverResult<BranchComparisonResult>>;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object';

const extractActiveBranches = (rawData: unknown): BranchDescriptor[] => {
  if (!Array.isArray(rawData)) return [];
  const result: BranchDescriptor[] = [];
  for (const item of rawData) {
    if (!isRecord(item) || item.status !== 'active') continue;
    const id = typeof item.id === 'string' ? item.id : '';
    if (id === '') continue;
    result.push({
      id,
      code: typeof item.code === 'string' ? item.code : null,
      name: typeof item.name === 'string' && item.name !== '' ? item.name : 'فرع',
      is_main: Boolean(item.is_main),
    });
  }
  return result;
};

export function useOwnerBranchComparison(period: DashboardPeriod): OwnerBranchComparisonState {
  const companyId = useAuthStore(s => s.user?.company_id ?? '');
  const { canSwitchBranches } = useBranchFilter();
  const branchesQuery = useBranches();
  const companyQuery = useCompany();

  const rawBranches = branchesQuery.data;
  const activeBranches = useMemo<BranchDescriptor[]>(
    () => extractActiveBranches(rawBranches),
    [rawBranches]
  );

  const { dateFrom, dateTo } = useMemo(() => getPeriodDates(period), [period]);
  const branchIdsKey = useMemo(
    () => activeBranches.map(b => b.id).sort().join(','),
    [activeBranches]
  );

  const isEligible = companyId !== '' && canSwitchBranches && activeBranches.length > 1;
  const effectiveDateTo = dateTo ?? formatLocalDate();

  const query = useQuery({
    queryKey: ['owner_branch_comparison', companyId, period, dateFrom ?? '', effectiveDateTo, branchIdsKey],
    queryFn: () =>
      branchComparisonApi.fetchBranchesComparison(companyId, activeBranches, {
        dateFrom,
        dateTo: effectiveDateTo,
      }),
    enabled: isEligible,
    staleTime: 3 * 60 * 1000,
    refetchOnWindowFocus: false,
  });

  const baseCurrency =
    typeof companyQuery.data?.base_currency === 'string' && companyQuery.data.base_currency !== ''
      ? companyQuery.data.base_currency
      : 'SAR';

  return {
    isEligible,
    baseCurrency,
    data: query.data ?? null,
    isLoading: query.isLoading,
    isFetching: query.isFetching,
    isError: query.isError,
    refetch: query.refetch,
  };
}
