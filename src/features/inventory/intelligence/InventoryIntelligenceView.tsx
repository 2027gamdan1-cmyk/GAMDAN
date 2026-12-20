import React, { useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Download,
  Layers,
  Percent,
  RefreshCw,
  ShoppingCart,
  TrendingDown,
} from 'lucide-react';
import { cn, formatCurrency, formatNumberDisplay } from '@/core/utils';
import { exportGenericTableToExcel } from '@/core/utils/genericExcelExporter';
import { useInventoryIntelligence } from './useInventoryIntelligence';
import type { MarginAlertSeverity } from './inventoryIntelligenceUtils';

type IntelSubTab = 'reorder' | 'dead_stock' | 'margins';

const LOOKBACK_OPTIONS = [30, 60, 90, 180] as const;
const DEAD_DAYS_OPTIONS = [60, 90, 180, 365] as const;
const MARGIN_PCT_OPTIONS = [5, 10, 15] as const;

const SEVERITY_META: Record<MarginAlertSeverity, { label: string; className: string }> = {
  loss: {
    label: 'بيع بخسارة',
    className:
      'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300',
  },
  breakeven: {
    label: 'نقطة تعادل',
    className:
      'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300',
  },
  low_margin: {
    label: 'هامش منخفض',
    className:
      'border-orange-200 bg-orange-50 text-orange-700 dark:border-orange-800 dark:bg-orange-950/50 dark:text-orange-300',
  },
  healthy: {
    label: 'سليم',
    className:
      'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300',
  },
};

// eslint-disable-next-line max-lines-per-function
export const InventoryIntelligenceView: React.FC = () => {
  const [activeTab, setActiveTab] = useState<IntelSubTab>('reorder');
  const [lookbackDays, setLookbackDays] = useState<number>(90);
  const [deadStockDays, setDeadStockDays] = useState<number>(90);
  const [minMarginPct, setMinMarginPct] = useState<number>(10);

  const {
    summary,
    deadStock,
    deadStockSummary,
    marginAlerts,
    lossCount,
    isLoadingSummary,
    isLoadingDeadStock,
    isLoadingMarginAlerts,
    isFetching,
    refetchAll,
  } = useInventoryIntelligence({ lookbackDays, deadStockDays, minMarginPct });

  const reorderAlerts = summary?.top_alerts ?? [];
  const baseCurrency = summary?.base_currency ?? 'SAR';

  const handleExport = (): void => {
    if (activeTab === 'reorder' && reorderAlerts.length > 0) {
      void exportGenericTableToExcel({
        title: `تنبيهات إعادة الطلب والنفاد الحرج (آخر ${lookbackDays} يوم)`,
        headers: [
          'SKU',
          'رقم القطعة OEM',
          'اسم الصنف',
          'المتاح',
          'الحد الأدنى',
          'مبيعات الفترة',
          'إيراد الفترة',
          'الكمية المقترح طلبها',
        ],
        rows: reorderAlerts.map(r => [
          r.sku,
          r.part_number ?? '—',
          r.name_ar,
          r.avail_qty,
          r.min_stock_level,
          r.net_qty_lookback,
          r.net_rev_lookback,
          r.suggested_order_qty,
        ]),
        fileName: `inventory-reorder-alerts-${lookbackDays}d.xlsx`,
        colorTheme: 'amber',
      });
      return;
    }

    if (activeTab === 'dead_stock' && deadStock.length > 0) {
      void exportGenericTableToExcel({
        title: `المخزون الراكد (أكثر من ${deadStockDays} يوم بلا بيع)`,
        headers: [
          'SKU',
          'رقم القطعة OEM',
          'اسم الصنف',
          'الكمية الراكدة',
          'التكلفة',
          'القيمة المجمدة',
          'آخر بيع',
          'أيام التوقف',
        ],
        rows: deadStock.map(d => [
          d.sku,
          d.part_number ?? '—',
          d.name_ar,
          d.stock_quantity,
          d.cost_price,
          d.total_value,
          d.last_sale_date ?? 'لم يُبع أبداً',
          d.days_since_last_sale ?? '—',
        ]),
        fileName: `inventory-dead-stock-${deadStockDays}d.xlsx`,
        colorTheme: 'rose',
      });
      return;
    }

    if (activeTab === 'margins' && marginAlerts.length > 0) {
      void exportGenericTableToExcel({
        title: `تنبيهات الهامش والتسعير (أقل من ${minMarginPct}%)`,
        headers: [
          'SKU',
          'رقم القطعة OEM',
          'اسم الصنف',
          'الماركة',
          'التكلفة',
          'سعر البيع',
          'الربح/الخسارة للوحدة',
          'نسبة الهامش %',
          'التصنيف',
        ],
        rows: marginAlerts.map(m => [
          m.sku,
          m.part_number ?? '—',
          m.name_ar,
          m.brand ?? '—',
          m.cost_price,
          m.sale_price,
          m.profit_per_unit,
          `${m.margin_pct}%`,
          SEVERITY_META[m.severity].label,
        ]),
        fileName: `inventory-margin-alerts-${minMarginPct}pct.xlsx`,
        colorTheme: 'indigo',
      });
    }
  };

  const canExport =
    (activeTab === 'reorder' && reorderAlerts.length > 0) ||
    (activeTab === 'dead_stock' && deadStock.length > 0) ||
    (activeTab === 'margins' && marginAlerts.length > 0);

  return (
    <div className="space-y-3">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
              قيمة المخزون بالتكلفة
            </span>
            <Layers size={15} className="text-indigo-500" />
          </div>
          <div
            dir="ltr"
            className="mt-1.5 text-right font-mono text-base font-black text-indigo-600 dark:text-indigo-400 sm:text-lg"
          >
            {isLoadingSummary
              ? '...'
              : formatCurrency(summary?.totals.total_stock_cost ?? 0, baseCurrency)}
          </div>
          <div className="mt-0.5 text-[10px] font-semibold text-slate-400">
            متوفر: {formatNumberDisplay(summary?.totals.in_stock_count ?? 0)} /{' '}
            {formatNumberDisplay(summary?.totals.total_products ?? 0)} صنف
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
              أصناف عالية الطلب نفدت
            </span>
            <ShoppingCart size={15} className="text-amber-500" />
          </div>
          <div className="mt-1.5 font-mono text-base font-black text-amber-600 dark:text-amber-400 sm:text-lg">
            {isLoadingSummary ? '...' : formatNumberDisplay(reorderAlerts.length)}
          </div>
          <div className="mt-0.5 text-[10px] font-semibold text-slate-400">
            رصيد سالب: {formatNumberDisplay(summary?.totals.negative_stock_count ?? 0)} صنف
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
              قيمة المخزون الراكد (أعلى 60)
            </span>
            <Archive size={15} className="text-rose-500" />
          </div>
          <div
            dir="ltr"
            className="mt-1.5 text-right font-mono text-base font-black text-rose-600 dark:text-rose-400 sm:text-lg"
          >
            {isLoadingDeadStock
              ? '...'
              : formatCurrency(deadStockSummary.totalCapitalValue, baseCurrency)}
          </div>
          <div className="mt-0.5 text-[10px] font-semibold text-slate-400">
            {formatNumberDisplay(deadStockSummary.totalUnits)} وحدة متوقفة ≥ {deadStockDays} يوم
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
              تنبيهات الهامش والتسعير
            </span>
            <TrendingDown size={15} className="text-orange-500" />
          </div>
          <div className="mt-1.5 font-mono text-base font-black text-orange-600 dark:text-orange-400 sm:text-lg">
            {isLoadingMarginAlerts ? '...' : formatNumberDisplay(marginAlerts.length)}
          </div>
          <div className="mt-0.5 text-[10px] font-semibold text-rose-500">
            منها {formatNumberDisplay(lossCount)} صنف بيع بخسارة
          </div>
        </div>
      </div>

      {/* Sub-Tabs & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-2.5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setActiveTab('reorder')}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-extrabold transition-colors',
              activeTab === 'reorder'
                ? 'bg-amber-600 text-white shadow-xs'
                : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
            )}
          >
            <AlertTriangle size={13} />
            <span>نقاط إعادة الطلب</span>
            <span className="rounded-full bg-black/10 px-1.5 py-0.5 text-[10px]">
              {reorderAlerts.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('dead_stock')}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-extrabold transition-colors',
              activeTab === 'dead_stock'
                ? 'bg-rose-600 text-white shadow-xs'
                : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
            )}
          >
            <Archive size={13} />
            <span>المخزون الراكد</span>
            <span className="rounded-full bg-black/10 px-1.5 py-0.5 text-[10px]">
              {deadStock.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('margins')}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-extrabold transition-colors',
              activeTab === 'margins'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
            )}
          >
            <Percent size={13} />
            <span>تنبيهات الهامش</span>
            <span className="rounded-full bg-black/10 px-1.5 py-0.5 text-[10px]">
              {marginAlerts.length}
            </span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeTab === 'reorder' && (
            <label className="flex items-center gap-1.5 text-[11px] font-bold text-slate-600 dark:text-slate-300">
              <span>فترة الطلب:</span>
              <select
                value={lookbackDays}
                onChange={e => setLookbackDays(Number(e.target.value))}
                className="h-7 rounded-lg border border-slate-200 bg-slate-50 px-2 text-xs font-bold outline-none dark:border-slate-700 dark:bg-slate-800"
              >
                {LOOKBACK_OPTIONS.map(d => (
                  <option key={d} value={d}>
                    آخر {d} يوم
                  </option>
                ))}
              </select>
            </label>
          )}

          {activeTab === 'dead_stock' && (
            <label className="flex items-center gap-1.5 text-[11px] font-bold text-slate-600 dark:text-slate-300">
              <span>حد الركود:</span>
              <select
                value={deadStockDays}
                onChange={e => setDeadStockDays(Number(e.target.value))}
                className="h-7 rounded-lg border border-slate-200 bg-slate-50 px-2 text-xs font-bold outline-none dark:border-slate-700 dark:bg-slate-800"
              >
                {DEAD_DAYS_OPTIONS.map(d => (
                  <option key={d} value={d}>
                    ≥ {d} يوم
                  </option>
                ))}
              </select>
            </label>
          )}

          {activeTab === 'margins' && (
            <label className="flex items-center gap-1.5 text-[11px] font-bold text-slate-600 dark:text-slate-300">
              <span>أدنى هامش:</span>
              <select
                value={minMarginPct}
                onChange={e => setMinMarginPct(Number(e.target.value))}
                className="h-7 rounded-lg border border-slate-200 bg-slate-50 px-2 text-xs font-bold outline-none dark:border-slate-700 dark:bg-slate-800"
              >
                {MARGIN_PCT_OPTIONS.map(p => (
                  <option key={p} value={p}>
                    أقل من {p}%
                  </option>
                ))}
              </select>
            </label>
          )}

          <button
            type="button"
            onClick={handleExport}
            disabled={!canExport}
            className="inline-flex h-7 items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 text-[11px] font-extrabold text-emerald-700 transition-colors hover:bg-emerald-100 disabled:opacity-40 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
          >
            <Download size={12} />
            <span>تصدير Excel</span>
          </button>

          <button
            type="button"
            onClick={() => {
              void refetchAll();
            }}
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-600 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
            title="تحديث التحليلات"
            aria-label="تحديث"
          >
            <RefreshCw size={13} className={cn(isFetching && 'animate-spin')} />
          </button>
        </div>
      </div>

      {/* Table Body */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
        {activeTab === 'reorder' && (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-extrabold text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
                <tr>
                  <th className="px-3 py-2">SKU</th>
                  <th className="px-3 py-2">رقم OEM</th>
                  <th className="px-3 py-2">الصنف</th>
                  <th className="px-3 py-2 text-center">المتاح</th>
                  <th className="px-3 py-2 text-center">مبيعات ({lookbackDays}ي)</th>
                  <th className="px-3 py-2 text-left">إيراد الفترة</th>
                  <th className="px-3 py-2 text-center">المقترح طلبه (30ي)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {isLoadingSummary ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-400">
                      جاري تحليل سرعة الطلب والمخزون...
                    </td>
                  </tr>
                ) : reorderAlerts.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-emerald-600">
                      ممتاز — لا توجد أصناف عالية الطلب نفدت حالياً
                    </td>
                  </tr>
                ) : (
                  reorderAlerts.map(item => (
                    <tr key={item.product_id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-3 py-2 font-mono text-[11px] font-bold text-slate-500">
                        {item.sku}
                      </td>
                      <td className="px-3 py-2 font-mono text-[11px] font-bold text-blue-600 dark:text-blue-400">
                        {item.part_number ?? '—'}
                      </td>
                      <td className="px-3 py-2 font-bold text-slate-900 dark:text-slate-100">
                        {item.name_ar}
                      </td>
                      <td className="px-3 py-2 text-center">
                        <span className="rounded-md bg-rose-50 px-2 py-0.5 font-mono text-[11px] font-black text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">
                          {item.avail_qty}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-center font-mono font-bold text-slate-700 dark:text-slate-200">
                        {formatNumberDisplay(item.net_qty_lookback)}
                      </td>
                      <td dir="ltr" className="px-3 py-2 text-left font-mono font-bold text-emerald-600 dark:text-emerald-400">
                        {formatCurrency(item.net_rev_lookback, baseCurrency)}
                      </td>
                      <td className="px-3 py-2 text-center">
                        <span className="inline-flex rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 font-mono text-[11px] font-black text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
                          +{formatNumberDisplay(item.suggested_order_qty)}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {activeTab === 'dead_stock' && (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-extrabold text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
                <tr>
                  <th className="px-3 py-2">SKU</th>
                  <th className="px-3 py-2">رقم OEM</th>
                  <th className="px-3 py-2">الصنف</th>
                  <th className="px-3 py-2 text-center">الكمية الراكدة</th>
                  <th className="px-3 py-2 text-left">التكلفة</th>
                  <th className="px-3 py-2 text-left">القيمة المجمدة</th>
                  <th className="px-3 py-2 text-center">آخر بيع / التوقف</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {isLoadingDeadStock ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-400">
                      جاري فحص المخزون الراكد...
                    </td>
                  </tr>
                ) : deadStock.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-emerald-600">
                      لا يوجد مخزون راكد تجاوز {deadStockDays} يوماً
                    </td>
                  </tr>
                ) : (
                  deadStock.map(item => (
                    <tr key={item.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-3 py-2 font-mono text-[11px] font-bold text-slate-500">
                        {item.sku}
                      </td>
                      <td className="px-3 py-2 font-mono text-[11px] font-bold text-blue-600 dark:text-blue-400">
                        {item.part_number ?? '—'}
                      </td>
                      <td className="px-3 py-2 font-bold text-slate-900 dark:text-slate-100">
                        {item.name_ar}
                      </td>
                      <td className="px-3 py-2 text-center font-mono font-bold">
                        {formatNumberDisplay(item.stock_quantity)}
                      </td>
                      <td dir="ltr" className="px-3 py-2 text-left font-mono text-slate-600 dark:text-slate-300">
                        {formatCurrency(item.cost_price, baseCurrency)}
                      </td>
                      <td dir="ltr" className="px-3 py-2 text-left font-mono font-black text-rose-600 dark:text-rose-400">
                        {formatCurrency(item.total_value, baseCurrency)}
                      </td>
                      <td className="px-3 py-2 text-center text-[11px] font-bold text-slate-500">
                        {item.last_sale_date
                          ? `${item.last_sale_date} (${item.days_since_last_sale ?? 0}ي)`
                          : 'لم يُبع أبداً'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {activeTab === 'margins' && (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-extrabold text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
                <tr>
                  <th className="px-3 py-2">SKU</th>
                  <th className="px-3 py-2">الصنف</th>
                  <th className="px-3 py-2">الماركة</th>
                  <th className="px-3 py-2 text-left">التكلفة</th>
                  <th className="px-3 py-2 text-left">سعر البيع</th>
                  <th className="px-3 py-2 text-left">الفارق للوحدة</th>
                  <th className="px-3 py-2 text-center">الهامش %</th>
                  <th className="px-3 py-2 text-center">الحالة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {isLoadingMarginAlerts ? (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-slate-400">
                      جاري فحص هوامش الربح والتسعير...
                    </td>
                  </tr>
                ) : marginAlerts.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-emerald-600">
                      جميع الأصناف المفحوصة تحقق هامش ربح ≥ {minMarginPct}%
                    </td>
                  </tr>
                ) : (
                  marginAlerts.map(item => {
                    const meta = SEVERITY_META[item.severity];
                    return (
                      <tr key={item.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="px-3 py-2 font-mono text-[11px] font-bold text-slate-500">
                          {item.sku}
                        </td>
                        <td className="px-3 py-2 font-bold text-slate-900 dark:text-slate-100">
                          {item.name_ar}
                        </td>
                        <td className="px-3 py-2 text-slate-500">{item.brand ?? '—'}</td>
                        <td dir="ltr" className="px-3 py-2 text-left font-mono text-slate-600 dark:text-slate-300">
                          {formatCurrency(item.cost_price, baseCurrency)}
                        </td>
                        <td dir="ltr" className="px-3 py-2 text-left font-mono font-bold text-slate-800 dark:text-slate-100">
                          {formatCurrency(item.sale_price, baseCurrency)}
                        </td>
                        <td
                          dir="ltr"
                          className={cn(
                            'px-3 py-2 text-left font-mono font-bold',
                            item.profit_per_unit < 0
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-amber-600 dark:text-amber-400'
                          )}
                        >
                          {formatCurrency(item.profit_per_unit, baseCurrency)}
                        </td>
                        <td dir="ltr" className="px-3 py-2 text-center font-mono font-black">
                          {item.margin_pct}%
                        </td>
                        <td className="px-3 py-2 text-center">
                          <span
                            className={cn(
                              'inline-block rounded-full border px-2 py-0.5 text-[10px] font-extrabold',
                              meta.className
                            )}
                          >
                            {meta.label}
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

export default InventoryIntelligenceView;
