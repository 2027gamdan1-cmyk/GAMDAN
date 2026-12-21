import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  BarChart3,
  FileText,
  History,
  Plus,
  RefreshCw,
  ShoppingCart,
  Scale,
} from 'lucide-react';
import PurchaseStats from '../components/PurchaseStats';
import { usePurchases } from '../hooks';

const PurchaseDetailsModal = lazy(() => import('../components/PurchaseDetailsModal'));
const CreatePaymentModal = lazy(() => import('../components/CreatePaymentModal'));
const EditInvoiceModal = lazy(() => import('../../sales/components/edit/EditInvoiceModal'));
const AuditModal = lazy(() =>
  import('../../accounting/components/AuditModal').then(m => ({ default: m.AuditModal }))
);
import MicroHeader from '../../../ui/base/MicroHeader';
import { useTranslation } from '../../../lib/hooks/useTranslation';
import { usePurchaseStore } from '../store';
import { useAuthStore } from '../../auth/store';
import { useWorkspaceTabStore } from '../../../core/store/workspaceTabStore';
import { ROUTES } from '../../../core/routes/paths';
import type { DatePreset } from '@/core/types/invoiceSearch';
import { getDateRangeForPreset } from '@/core/utils/dateUtils';
import {
  usePurchasePrefill,
  type PurchaseTab,
} from '../components/page/usePurchasePrefill';
import { PurchaseHeaderActions } from '../components/page/PurchaseHeaderActions';
import { PurchasePageContent } from '../components/page/PurchasePageContent';

import type { PurchaseStatsFilters } from '../service';
import type { PurchaseTableRow } from '../components/purchasesTableTypes';

type SortablePurchaseRow = PurchaseTableRow & {
  currencyCode?: string | null;
  total?: number | string | null;
  invoiceNumber?: string | null;
  date?: string | null;
  created_at?: string | null;
};

const toPurchaseCurrencyFilter = (
  value: string
): PurchaseStatsFilters['currency'] => {
  const upper = value.toUpperCase();
  if (upper === 'SAR' || upper === 'YER' || upper === 'ALL') return upper;
  return undefined;
};

const toPurchasePaymentFilter = (
  value: string
): PurchaseStatsFilters['paymentType'] => {
  if (value === 'cash' || value === 'credit' || value === 'bank' || value === 'network' || value === 'ALL') {
    return value;
  }
  return undefined;
};

const isPurchaseTab = (value: string): value is PurchaseTab =>
  [
    'create',
    'list',
    'returns',
    'quotations',
    'bi_suppliers',
    'bi_prices',
  ].includes(value);

const PurchasesPage: React.FC = () => {
  const [urlSearchParams, setUrlSearchParams] = useSearchParams();
  const [activeTab, setActiveTabState] = useState<PurchaseTab>(() => {
    const initialTab = urlSearchParams.get('tab');
    return initialTab && isPurchaseTab(initialTab) ? initialTab : 'list';
  });
  const activeTabRef = useRef(activeTab);
  activeTabRef.current = activeTab;

  const setActiveTab: React.Dispatch<React.SetStateAction<PurchaseTab>> = useCallback(
    action => {
      const nextTab = typeof action === 'function' ? action(activeTabRef.current) : action;
      setActiveTabState(nextTab);
      setUrlSearchParams(
        prev => {
          const next = new URLSearchParams(prev);
          if (nextTab === 'list') {
            next.delete('tab');
          } else {
            next.set('tab', nextTab);
          }
          return next;
        },
        { replace: true }
      );
    },
    [setUrlSearchParams]
  );

  const purchaseItemsCount = usePurchaseStore(s => s.items.length);
  useEffect(() => {
    useWorkspaceTabStore.getState().setIsDirty(ROUTES.DASHBOARD.PURCHASES, purchaseItemsCount > 0);
  }, [purchaseItemsCount]);

  useEffect(() => {
    const tabParam = urlSearchParams.get('tab');
    if (tabParam && isPurchaseTab(tabParam)) {
      setActiveTabState(tabParam);
    }
  }, [urlSearchParams]);
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [isAuditOpen, setIsAuditOpen] = useState(false);
  const [viewInvoiceId, setViewInvoiceId] = useState<string | null>(null);
  const [editingInvoiceId, setEditingInvoiceId] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [datePreset, setDatePreset] = useState<DatePreset>('this_year');
  const [dateFrom, setDateFrom] = useState<string | undefined>(
    () => getDateRangeForPreset('this_year').from
  );
  const [dateTo, setDateTo] = useState<string | undefined>(
    () => getDateRangeForPreset('this_year').to
  );
  const [statusFilter, setStatusFilter] = useState('all');
  const [paymentMethodFilter, setPaymentMethodFilter] = useState('all');
  const [currencyFilter, setCurrencyFilter] = useState('all');
  const [sortBy, setSortBy] = useState<'date' | 'total' | 'number'>('date');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [limit, setLimit] = useState(50);
  const [page, setPage] = useState(0);
  const { t } = useTranslation();
  const { user } = useAuthStore();

  // Reset to page 0 synchronously when filters or tab change (prevents stale-page double-fetch)
  const listResetKey = `${debouncedSearch}|${dateFrom}|${dateTo}|${statusFilter}|${paymentMethodFilter}|${activeTab}|${String(limit)}`;
  const [prevListResetKey, setPrevListResetKey] = useState(listResetKey);
  if (listResetKey !== prevListResetKey) {
    setPrevListResetKey(listResetKey);
    setPage(0);
  }

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchTerm);
    }, 300);
    return () => {
      clearTimeout(timer);
    };
  }, [searchTerm]);

  const searchParams = useMemo(
    () => ({
      searchTerm: debouncedSearch,
      dateFrom,
      dateTo,
      status: statusFilter !== 'all' ? statusFilter : undefined,
      paymentMethod: paymentMethodFilter !== 'all' ? paymentMethodFilter : undefined,
      type: activeTab === 'returns' ? 'purchase_return' : 'purchase',
      page,
      limit,
      enabled: activeTab === 'list' || activeTab === 'returns',
    }),
    [debouncedSearch, dateFrom, dateTo, statusFilter, paymentMethodFilter, activeTab, page, limit]
  );

  const { data: allPurchases = [], isLoading, isError, refetch } = usePurchases(searchParams);
  usePurchasePrefill(setActiveTab);

  const handleResetFilters = useCallback(() => {
    const currentRange = getDateRangeForPreset('this_year');
    setSearchTerm('');
    setDebouncedSearch('');
    setDatePreset('this_year');
    setDateFrom(currentRange.from);
    setDateTo(currentRange.to);
    setStatusFilter('all');
    setPaymentMethodFilter('all');
    setCurrencyFilter('all');
    setSortBy('date');
    setSortOrder('desc');
  }, []);

  const filteredData = useMemo(() => {
    let result: SortablePurchaseRow[] = [...(allPurchases ?? [])];

    if (currencyFilter !== 'all') {
      result = result.filter(
        p =>
          (p.currency_code || p.currencyCode || '').toUpperCase() === currencyFilter.toUpperCase()
      );
    }

    result.sort((a, b) => {
      let cmp = 0;
      if (sortBy === 'total') {
        const totA = Number(a.total_amount ?? a.total ?? 0);
        const totB = Number(b.total_amount ?? b.total ?? 0);
        cmp = totA - totB;
      } else if (sortBy === 'number') {
        const numA = String(a.invoice_number ?? a.invoiceNumber ?? '');
        const numB = String(b.invoice_number ?? b.invoiceNumber ?? '');
        cmp = numA.localeCompare(numB, undefined, { numeric: true });
      } else {
        const dateA = new Date(a.issue_date ?? a.date ?? 0).getTime() || 0;
        const dateB = new Date(b.issue_date ?? b.date ?? 0).getTime() || 0;
        cmp = dateA - dateB;
        if (cmp === 0) {
          const createdA = new Date(a.created_at ?? 0).getTime() || 0;
          const createdB = new Date(b.created_at ?? 0).getTime() || 0;
          if (createdA !== createdB) {
            cmp = createdA - createdB;
          } else {
            const numA = String(a.invoice_number ?? a.invoiceNumber ?? '');
            const numB = String(b.invoice_number ?? b.invoiceNumber ?? '');
            cmp = numA.localeCompare(numB, undefined, { numeric: true });
          }
        }
      }
      return sortOrder === 'desc' ? -cmp : cmp;
    });

    return result;
  }, [allPurchases, currencyFilter, sortBy, sortOrder]);

  const TABS = [
    { id: 'list', label: t('purchases_log'), icon: History },
    { id: 'create', label: t('new_invoice'), icon: Plus },
    { id: 'returns', label: t('supplier_returns'), icon: RefreshCw },
    { id: 'quotations', label: 'عروض الأسعار', icon: FileText },
    { id: 'bi_suppliers', label: 'تحليلات الموردين BI', icon: BarChart3 },
    { id: 'bi_prices', label: 'مقارنة أسعار الموردين', icon: Scale },
  ];

  return (
    <div className="font-cairo flex h-full flex-col bg-gray-50 dark:bg-slate-950">
      <MicroHeader
        title={activeTab === 'create' ? 'فاتورة توريد جديدة' : t('purchasing_and_supply')}
        icon={ShoppingCart}
        iconColor="text-blue-600"
        actions={
          activeTab === 'create' ? (
            <button
              type="button"
              onClick={() => {
                setActiveTab('list');
              }}
              className="flex items-center gap-1.5 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-2.5 py-1 text-xs font-bold text-[var(--app-text)] shadow-xs transition-all hover:bg-[var(--app-surface-hover)] active:scale-95"
            >
              <History size={13} className="text-blue-500" />
              <span>سجل الفواتير</span>
            </button>
          ) : (
            <PurchaseHeaderActions
              user={user}
              setIsPaymentModalOpen={setIsPaymentModalOpen}
              setIsAuditOpen={setIsAuditOpen}
            />
          )
        }
        {...(activeTab !== 'create'
          ? {
              tabs: TABS,
              ...(activeTab !== 'list' &&
              activeTab !== 'returns' &&
              activeTab !== 'quotations'
                ? {
                    searchPlaceholder: t('search_by_invoice_or_supplier'),
                    searchValue: searchTerm,
                    onSearchChange: setSearchTerm,
                  }
                : {}),
            }
          : {})}
        activeTab={activeTab}
        onTabChange={(id: string): void => {
          if (isPurchaseTab(id)) setActiveTab(id);
        }}
      />
      <div className="custom-scrollbar min-h-0 flex-1 overflow-y-auto px-2 pb-16 pt-2">
        <div className="mx-auto max-w-none space-y-3">
          {activeTab !== 'create' && (
            <PurchaseStats
              filters={{
                startDate: dateFrom ?? null,
                endDate: dateTo ?? null,
                currency: currencyFilter !== 'all' ? toPurchaseCurrencyFilter(currencyFilter) : undefined,
                paymentType:
                  paymentMethodFilter !== 'all'
                    ? toPurchasePaymentFilter(paymentMethodFilter)
                    : undefined,
              }}
              datePreset={datePreset}
              onDatePresetChange={(preset, range) => {
                setDatePreset(preset);
                setDateFrom(range.from);
                setDateTo(range.to);
              }}
              currencyFilter={currencyFilter}
              onCurrencyFilterChange={setCurrencyFilter}
            />
          )}
          <div className="animate-in fade-in slide-in-from-bottom-1 h-full">
            {isError && (activeTab === 'list' || activeTab === 'returns') && (
              <div className="mb-3 flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50/70 px-4 py-3 text-xs font-bold text-rose-700 dark:border-rose-900/40 dark:bg-rose-950/20 dark:text-rose-300">
                <span>تعذر تحميل فواتير المشتريات. يرجى التحقق من الاتصال والمحاولة مرة أخرى.</span>
                <button
                  type="button"
                  onClick={() => void refetch()}
                  className="rounded-lg border border-rose-300 bg-white px-3 py-1 text-xs font-bold text-rose-700 hover:bg-rose-100 dark:border-rose-800 dark:bg-slate-900 dark:text-rose-300"
                >
                  إعادة المحاولة
                </button>
              </div>
            )}
            <PurchasePageContent
              activeTab={activeTab}
              data={filteredData}
              isLoading={isLoading}
              searchTerm={searchTerm}
              onSearchChange={setSearchTerm}
              datePreset={datePreset}
              onDatePresetChange={(preset, range) => {
                setDatePreset(preset);
                setDateFrom(range.from);
                setDateTo(range.to);
              }}
              dateFrom={dateFrom}
              onDateFromChange={setDateFrom}
              dateTo={dateTo}
              onDateToChange={setDateTo}
              statusFilter={statusFilter}
              onStatusFilterChange={setStatusFilter}
              paymentMethodFilter={paymentMethodFilter}
              onPaymentMethodFilterChange={setPaymentMethodFilter}
              currencyFilter={currencyFilter}
              onCurrencyFilterChange={setCurrencyFilter}
              sortBy={sortBy}
              sortOrder={sortOrder}
              onSortChange={(by, order) => {
                setSortBy(by as 'date' | 'total' | 'number');
                setSortOrder(order);
              }}
              limit={limit}
              onLimitChange={setLimit}
              page={page}
              onPageChange={setPage}
              onResetFilters={handleResetFilters}
              setViewInvoiceId={setViewInvoiceId}
              onEditInvoice={setEditingInvoiceId}
              setActiveTab={setActiveTab}
            />
          </div>
        </div>
      </div>
      <Suspense fallback={null}>
        {viewInvoiceId && (
          <PurchaseDetailsModal
            invoiceId={viewInvoiceId}
            onClose={() => {
              setViewInvoiceId(null);
            }}
          />
        )}
        {editingInvoiceId && (
          <EditInvoiceModal
            invoiceId={editingInvoiceId}
            mode="purchase"
            isOpen={true}
            onClose={() => {
              setEditingInvoiceId(null);
            }}
            onSuccess={() => {
              setEditingInvoiceId(null);
              void refetch();
            }}
          />
        )}
        {isPaymentModalOpen && (
          <CreatePaymentModal
            isOpen={isPaymentModalOpen}
            onClose={() => {
              setIsPaymentModalOpen(false);
            }}
          />
        )}
        {isAuditOpen && (
          <AuditModal
            onClose={() => {
              setIsAuditOpen(false);
            }}
          />
        )}
      </Suspense>
    </div>
  );
};

export default PurchasesPage;
