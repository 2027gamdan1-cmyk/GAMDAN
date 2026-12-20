import React from 'react';
import { Search, X } from 'lucide-react';

export interface OutboxToolbarProps {
  statusFilter: string;
  onStatusFilterChange: (value: string) => void;
  channelFilter: string;
  onChannelFilterChange: (value: string) => void;
  searchTerm: string;
  onSearchTermChange: (value: string) => void;
  failedCount: number;
  visibleCount: number;
  todayCount: number;
}

const STATUS_FILTERS: Array<{ value: string; label: string }> = [
  { value: '', label: 'الكل' },
  { value: 'sent', label: 'مرسلة' },
  { value: 'failed', label: 'فاشلة' },
  { value: 'cancelled', label: 'ملغاة' },
];

const CHANNEL_FILTERS: Array<{ value: string; label: string }> = [
  { value: '', label: 'كل القنوات' },
  { value: 'whatsapp', label: 'واتساب' },
  { value: 'sms', label: 'SMS' },
];

export const OutboxToolbar: React.FC<OutboxToolbarProps> = ({
  statusFilter,
  onStatusFilterChange,
  channelFilter,
  onChannelFilterChange,
  searchTerm,
  onSearchTermChange,
  failedCount,
  visibleCount,
  todayCount,
}) => {
  return (
    <div className="space-y-2.5 rounded-2xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3 shadow-sm max-md:p-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {STATUS_FILTERS.map(f => (
            <button
              key={f.value}
              type="button"
              onClick={() => onStatusFilterChange(f.value)}
              className={`rounded-xl px-3 py-1.5 text-xs font-bold transition-all max-md:px-2.5 ${
                statusFilter === f.value
                  ? 'bg-blue-600 text-white shadow-md shadow-blue-600/20'
                  : 'text-[var(--app-text-secondary)] hover:bg-[var(--app-surface-hover)]'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[10px] font-bold">
          <span className="rounded-lg bg-slate-100 px-2 py-1 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
            المعروض: {visibleCount}
          </span>
          <span className="rounded-lg bg-emerald-50 px-2 py-1 text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-300">
            اليوم: {todayCount}
          </span>
          <span
            className="rounded-lg bg-rose-50 px-2 py-1 text-rose-700 dark:bg-rose-950/30 dark:text-rose-300"
            title="إجمالي الرسائل الفاشلة في سجل المنشأة (لا يتأثر بفلتر الحالة المعروض)"
          >
            فاشلة: {failedCount}
          </span>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[200px] flex-1">
          <Search
            size={14}
            className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[var(--app-text-secondary)]"
          />
          <input
            type="text"
            value={searchTerm}
            onChange={e => onSearchTermChange(e.target.value)}
            placeholder="بحث باسم العميل أو رقم الهاتف أو نص الرسالة..."
            className="h-9 w-full rounded-xl border border-[var(--app-border)] bg-[var(--app-surface-hover)] pl-8 pr-9 text-xs font-bold text-[var(--app-text)] outline-none transition-colors placeholder:text-[var(--app-text-secondary)] focus:border-blue-500"
          />
          {searchTerm !== '' && (
            <button
              type="button"
              onClick={() => onSearchTermChange('')}
              aria-label="مسح البحث"
              className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--app-text-secondary)] hover:text-[var(--app-text)]"
            >
              <X size={13} />
            </button>
          )}
        </div>

        <select
          value={channelFilter}
          onChange={e => onChannelFilterChange(e.target.value)}
          aria-label="تصفية حسب القناة"
          className="h-9 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface-hover)] px-3 text-xs font-bold text-[var(--app-text)] outline-none focus:border-blue-500"
        >
          {CHANNEL_FILTERS.map(ch => (
            <option key={ch.value} value={ch.value}>
              {ch.label}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
};
