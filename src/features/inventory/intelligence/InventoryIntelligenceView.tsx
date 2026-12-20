import type React from 'react';
import { useState } from 'react';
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
import { useInventoryIntelligence, type MarginAlertTotals } from './useInventoryIntelligence';
import type {
  DeadStockItem,
  InventoryIntelligenceSummary,
  MarginAlertItem,
  MarginAlertSeverity,
  ReorderAlertItem,
} from './inventoryIntelligenceUtils';

type IntelSubTab = 'reorder' | 'dead_stock' | 'margins';

const LOOKBACK_OPTIONS = [30, 60, 90, 180] as const;
const DEAD_DAYS_OPTIONS = [60, 90, 180, 365] as const;
const MARGIN_PCT_OPTIONS = [5, 10, 15] as const;

const SEVERITY_META = new Map<MarginAlertSeverity, { label: string; className: string }>([
  [
    'loss',
    {
      label: 'بيع بخسارة',
      className:
        'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300',
    },
  ],
  [
    'breakeven',
    {
      label: 'نقطة تعادل',
      className:
        'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300',
    },
  ],
  [
    'low_margin',
    {
      label: 'هامش منخفض',
      className:
        'border-orange-200 bg-orange-50 text-orange-700 dark:border-orange-800 dark:bg-orange-950/50 dark:text-orange-300',
    },
  ],
  [
    'healthy',
    {
      label: 'سليم',
      className:
        'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300',
    },
  ],
]);

const DEFAULT_SEVERITY = {
  label: 'هامش منخفض',
  className:
    'border-orange-200 bg-orange-50 text-orange-700 dark:border-orange-800 dark:bg-orange-950/50 dark:text-orange-300',
};

const exportReorderExcel = (alerts: ReorderAlertItem[], lookbackDays: number): void => {
  const days = String(lookbackDays);
  void exportGenericTableToExcel({
    title: `تنبيهات إعادة الطلب والنفاد الحرج (آخر ${days} يوم)`,
    headers: ['SKU', 'رقم القطعة OEM', 'اسم الصنف', 'المتاح', 'الحد الأدنى', 'مبيعات الفترة', 'إيراد الفترة', 'الكمية المقترح طلبها'],
    rows: alerts.map(r => [r.sku, r.part_number ?? '—', r.name_ar, r.avail_qty, r.min_stock_level, r.net_qty_lookback, r.net_rev_lookback, r.suggested_order_qty]),
    fileName: `inventory-reorder-alerts-${days}d.xlsx`,
    colorTheme: 'amber',
  });
};

const exportDeadStockExcel = (items: DeadStockItem[], deadStockDays: number): void => {
  const days = String(deadStockDays);
  void exportGenericTableToExcel({
    title: `المخزون الراكد (أكثر من ${days} يوم بلا بيع)`,
    headers: ['SKU', 'رقم القطعة OEM', 'اسم الصنف', 'الكمية الراكدة', 'التكلفة', 'القيمة المجمدة', 'آخر بيع', 'أيام التوقف'],
    rows: items.map(d => [d.sku, d.part_number ?? '—', d.name_ar, d.stock_quantity, d.cost_price, d.total_value, d.last_sale_date ?? 'لم يُبع أبداً', d.days_since_last_sale ?? '—']),
    fileName: `inventory-dead-stock-${days}d.xlsx`,
    colorTheme: 'rose',
  });
};

const exportMarginsExcel = (items: MarginAlertItem[], minMarginPct: number): void => {
  const pct = String(minMarginPct);
  void exportGenericTableToExcel({
    title: `تنبيهات الهامش والتسعير (أقل من ${pct}%)`,
    headers: ['SKU', 'رقم القطعة OEM', 'اسم الصنف', 'الماركة', 'التكلفة', 'سعر البيع', 'الربح/الخسارة للوحدة', 'نسبة الهامش %', 'التصنيف'],
    rows: items.map(m => [m.sku, m.part_number ?? '—', m.name_ar, m.brand ?? '—', m.cost_price, m.sale_price, m.profit_per_unit, `${String(m.margin_pct)}%`, (SEVERITY_META.get(m.severity) ?? DEFAULT_SEVERITY).label]),
    fileName: `inventory-margin-alerts-${pct}pct.xlsx`,
    colorTheme: 'indigo',
  });
};

const KpiCard: React.FC<{
  title: string;
  icon: React.ReactNode;
  value: string;
  subtitle: string;
  valueClassName: string;
  subtitleClassName?: string;
  ltr?: boolean;
}> = ({ title, icon, value, subtitle, valueClassName, subtitleClassName, ltr }) => (
  <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-xs dark:border-slate-800 dark:bg-slate-900">
    <div className="flex items-center justify-between">
      <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">{title}</span>
      {icon}
    </div>
    <div
      dir={ltr === true ? 'ltr' : undefined}
      className={cn('mt-1.5 font-mono text-base font-black sm:text-lg', ltr === true && 'text-right', valueClassName)}
    >
      {value}
    </div>
    <div className={cn('mt-0.5 text-[10px] font-semibold text-slate-400', subtitleClassName)}>{subtitle}</div>
  </div>
);

const resolveKpiDisplay = (isLoading: boolean, isError: boolean, formatted: string): string => {
  if (isLoading) return '...';
  if (isError) return 'تعذر الجلب';
  return formatted;
};

const readTotalsDisplay = (summary: InventoryIntelligenceSummary | null): {
  stockCost: number;
  inStock: number;
  totalProducts: number;
  negativeStock: number;
} => ({
  stockCost: summary?.totals.total_stock_cost ?? 0,
  inStock: summary?.totals.in_stock_count ?? 0,
  totalProducts: summary?.totals.total_products ?? 0,
  negativeStock: summary?.totals.negative_stock_count ?? 0,
});

const IntelKpiStrip: React.FC<{
  summary: InventoryIntelligenceSummary | null;
  baseCurrency: string;
  reorderAlertTotalCount: number;
  deadStockDays: number;
  deadStockSummary: { itemCount: number; totalUnits: number; totalCapitalValue: number };
  marginTotals: MarginAlertTotals;
  isLoadingSummary: boolean;
  isLoadingDeadStock: boolean;
  isLoadingMarginAlerts: boolean;
  isErrorSummary: boolean;
  isErrorDeadStock: boolean;
  isErrorMarginAlerts: boolean;
}> = props => {
  const t = readTotalsDisplay(props.summary);
  return (
    <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
      <KpiCard
        title="قيمة المخزون بالتكلفة"
        icon={<Layers size={15} className="text-indigo-500" />}
        ltr
        value={resolveKpiDisplay(props.isLoadingSummary, props.isErrorSummary, formatCurrency(t.stockCost, props.baseCurrency))}
        valueClassName={props.isErrorSummary ? 'text-rose-500' : 'text-indigo-600 dark:text-indigo-400'}
        subtitle={`متوفر: ${formatNumberDisplay(t.inStock)} / ${formatNumberDisplay(t.totalProducts)} صنف`}
      />
      <KpiCard
        title="أصناف عالية الطلب نفدت"
        icon={<ShoppingCart size={15} className="text-amber-500" />}
        value={resolveKpiDisplay(props.isLoadingSummary, props.isErrorSummary, formatNumberDisplay(props.reorderAlertTotalCount))}
        valueClassName={props.isErrorSummary ? 'text-rose-500' : 'text-amber-600 dark:text-amber-400'}
        subtitle={`عرض أعلى 25 • رصيد سالب: ${formatNumberDisplay(t.negativeStock)}`}
      />
      <KpiCard
        title="قيمة المخزون الراكد (أعلى 60)"
        icon={<Archive size={15} className="text-rose-500" />}
        ltr
        value={resolveKpiDisplay(props.isLoadingDeadStock, props.isErrorDeadStock, formatCurrency(props.deadStockSummary.totalCapitalValue, props.baseCurrency))}
        valueClassName="text-rose-600 dark:text-rose-400"
        subtitle={`${formatNumberDisplay(props.deadStockSummary.totalUnits)} وحدة متوقفة ≥ ${String(props.deadStockDays)} يوم`}
      />
      <KpiCard
        title="تنبيهات الهامش والتسعير"
        icon={<TrendingDown size={15} className="text-orange-500" />}
        value={resolveKpiDisplay(props.isLoadingMarginAlerts, props.isErrorMarginAlerts, formatNumberDisplay(props.marginTotals.totalAlerts))}
        valueClassName={props.isErrorMarginAlerts ? 'text-rose-500' : 'text-orange-600 dark:text-orange-400'}
        subtitle={`منها ${formatNumberDisplay(props.marginTotals.lossCount)} صنف بيع بخسارة (عرض أعلى 80)`}
        subtitleClassName="text-rose-500"
      />
    </div>
  );
};

const TabButton: React.FC<{
  active: boolean;
  activeClass: string;
  icon: React.ReactNode;
  label: string;
  count: number;
  onClick: () => void;
}> = ({ active, activeClass, icon, label, count, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    className={cn(
      'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-extrabold transition-colors',
      active
        ? activeClass
        : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
    )}
  >
    {icon}
    <span>{label}</span>
    <span className="rounded-full bg-black/10 px-1.5 py-0.5 text-[10px]">{formatNumberDisplay(count)}</span>
  </button>
);

const IntelPeriodSelect: React.FC<{
  activeTab: IntelSubTab;
  lookbackDays: number;
  deadStockDays: number;
  minMarginPct: number;
  onLookbackChange: (v: number) => void;
  onDeadDaysChange: (v: number) => void;
  onMinMarginChange: (v: number) => void;
}> = ({ activeTab, lookbackDays, deadStockDays, minMarginPct, onLookbackChange, onDeadDaysChange, onMinMarginChange }) => {
  const selectClass = 'h-7 rounded-lg border border-slate-200 bg-slate-50 px-2 text-xs font-bold outline-none dark:border-slate-700 dark:bg-slate-800';
  if (activeTab === 'reorder') {
    return (
      <label className="flex items-center gap-1.5 text-[11px] font-bold text-slate-600 dark:text-slate-300">
        <span>فترة الطلب:</span>
        <select value={lookbackDays} onChange={e => { onLookbackChange(Number(e.target.value)); }} className={selectClass}>
          {LOOKBACK_OPTIONS.map(d => (<option key={d} value={d}>آخر {String(d)} يوم</option>))}
        </select>
      </label>
    );
  }
  if (activeTab === 'dead_stock') {
    return (
      <label className="flex items-center gap-1.5 text-[11px] font-bold text-slate-600 dark:text-slate-300">
        <span>حد الركود:</span>
        <select value={deadStockDays} onChange={e => { onDeadDaysChange(Number(e.target.value)); }} className={selectClass}>
          {DEAD_DAYS_OPTIONS.map(d => (<option key={d} value={d}>≥ {String(d)} يوم</option>))}
        </select>
      </label>
    );
  }
  return (
    <label className="flex items-center gap-1.5 text-[11px] font-bold text-slate-600 dark:text-slate-300">
      <span>أدنى هامش:</span>
      <select value={minMarginPct} onChange={e => { onMinMarginChange(Number(e.target.value)); }} className={selectClass}>
        {MARGIN_PCT_OPTIONS.map(p => (<option key={p} value={p}>أقل من {String(p)}%</option>))}
      </select>
    </label>
  );
};

const IntelToolbar: React.FC<{
  activeTab: IntelSubTab;
  onTabChange: (tab: IntelSubTab) => void;
  reorderCount: number;
  deadCount: number;
  marginCount: number;
  lookbackDays: number;
  deadStockDays: number;
  minMarginPct: number;
  onLookbackChange: (v: number) => void;
  onDeadDaysChange: (v: number) => void;
  onMinMarginChange: (v: number) => void;
  canExport: boolean;
  onExport: () => void;
  isFetching: boolean;
  onRefresh: () => void;
}> = props => (
  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-2.5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
    <div className="flex flex-wrap items-center gap-1.5">
      <TabButton active={props.activeTab === 'reorder'} activeClass="bg-amber-600 text-white shadow-xs" icon={<AlertTriangle size={13} />} label="نقاط إعادة الطلب" count={props.reorderCount} onClick={() => { props.onTabChange('reorder'); }} />
      <TabButton active={props.activeTab === 'dead_stock'} activeClass="bg-rose-600 text-white shadow-xs" icon={<Archive size={13} />} label="المخزون الراكد" count={props.deadCount} onClick={() => { props.onTabChange('dead_stock'); }} />
      <TabButton active={props.activeTab === 'margins'} activeClass="bg-indigo-600 text-white shadow-xs" icon={<Percent size={13} />} label="تنبيهات الهامش" count={props.marginCount} onClick={() => { props.onTabChange('margins'); }} />
    </div>
    <div className="flex flex-wrap items-center gap-2">
      <IntelPeriodSelect
        activeTab={props.activeTab}
        lookbackDays={props.lookbackDays}
        deadStockDays={props.deadStockDays}
        minMarginPct={props.minMarginPct}
        onLookbackChange={props.onLookbackChange}
        onDeadDaysChange={props.onDeadDaysChange}
        onMinMarginChange={props.onMinMarginChange}
      />
      <button type="button" onClick={props.onExport} disabled={!props.canExport} className="inline-flex h-7 items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 text-[11px] font-extrabold text-emerald-700 transition-colors hover:bg-emerald-100 disabled:opacity-40 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
        <Download size={12} />
        <span>تصدير Excel</span>
      </button>
      <button type="button" onClick={props.onRefresh} className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-600 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300" title="تحديث التحليلات" aria-label="تحديث">
        <RefreshCw size={13} className={cn(props.isFetching && 'animate-spin')} />
      </button>
    </div>
  </div>
);

const TableStateRow: React.FC<{ colSpan: number; text: string; className: string }> = ({ colSpan, text, className }) => (
  <tr><td colSpan={colSpan} className={cn('py-10 text-center font-bold', className)}>{text}</td></tr>
);

const ReorderAlertsTable: React.FC<{
  items: ReorderAlertItem[];
  lookbackDays: number;
  baseCurrency: string;
  isLoading: boolean;
  isError: boolean;
}> = ({ items, lookbackDays, baseCurrency, isLoading, isError }) => (
  <div className="overflow-x-auto">
    <table className="w-full text-right text-xs">
      <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-extrabold text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
        <tr>
          <th className="px-3 py-2">SKU</th>
          <th className="px-3 py-2">رقم OEM</th>
          <th className="px-3 py-2">الصنف</th>
          <th className="px-3 py-2 text-center">المتاح</th>
          <th className="px-3 py-2 text-center">مبيعات ({String(lookbackDays)}ي)</th>
          <th className="px-3 py-2 text-left">إيراد الفترة</th>
          <th className="px-3 py-2 text-center">المقترح طلبه (30ي)</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
        {isLoading ? (
          <TableStateRow colSpan={7} text="جاري تحليل سرعة الطلب والمخزون..." className="text-slate-400" />
        ) : isError ? (
          <TableStateRow colSpan={7} text="تعذر تحميل تنبيهات إعادة الطلب من الخادم — يرجى المحاولة مرة أخرى" className="text-rose-600 dark:text-rose-400" />
        ) : items.length === 0 ? (
          <TableStateRow colSpan={7} text="ممتاز — لا توجد أصناف عالية الطلب نفدت حالياً" className="text-emerald-600" />
        ) : (
          items.map(item => (
            <tr key={item.product_id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
              <td className="px-3 py-2 font-mono text-[11px] font-bold text-slate-500">{item.sku}</td>
              <td className="px-3 py-2 font-mono text-[11px] font-bold text-blue-600 dark:text-blue-400">{item.part_number ?? '—'}</td>
              <td className="px-3 py-2 font-bold text-slate-900 dark:text-slate-100">{item.name_ar}</td>
              <td className="px-3 py-2 text-center"><span className="rounded-md bg-rose-50 px-2 py-0.5 font-mono text-[11px] font-black text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">{item.avail_qty}</span></td>
              <td className="px-3 py-2 text-center font-mono font-bold text-slate-700 dark:text-slate-200">{formatNumberDisplay(item.net_qty_lookback)}</td>
              <td dir="ltr" className="px-3 py-2 text-left font-mono font-bold text-emerald-600 dark:text-emerald-400">{formatCurrency(item.net_rev_lookback, baseCurrency)}</td>
              <td className="px-3 py-2 text-center"><span className="inline-flex rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 font-mono text-[11px] font-black text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300">+{formatNumberDisplay(item.suggested_order_qty)}</span></td>
            </tr>
          ))
        )}
      </tbody>
    </table>
  </div>
);

const DeadStockTable: React.FC<{
  items: DeadStockItem[];
  deadStockDays: number;
  baseCurrency: string;
  isLoading: boolean;
  isError: boolean;
}> = ({ items, deadStockDays, baseCurrency, isLoading, isError }) => (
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
        {isLoading ? (
          <TableStateRow colSpan={7} text="جاري فحص المخزون الراكد..." className="text-slate-400" />
        ) : isError ? (
          <TableStateRow colSpan={7} text="تعذر تحميل بيانات المخزون الراكد من الخادم — يرجى المحاولة مرة أخرى" className="text-rose-600 dark:text-rose-400" />
        ) : items.length === 0 ? (
          <TableStateRow colSpan={7} text={`لا يوجد مخزون راكد تجاوز ${String(deadStockDays)} يوماً`} className="text-emerald-600" />
        ) : (
          items.map(item => (
            <tr key={item.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
              <td className="px-3 py-2 font-mono text-[11px] font-bold text-slate-500">{item.sku}</td>
              <td className="px-3 py-2 font-mono text-[11px] font-bold text-blue-600 dark:text-blue-400">{item.part_number ?? '—'}</td>
              <td className="px-3 py-2 font-bold text-slate-900 dark:text-slate-100">{item.name_ar}</td>
              <td className="px-3 py-2 text-center font-mono font-bold">{formatNumberDisplay(item.stock_quantity)}</td>
              <td dir="ltr" className="px-3 py-2 text-left font-mono text-slate-600 dark:text-slate-300">{formatCurrency(item.cost_price, baseCurrency)}</td>
              <td dir="ltr" className="px-3 py-2 text-left font-mono font-black text-rose-600 dark:text-rose-400">{formatCurrency(item.total_value, baseCurrency)}</td>
              <td className="px-3 py-2 text-center text-[11px] font-bold text-slate-500">
                {item.last_sale_date !== null && item.last_sale_date !== ''
                  ? `${item.last_sale_date} (${String(item.days_since_last_sale ?? 0)}ي)`
                  : 'لم يُبع أبداً'}
              </td>
            </tr>
          ))
        )}
      </tbody>
    </table>
  </div>
);

const MarginAlertsTable: React.FC<{
  items: MarginAlertItem[];
  minMarginPct: number;
  baseCurrency: string;
  isLoading: boolean;
  isError: boolean;
}> = ({ items, minMarginPct, baseCurrency, isLoading, isError }) => (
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
        {isLoading ? (
          <TableStateRow colSpan={8} text="جاري فحص هوامش الربح والتسعير..." className="text-slate-400" />
        ) : isError ? (
          <TableStateRow colSpan={8} text="تعذر تحميل تنبيهات الهامش من الخادم — يرجى المحاولة مرة أخرى" className="text-rose-600 dark:text-rose-400" />
        ) : items.length === 0 ? (
          <TableStateRow colSpan={8} text={`جميع الأصناف المفحوصة تحقق هامش ربح ≥ ${String(minMarginPct)}%`} className="text-emerald-600" />
        ) : (
          items.map(item => {
            const meta = SEVERITY_META.get(item.severity) ?? DEFAULT_SEVERITY;
            return (
              <tr key={item.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                <td className="px-3 py-2 font-mono text-[11px] font-bold text-slate-500">{item.sku}</td>
                <td className="px-3 py-2 font-bold text-slate-900 dark:text-slate-100">{item.name_ar}</td>
                <td className="px-3 py-2 text-slate-500">{item.brand ?? '—'}</td>
                <td dir="ltr" className="px-3 py-2 text-left font-mono text-slate-600 dark:text-slate-300">{formatCurrency(item.cost_price, baseCurrency)}</td>
                <td dir="ltr" className="px-3 py-2 text-left font-mono font-bold text-slate-800 dark:text-slate-100">{formatCurrency(item.sale_price, baseCurrency)}</td>
                <td dir="ltr" className={cn('px-3 py-2 text-left font-mono font-bold', item.profit_per_unit < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-amber-600 dark:text-amber-400')}>{formatCurrency(item.profit_per_unit, baseCurrency)}</td>
                <td dir="ltr" className="px-3 py-2 text-center font-mono font-black">{item.margin_pct}%</td>
                <td className="px-3 py-2 text-center"><span className={cn('inline-block rounded-full border px-2 py-0.5 text-[10px] font-extrabold', meta.className)}>{meta.label}</span></td>
              </tr>
            );
          })
        )}
      </tbody>
    </table>
  </div>
);

const runIntelExport = (
  activeTab: IntelSubTab,
  intel: ReturnType<typeof useInventoryIntelligence>,
  opts: { lookbackDays: number; deadStockDays: number; minMarginPct: number }
): void => {
  const alerts = intel.summary?.top_alerts ?? [];
  if (activeTab === 'reorder' && alerts.length > 0) exportReorderExcel(alerts, opts.lookbackDays);
  if (activeTab === 'dead_stock' && intel.deadStock.length > 0) exportDeadStockExcel(intel.deadStock, opts.deadStockDays);
  if (activeTab === 'margins' && intel.marginAlerts.length > 0) exportMarginsExcel(intel.marginAlerts, opts.minMarginPct);
};

const canExportIntelTab = (activeTab: IntelSubTab, intel: ReturnType<typeof useInventoryIntelligence>): boolean => {
  if (activeTab === 'reorder') return (intel.summary?.top_alerts.length ?? 0) > 0;
  if (activeTab === 'dead_stock') return intel.deadStock.length > 0;
  return intel.marginAlerts.length > 0;
};

const IntelActiveTable: React.FC<{
  activeTab: IntelSubTab;
  intel: ReturnType<typeof useInventoryIntelligence>;
  baseCurrency: string;
  lookbackDays: number;
  deadStockDays: number;
  minMarginPct: number;
}> = ({ activeTab, intel, baseCurrency, lookbackDays, deadStockDays, minMarginPct }) => (
  <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
    {activeTab === 'reorder' && <ReorderAlertsTable items={intel.summary?.top_alerts ?? []} lookbackDays={lookbackDays} baseCurrency={baseCurrency} isLoading={intel.isLoadingSummary} isError={intel.isErrorSummary} />}
    {activeTab === 'dead_stock' && <DeadStockTable items={intel.deadStock} deadStockDays={deadStockDays} baseCurrency={baseCurrency} isLoading={intel.isLoadingDeadStock} isError={intel.isErrorDeadStock} />}
    {activeTab === 'margins' && <MarginAlertsTable items={intel.marginAlerts} minMarginPct={minMarginPct} baseCurrency={baseCurrency} isLoading={intel.isLoadingMarginAlerts} isError={intel.isErrorMarginAlerts} />}
  </div>
);

export const InventoryIntelligenceView: React.FC = () => {
  const [activeTab, setActiveTab] = useState<IntelSubTab>('reorder');
  const [lookbackDays, setLookbackDays] = useState<number>(90);
  const [deadStockDays, setDeadStockDays] = useState<number>(90);
  const [minMarginPct, setMinMarginPct] = useState<number>(10);
  const intel = useInventoryIntelligence({ lookbackDays, deadStockDays, minMarginPct });
  const baseCurrency = intel.summary?.base_currency ?? 'SAR';

  return (
    <div className="space-y-3">
      <IntelKpiStrip
        summary={intel.summary}
        baseCurrency={baseCurrency}
        reorderAlertTotalCount={intel.reorderAlertTotalCount}
        deadStockDays={deadStockDays}
        deadStockSummary={intel.deadStockSummary}
        marginTotals={intel.marginTotals}
        isLoadingSummary={intel.isLoadingSummary}
        isLoadingDeadStock={intel.isLoadingDeadStock}
        isLoadingMarginAlerts={intel.isLoadingMarginAlerts}
        isErrorSummary={intel.isErrorSummary}
        isErrorDeadStock={intel.isErrorDeadStock}
        isErrorMarginAlerts={intel.isErrorMarginAlerts}
      />
      <IntelToolbar
        activeTab={activeTab}
        onTabChange={setActiveTab}
        reorderCount={intel.reorderAlertTotalCount}
        deadCount={intel.deadStock.length}
        marginCount={intel.marginTotals.totalAlerts}
        lookbackDays={lookbackDays}
        deadStockDays={deadStockDays}
        minMarginPct={minMarginPct}
        onLookbackChange={setLookbackDays}
        onDeadDaysChange={setDeadStockDays}
        onMinMarginChange={setMinMarginPct}
        canExport={canExportIntelTab(activeTab, intel)}
        onExport={() => { runIntelExport(activeTab, intel, { lookbackDays, deadStockDays, minMarginPct }); }}
        isFetching={intel.isFetching}
        onRefresh={() => { void intel.refetchAll(); }}
      />
      <IntelActiveTable activeTab={activeTab} intel={intel} baseCurrency={baseCurrency} lookbackDays={lookbackDays} deadStockDays={deadStockDays} minMarginPct={minMarginPct} />
    </div>
  );
};

export default InventoryIntelligenceView;
