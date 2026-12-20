import React, { useMemo, useState } from 'react';
import { useProfitAndLoss } from '../hooks';
import { formatCurrency, cn, formatLocalDate } from '../../../core/utils';
import {
  TrendingUp,
  TrendingDown,
  DollarSign,
  ChevronDown,
  ChevronUp,
  RefreshCw,
  Calendar,
  Package,
  Briefcase,
} from 'lucide-react';
import ShareButton from '../../../ui/common/ShareButton';
import {
  computeProfitLossWaterfall,
  resolveProfitLossPresetRange,
  type ProfitLossLineItem,
  type ProfitLossPreset,
} from '../utils/profitLossMetrics';

const PRESET_OPTIONS: Array<{ value: ProfitLossPreset; label: string }> = [
  { value: 'month', label: 'هذا الشهر' },
  { value: 'quarter', label: 'الربع الحالي' },
  { value: 'year', label: 'هذه السنة' },
  { value: 'custom', label: 'مخصص' },
];

const AccountGroupCard: React.FC<{
  title: string;
  total: number;
  items: readonly ProfitLossLineItem[];
  tone: 'emerald' | 'amber' | 'rose';
  icon: React.ReactNode;
  expanded: boolean;
  onToggleExpand: () => void;
}> = ({ title, total, items, tone, icon, expanded, onToggleExpand }) => {
  const displayed = expanded ? items : items.slice(0, 5);
  const borderClass =
    tone === 'emerald'
      ? 'border-emerald-100 bg-emerald-50/50 dark:border-emerald-900/20 dark:bg-emerald-900/10'
      : tone === 'amber'
        ? 'border-amber-100 bg-amber-50/50 dark:border-amber-900/20 dark:bg-amber-900/10'
        : 'border-rose-100 bg-rose-50/50 dark:border-rose-900/20 dark:bg-rose-900/10';
  const textClass =
    tone === 'emerald'
      ? 'text-emerald-700 dark:text-emerald-400'
      : tone === 'amber'
        ? 'text-amber-700 dark:text-amber-400'
        : 'text-rose-700 dark:text-rose-400';
  const dotClass =
    tone === 'emerald' ? 'bg-emerald-400' : tone === 'amber' ? 'bg-amber-400' : 'bg-rose-400';

  return (
    <div className="flex flex-col overflow-hidden rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] shadow-sm">
      <div className={`flex items-center justify-between border-b p-3 sm:p-3.5 ${borderClass}`}>
        <div className="flex items-center gap-2">
          <div className={`flex h-7 w-7 items-center justify-center rounded-lg ${textClass} bg-white/60 dark:bg-slate-900/40`}>
            {icon}
          </div>
          <span className={`text-xs font-bold ${textClass}`}>{title}</span>
        </div>
        <span dir="ltr" className={`font-mono text-xs font-bold sm:text-sm ${textClass}`}>
          {formatCurrency(total)}
        </span>
      </div>

      <div className="flex-1 space-y-1.5 p-3 sm:p-3.5">
        {displayed.length === 0 ? (
          <p className="py-4 text-center text-[11px] font-bold text-slate-400">
            لا توجد حركات خلال هذه الفترة
          </p>
        ) : (
          displayed.map(item => (
            <div
              key={item.id}
              className="flex items-center justify-between rounded-lg px-2 py-1.5 transition-colors hover:bg-[var(--app-surface-hover)]"
            >
              <div className="flex min-w-0 items-center gap-2">
                <div className={`h-1.5 w-1.5 shrink-0 rounded-full ${dotClass}`} />
                <span className="truncate text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {item.name}
                </span>
              </div>
              <span
                dir="ltr"
                className={`font-mono text-xs font-bold ${
                  item.netBalance < 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-slate-800 dark:text-slate-100'
                }`}
              >
                {item.netBalance < 0 ? '-' : ''}
                {formatCurrency(Math.abs(item.netBalance))}
              </span>
            </div>
          ))
        )}
      </div>

      {items.length > 5 && (
        <div className="border-t border-[var(--app-border)] p-2">
          <button
            type="button"
            onClick={onToggleExpand}
            className={`flex min-h-[34px] w-full items-center justify-center gap-1 text-xs font-bold ${textClass}`}
          >
            {expanded ? (
              <>
                <ChevronUp size={14} /> عرض ملخص
              </>
            ) : (
              <>
                <ChevronDown size={14} /> عرض الكل ({items.length})
              </>
            )}
          </button>
        </div>
      )}
    </div>
  );
};

const ProfitLossView: React.FC = () => {
  const initialRange = useMemo(() => resolveProfitLossPresetRange('year'), []);
  const [preset, setPreset] = useState<ProfitLossPreset>('year');
  const [fromDate, setFromDate] = useState(initialRange.fromDate);
  const [toDate, setToDate] = useState(initialRange.toDate);
  const [showAllRevenues, setShowAllRevenues] = useState(false);
  const [showAllCogs, setShowAllCogs] = useState(false);
  const [showAllOpEx, setShowAllOpEx] = useState(false);

  const { data, isLoading, isError, refetch } = useProfitAndLoss(fromDate, toDate);

  const handlePresetChange = (next: ProfitLossPreset) => {
    setPreset(next);
    if (next !== 'custom') {
      const range = resolveProfitLossPresetRange(next);
      setFromDate(range.fromDate);
      setToDate(range.toDate);
    }
  };

  const waterfall = useMemo(
    () =>
      computeProfitLossWaterfall({
        revenues: data?.revenues ?? [],
        expenses: data?.expenses ?? [],
        serverTotalRevenues: data?.totalRevenues,
        serverTotalCogs: data?.totalCogs,
        serverGrossProfit: data?.grossProfit,
        serverOperatingExpenses: data?.operatingExpenses,
        serverNetProfit: data?.netProfit,
      }),
    [data]
  );

  if (isLoading) {
    return (
      <div className="flex animate-pulse flex-col items-center justify-center p-8 max-md:gap-4 max-md:p-4 md:p-12">
        <div className="h-10 w-10 rounded-xl bg-slate-200 dark:bg-slate-800" />
        <div className="mt-2 h-4 w-40 rounded bg-slate-200 dark:bg-slate-800" />
        <p className="mt-1 text-xs text-slate-400">جاري تحليل الأداء المالي...</p>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="flex flex-col items-center justify-center p-8 text-center max-md:gap-4 max-md:p-4 md:p-12">
        <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-rose-100 dark:bg-rose-900/30">
          <TrendingDown size={20} className="text-rose-500" />
        </div>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
          تعذر تحميل البيانات المالية
        </p>
        <button
          type="button"
          onClick={() => void refetch()}
          className="mt-3 flex min-h-[38px] items-center gap-2 rounded-lg bg-rose-500 px-4 py-2 text-xs font-bold text-white transition-all hover:bg-rose-600 active:scale-95"
        >
          <RefreshCw size={14} /> إعادة المحاولة
        </button>
      </div>
    );
  }

  const isProfit = waterfall.netProfit >= 0;
  const netProfitMagnitude = Math.abs(waterfall.netProfit);
  const reportDate = formatLocalDate(new Date());

  return (
    <div className="animate-in fade-in slide-in-from-bottom-4 space-y-4 pb-6 duration-700">
      {/* Period Selector Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3 shadow-sm">
        <div className="flex flex-wrap items-center gap-1.5">
          <Calendar size={15} className="ml-1 text-slate-400" />
          {PRESET_OPTIONS.map(opt => (
            <button
              key={opt.value}
              type="button"
              onClick={() => handlePresetChange(opt.value)}
              className={cn(
                'rounded-lg px-3 py-1.5 text-xs font-bold transition-colors',
                preset === opt.value
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'bg-[var(--app-surface-hover)] text-[var(--app-text-secondary)] hover:text-[var(--app-text)]'
              )}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <input
            type="date"
            aria-label="من تاريخ"
            value={fromDate}
            onChange={e => {
              setPreset('custom');
              setFromDate(e.target.value);
            }}
            className="h-8 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface-hover)] px-2 font-mono text-[11px] font-bold text-[var(--app-text)] outline-none focus:border-blue-500"
          />
          <span className="text-[11px] font-bold text-slate-400">إلى</span>
          <input
            type="date"
            aria-label="إلى تاريخ"
            value={toDate}
            onChange={e => {
              setPreset('custom');
              setToDate(e.target.value);
            }}
            className="h-8 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface-hover)] px-2 font-mono text-[11px] font-bold text-[var(--app-text)] outline-none focus:border-blue-500"
          />
        </div>
      </div>

      {/* Hero Net Profit Card */}
      <div
        className={cn(
          'flex flex-col items-stretch justify-between gap-4 rounded-xl border p-4 shadow-sm sm:flex-row sm:items-center sm:p-5',
          isProfit ? 'border-emerald-500/20 bg-emerald-500/5' : 'border-rose-500/20 bg-rose-500/5'
        )}
      >
        <div className="flex items-center gap-3 sm:gap-4">
          <div
            className={cn(
              'flex items-center justify-center rounded-xl p-3 text-white shadow-sm',
              isProfit ? 'bg-emerald-600' : 'bg-rose-600'
            )}
          >
            <DollarSign size={24} />
          </div>
          <div>
            <h2 className="mb-0.5 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {isProfit ? 'صافي أرباح المنشأة' : 'صافي خسائر المنشأة'}
            </h2>
            <p
              dir="ltr"
              className={cn(
                'font-mono text-2xl font-bold tracking-tight sm:text-3xl',
                isProfit
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-rose-600 dark:text-rose-400'
              )}
            >
              {formatCurrency(netProfitMagnitude)}
            </p>
            <p className="mt-0.5 text-[10px] font-semibold text-slate-400">
              الفترة: {fromDate} إلى {toDate} — محدث تلقائياً وفق القيود المرحلة
            </p>
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-[var(--app-border)] pt-3 sm:justify-end sm:border-t-0 sm:pt-0">
          <div className="border-[var(--app-border)] text-right sm:border-l sm:pl-4">
            <p className="mb-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              صافي الهامش
            </p>
            <p
              dir="ltr"
              className={cn(
                'font-mono text-base font-bold',
                isProfit
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-rose-600 dark:text-rose-400'
              )}
            >
              {waterfall.netMarginPct}%
            </p>
          </div>
          <ShareButton
            size="md"
            eventType="profit_loss"
            title="مشاركة تقرير الأداء المالي"
            className="rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-1.5 text-xs font-bold text-slate-700 transition-colors hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
            message={`📊 قائمة الدخل (الأرباح والخسائر) - سبارك\n━━━━━━━━━━━━━━\n📅 الفترة: ${fromDate} إلى ${toDate}\n📗 إجمالي الإيرادات: ${formatCurrency(waterfall.totalRevenues)}\n📦 تكلفة البضاعة المباعة: ${formatCurrency(waterfall.totalCogs)}\n💎 مجمل الربح: ${formatCurrency(waterfall.grossProfit)} (${waterfall.grossMarginPct}%)\n💼 المصروفات التشغيلية: ${formatCurrency(waterfall.operatingExpenses)}\n${isProfit ? '✅' : '🔴'} صافي ${isProfit ? 'الربح' : 'الخسارة'}: ${formatCurrency(netProfitMagnitude)} (${waterfall.netMarginPct}%)\n🗓️ تاريخ التقرير: ${reportDate}`}
          />
        </div>
      </div>

      {/* 5-Card Financial Waterfall KPI Strip */}
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-5">
        <div className="rounded-xl border border-emerald-500/20 bg-[var(--app-surface)] p-3">
          <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
            1. الإيرادات
          </span>
          <p dir="ltr" className="mt-1 font-mono text-sm font-black text-[var(--app-text)]">
            {formatCurrency(waterfall.totalRevenues)}
          </p>
        </div>

        <div className="rounded-xl border border-amber-500/20 bg-[var(--app-surface)] p-3">
          <span className="text-[10px] font-bold text-amber-700 dark:text-amber-400">
            2. تكلفة المبيعات (COGS)
          </span>
          <p dir="ltr" className="mt-1 font-mono text-sm font-black text-[var(--app-text)]">
            {formatCurrency(waterfall.totalCogs)}
          </p>
        </div>

        <div className="rounded-xl border border-blue-500/20 bg-blue-500/5 p-3">
          <span className="text-[10px] font-bold text-blue-700 dark:text-blue-400">
            3. مجمل الربح ({waterfall.grossMarginPct}%)
          </span>
          <p dir="ltr" className="mt-1 font-mono text-sm font-black text-blue-700 dark:text-blue-300">
            {formatCurrency(waterfall.grossProfit)}
          </p>
        </div>

        <div className="rounded-xl border border-rose-500/20 bg-[var(--app-surface)] p-3">
          <span className="text-[10px] font-bold text-rose-600 dark:text-rose-400">
            4. المصروفات التشغيلية
          </span>
          <p dir="ltr" className="mt-1 font-mono text-sm font-black text-[var(--app-text)]">
            {formatCurrency(waterfall.operatingExpenses)}
          </p>
        </div>

        <div
          className={cn(
            'col-span-2 rounded-xl border p-3 lg:col-span-1',
            isProfit
              ? 'border-emerald-500/30 bg-emerald-500/10'
              : 'border-rose-500/30 bg-rose-500/10'
          )}
        >
          <span
            className={cn(
              'text-[10px] font-bold',
              isProfit
                ? 'text-emerald-700 dark:text-emerald-300'
                : 'text-rose-700 dark:text-rose-300'
            )}
          >
            5. صافي {isProfit ? 'الربح' : 'الخسارة'} ({waterfall.netMarginPct}%)
          </span>
          <p
            dir="ltr"
            className={cn(
              'mt-1 font-mono text-sm font-black',
              isProfit
                ? 'text-emerald-700 dark:text-emerald-300'
                : 'text-rose-700 dark:text-rose-300'
            )}
          >
            {formatCurrency(waterfall.netProfit)}
          </p>
        </div>
      </div>

      {/* 3-Column Detailed Breakdown */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <AccountGroupCard
          title="تحليل الإيرادات"
          total={waterfall.totalRevenues}
          items={data?.revenues ?? []}
          tone="emerald"
          icon={<TrendingUp size={14} />}
          expanded={showAllRevenues}
          onToggleExpand={() => setShowAllRevenues(prev => !prev)}
        />
        <AccountGroupCard
          title="تكلفة البضاعة المباعة (COGS)"
          total={waterfall.totalCogs}
          items={waterfall.cogsItems}
          tone="amber"
          icon={<Package size={14} />}
          expanded={showAllCogs}
          onToggleExpand={() => setShowAllCogs(prev => !prev)}
        />
        <AccountGroupCard
          title="المصروفات التشغيلية والإدارية"
          total={waterfall.operatingExpenses}
          items={waterfall.operatingItems}
          tone="rose"
          icon={<Briefcase size={14} />}
          expanded={showAllOpEx}
          onToggleExpand={() => setShowAllOpEx(prev => !prev)}
        />
      </div>
    </div>
  );
};

export default ProfitLossView;
