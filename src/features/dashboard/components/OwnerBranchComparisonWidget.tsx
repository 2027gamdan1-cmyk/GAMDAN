import type React from 'react';
import { AlertTriangle, Award, Building2, Download, Layers, RefreshCw, TrendingUp } from 'lucide-react';
import { cn, formatCurrency, formatNumberDisplay } from '@/core/utils';
import { exportGenericTableToExcel } from '@/core/utils/genericExcelExporter';
import { useAuthStore } from '../../auth/store';
import { useBranchFilter } from '../../branches/hooks/useBranchFilter';
import { useBranchFilterStore } from '../../branches/store';
import { useOwnerBranchComparison } from '../hooks/useOwnerBranchComparison';
import type { DashboardPeriod } from '../types';
import type { BranchComparisonTotals, BranchSummaryRow } from '../utils/branchComparisonUtils';

interface OwnerBranchComparisonWidgetProps {
  period: DashboardPeriod;
  periodLabel: string;
}

const exportComparisonExcel = (
  rows: BranchSummaryRow[],
  period: DashboardPeriod,
  periodLabel: string
): void => {
  void exportGenericTableToExcel({
    title: `مقارنة أداء الفروع الموحدة — ${periodLabel}`,
    headers: ['الفرع', 'الرمز', 'المبيعات', 'الحصة %', 'مجمل الربح', 'الهامش %', 'المصروفات', 'صافي التشغيل', 'سندات القبض', 'سندات الصرف', 'ذمم العملاء', 'ذمم الموردين', 'الفواتير'],
    rows: rows.map(r => [
      r.branchName,
      r.branchCode,
      r.sales,
      `${String(r.salesSharePct)}%`,
      r.grossProfit,
      `${String(r.grossMarginPct)}%`,
      r.expenses,
      r.netOperatingProfit,
      r.receiptBonds,
      r.paymentBonds,
      r.customerDebts,
      r.supplierDebts,
      r.invoiceCount,
    ]),
    fileName: `owner-branches-comparison-${period}.xlsx`,
    colorTheme: 'indigo',
  });
};

const BranchComparisonHeader: React.FC<{
  periodLabel: string;
  showingAll: boolean;
  canExport: boolean;
  isFetching: boolean;
  onResetAll: () => void;
  onExport: () => void;
  onRefresh: () => void;
}> = ({ periodLabel, showingAll, canExport, isFetching, onResetAll, onExport, onRefresh }) => (
  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--app-border)] bg-[var(--app-surface-hover)] px-3 py-2.5 md:px-4">
    <div className="flex items-center gap-2">
      <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-600/10 text-indigo-600 dark:text-indigo-400">
        <Building2 size={15} />
      </div>
      <div>
        <h3 className="text-xs font-black text-[var(--app-text)]">مقارنة أداء الفروع الموحّدة</h3>
        <p className="text-[10px] font-medium text-[var(--app-text-secondary)]">
          الفترة: {periodLabel} • انقر على اسم أي فرع للتركيز عليه مباشرةً
        </p>
      </div>
    </div>
    <div className="flex flex-wrap items-center gap-1.5">
      {!showingAll && (
        <button
          type="button"
          onClick={onResetAll}
          className="inline-flex h-7 items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 text-[10px] font-extrabold text-indigo-700 transition-colors hover:bg-indigo-100 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-300"
        >
          <Layers size={11} />
          <span>جميع الفروع</span>
        </button>
      )}
      <button
        type="button"
        onClick={onExport}
        disabled={!canExport}
        className="inline-flex h-7 items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 text-[10px] font-extrabold text-emerald-700 transition-colors hover:bg-emerald-100 disabled:opacity-40 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
      >
        <Download size={11} />
        <span>تصدير Excel</span>
      </button>
      <button
        type="button"
        onClick={onRefresh}
        className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] text-[var(--app-text-secondary)] hover:bg-[var(--app-bg)]"
        title="تحديث مقارنة الفروع"
        aria-label="تحديث مقارنة الفروع"
      >
        <RefreshCw size={12} className={cn(isFetching && 'animate-spin')} />
      </button>
    </div>
  </div>
);

const BranchShareBar: React.FC<{ pct: number }> = ({ pct }) => {
  const widthPct = String(Math.min(100, Math.max(0, pct)));
  return (
    <div className="flex items-center gap-2">
      <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
        <div className="h-full rounded-full bg-indigo-500 transition-all duration-300" style={{ width: `${widthPct}%` }} />
      </div>
      <span className="w-10 text-left font-mono text-[10px] font-bold text-[var(--app-text-secondary)]">{pct}%</span>
    </div>
  );
};

const BranchComparisonRow: React.FC<{
  row: BranchSummaryRow;
  baseCurrency: string;
  isTopSales: boolean;
  isTopMargin: boolean;
  isSelected: boolean;
  onSelect: (branchId: string, branchName: string) => void;
}> = ({ row, baseCurrency, isTopSales, isTopMargin, isSelected, onSelect }) => (
  <tr className={cn('transition-colors hover:bg-[var(--app-surface-hover)]', isSelected && 'bg-indigo-50/40 dark:bg-indigo-950/20')}>
    <td className="px-3 py-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => { onSelect(row.branchId, row.branchName); }}
          className="font-black text-[var(--app-text)] hover:text-indigo-600 hover:underline dark:hover:text-indigo-400"
        >
          {row.branchName}
        </button>
        <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
          {row.branchCode}
        </span>
        {isTopSales && (
          <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-extrabold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
            <Award size={10} /> أعلى مبيعات
          </span>
        )}
        {isTopMargin && (
          <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-100 px-1.5 py-0.5 text-[10px] font-extrabold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
            <TrendingUp size={10} /> أعلى هامش
          </span>
        )}
      </div>
    </td>
    <td dir="ltr" className="px-3 py-2 text-left font-mono font-black text-blue-600 dark:text-blue-400">{formatCurrency(row.sales, baseCurrency)}</td>
    <td className="px-3 py-2"><BranchShareBar pct={row.salesSharePct} /></td>
    <td dir="ltr" className="px-3 py-2 text-left font-mono font-bold text-emerald-600 dark:text-emerald-400">{formatCurrency(row.grossProfit, baseCurrency)}</td>
    <td dir="ltr" className="px-3 py-2 text-center font-mono text-[11px] font-black">{row.grossMarginPct}%</td>
    <td dir="ltr" className="px-3 py-2 text-left font-mono text-rose-600 dark:text-rose-400">{formatCurrency(row.expenses, baseCurrency)}</td>
    <td dir="ltr" className={cn('px-3 py-2 text-left font-mono font-black', row.netOperatingProfit >= 0 ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-600 dark:text-rose-400')}>{formatCurrency(row.netOperatingProfit, baseCurrency)}</td>
    <td dir="ltr" className="px-3 py-2 text-left font-mono text-[11px] font-bold text-[var(--app-text)]">{formatCurrency(row.customerDebts, baseCurrency)}</td>
    <td dir="ltr" className="px-3 py-2 text-left font-mono text-[11px] font-bold text-[var(--app-text-secondary)]">{formatCurrency(row.supplierDebts, baseCurrency)}</td>
    <td className="px-3 py-2 text-center font-mono text-[11px] font-bold text-[var(--app-text-secondary)]">{formatNumberDisplay(row.invoiceCount)}</td>
  </tr>
);

const BranchComparisonFooter: React.FC<{
  totals: BranchComparisonTotals;
  branchCount: number;
  baseCurrency: string;
}> = ({ totals, branchCount, baseCurrency }) => (
  <tfoot className="border-t-2 border-[var(--app-border)] bg-[var(--app-surface-hover)] text-[11px] font-black">
    <tr>
      <td className="px-3 py-2 text-[var(--app-text)]">الإجمالي الموحّد ({branchCount} فروع)</td>
      <td dir="ltr" className="px-3 py-2 text-left font-mono text-blue-700 dark:text-blue-300">{formatCurrency(totals.sales, baseCurrency)}</td>
      <td className="px-3 py-2 text-center font-mono text-[10px] text-[var(--app-text-secondary)]">{totals.sales > 0 ? '100%' : '0%'}</td>
      <td dir="ltr" className="px-3 py-2 text-left font-mono text-emerald-700 dark:text-emerald-300">{formatCurrency(totals.grossProfit, baseCurrency)}</td>
      <td dir="ltr" className="px-3 py-2 text-center font-mono">{totals.grossMarginPct}%</td>
      <td dir="ltr" className="px-3 py-2 text-left font-mono text-rose-700 dark:text-rose-300">{formatCurrency(totals.expenses, baseCurrency)}</td>
      <td dir="ltr" className={cn('px-3 py-2 text-left font-mono', totals.netOperatingProfit >= 0 ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-700 dark:text-rose-300')}>{formatCurrency(totals.netOperatingProfit, baseCurrency)}</td>
      <td dir="ltr" className="px-3 py-2 text-left font-mono text-[var(--app-text)]">{formatCurrency(totals.customerDebts, baseCurrency)}</td>
      <td dir="ltr" className="px-3 py-2 text-left font-mono text-[var(--app-text-secondary)]">{formatCurrency(totals.supplierDebts, baseCurrency)}</td>
      <td className="px-3 py-2 text-center font-mono">{formatNumberDisplay(totals.invoiceCount)}</td>
    </tr>
  </tfoot>
);

const BranchTableBody: React.FC<{
  isLoading: boolean;
  isError: boolean;
  rows: BranchSummaryRow[];
  baseCurrency: string;
  topSalesBranchId: string | null;
  topMarginBranchId: string | null;
  activeBranchId: string | null;
  onSelect: (branchId: string, branchName: string) => void;
}> = ({ isLoading, isError, rows, baseCurrency, topSalesBranchId, topMarginBranchId, activeBranchId, onSelect }) => {
  if (isLoading) {
    return <tr><td colSpan={10} className="py-8 text-center text-[var(--app-text-secondary)]">جاري تجميع مؤشرات جميع الفروع...</td></tr>;
  }
  if (isError) {
    return <tr><td colSpan={10} className="py-8 text-center font-bold text-rose-600 dark:text-rose-400">تعذر تحميل مقارنة أداء الفروع — يرجى المحاولة مرة أخرى</td></tr>;
  }
  if (rows.length === 0) {
    return <tr><td colSpan={10} className="py-8 text-center text-[var(--app-text-secondary)]">لا توجد بيانات مقارنة متاحة حالياً</td></tr>;
  }
  return (
    <>
      {rows.map(row => (
        <BranchComparisonRow
          key={row.branchId}
          row={row}
          baseCurrency={baseCurrency}
          isTopSales={topSalesBranchId === row.branchId}
          isTopMargin={topMarginBranchId === row.branchId}
          isSelected={activeBranchId === row.branchId}
          onSelect={onSelect}
        />
      ))}
    </>
  );
};

const BranchComparisonTable: React.FC<{
  isLoading: boolean;
  isError: boolean;
  rows: BranchSummaryRow[];
  totals: BranchComparisonTotals | undefined;
  baseCurrency: string;
  topSalesBranchId: string | null;
  topMarginBranchId: string | null;
  activeBranchId: string | null;
  onSelect: (branchId: string, branchName: string) => void;
}> = props => (
  <div className="overflow-x-auto">
    <table className="w-full min-w-[780px] text-right text-xs">
      <thead className="border-b border-[var(--app-border)] bg-[var(--app-bg)] text-[10px] font-extrabold text-[var(--app-text-secondary)]">
        <tr>
          <th className="px-3 py-2">الفرع</th>
          <th className="px-3 py-2 text-left">المبيعات</th>
          <th className="w-36 px-3 py-2 text-center">الحصة من المبيعات</th>
          <th className="px-3 py-2 text-left">مجمل الربح</th>
          <th className="px-3 py-2 text-center">الهامش %</th>
          <th className="px-3 py-2 text-left">المصروفات</th>
          <th className="px-3 py-2 text-left">صافي التشغيل</th>
          <th className="px-3 py-2 text-left">ذمم العملاء</th>
          <th className="px-3 py-2 text-left">ذمم الموردين</th>
          <th className="px-3 py-2 text-center">الفواتير</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-[var(--app-border)]">
        <BranchTableBody
          isLoading={props.isLoading}
          isError={props.isError}
          rows={props.rows}
          baseCurrency={props.baseCurrency}
          topSalesBranchId={props.topSalesBranchId}
          topMarginBranchId={props.topMarginBranchId}
          activeBranchId={props.activeBranchId}
          onSelect={props.onSelect}
        />
      </tbody>
      {props.totals !== undefined && props.rows.length > 0 && (
        <BranchComparisonFooter totals={props.totals} branchCount={props.rows.length} baseCurrency={props.baseCurrency} />
      )}
    </table>
  </div>
);

const PartialFailureBanner: React.FC<{ failedBranches: string[] }> = ({ failedBranches }) =>
  failedBranches.length === 0 ? null : (
    <div className="flex items-center gap-2 border-b border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-bold text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-200">
      <AlertTriangle size={14} className="shrink-0" />
      <span>تعذر جلب بيانات الفروع التالية: {failedBranches.join('، ')} — الإجماليات المعروضة تعكس الفروع المتاحة فقط.</span>
    </div>
  );

const safeLeaderIds = (
  data: { topSalesBranchId: string | null; topMarginBranchId: string | null } | null
): { topSales: string | null; topMargin: string | null } => ({
  topSales: data?.topSalesBranchId ?? null,
  topMargin: data?.topMarginBranchId ?? null,
});

const OwnerBranchComparisonWidget: React.FC<OwnerBranchComparisonWidgetProps> = ({ period, periodLabel }) => {
  const { isEligible, baseCurrency, data, isLoading, isFetching, isError, refetch } = useOwnerBranchComparison(period);
  const { branchId: activeBranchId, showingAll } = useBranchFilter();
  const companyId = useAuthStore(s => s.user?.company_id ?? null);
  const setActiveBranch = useBranchFilterStore(s => s.setActiveBranch);
  const resetToAll = useBranchFilterStore(s => s.resetToAll);

  if (!isEligible) return null;
  const rows = data?.rows ?? [];
  const leaders = safeLeaderIds(data);

  return (
    <section className="mt-2.5 overflow-hidden rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] shadow-xs md:mt-3.5">
      <BranchComparisonHeader
        periodLabel={periodLabel}
        showingAll={showingAll}
        canExport={rows.length > 0}
        isFetching={isFetching}
        onResetAll={() => { resetToAll(); }}
        onExport={() => { if (rows.length > 0) exportComparisonExcel(rows, period, periodLabel); }}
        onRefresh={() => { void refetch(); }}
      />
      <PartialFailureBanner failedBranches={data?.failedBranches ?? []} />
      <BranchComparisonTable
        isLoading={isLoading}
        isError={isError}
        rows={rows}
        totals={data?.totals}
        baseCurrency={baseCurrency}
        topSalesBranchId={leaders.topSales}
        topMarginBranchId={leaders.topMargin}
        activeBranchId={activeBranchId}
        onSelect={(id, name) => { setActiveBranch(id, name, companyId); }}
      />
    </section>
  );
};

export default OwnerBranchComparisonWidget;
