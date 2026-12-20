import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useDebounce } from '../../../lib/hooks/useDebounce';
import { crossBranchStockApi } from '../api/crossBranchStockApi';
import type { MatchingInventoryProduct } from '../types';
import type { BranchStockAggregate } from '../utils/crossBranchStockUtils';

const EMPTY_STOCK_MAP: Record<string, BranchStockAggregate[]> = {};
const EMPTY_OEM_RESULTS: MatchingInventoryProduct[] = [];

export function useCrossBranchStock(
  companyId: string | undefined,
  productIds: string[]
): { crossBranchMap: Record<string, BranchStockAggregate[]>; isLoading: boolean; isError: boolean } {
  const sortedIdsKey = useMemo(
    () => Array.from(new Set(productIds.filter(Boolean))).sort().slice(0, 80).join(','),
    [productIds]
  );

  const stableIds = useMemo(
    () => (sortedIdsKey !== '' ? sortedIdsKey.split(',') : []),
    [sortedIdsKey]
  );

  const query = useQuery({
    queryKey: ['vin_cross_branch_stock', companyId ?? '', sortedIdsKey],
    queryFn: () => crossBranchStockApi.fetchCrossBranchStock(companyId ?? '', stableIds),
    enabled: Boolean(companyId) && stableIds.length > 0,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });

  return {
    crossBranchMap: query.data ?? EMPTY_STOCK_MAP,
    isLoading: query.isLoading,
    isError: query.isError,
  };
}

export function useOemCrossReferenceSearch(
  companyId: string | undefined,
  rawQuery: string
): { results: MatchingInventoryProduct[]; isSearching: boolean; isError: boolean; activeQuery: string } {
  const debouncedQuery = useDebounce(rawQuery.trim(), 300);

  const query = useQuery({
    queryKey: ['vin_oem_cross_ref', companyId ?? '', debouncedQuery],
    queryFn: () => crossBranchStockApi.searchProductsByOem(companyId ?? '', debouncedQuery, 25),
    enabled: Boolean(companyId) && debouncedQuery.length >= 2,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });

  return {
    results: query.data ?? EMPTY_OEM_RESULTS,
    isSearching: query.isFetching,
    isError: query.isError,
    activeQuery: debouncedQuery,
  };
}
