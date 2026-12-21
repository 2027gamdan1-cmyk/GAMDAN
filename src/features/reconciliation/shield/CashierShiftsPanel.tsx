import { type FC, useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Clock, Lock, Play, Printer, RefreshCcw, Wallet } from 'lucide-react';
import { useAuthStore } from '@/features/auth/store';
import { useBranchFilter } from '@/features/branches/hooks/useBranchFilter';
import { useFeedbackStore } from '@/features/feedback/store';
import {
  closeCashierShift,
  fetchCashierShifts,
  fetchShiftLiveSummary,
  openCashierShift,
  type CashierShiftRow,
  type ShiftCurrencySummary,
  type ShiftLiveSummary,
} from './shieldApi';

const fmt = (n: number): string =>
  n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const FloatField: FC<{ label: string; value: string; onChange: (v: string) => void; type?: 'number' | 'text'; placeholder?: string }> = ({
  label,
  value,
  onChange,
  type = 'number',
  placeholder,
}) => (
  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
    {label}
    <input
      type={type}
      value={value}
      placeholder={placeholder}
      onChange={e => {
        onChange(e.target.value);
      }}
      className="mt-1 w-full rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-1.5 text-xs"
    />
  </label>
);

const OpenShiftCard: FC<{
  onOpen: (floats: Record<string, number>, notes: string) => Promise<void>;
  isBusy: boolean;
}> = ({ onOpen, isBusy }) => {
  const [sar, setSar] = useState('0');
  const [yer, setYer] = useState('0');
  const [notes, setNotes] = useState('');
  return (
    <div className="no-print rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 dark:border-emerald-900 dark:bg-emerald-950/20">
      <div className="mb-3 flex items-center gap-2 text-sm font-black text-emerald-900 dark:text-emerald-200">
        <Play size={16} />
        <span>فتح وردية كاشير جديدة</span>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <FloatField label="عهدة افتتاحية (SAR)" value={sar} onChange={setSar} />
        <FloatField label="عهدة افتتاحية (YER)" value={yer} onChange={setYer} />
        <FloatField label="ملاحظات الفتح" value={notes} onChange={setNotes} type="text" placeholder="اختياري..." />
      </div>
      <button
        type="button"
        disabled={isBusy}
        onClick={() => {
          void onOpen({ SAR: Math.max(0, Number(sar) || 0), YER: Math.max(0, Number(yer) || 0) }, notes);
        }}
        className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-black text-white hover:bg-emerald-700 disabled:opacity-50"
      >
        <Play size={14} />
        <span>{isBusy ? 'جارٍ الفتح...' : 'بدء الوردية الآن'}</span>
      </button>
    </div>
  );
};

const CurrencyRowItem: FC<{
  row: ShiftCurrencySummary;
  inputVal: string;
  isOpen: boolean;
  onChangeCounted: (currency: string, value: string) => void;
}> = ({ row, inputVal, isOpen, onChangeCounted }) => {
  const effective = isOpen && inputVal !== '' ? Number(inputVal) : row.counted_cash ?? row.expected_cash;
  const variance = effective - row.expected_cash;
  const varCls = Math.abs(variance) < 0.01 ? 'text-emerald-600' : variance < 0 ? 'text-rose-600' : 'text-amber-600';
  return (
    <tr>
      <td className="px-2.5 py-2 font-black">{row.currency_code}</td>
      <td className="px-2.5 py-2 font-mono text-[11px]">{fmt(row.opening_float)}</td>
      <td className="px-2.5 py-2 font-mono text-[11px] text-emerald-700 dark:text-emerald-300">+{fmt(row.cash_sales)}</td>
      <td className="px-2.5 py-2 font-mono text-[11px] text-rose-600">-{fmt(row.cash_returns)}</td>
      <td className="px-2.5 py-2 font-mono text-[11px] text-emerald-700 dark:text-emerald-300">+{fmt(row.cash_receipts)}</td>
      <td className="px-2.5 py-2 font-mono text-[11px] text-rose-600">-{fmt(row.cash_payments + row.cash_expenses)}</td>
      <td className="px-2.5 py-2 font-mono text-xs font-black">{fmt(row.expected_cash)}</td>
      <td className="px-2.5 py-2">
        {isOpen ? (
          <input
            type="number"
            value={inputVal}
            placeholder={fmt(row.expected_cash)}
            onChange={e => {
              onChangeCounted(row.currency_code, e.target.value);
            }}
            className="w-28 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-2 py-1 font-mono text-xs"
          />
        ) : (
          <span className="font-mono text-xs font-bold">{fmt(effective)}</span>
        )}
      </td>
      <td className={`px-2.5 py-2 font-mono text-xs font-black ${varCls}`}>{fmt(variance)}</td>
    </tr>
  );
};

const CurrencyBreakdownTable: FC<{
  counts: ShiftCurrencySummary[];
  countedInputs: Record<string, string>;
  isOpen: boolean;
  onChangeCounted: (currency: string, value: string) => void;
}> = ({ counts, countedInputs, isOpen, onChangeCounted }) => {
  const inputMap = new Map(Object.entries(countedInputs));
  return (
    <div className="no-print overflow-x-auto rounded-xl border border-[var(--app-border)]">
      <table className="w-full text-right text-xs">
        <thead className="bg-slate-50 text-[10px] font-black text-slate-600 dark:bg-slate-800/70 dark:text-slate-300">
          <tr>
            <th className="px-2.5 py-2">العملة</th>
            <th className="px-2.5 py-2">عهدة الفتح</th>
            <th className="px-2.5 py-2">مبيعات نقدية</th>
            <th className="px-2.5 py-2">مرتجع نقدي</th>
            <th className="px-2.5 py-2">قبض نقدي</th>
            <th className="px-2.5 py-2">صرف ومصروف</th>
            <th className="px-2.5 py-2">المتوقع دفترياً</th>
            <th className="px-2.5 py-2">المعدود فعلياً</th>
            <th className="px-2.5 py-2">الفرق</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[var(--app-border)]">
          {counts.map(row => (
            <CurrencyRowItem
              key={row.currency_code}
              row={row}
              inputVal={inputMap.get(row.currency_code) ?? ''}
              isOpen={isOpen}
              onChangeCounted={onChangeCounted}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
};

const ShiftCardHeader: FC<{
  summary: ShiftLiveSummary;
  onRefresh: () => void;
}> = ({ summary, onRefresh }) => {
  const isOpen = summary.shift.status === 'open';
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div>
        <div className="flex items-center gap-2 text-sm font-black text-slate-900 dark:text-white">
          <span>{summary.shift.shift_number}</span>
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] font-black ${
              isOpen
                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                : 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
            }`}
          >
            {isOpen ? 'وردية مفتوحة' : 'مغلقة (Z-Report)'}
          </span>
        </div>
        <div className="mt-0.5 flex flex-wrap gap-3 text-[11px] font-bold text-slate-600 dark:text-slate-400">
          <span>المبيعات: {String(summary.sales_count)}</span>
          <span>السندات: {String(summary.receipts_count)}</span>
          <span>المصروفات: {String(summary.expenses_count)}</span>
        </div>
      </div>
      <div className="no-print flex items-center gap-1.5">
        <button
          type="button"
          onClick={onRefresh}
          className="inline-flex items-center gap-1 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-2.5 py-1.5 text-[11px] font-bold"
        >
          <RefreshCcw size={12} /> تحديث
        </button>
        <button
          type="button"
          onClick={() => {
            window.print();
          }}
          className="inline-flex items-center gap-1 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-2.5 py-1.5 text-[11px] font-bold"
        >
          <Printer size={12} /> طباعة Z-Report
        </button>
      </div>
    </div>
  );
};

const CloseShiftBar: FC<{
  notes: string;
  isBusy: boolean;
  onNotesChange: (v: string) => void;
  onCloseClick: () => void;
}> = ({ notes, isBusy, onNotesChange, onCloseClick }) => (
  <div className="no-print flex flex-wrap items-center gap-2">
    <input
      type="text"
      value={notes}
      onChange={e => {
        onNotesChange(e.target.value);
      }}
      placeholder="ملاحظات الإقفال (سبب العجز أو الزيادة إن وجد)..."
      className="min-w-[220px] flex-1 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-1.5 text-xs"
    />
    <button
      type="button"
      disabled={isBusy}
      onClick={onCloseClick}
      className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-black text-white hover:bg-rose-700 disabled:opacity-50"
    >
      <Lock size={14} />
      <span>{isBusy ? 'جارٍ الإقفال...' : 'إقفال الوردية واعتماد Z-Report'}</span>
    </button>
  </div>
);

const ActiveShiftCard: FC<{
  summary: ShiftLiveSummary;
  onRefresh: () => Promise<void>;
  onClose: (counted: Record<string, number>, notes: string) => Promise<void>;
  isBusy: boolean;
}> = ({ summary, onRefresh, onClose, isBusy }) => {
  const [counted, setCounted] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState('');
  const isOpen = summary.shift.status === 'open';
  const handleCloseClick = (): void => {
    const rawMap = new Map(Object.entries(counted));
    const entries: Array<[string, number]> = summary.counts.map(c => {
      const raw = rawMap.get(c.currency_code);
      const parsed = raw !== undefined && raw !== '' ? Number(raw) : c.expected_cash;
      return [c.currency_code, Number.isFinite(parsed) ? Math.max(0, parsed) : c.expected_cash];
    });
    void onClose(Object.fromEntries(entries), notes);
  };
  return (
    <div className="space-y-3 rounded-xl border border-indigo-200 bg-indigo-50/40 p-3 dark:border-indigo-900 dark:bg-indigo-950/20">
      <ShiftCardHeader summary={summary} onRefresh={() => { void onRefresh(); }} />
      <CurrencyBreakdownTable
        counts={summary.counts}
        countedInputs={counted}
        isOpen={isOpen}
        onChangeCounted={(curr, val) => { setCounted(prev => ({ ...prev, [curr]: val })); }}
      />
      {isOpen && (
        <CloseShiftBar notes={notes} isBusy={isBusy} onNotesChange={setNotes} onCloseClick={handleCloseClick} />
      )}
    </div>
  );
};

const ShiftsHistoryTable: FC<{
  shifts: CashierShiftRow[];
  onInspect: (id: string) => void;
}> = ({ shifts, onInspect }) => (
  <div className="overflow-x-auto rounded-xl border border-[var(--app-border)]">
    <table className="w-full text-right text-xs">
      <thead className="bg-slate-50 text-[10px] font-black text-slate-600 dark:bg-slate-800/70 dark:text-slate-300">
        <tr>
          <th className="px-3 py-2">رقم الوردية</th>
          <th className="px-3 py-2">الحالة</th>
          <th className="px-3 py-2">تاريخ الفتح</th>
          <th className="px-3 py-2">تاريخ الإقفال</th>
          <th className="px-3 py-2">إجراء</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-[var(--app-border)]">
        {shifts.map(sh => (
          <tr key={sh.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
            <td className="px-3 py-2 font-mono text-[11px] font-bold">{sh.shift_number}</td>
            <td className="px-3 py-2">
              {sh.status === 'open' ? (
                <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-black text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                  مفتوحة
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-black text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                  <CheckCircle2 size={10} /> مغلقة
                </span>
              )}
            </td>
            <td className="px-3 py-2 font-mono text-[11px]">
              {new Date(sh.opened_at).toLocaleString('en-GB')}
            </td>
            <td className="px-3 py-2 font-mono text-[11px]">
              {sh.closed_at !== null ? new Date(sh.closed_at).toLocaleString('en-GB') : '—'}
            </td>
            <td className="px-3 py-2">
              <button
                type="button"
                onClick={() => {
                  onInspect(sh.id);
                }}
                className="text-[11px] font-black text-indigo-600 hover:underline dark:text-indigo-400"
              >
                عرض التقرير
              </button>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

interface ShiftsController {
  shifts: CashierShiftRow[];
  selectedSummary: ShiftLiveSummary | null;
  isLoading: boolean;
  isBusy: boolean;
  hasOpenMyShift: boolean;
  setSelectedSummary: (s: ShiftLiveSummary) => void;
  handleOpenShift: (floats: Record<string, number>, notes: string) => Promise<void>;
  handleCloseShift: (counted: Record<string, number>, notes: string) => Promise<void>;
}

const loadShiftList = async (
  companyId: string,
  userId: string | undefined,
  activeBranchId: string | null
): Promise<{ list: CashierShiftRow[]; summary: ShiftLiveSummary | null }> => {
  const list = await fetchCashierShifts(companyId, activeBranchId);
  const target = list.find(s => s.status === 'open' && s.cashier_id === userId) ?? list.at(0);
  const summary = target !== undefined ? await fetchShiftLiveSummary(target.id) : null;
  return { list, summary };
};

interface ShiftExecCtx {
  companyId: string;
  activeBranchId: string | null;
  setBusy: (b: boolean) => void;
  setShifts: (fn: (prev: CashierShiftRow[]) => CashierShiftRow[]) => void;
  setSelectedSummary: (s: ShiftLiveSummary) => void;
  showToast: (msg: string, type: 'success' | 'warning' | 'error') => void;
}

const execOpenShift = async (ctx: ShiftExecCtx, floats: Record<string, number>, notes: string): Promise<void> => {
  if (ctx.companyId === '' || ctx.activeBranchId === null) {
    ctx.showToast('يرجى اختيار فرع محدد أولاً لفتح الوردية', 'warning');
    return;
  }
  ctx.setBusy(true);
  try {
    const shift = await openCashierShift({ companyId: ctx.companyId, branchId: ctx.activeBranchId, openingFloats: floats, notes });
    ctx.setSelectedSummary(await fetchShiftLiveSummary(shift.id));
    ctx.setShifts(prev => [shift, ...prev.filter(x => x.id !== shift.id)]);
    ctx.showToast('تم فتح الوردية بنجاح', 'success');
  } catch {
    ctx.showToast('تعذر فتح الوردية', 'error');
  } finally {
    ctx.setBusy(false);
  }
};

const execCloseShift = async (
  ctx: ShiftExecCtx,
  shiftId: string,
  counted: Record<string, number>,
  notes: string
): Promise<void> => {
  ctx.setBusy(true);
  try {
    const closed = await closeCashierShift({ shiftId, countedCash: counted, notes });
    ctx.setSelectedSummary(closed);
    ctx.setShifts(prev => prev.map(x => (x.id === closed.shift.id ? closed.shift : x)));
    ctx.showToast('تم إقفال الوردية واعتماد Z-Report بنجاح', 'success');
  } catch {
    ctx.showToast('تعذر إقفال الوردية', 'error');
  } finally {
    ctx.setBusy(false);
  }
};

const useShiftsController = (
  companyId: string,
  userId: string | undefined,
  activeBranchId: string | null
): ShiftsController => {
  const showToast = useFeedbackStore(s => s.showToast);
  const [shifts, setShifts] = useState<CashierShiftRow[]>([]);
  const [selectedSummary, setSelectedSummary] = useState<ShiftLiveSummary | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isBusy, setIsBusy] = useState(false);

  const loadShifts = useCallback(async (): Promise<void> => {
    if (companyId === '') return;
    setIsLoading(true);
    try {
      const { list, summary } = await loadShiftList(companyId, userId, activeBranchId);
      setShifts(list);
      setSelectedSummary(summary);
    } catch {
      showToast('تعذر تحميل بيانات الورديات', 'error');
    } finally {
      setIsLoading(false);
    }
  }, [companyId, activeBranchId, userId, showToast]);

  useEffect(() => {
    void loadShifts();
  }, [loadShifts]);

  const ctx: ShiftExecCtx = { companyId, activeBranchId, setBusy: setIsBusy, setShifts, setSelectedSummary, showToast };
  const handleOpenShift = (floats: Record<string, number>, notes: string): Promise<void> =>
    execOpenShift(ctx, floats, notes);
  const handleCloseShift = (counted: Record<string, number>, notes: string): Promise<void> =>
    selectedSummary === null ? Promise.resolve() : execCloseShift(ctx, selectedSummary.shift.id, counted, notes);
  const hasOpenMyShift = shifts.some(s => s.status === 'open' && s.cashier_id === userId);
  return { shifts, selectedSummary, isLoading, isBusy, hasOpenMyShift, setSelectedSummary, handleOpenShift, handleCloseShift };
};

const ShiftsPanelHeader: FC = () => (
  <div className="no-print flex items-center gap-2.5 border-b border-[var(--app-border)] pb-3">
    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-white">
      <Wallet size={20} />
    </div>
    <div>
      <h2 className="text-sm font-black text-slate-900 dark:text-white">
        ورديات الكاشير وتقرير الإقفال (Z-Report)
      </h2>
      <p className="text-[11px] text-slate-500 dark:text-slate-400">
        مقارنة لحظية بين الرصيد الدفتري والمعدود فعلياً في الدرج لكل عملة (SAR / YER)
      </p>
    </div>
  </div>
);

export const CashierShiftsPanel: FC = () => {
  const user = useAuthStore(s => s.user);
  const { branchId: activeBranchId } = useBranchFilter();
  const showToast = useFeedbackStore(s => s.showToast);
  const ctrl = useShiftsController(user?.company_id ?? '', user?.id, activeBranchId);
  const inspectShift = (id: string): void => {
    void fetchShiftLiveSummary(id)
      .then(ctrl.setSelectedSummary)
      .catch(() => {
        showToast('تعذر تحميل تفاصيل الوردية', 'error');
      });
  };
  return (
    <div className="space-y-3 rounded-2xl border border-[var(--app-border)] bg-[var(--app-surface)] p-4 shadow-sm">
      <ShiftsPanelHeader />
      {ctrl.isLoading ? (
        <div className="flex items-center justify-center gap-2 py-8 text-xs text-slate-500">
          <Clock size={16} className="animate-spin" />
          <span>جارٍ تحميل الورديات...</span>
        </div>
      ) : (
        <>
          {!ctrl.hasOpenMyShift && <OpenShiftCard onOpen={ctrl.handleOpenShift} isBusy={ctrl.isBusy} />}
          {ctrl.selectedSummary !== null && (
            <ActiveShiftCard
              key={ctrl.selectedSummary.shift.id}
              summary={ctrl.selectedSummary}
              isBusy={ctrl.isBusy}
              onRefresh={async () => {
                if (ctrl.selectedSummary === null) return;
                try {
                  ctrl.setSelectedSummary(await fetchShiftLiveSummary(ctrl.selectedSummary.shift.id));
                } catch {
                  showToast('تعذر تحديث ملخص الوردية', 'error');
                }
              }}
              onClose={ctrl.handleCloseShift}
            />
          )}
          {ctrl.shifts.length > 0 && (
            <ShiftsHistoryTable shifts={ctrl.shifts} onInspect={inspectShift} />
          )}
        </>
      )}
    </div>
  );
};

export default CashierShiftsPanel;
