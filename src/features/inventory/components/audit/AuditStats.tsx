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
import { formatNumberDisplay, cn } from '../../../../core/utils';
import { formatLocalDate } from '../../../../core/utils/dateUtils';
import { firstFilled } from '../../utils/valueCoercion';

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

type StatTone = 'blue' | 'emerald' | 'amber' | 'rose' | 'neutral';

const TONE_CLASSES: Record<StatTone, { border: string; iconBg: string; iconText: string }> = {
  blue: {
    border: 'border-l-blue-500',
    iconBg: 'bg-blue-50 dark:bg-blue-950/50',
    iconText: 'text-blue-600 dark:text-blue-400',
  },
  emerald: {
    border: 'border-l-emerald-500',
    iconBg: 'bg-emerald-50 dark:bg-emerald-950/50',
    iconText: 'text-emerald-600 dark:text-emerald-400',
  },
  amber: {
    border: 'border-l-amber-500',
    iconBg: 'bg-amber-50 dark:bg-amber-950/50',
    iconText: 'text-amber-600 dark:text-amber-400',
  },
  rose: {
    border: 'border-l-rose-500',
    iconBg: 'bg-rose-50 dark:bg-rose-950/50',
    iconText: 'text-rose-600 dark:text-rose-400',
  },
  neutral: {
    border: 'border-l-slate-400',
    iconBg: 'bg-slate-100 dark:bg-slate-800',
    iconText: 'text-slate-500 dark:text-slate-400',
  },
};

interface StatBoxProps {
  icon: LucideIcon;
  label: string;
  value: number;
  tone: StatTone;
  formattedValue?: string;
}

const StatBox: React.FC<StatBoxProps> = ({ icon: Icon, label, value, tone, formattedValue }) => {
  const cls = TONE_CLASSES[tone];
  return (
    <div
      className={cn(
        'flex min-w-0 items-center gap-2 border-l border-gray-200/70 bg-[var(--app-surface)]/80 p-2 backdrop-blur-md transition-all hover:bg-[var(--app-surface)] dark:border-slate-800 sm:gap-3 sm:border-l-4 sm:p-3',
        cls.border
      )}
    >
      <div className={cn('hidden shrink-0 rounded-lg p-1.5 sm:block sm:p-2', cls.iconBg)}>
        <Icon size={14} className={cn(cls.iconText, 'sm:h-5 sm:w-5')} />
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[10px] font-black uppercase tracking-tighter text-gray-500 dark:text-slate-400 sm:text-[11px] sm:tracking-wider">
          {label}
        </p>
        <h4 className="truncate font-mono text-xs font-black leading-tight text-gray-900 dark:text-white sm:text-xl">
          {formattedValue ?? formatNumberDisplay(value)}
        </h4>
      </div>
    </div>
  );
};

const AuditStats: React.FC<Props> = ({ stats, session }) => {
  const hasValue = stats.discrepancyValue !== undefined;
  const rawVal = stats.discrepancyValue ?? 0;
  const val = Number.isFinite(rawVal) ? rawVal : 0;
  const currencyLabel = firstFilled(stats.currency, 'ر.س');
  const valFormatted = `${val > 0 ? '+' : ''}${formatNumberDisplay(val)} ${currencyLabel}`;
  const valTone: StatTone = val > 0 ? 'emerald' : val < 0 ? 'rose' : 'neutral';
  const warehouseLabel = firstFilled(
    session.warehouse_name,
    session.warehouses?.name_ar,
    'غير محدد'
  );
  const startedAt = firstFilled(session.created_at);

  return (
    <div
      className={cn(
        'grid grid-cols-2 overflow-hidden rounded-xl border border-gray-200/60 bg-[var(--app-surface)] shadow-sm dark:border-slate-800 sm:grid-cols-3 sm:rounded-2xl',
        hasValue ? 'lg:grid-cols-6' : 'lg:grid-cols-5'
      )}
    >
      <div className="col-span-2 flex items-center justify-between border-b border-gray-200/70 bg-gray-50/70 px-3 py-2 dark:border-slate-800 dark:bg-slate-950/60 sm:col-span-3 lg:col-span-1 lg:flex-col lg:items-start lg:justify-center lg:border-b-0 lg:border-l lg:p-3">
        <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
          <Warehouse size={14} className="shrink-0 text-blue-500 sm:h-4 sm:w-4" />
          <h3 className="truncate text-[11px] font-black uppercase tracking-wider text-gray-700 dark:text-slate-200 sm:text-xs">
            {warehouseLabel}
          </h3>
        </div>
        <p className="shrink-0 text-[10px] font-bold text-gray-500 dark:text-slate-400 lg:mt-1">
          بدء: {startedAt ? formatLocalDate(startedAt) : '—'}
        </p>
      </div>
      <StatBox icon={Layers} label="الإجمالي" value={stats.total} tone="blue" />
      <StatBox icon={ScanLine} label="مجرود" value={stats.counted} tone="emerald" />
      <StatBox icon={Clock} label="المتبقي" value={stats.pending} tone="amber" />
      <StatBox
        icon={AlertTriangle}
        label="أصناف بها فرق"
        value={stats.discrepancies}
        tone="rose"
      />
      {hasValue && (
        <StatBox
          icon={Coins}
          label="صافي الأثر المالي"
          value={val}
          formattedValue={valFormatted}
          tone={valTone}
        />
      )}
    </div>
  );
};

export default React.memo(AuditStats);
