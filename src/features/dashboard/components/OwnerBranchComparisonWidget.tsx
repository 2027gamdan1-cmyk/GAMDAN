import React from 'react';
import { Award, Building2, Download, RefreshCw, TrendingUp } from 'lucide-react';
import { cn, formatCurrency, formatNumberDisplay } from '@/core/utils';
import { exportGenericTableToExcel } from '@/core/utils/genericExcelExporter';
import { useBranchFilterStore } from '../../branches/store';
import { useOwnerBranchComparison } from '../hooks/useOwnerBranchComparison';
import type { DashboardPeriod } from '../types';

interface OwnerBranchComparisonWidgetProps {
  period: DashboardPeriod;
  periodLabel: string;
}

const OwnerBranchComparisonWidget: React.FC<OwnerBranchComparisonWidgetProps> = ({
  period,
  periodLabel,
}) => {
  const { isEligible, data, isLoading, isFetching, refetch } = useOwnerBranchComparison(period);
  const setActiveBranch = useBranchFilterStore(s => s.setActiveBranch);
  const activeBranchId = useBranchFilterStore(s => s.activeBranchId);

  if (!isEligible) return null;

  const rows = data?.rows ?? [];
  const totals = data?.totals;

  const handleExport = (): void => {
    if (rows.length === 0) return;
    void exportGenericTableToExcel({
      title: `مقارنة أداء الفروع الموحدة — ${periodLabel}`,
      headers: [
        'الفرع',
        'الرمز',
        'المبيعات',
        'الحصة %',
        'مجمل الربح',
        'الهامش %',
        'المصروفات',
        'صافي التشغيل',
        'سندات القبض',
        'سندات الصرف',
        'ذمم العملاء',
        'ذمم الموردين',
        'الفواتير',
      ],
      rows: rows.map(r => [
        r.branchName,
        r.branchCode,
        r.sales,
        `${r.salesSharePct}%`,
        r.grossProfit,
        `${r.grossMarginPct}%`,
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

  return (
    <section className="mt-2.5 overflow-hidden rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] shadow-xs md:mt-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--app-border)] bg-[var(--app-surface-hover)] px-3 py-2.5 md:px-4">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-600/10 text-indigo-600 dark:text-indigo-400">
            <Building2 size={15} />
          </div>
          <div>
            <h3 className="text-xs font-black text-[var(--app-text)]">
              مقارنة أداء الفروع الموحّدة
            </h3>
            <p className="text-[10px] font-medium text-[var(--app-text-secondary)]">
              الفترة: {periodLabel} • انقر على اسم أي فرع للتركيز عليه مباشرةً
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleExport}
            disabled={rows.length === 0}
            className="inline-flex h-7 items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 text-[10px] font-extrabold text-emerald-700 transition-colors hover:bg-emerald-100 disabled:opacity-40 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
          >
            <Download size={11} />
            <span>تصدير Excel</span>
          </button>
          <button
            type="button"
            onClick={() => {
              void refetch();
            }}
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] text-[var(--app-text-secondary)] hover:bg-[var(--app-bg)]"
            title="تحديث مقارنة الفروع"
            aria-label="تحديث مقارنة الفروع"
          >
            <RefreshCw size={12} className={cn(isFetching && 'animate-spin')} />
          </button>
        </div>
      </div>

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
            {isLoading ? (
              <tr>
                <td colSpan={10} className="py-8 text-center text-[var(--app-text-secondary)]">
                  جاري تجميع مؤشرات جميع الفروع...
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={10} className="py-8 text-center text-[var(--app-text-secondary)]">
                  لا توجد بيانات مقارنة متاحة حالياً
                </td>
              </tr>
            ) : (
              rows.map(row => {
                const isTopSales = data?.topSalesBranchId === row.branchId;
                const isTopMargin = data?.topMarginBranchId === row.branchId;
                const isSelected = activeBranchId === row.branchId;

                return (
                  <tr
                    key={row.branchId}
                    className={cn(
                      'transition-colors hover:bg-[var(--app-surface-hover)]',
                      isSelected && 'bg-indigo-50/40 dark:bg-indigo-950/20'
                    )}
                  >
                    <td className="px-3 py-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setActiveBranch(row.branchId, row.branchName)}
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
                    <td dir="ltr" className="px-3 py-2 text-left font-mono font-black text-blue-600 dark:text-blue-400">
                      {formatCurrency(row.sales, 'SAR')}
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-2">
                        <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                          <div
                            className="h-full rounded-full bg-indigo-500 transition-all duration-300"
                            style={{ width: `${Math.min(100, Math.max(0, row.salesSharePct))}%` }}
                          />
                        </div>
                        <span className="w-10 text-left font-mono text-[10px] font-bold text-[var(--app-text-secondary)]">
                          {row.salesSharePct}%
                        </span>
                      </div>
                    </td>
                    <td dir="ltr" className="px-3 py-2 text-left font-mono font-bold text-emerald-600 dark:text-emerald-400">
                      {formatCurrency(row.grossProfit, 'SAR')}
                    </td>
                    <td dir="ltr" className="px-3 py-2 text-center font-mono text-[11px] font-black">
                      {row.grossMarginPct}%
                    </td>
                    <td dir="ltr" className="px-3 py-2 text-left font-mono text-rose-600 dark:text-rose-400">
                      {formatCurrency(row.expenses, 'SAR')}
                    </td>
                    <td
                      dir="ltr"
                      className={cn(
                        'px-3 py-2 text-left font-mono font-black',
                        row.netOperatingProfit >= 0
                          ? 'text-emerald-700 dark:text-emerald-300'
                          : 'text-rose-600 dark:text-rose-400'
                      )}
                    >
                      {formatCurrency(row.netOperatingProfit, 'SAR')}
                    </td>
                    <td dir="ltr" className="px-3 py-2 text-left font-mono text-[11px] font-bold text-[var(--app-text)]">
                      {formatCurrency(row.customerDebts, 'SAR')}
                    </td>
                    <td dir="ltr" className="px-3 py-2 text-left font-mono text-[11px] font-bold text-[var(--app-text-secondary)]">
                      {formatCurrency(row.supplierDebts, 'SAR')}
                    </td>
                    <td className="px-3 py-2 text-center font-mono text-[11px] font-bold text-[var(--app-text-secondary)]">
                      {formatNumberDisplay(row.invoiceCount)}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
          {totals && rows.length > 0 && (
            <tfoot className="border-t-2 border-[var(--app-border)] bg-[var(--app-surface-hover)] text-[11px] font-black">
              <tr>
                <td className="px-3 py-2 text-[var(--app-text)]">الإجمالي الموحّد ({rows.length} فروع)</td>
                <td dir="ltr" className="px-3 py-2 text-left font-mono text-blue-700 dark:text-blue-300">
                  {formatCurrency(totals.sales, 'SAR')}
                </td>
                <td className="px-3 py-2 text-center font-mono text-[10px] text-[var(--app-text-secondary)]">
                  100%
                </td>
                <td dir="ltr" className="px-3 py-2 text-left font-mono text-emerald-700 dark:text-emerald-300">
                  {formatCurrency(totals.grossProfit, 'SAR')}
                </td>
                <td dir="ltr" className="px-3 py-2 text-center font-mono">
                  {totals.grossMarginPct}%
                </td>
                <td dir="ltr" className="px-3 py-2 text-left font-mono text-rose-700 dark:text-rose-300">
                  {formatCurrency(totals.expenses, 'SAR')}
                </td>
                <td
                  dir="ltr"
                  className={cn(
                    'px-3 py-2 text-left font-mono',
                    totals.netOperatingProfit >= 0
                      ? 'text-emerald-700 dark:text-emerald-300'
                      : 'text-rose-700 dark:text-rose-300'
                  )}
                >
                  {formatCurrency(totals.netOperatingProfit, 'SAR')}
                </td>
                <td dir="ltr" className="px-3 py-2 text-left font-mono text-[var(--app-text)]">
                  {formatCurrency(totals.customerDebts, 'SAR')}
                </td>
                <td dir="ltr" className="px-3 py-2 text-left font-mono text-[var(--app-text-secondary)]">
                  {formatCurrency(totals.supplierDebts, 'SAR')}
                </td>
                <td className="px-3 py-2 text-center font-mono">
                  {formatNumberDisplay(totals.invoiceCount)}
                </td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </section>
  );
};

export default OwnerBranchComparisonWidget;
