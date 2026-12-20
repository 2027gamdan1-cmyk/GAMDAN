import { type FC, useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  RefreshCcw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { useAuthStore } from '@/features/auth/store';
import { useFeedbackStore } from '@/features/feedback/store';
import {
  fetchWatchdogRuns,
  runDeepConsistencyAudit,
  runWatchdogNow,
  type ConsistencyAuditResult,
  type WatchdogFinding,
  type WatchdogRunRow,
  type WatchdogSummaryMetrics,
} from './shieldApi';

const STATUS_BADGE = new Map<string, { label: string; cls: string }>([
  [
    'healthy',
    {
      label: 'سليم 100%',
      cls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
    },
  ],
  [
    'warning',
    {
      label: 'ملاحظات للمراجعة',
      cls: 'bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-300',
    },
  ],
  [
    'critical',
    {
      label: 'خلل حرج عاجل',
      cls: 'bg-rose-100 text-rose-900 dark:bg-rose-950/60 dark:text-rose-300',
    },
  ],
]);

const DEFAULT_STATUS_BADGE = {
  label: 'قيد المراجعة',
  cls: 'bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-300',
};

const METRIC_LABELS: Array<{ key: keyof WatchdogSummaryMetrics; label: string }> = [
  { key: 'unbalanced_journals', label: 'قيود غير متوازنة' },
  { key: 'net_3300', label: 'صافي جاري الفروع 3300' },
  { key: 'unpaid_cash_invoices', label: 'فواتير نقدية غير مسددة' },
  { key: 'negative_stock', label: 'مخزون سالب' },
  { key: 'zero_wac_positive_stock', label: 'تكلفة WAC صفرية' },
  { key: 'duplicate_expense_vouchers', label: 'قسائم صرف مكررة' },
  { key: 'stale_fulfillments', label: 'تسليم بيني متأخر' },
  { key: 'stale_transfer_requests', label: 'مناقلات معلقة +24س' },
  { key: 'sync_dead_letter', label: 'أخطاء مزامنة معلقة' },
];

const formatDate = (iso: string): string =>
  new Date(iso).toLocaleString('en-GB', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });

const WatchdogMetricsGrid: FC<{ summary: WatchdogSummaryMetrics }> = ({ summary }) => (
  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
    {METRIC_LABELS.map(item => {
      const val = summary[item.key] ?? 0;
      const ok = Math.abs(val) < 0.01;
      return (
        <div
          key={item.key}
          className={`rounded-xl border p-2.5 ${
            ok
              ? 'border-emerald-200 bg-emerald-50/60 dark:border-emerald-900/60 dark:bg-emerald-950/20'
              : 'border-amber-200 bg-amber-50/70 dark:border-amber-900/60 dark:bg-amber-950/20'
          }`}
        >
          <div className="text-[10px] font-bold text-slate-600 dark:text-slate-400">
            {item.label}
          </div>
          <div
            className={`mt-1 text-base font-black ${
              ok ? 'text-emerald-700 dark:text-emerald-300' : 'text-amber-700 dark:text-amber-300'
            }`}
          >
            {val.toLocaleString('en-US')}
          </div>
        </div>
      );
    })}
  </div>
);

const WatchdogFindingsList: FC<{ findings: WatchdogFinding[] }> = ({ findings }) => {
  if (findings.length === 0) {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-bold text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300">
        <CheckCircle2 size={16} />
        <span>ممتاز — لا توجد أي مخالفات محاسبية أو تشغيلية في آخر فحص.</span>
      </div>
    );
  }
  return (
    <div className="space-y-1.5">
      {findings.map(f => {
        const isCrit = f.severity === 'critical';
        return (
          <div
            key={f.code}
            className={`flex items-start gap-2 rounded-xl border p-2.5 ${
              isCrit
                ? 'border-rose-200 bg-rose-50/80 dark:border-rose-900 dark:bg-rose-950/30'
                : 'border-amber-200 bg-amber-50/70 dark:border-amber-900 dark:bg-amber-950/25'
            }`}
          >
            {isCrit ? (
              <ShieldAlert size={16} className="mt-0.5 shrink-0 text-rose-600 dark:text-rose-400" />
            ) : (
              <AlertTriangle size={16} className="mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" />
            )}
            <div className="min-w-0 flex-1">
              <div className="text-xs font-black text-slate-900 dark:text-white">{f.title}</div>
              <div className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                {f.detail}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
};

const DeepAuditCard: FC<{ result: ConsistencyAuditResult }> = ({ result }) => {
  const recVar = result.receivables?.max_variance ?? 0;
  const payVar = result.payables?.max_variance ?? 0;
  return (
    <div
      className={`rounded-xl border p-3 text-xs ${
        result.is_consistent
          ? 'border-emerald-300 bg-emerald-50/80 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200'
          : 'border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-800 dark:bg-rose-950/30 dark:text-rose-200'
      }`}
    >
      <div className="font-black">
        {result.is_consistent
          ? '✅ مطابقة الذمم والتقارير الشاملة: متسق 100%'
          : '⚠️ تم رصد تباين في المطابقة الشاملة'}
      </div>
      <div className="mt-1 flex flex-wrap gap-3 text-[11px] font-bold">
        <span>تباين العملاء: {recVar.toFixed(2)}</span>
        <span>تباين الموردين: {payVar.toFixed(2)}</span>
      </div>
    </div>
  );
};

const WatchdogHistoryTable: FC<{ runs: WatchdogRunRow[] }> = ({ runs }) => (
  <div className="overflow-x-auto rounded-xl border border-[var(--app-border)]">
    <table className="w-full text-right text-xs">
      <thead className="bg-slate-50 text-[10px] font-black text-slate-600 dark:bg-slate-800/70 dark:text-slate-300">
        <tr>
          <th className="px-3 py-2">التاريخ والوقت</th>
          <th className="px-3 py-2">المصدر</th>
          <th className="px-3 py-2">الحالة</th>
          <th className="px-3 py-2">الملاحظات</th>
          <th className="px-3 py-2">الزمن</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-[var(--app-border)]">
        {runs.map(run => {
          const badge = STATUS_BADGE.get(run.status) ?? DEFAULT_STATUS_BADGE;
          return (
            <tr key={run.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
              <td className="px-3 py-2 font-mono text-[11px]">{formatDate(run.created_at)}</td>
              <td className="px-3 py-2 text-[11px]">
                {run.trigger_source === 'cron' ? 'جدولة آلية (08:00 ص)' : 'تشغيل يدوي'}
              </td>
              <td className="px-3 py-2">
                <span className={`rounded-full px-2 py-0.5 text-[10px] font-black ${badge.cls}`}>
                  {badge.label}
                </span>
              </td>
              <td className="px-3 py-2 font-bold">{String(run.findings_count)}</td>
              <td className="px-3 py-2 font-mono text-[11px]">{String(run.duration_ms)} ms</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  </div>
);

const WatchdogHeader: FC<{
  isRunning: boolean;
  isDeepChecking: boolean;
  onRunNow: () => void;
  onDeepAudit: () => void;
}> = ({ isRunning, isDeepChecking, onRunNow, onDeepAudit }) => (
  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--app-border)] pb-3">
    <div className="flex items-center gap-2.5">
      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-600 text-white">
        <ShieldCheck size={20} />
      </div>
      <div>
        <h2 className="text-sm font-black text-slate-900 dark:text-white">
          الحارس المحاسبي والتشغيلي الآلي
        </h2>
        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          يفحص تلقائياً كل صباح (08:00 ص) توازن القيود، جاري الفروع 3300، المخزون السالب، والتزامن
        </p>
      </div>
    </div>
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        disabled={isDeepChecking}
        onClick={onDeepAudit}
        className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-black text-indigo-700 hover:bg-indigo-100 disabled:opacity-50 dark:border-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-300"
      >
        <Sparkles size={14} />
        <span>{isDeepChecking ? 'جارٍ التدقيق...' : 'مطابقة الذمم الشاملة'}</span>
      </button>
      <button
        type="button"
        disabled={isRunning}
        onClick={onRunNow}
        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-black text-white hover:bg-emerald-700 disabled:opacity-50"
      >
        <RefreshCcw size={14} className={isRunning ? 'animate-spin' : ''} />
        <span>{isRunning ? 'جارٍ الفحص...' : 'تشغيل الفحص الآن'}</span>
      </button>
    </div>
  </div>
);

const WatchdogBody: FC<{ isLoading: boolean; runs: WatchdogRunRow[] }> = ({ isLoading, runs }) => {
  if (isLoading) {
    return (
      <div className="flex items-center justify-center gap-2 py-8 text-xs text-slate-500">
        <Clock size={16} className="animate-spin" />
        <span>جارٍ تحميل سجل الفحوصات...</span>
      </div>
    );
  }
  const latest = runs.at(0);
  if (latest === undefined) {
    return (
      <div className="rounded-xl border border-dashed border-[var(--app-border)] p-6 text-center text-xs text-slate-500">
        لا توجد فحوصات مسجلة بعد — اضغط «تشغيل الفحص الآن».
      </div>
    );
  }
  const summary = latest.summary as WatchdogSummaryMetrics;
  const findings = (Array.isArray(latest.findings) ? latest.findings : []) as unknown as WatchdogFinding[];
  return (
    <>
      <WatchdogMetricsGrid summary={summary} />
      <WatchdogFindingsList findings={findings} />
      <WatchdogHistoryTable runs={runs} />
    </>
  );
};

interface WatchdogController {
  runs: WatchdogRunRow[];
  isLoading: boolean;
  isRunning: boolean;
  isDeepChecking: boolean;
  deepResult: ConsistencyAuditResult | null;
  handleRunNow: () => Promise<void>;
  handleDeepAudit: () => Promise<void>;
}

const execDeepAudit = async (
  companyId: string,
  setDeepResult: (r: ConsistencyAuditResult) => void,
  setBusy: (b: boolean) => void,
  showToast: (msg: string, type: 'success' | 'error') => void
): Promise<void> => {
  if (companyId === '') return;
  setBusy(true);
  try {
    const res = await runDeepConsistencyAudit(companyId);
    setDeepResult(res);
    showToast(res.is_consistent ? 'الذمم متسقة 100%' : 'تم رصد تباين', res.is_consistent ? 'success' : 'error');
  } catch {
    showToast('تعذر تشغيل الفحص العميق', 'error');
  } finally {
    setBusy(false);
  }
};

const useWatchdogController = (companyId: string): WatchdogController => {
  const showToast = useFeedbackStore(s => s.showToast);
  const [runs, setRuns] = useState<WatchdogRunRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRunning, setIsRunning] = useState(false);
  const [isDeepChecking, setIsDeepChecking] = useState(false);
  const [deepResult, setDeepResult] = useState<ConsistencyAuditResult | null>(null);

  const loadRuns = useCallback(async (): Promise<void> => {
    if (companyId === '') return;
    setIsLoading(true);
    try {
      setRuns(await fetchWatchdogRuns(companyId));
    } catch {
      showToast('تعذر تحميل سجل الحارس المحاسبي', 'error');
    } finally {
      setIsLoading(false);
    }
  }, [companyId, showToast]);

  useEffect(() => {
    void loadRuns();
  }, [loadRuns]);

  const handleRunNow = async (): Promise<void> => {
    if (companyId === '') return;
    setIsRunning(true);
    try {
      const latest = await runWatchdogNow(companyId);
      setRuns(prev => [latest, ...prev.slice(0, 14)]);
      const ok = latest.status === 'healthy';
      showToast(ok ? 'الفحص سليم 100%' : `تم رصد ${String(latest.findings_count)} ملاحظات`, ok ? 'success' : 'warning');
    } catch {
      showToast('تعذر تشغيل الحارس المحاسبي', 'error');
    } finally {
      setIsRunning(false);
    }
  };

  const handleDeepAudit = (): Promise<void> =>
    execDeepAudit(companyId, setDeepResult, setIsDeepChecking, showToast);

  return { runs, isLoading, isRunning, isDeepChecking, deepResult, handleRunNow, handleDeepAudit };
};

export const WatchdogPanel: FC = () => {
  const companyId = useAuthStore(s => s.user?.company_id ?? '');
  const ctrl = useWatchdogController(companyId);

  return (
    <div className="space-y-3 rounded-2xl border border-[var(--app-border)] bg-[var(--app-surface)] p-4 shadow-sm">
      <WatchdogHeader
        isRunning={ctrl.isRunning}
        isDeepChecking={ctrl.isDeepChecking}
        onRunNow={() => {
          void ctrl.handleRunNow();
        }}
        onDeepAudit={() => {
          void ctrl.handleDeepAudit();
        }}
      />
      {ctrl.deepResult !== null && <DeepAuditCard result={ctrl.deepResult} />}
      <WatchdogBody isLoading={ctrl.isLoading} runs={ctrl.runs} />
    </div>
  );
};

export default WatchdogPanel;
