import React from 'react';
import {
  Layers,
  ScanLine,
  Clock,
  AlertTriangle,
  Warehouse,
  Coins,
  type LucideIcon,
} from 'lucide-react';
import { formatNumberDisplay } from '../../../../core/utils';
import { formatLocalDate } from '../../../../core/utils/dateUtils';

export interface AuditSessionInfo {
  status?: string;
  created_at?: string;
  warehouse_name?: string;
  warehouses?: { name_ar?: string; name?: string } | null;
}

interface Props {
  stats: {
    total: number;
    counted: number;
    pending: number;
    discrepancies: number;
    discrepancyValue?: number;
    currency?: string;
  };
  session: AuditSessionInfo;
}

interface StatBoxProps {
  icon: LucideIcon;
  label: string;
  value: number;
  color: string;
  formattedValue?: string;
}

const StatBox: React.FC<StatBoxProps> = ({ icon: Icon, label, value, color, formattedValue }) => (
  <div
    className={`bg-[var(--app-surface)]/50 flex min-w-0 items-center gap-1 border-l p-1.5 backdrop-blur-md transition-all hover:bg-white/80 dark:hover:bg-slate-800 sm:gap-3 sm:border-l-4 sm:p-3 ${color.replace('text-', 'border-')}`}
  >
    <div
      className={`hidden shrink-0 rounded-lg bg-gray-50 p-1.5 dark:bg-slate-800 sm:block sm:p-2 ${color.replace('text-', 'bg-opacity-10')}`}
    >
      <Icon size={14} className={`${color} sm:h-5 sm:w-5`} />
    </div>
    <div className="min-w-0 flex-1">
      <p className="truncate text-[10px] font-black uppercase tracking-tighter text-gray-400 sm:text-[11px] sm:tracking-wider">
        {label}
      </p>
      <h4 className="truncate font-mono text-xs font-black leading-tight text-gray-900 dark:text-white sm:text-xl">
        {formattedValue ?? formatNumberDisplay(value)}
      </h4>
    </div>
  </div>
);

/** نص غير فارغ أو `null` — يجعل الفارغ غير صالح كقيمة معروضة. */
const nonEmptyOrNull = (value?: string | null): string | null =>
  value !== undefined && value !== null && value !== '' ? value : null;

/** يعيد النص الصالح أو البديل — بديل صريح عن `||` الذي يبتلع الفارغ بصمت. */
const pickNonEmpty = (primary: string | null | undefined, fallback: string): string =>
  nonEmptyOrNull(primary) ?? fallback;

const AuditStats: React.FC<Props> = ({ stats, session }) => {
  const hasValue = stats.discrepancyValue !== undefined;
  // [FIX — NaN] أي قيمة غير منتهية تُعرض صفراً بدل نص `NaN` في البلاطة.
  const rawVal = stats.discrepancyValue ?? 0;
  const val = Number.isFinite(rawVal) ? rawVal : 0;
  const currencyLabel = pickNonEmpty(stats.currency, 'ر.س');
  const valFormatted = `${val > 0 ? '+' : ''}${formatNumberDisplay(val)} ${currencyLabel}`;
  const valColor = val > 0 ? 'text-emerald-500' : val < 0 ? 'text-rose-500' : 'text-gray-400';
  // اسم المستودع: الأولوية لـ`warehouse_name` ثم علاقة `warehouses.name_ar`.
  const warehouseLabel = pickNonEmpty(
    session.warehouse_name,
    pickNonEmpty(session.warehouses?.name_ar, 'غير محدد')
  );
  const startedAt = nonEmptyOrNull(session.created_at);

  return (
    <div className="grid grid-cols-4 overflow-hidden rounded-xl border border-gray-200/50 bg-white/50 shadow-sm dark:border-slate-800/50 dark:bg-slate-900/50 sm:rounded-2xl sm:shadow-xl sm:shadow-gray-200/20 dark:sm:shadow-none lg:grid-cols-6">
      <div className="col-span-4 flex items-center justify-between border-b bg-gray-50/50 px-2.5 py-1.5 dark:border-slate-800 dark:bg-slate-950/50 lg:col-span-1 lg:flex-col lg:items-start lg:justify-center lg:border-b-0 lg:border-l lg:p-3">
        <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
          <Warehouse size={14} className="shrink-0 text-blue-500 sm:h-4 sm:w-4" />
          <h3 className="truncate text-[11px] font-black uppercase tracking-wider text-gray-700 dark:text-slate-300 sm:text-xs">
            {warehouseLabel}
          </h3>
        </div>
        <p className="shrink-0 text-[10px] font-bold text-gray-400 sm:text-[10px] lg:mt-1">
          بدء: {startedAt !== null ? formatLocalDate(startedAt) : '—'}
        </p>
      </div>
      <StatBox icon={Layers} label="الإجمالي" value={stats.total} color="text-blue-500" />
      <StatBox icon={ScanLine} label="المجرد" value={stats.counted} color="text-emerald-500" />
      <StatBox icon={Clock} label="المتبقي" value={stats.pending} color="text-amber-500" />
      <StatBox
        icon={AlertTriangle}
        label="أصناف بها فرق"
        value={stats.discrepancies}
        color="text-rose-500"
      />
      {hasValue && (
        <StatBox
          icon={Coins}
          label="صافي الأثر المالي"
          value={val}
          formattedValue={valFormatted}
          color={valColor}
        />
      )}
    </div>
  );
};

/** [PERF-FIX] يمنع إعادة رسم البلاطات مع كل تغيّر غير متعلّق بالإحصاءات. */
const MemoizedAuditStats = React.memo(AuditStats);

export default MemoizedAuditStats;
