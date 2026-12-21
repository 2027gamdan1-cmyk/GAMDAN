import React, { lazy, Suspense, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Scale, ArrowLeftRight, ShieldCheck, Wallet, ShieldAlert, AlertOctagon } from 'lucide-react';
import { useAuthStore } from '../../auth/store';
import PageLoader from '../../../ui/base/PageLoader';
import ErrorDisplay from '../../../ui/base/ErrorDisplay';
import { CashCountBoard } from '../components/CashCountBoard';
import { CardTerminalCard } from '../components/CardTerminalCard';
import { FloatSettlementCard } from '../components/FloatSettlementCard';
import { EmployeeSalesBreakdownCard } from '../components/EmployeeSalesBreakdownCard';
import {
  PageHeader,
  ScopeBanner,
  SummaryStats,
  SalesCurrencyCard,
  CommitFooter,
  PageModals,
} from '../components/page';
import type { ReconciliationPageController } from './useReconciliationPageController';

const ExchangeReconciliationPanel = lazy(
  () => import('../exchange/ExchangeReconciliationPanel')
);
const WatchdogPanel = lazy(() => import('../shield/WatchdogPanel'));
const CashierShiftsPanel = lazy(() => import('../shield/CashierShiftsPanel'));
const ApprovalsPanel = lazy(() => import('../shield/ApprovalsPanel'));
const SyncDeadLetterPanel = lazy(() => import('../shield/SyncDeadLetterPanel'));

/** لوحة الجرد + مطابقة الشبكة والتوريد */
const DailyEntryPanels: React.FC<{ page: ReconciliationPageController }> = ({ page }) => {
  const { view, form } = page;
  return (
    <>
      <CashCountBoard
        countsByCurrency={form.values.cashCountsByCurrency}
        onCountsChange={form.setCashCountsByCurrency}
        manualTotal={form.values.manualCashTotal}
        onManualTotalChange={form.setManualCashTotal}
        countMode={form.values.countMode}
        onCountModeChange={form.setCountMode}
        activeCurrency={form.values.activeCurrency}
        onActiveCurrencyChange={form.setActiveCurrency}
        currencies={page.availableCurrencies}
        rates={form.values.rates}
        onRateChange={form.setRate}
        baseCurrency={view.currency}
        rows={view.cashRows}
        baseTotal={view.actualCashCounted}
        missingRateCurrencies={view.missingRateCurrencies}
        disabled={view.isLocked}
      />
      <div className="grid grid-cols-1 items-start gap-3 xl:grid-cols-2">
        <CardTerminalCard
          expectedCard={view.expectedCard}
          actualCard={form.values.actualCard}
          isEntered={form.values.cardEntered}
          onActualCardChange={form.setActualCard}
          onUseExpected={() => {
            form.setActualCard(view.expectedCard);
          }}
          terminalRef={form.values.cardTerminalRef}
          onTerminalRefChange={form.setCardTerminalRef}
          currency={view.currency}
          disabled={view.isLocked}
        />

        <FloatSettlementCard
          actualCash={view.actualCashCounted}
          floatRetained={form.values.floatRetained}
          onFloatRetainedChange={form.setFloatRetained}
          cashToOwner={view.cashToOwner}
          netIsNegative={view.netIsNegative}
          currency={view.currency}
          disabled={view.isLocked}
        />
      </div>
    </>
  );
};

/** جسم اليومية بعد اكتمال التحميل */
const DailySections: React.FC<{ page: ReconciliationPageController }> = ({ page }) => {
  if (!page.summary) return null;

  return (
    <div className="space-y-3">
      <ScopeBanner summary={page.summary} />
      <SummaryStats view={page.view} />
      <SalesCurrencyCard summary={page.summary} />
      <DailyEntryPanels page={page} />
      <EmployeeSalesBreakdownCard
        breakdown={page.summary.employee_breakdown}
        totalSales={page.summary.total_sales}
        currency={page.view.currency}
        defaultExpanded={false}
      />
      <CommitFooter page={page} />
    </div>
  );
};

type ReconciliationTab = 'daily' | 'exchange' | 'shifts' | 'watchdog' | 'approvals' | 'dead_letter';

const VALID_TABS = new Set<ReconciliationTab>([
  'daily',
  'exchange',
  'shifts',
  'watchdog',
  'approvals',
  'dead_letter',
]);

const ADMIN_TABS = new Set<ReconciliationTab>(['watchdog', 'approvals', 'dead_letter']);
const PRIVILEGED_ROLES = new Set<string>(['owner', 'admin', 'manager', 'accountant']);

/**
 * ReconciliationPageView
 * صفحة المطابقة اليومية وإقفال الصندوق — مقسّمة ومعيارية عالية الكثافة
 */
export const ReconciliationPageView: React.FC<{
  page: ReconciliationPageController;
}> = ({ page }) => {
  const [urlSearchParams, setUrlSearchParams] = useSearchParams();
  const userRole = useAuthStore(s => s.user?.role);
  const canViewAdminTabs = !userRole || PRIVILEGED_ROLES.has(userRole);

  const rawTab = urlSearchParams.get('tab');
  const parsedTab: ReconciliationTab =
    rawTab && VALID_TABS.has(rawTab as ReconciliationTab) ? (rawTab as ReconciliationTab) : 'daily';
  const activeTab: ReconciliationTab =
    ADMIN_TABS.has(parsedTab) && !canViewAdminTabs ? 'daily' : parsedTab;

  const setActiveTab = useCallback(
    (tab: ReconciliationTab) => {
      setUrlSearchParams(
        prev => {
          const next = new URLSearchParams(prev);
          if (tab === 'daily') {
            next.delete('tab');
          } else {
            next.set('tab', tab);
          }
          return next;
        },
        { replace: true }
      );
    },
    [setUrlSearchParams]
  );

  return (
    <div className="mx-auto w-full max-w-[1700px] space-y-3 p-3 sm:p-4">
      <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-1 shadow-sm">
        <button
          type="button"
          onClick={() => setActiveTab('daily')}
          className={`flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-black transition-all ${
            activeTab === 'daily'
              ? 'bg-emerald-600 text-white shadow-sm'
              : 'text-[var(--app-text-secondary)] hover:bg-[var(--app-surface-hover)] hover:text-[var(--app-text)]'
          }`}
        >
          <Scale size={14} /> جرد الصندوق اليومي
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('exchange')}
          className={`flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-black transition-all ${
            activeTab === 'exchange'
              ? 'bg-blue-600 text-white shadow-sm'
              : 'text-[var(--app-text-secondary)] hover:bg-[var(--app-surface-hover)] hover:text-[var(--app-text)]'
          }`}
        >
          <ArrowLeftRight size={14} /> مطابقة كشوف الصرافات والبنوك
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('shifts')}
          className={`flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-black transition-all ${
            activeTab === 'shifts'
              ? 'bg-indigo-600 text-white shadow-sm'
              : 'text-[var(--app-text-secondary)] hover:bg-[var(--app-surface-hover)] hover:text-[var(--app-text)]'
          }`}
        >
          <Wallet size={14} /> ورديات الكاشير (Z-Report)
        </button>
        {canViewAdminTabs && (
          <>
            <button
              type="button"
              onClick={() => setActiveTab('watchdog')}
              className={`flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-black transition-all ${
                activeTab === 'watchdog'
                  ? 'bg-teal-600 text-white shadow-sm'
                  : 'text-[var(--app-text-secondary)] hover:bg-[var(--app-surface-hover)] hover:text-[var(--app-text)]'
              }`}
            >
              <ShieldCheck size={14} /> الحارس المحاسبي الآلي
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('approvals')}
              className={`flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-black transition-all ${
                activeTab === 'approvals'
                  ? 'bg-amber-500 text-white shadow-sm'
                  : 'text-[var(--app-text-secondary)] hover:bg-[var(--app-surface-hover)] hover:text-[var(--app-text)]'
              }`}
            >
              <ShieldAlert size={14} /> الاعتمادات (Maker-Checker)
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('dead_letter')}
              className={`flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-black transition-all ${
                activeTab === 'dead_letter'
                  ? 'bg-rose-600 text-white shadow-sm'
                  : 'text-[var(--app-text-secondary)] hover:bg-[var(--app-surface-hover)] hover:text-[var(--app-text)]'
              }`}
            >
              <AlertOctagon size={14} /> أخطاء المزامنة
            </button>
          </>
        )}
      </div>

      {activeTab === 'exchange' ? (
        <Suspense fallback={<PageLoader variant="form" />}>
          <ExchangeReconciliationPanel />
        </Suspense>
      ) : activeTab === 'shifts' ? (
        <Suspense fallback={<PageLoader variant="form" />}>
          <CashierShiftsPanel />
        </Suspense>
      ) : activeTab === 'watchdog' ? (
        <Suspense fallback={<PageLoader variant="form" />}>
          <WatchdogPanel />
        </Suspense>
      ) : activeTab === 'approvals' ? (
        <Suspense fallback={<PageLoader variant="form" />}>
          <ApprovalsPanel />
        </Suspense>
      ) : activeTab === 'dead_letter' ? (
        <Suspense fallback={<PageLoader variant="form" />}>
          <SyncDeadLetterPanel />
        </Suspense>
      ) : (
        <>
          <PageHeader page={page} />

          {page.isLoading ? (
            <PageLoader variant="form" />
          ) : page.isError ? (
            <ErrorDisplay
              variant="full"
              error="تعذر استرجاع بيانات الصندوق لليوم المحدد، أعد المحاولة أو تحقق من الاتصال"
              onRetry={page.handleRetry}
            />
          ) : (
            <DailySections page={page} />
          )}

          <PageModals page={page} />
        </>
      )}
    </div>
  );
};

export default ReconciliationPageView;
