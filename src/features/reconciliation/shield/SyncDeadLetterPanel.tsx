import { type FC, useCallback, useEffect, useRef, useState } from 'react';
import { AlertOctagon, CheckCircle2, Clock, RefreshCcw } from 'lucide-react';
import { getSyncDeadLetterQueue, resolveSyncDeadLetter } from './shieldApi';
import { useAuthStore } from '@/features/auth/store';
import { useFeedbackStore } from '@/features/feedback/store';
import { parseError } from '@/core/utils/errorUtils';
import type { Database } from '@/core/database.types';

type DeadLetterItem =
  Database['public']['Functions']['get_sync_dead_letter_queue']['Returns'][number];

const ENTITY_LABELS = new Map<string, string>([
  ['invoice_sale', 'فاتورة مبيعات'],
  ['invoice_purchase', 'فاتورة مشتريات'],
  ['receipt', 'سند قبض'],
  ['disbursement', 'سند صرف'],
  ['expense', 'مصروف'],
]);

const DeadLetterRow: FC<{
  item: DeadLetterItem;
  isBusy: boolean;
  onResolve: (id: number) => void;
}> = ({ item, isBusy, onResolve }) => (
  <tr className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
    <td className="px-2.5 py-2 text-[11px] font-black">
      {ENTITY_LABELS.get(item.entity) ?? item.entity}
    </td>
    <td className="px-2.5 py-2 font-mono text-[10px]">
      {item.created_at !== '' ? new Date(item.created_at).toLocaleString('en-GB') : '—'}
    </td>
    <td className="px-2.5 py-2 text-center font-mono text-[11px] font-bold">
      {String(item.attempts)}
    </td>
    <td className="max-w-[360px] break-words px-2.5 py-2 text-[11px] text-rose-700 dark:text-rose-300">
      {item.last_error ?? '—'}
    </td>
    <td className="px-2.5 py-2 text-center">
      {item.resolved ? (
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-black text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
          <CheckCircle2 size={10} /> مغلق
        </span>
      ) : (
        <button
          type="button"
          disabled={isBusy}
          onClick={() => {
            onResolve(item.id);
          }}
          className="rounded-lg bg-slate-900 px-2.5 py-1 text-[10px] font-black text-white hover:bg-slate-700 disabled:opacity-50 dark:bg-slate-100 dark:text-slate-900"
        >
          تحديد كمُعالج
        </button>
      )}
    </td>
  </tr>
);

const DeadLetterTable: FC<{
  items: DeadLetterItem[];
  isBusy: boolean;
  onResolve: (id: number) => void;
}> = ({ items, isBusy, onResolve }) => (
  <div className="overflow-x-auto rounded-xl border border-[var(--app-border)]">
    <table className="w-full text-right text-xs">
      <thead className="bg-slate-50 text-[10px] font-black text-slate-600 dark:bg-slate-800/70 dark:text-slate-300">
        <tr>
          <th className="px-2.5 py-2">النوع</th>
          <th className="px-2.5 py-2">التاريخ</th>
          <th className="px-2.5 py-2 text-center">المحاولات</th>
          <th className="px-2.5 py-2">تفاصيل الخطأ من الخادم</th>
          <th className="px-2.5 py-2 text-center">الحالة / إجراء</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-[var(--app-border)]">
        {items.map(item => (
          <DeadLetterRow key={item.id} item={item} isBusy={isBusy} onResolve={onResolve} />
        ))}
      </tbody>
    </table>
  </div>
);

interface DeadLetterController {
  items: DeadLetterItem[];
  isLoading: boolean;
  isBusy: boolean;
  load: () => Promise<void>;
  resolveItem: (id: number) => Promise<void>;
}

const useDeadLetterController = (
  companyId: string,
  includeResolved: boolean
): DeadLetterController => {
  const showToast = useFeedbackStore(s => s.showToast);
  const [items, setItems] = useState<DeadLetterItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isBusy, setIsBusy] = useState(false);
  const reqSeqRef = useRef(0);

  const load = useCallback(async (): Promise<void> => {
    if (companyId === '') return;
    const seq = ++reqSeqRef.current;
    setIsLoading(true);
    try {
      const data = await getSyncDeadLetterQueue({
        companyId,
        includeResolved,
        limit: 80,
      });
      if (seq === reqSeqRef.current) setItems(data);
    } catch (err) {
      if (seq === reqSeqRef.current) {
        const parsed = parseError(err);
        showToast(parsed.message || 'تعذر تحميل سلة أخطاء المزامنة (يتطلب صلاحية إدارة)', 'error');
      }
    } finally {
      if (seq === reqSeqRef.current) setIsLoading(false);
    }
  }, [companyId, includeResolved, showToast]);

  useEffect(() => {
    void load();
  }, [load]);

  const resolveItem = async (id: number): Promise<void> => {
    if (companyId === '') return;
    setIsBusy(true);
    try {
      await resolveSyncDeadLetter({ companyId, deadLetterId: id });
      setItems(prev => (includeResolved ? prev.map(x => (x.id === id ? { ...x, resolved: true } : x)) : prev.filter(x => x.id !== id)));
      showToast('تم إغلاق سجل الخطأ بنجاح', 'success');
    } catch (err) {
      const parsed = parseError(err);
      showToast(parsed.message || 'إغلاق السجل متاح للمالك والمسؤول فقط', 'error');
    } finally {
      setIsBusy(false);
    }
  };

  return { items, isLoading, isBusy, load, resolveItem };
};

const DeadLetterHeader: FC<{
  includeResolved: boolean;
  onToggleResolved: (checked: boolean) => void;
  onRefresh: () => void;
}> = ({ includeResolved, onToggleResolved, onRefresh }) => (
  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--app-border)] pb-3">
    <div className="flex items-center gap-2.5">
      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-600 text-white">
        <AlertOctagon size={20} />
      </div>
      <div>
        <h2 className="text-sm font-black text-slate-900 dark:text-white">
          مراقب أخطاء المزامنة بالخادم (Dead-Letter Queue)
        </h2>
        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          عرض مباشر للعمليات التي رفضها جسر المزامنة أو SQL Server لمراجعتها وإغلاقها بعد المعالجة
        </p>
      </div>
    </div>
    <div className="flex items-center gap-2">
      <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-bold">
        <input
          type="checkbox"
          checked={includeResolved}
          onChange={e => {
            onToggleResolved(e.target.checked);
          }}
        />
        <span>إظهار المغلقة</span>
      </label>
      <button
        type="button"
        onClick={onRefresh}
        className="inline-flex items-center gap-1 rounded-xl border border-[var(--app-border)] px-3 py-1.5 text-xs font-black"
      >
        <RefreshCcw size={13} /> تحديث
      </button>
    </div>
  </div>
);

export const SyncDeadLetterPanel: FC = () => {
  const companyId = useAuthStore(s => s.user?.company_id ?? '');
  const [includeResolved, setIncludeResolved] = useState(false);
  const ctrl = useDeadLetterController(companyId, includeResolved);

  return (
    <div className="space-y-3 rounded-2xl border border-[var(--app-border)] bg-[var(--app-surface)] p-4 shadow-sm">
      <DeadLetterHeader
        includeResolved={includeResolved}
        onToggleResolved={setIncludeResolved}
        onRefresh={() => {
          void ctrl.load();
        }}
      />
      {ctrl.isLoading ? (
        <div className="flex items-center justify-center gap-2 py-8 text-xs text-slate-500">
          <Clock size={16} className="animate-spin" />
          <span>جارٍ تحميل السلة...</span>
        </div>
      ) : ctrl.items.length === 0 ? (
        <div className="rounded-xl border border-dashed border-emerald-300 bg-emerald-50/50 p-6 text-center text-xs font-bold text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/20 dark:text-emerald-300">
          ✅ لا توجد أخطاء مزامنة معلّقة على الخادم.
        </div>
      ) : (
        <DeadLetterTable
          items={ctrl.items}
          isBusy={ctrl.isBusy}
          onResolve={id => {
            void ctrl.resolveItem(id);
          }}
        />
      )}
    </div>
  );
};

export default SyncDeadLetterPanel;
