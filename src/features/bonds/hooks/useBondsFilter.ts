/* eslint-disable complexity, max-lines-per-function, @typescript-eslint/explicit-function-return-type, @typescript-eslint/strict-boolean-expressions, @typescript-eslint/prefer-nullish-coalescing */
import { useMemo, useState, useEffect } from 'react';
import type { Bond } from '../types';
import type { DatePreset } from '@/core/types/invoiceSearch';
import { getDateRangeForPreset } from '@/core/utils/dateUtils';

export type BondSortBy = 'date' | 'amount' | 'number';
export type BondSortOrder = 'asc' | 'desc';
export type BondPaymentMethodFilter = 'all' | 'cash' | 'bank';

export interface UseBondsFilterReturn {
  searchTerm: string;
  setSearchTerm: (term: string) => void;
  datePreset: DatePreset;
  setDatePreset: (preset: DatePreset) => void;
  dateFrom: string | undefined;
  setDateFrom: (date?: string) => void;
  dateTo: string | undefined;
  setDateTo: (date?: string) => void;
  currencyFilter: string;
  setCurrencyFilter: (currency: string) => void;
  paymentMethodFilter: BondPaymentMethodFilter;
  setPaymentMethodFilter: (method: BondPaymentMethodFilter) => void;
  sortBy: BondSortBy;
  setSortBy: (sortBy: BondSortBy) => void;
  sortOrder: BondSortOrder;
  setSortOrder: (order: BondSortOrder) => void;
  displayedBonds: Bond[];
  hasActiveFilters: boolean;
  handleResetFilters: () => void;
}

export function useBondsFilter(bonds: Bond[] | undefined): UseBondsFilterReturn {
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [datePreset, setDatePreset] = useState<DatePreset>('this_year');
  const [dateFrom, setDateFrom] = useState<string | undefined>(
    () => getDateRangeForPreset('this_year').from
  );
  const [dateTo, setDateTo] = useState<string | undefined>(
    () => getDateRangeForPreset('this_year').to
  );
  const [currencyFilter, setCurrencyFilter] = useState('all');
  const [paymentMethodFilter, setPaymentMethodFilter] = useState<BondPaymentMethodFilter>('all');
  const [sortBy, setSortBy] = useState<BondSortBy>('date');
  const [sortOrder, setSortOrder] = useState<BondSortOrder>('desc');

  useEffect(() => {
    if (!searchTerm) {
      setDebouncedSearch('');
      return;
    }
    const timer = setTimeout(() => {
      setDebouncedSearch(searchTerm);
    }, 200);
    return () => {
      clearTimeout(timer);
    };
  }, [searchTerm]);

  const displayedBonds = useMemo(() => {
    if (!bonds) return [];
    let result = [...bonds];

    // Search term
    if (debouncedSearch && debouncedSearch.trim() !== '') {
      const term = debouncedSearch.trim().toLowerCase();
      result = result.filter(
        b =>
          (b.payment_number || '').toLowerCase().includes(term) ||
          (b.description || '').toLowerCase().includes(term) ||
          (b.party_name || '').toLowerCase().includes(term) ||
          (b.account_name || '').toLowerCase().includes(term) ||
          (b.counterparty_account_name || '').toLowerCase().includes(term)
      );
    }

    // Payment method filter
    if (paymentMethodFilter !== 'all') {
      result = result.filter(b => b.payment_method === paymentMethodFilter);
    }

    // Currency filter
    if (currencyFilter !== 'all') {
      result = result.filter(
        b => (b.currency_code || '').toUpperCase() === currencyFilter.toUpperCase()
      );
    }

    // Date range filter
    if (dateFrom) {
      result = result.filter(b => b.date >= dateFrom);
    }
    if (dateTo) {
      result = result.filter(b => b.date <= dateTo);
    }

    // Multi-field Sort
    result.sort((a, b) => {
      let cmp = 0;
      if (sortBy === 'amount') {
        cmp = (a.amount || 0) - (b.amount || 0);
      } else if (sortBy === 'number') {
        cmp = (a.payment_number || '').localeCompare(b.payment_number || '', undefined, {
          numeric: true,
        });
      } else {
        const dateA = new Date(a.date).getTime() || 0;
        const dateB = new Date(b.date).getTime() || 0;
        cmp = dateA - dateB;
        if (cmp === 0) {
          const createdA = new Date(a.created_at ?? 0).getTime() || 0;
          const createdB = new Date(b.created_at ?? 0).getTime() || 0;
          if (createdA !== createdB) {
            cmp = createdA - createdB;
          } else {
            cmp = (a.payment_number || '').localeCompare(b.payment_number || '', undefined, {
              numeric: true,
            });
          }
        }
      }
      return sortOrder === 'desc' ? -cmp : cmp;
    });

    return result;
  }, [bonds, debouncedSearch, paymentMethodFilter, currencyFilter, dateFrom, dateTo, sortBy, sortOrder]);

  const hasActiveFilters =
    (searchTerm && searchTerm.trim() !== '') ||
    paymentMethodFilter !== 'all' ||
    currencyFilter !== 'all' ||
    datePreset !== 'this_year' ||
    sortBy !== 'date' ||
    sortOrder !== 'desc';

  const handleResetFilters = () => {
    const currentRange = getDateRangeForPreset('this_year');
    setSearchTerm('');
    setPaymentMethodFilter('all');
    setCurrencyFilter('all');
    setDatePreset('this_year');
    setDateFrom(currentRange.from);
    setDateTo(currentRange.to);
    setSortBy('date');
    setSortOrder('desc');
  };

  return {
    searchTerm,
    setSearchTerm,
    datePreset,
    setDatePreset,
    dateFrom,
    setDateFrom,
    dateTo,
    setDateTo,
    currencyFilter,
    setCurrencyFilter,
    paymentMethodFilter,
    setPaymentMethodFilter,
    sortBy,
    setSortBy,
    sortOrder,
    setSortOrder,
    displayedBonds,
    hasActiveFilters,
    handleResetFilters,
  };
}
