import { type FC, useCallback, useEffect, useState } from 'react';
import { Check, Clock, ShieldCheck, Sliders, X } from 'lucide-react';
import { useAuthStore } from '@/features/auth/store';
import { useFeedbackStore } from '@/features/feedback/store';
import { useCompany } from '@/features/settings/hooks';
import {
  decideApprovalRequest,
  fetchApprovalRequests,
  fetchApprovalRules,
  updateApprovalRule,
  type ApprovalRequestRow,
  type ApprovalRuleRow,
} from './shieldApi';

const STATUS_META = new Map<string, { label: string; cls: string }>([
  [
    'pending',
    {
      label: 'بانتظار الاعتماد',
      cls: 'bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-300',
    },
  ],
  [
    'approved',
    {
      label: 'معتمد',
      cls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
    },
  ],
  [
    'rejected',
    {
      label: 'مرفوض',
      cls: 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300',
    },
  ],
  [
    'cancelled',
    {
      label: 'ملغى',
      cls: 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
    },
  ],
]);

const DEFAULT_META = {
  label: 'غير معروف',
  cls: 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
};

const ApprovalActionRow: FC<{
  isSelf: boolean;
  isBusy: boolean;
  notes: string;
  onNotesChange: (v: string) => void;
  onDecide: (decision: 'approved' | 'rejected' | 'cancelled') => void;
}> = ({ isSelf, isBusy, notes, onNotesChange, onDecide }) => (
  <div className="mt-2.5 flex flex-wrap items-center gap-2">
    <input
      type="text"
      value={notes}
      onChange={e => {
        onNotesChange(e.target.value);
      }}
      placeholder="ملاحظة القرار (اختياري)..."
      className="min-w-[180px] flex-1 rounded-lg border border-[var(--app-border)] bg-slate-50 px-2.5 py-1 text-xs dark:bg-slate-900"
    />
    {isSelf ? (
      <button
        type="button"
        disabled={isBusy}
        onClick={() => {
          onDecide('cancelled');
        }}
        className="rounded-lg border border-slate-300 px-3 py-1.5 text-[11px] font-bold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300"
      >
        إلغاء طلبي
      </button>
    ) : (
      <>
        <button
          type="button"
          disabled={isBusy}
          onClick={() => {
            onDecide('approved');
          }}
          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-black text-white hover:bg-emerald-700 disabled:opacity-50"
        >
          <Check size={13} /> اعتماد
        </button>
        <button
          type="button"
          disabled={isBusy}
          onClick={() => {
            onDecide('rejected');
          }}
          className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1.5 text-[11px] font-black text-white hover:bg-rose-700 disabled:opacity-50"
        >
          <X size={13} /> رفض
        </button>
      </>
    )}
  </div>
);

const ApprovalRequestCard: FC<{
  req: ApprovalRequestRow;
  currentUserId: string;
  baseCurrency: string;
  isBusy: boolean;
  onDecide: (id: string, decision: 'approved' | 'rejected' | 'cancelled', notes: string) => void;
}> = ({ req, currentUserId, baseCurrency, isBusy, onDecide }) => {
  const [notes, setNotes] = useState('');
  const badge = STATUS_META.get(req.status) ?? DEFAULT_META;
  const amountLabel =
    req.amount !== null
      ? `${req.amount.toLocaleString('en-US')} ${req.currency_code ?? baseCurrency}`
      : null;

  return (
    <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-black text-slate-900 dark:text-white">{req.title}</span>
        <span className={`rounded-full px-2 py-0.5 text-[10px] font-black ${badge.cls}`}>
          {badge.label}
        </span>
      </div>
      {req.reason !== null && req.reason !== '' && (
        <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-300">{req.reason}</p>
      )}
      <div className="mt-1 flex flex-wrap gap-3 text-[10px] font-bold text-slate-500">
        <span>القاعدة: {req.rule_code}</span>
        {amountLabel !== null && <span>المبلغ: {amountLabel}</span>}
        <span>{new Date(req.created_at).toLocaleString('en-GB')}</span>
      </div>
      {req.status === 'pending' && (
        <ApprovalActionRow
          isSelf={req.requested_by === currentUserId}
          isBusy={isBusy}
          notes={notes}
          onNotesChange={setNotes}
          onDecide={d => {
            onDecide(req.id, d, notes);
          }}
        />
      )}
    </div>
  );
};

const ApprovalRulesList: FC<{
  rules: ApprovalRuleRow[];
  baseCurrency: string;
  onToggle: (rule: ApprovalRuleRow) => void;
}> = ({ rules, baseCurrency, onToggle }) => (
  <div className="space-y-2">
    {rules.map(rule => (
      <div
        key={rule.id}
        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--app-border)] p-3"
      >
        <div>
          <div className="text-xs font-black text-slate-900 dark:text-white">{rule.label_ar}</div>
          <div className="mt-0.5 flex flex-wrap gap-3 text-[10px] font-bold text-slate-500">
            <span>الرمز: {rule.rule_code}</span>
            {rule.threshold_amount !== null && (
              <span>الحد المالي: {rule.threshold_amount.toLocaleString('en-US')} {baseCurrency}</span>
            )}
            {rule.threshold_percent !== null && (
              <span>السقف النسبي: {String(rule.threshold_percent)}%</span>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            onToggle(rule);
          }}
          className={`rounded-full px-3 py-1 text-[10px] font-black transition-colors ${
            rule.is_enabled
              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
              : 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
          }`}
        >
          {rule.is_enabled ? 'مفعّلة' : 'معطّلة'}
        </button>
      </div>
    ))}
  </div>
);

const ApprovalsHeader: FC<{
  subTab: 'requests' | 'rules';
  pendingCount: number;
  onSelectTab: (tab: 'requests' | 'rules') => void;
}> = ({ subTab, pendingCount, onSelectTab }) => (
  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--app-border)] pb-3">
    <div className="flex items-center gap-2.5">
      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500 text-white">
        <ShieldCheck size={20} />
      </div>
      <div>
        <h2 className="text-sm font-black text-slate-900 dark:text-white">
          نظام الاعتماد المزدوج (Maker-Checker)
        </h2>
        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          يمنع صاحب الطلب من اعتماد طلبه بنفسه ويرسل تنبيهاً فورياً للمدير/المالك
        </p>
      </div>
    </div>
    <div className="flex items-center gap-1.5">
      <button
        type="button"
        onClick={() => {
          onSelectTab('requests');
        }}
        className={`rounded-lg px-3 py-1.5 text-xs font-black ${
          subTab === 'requests'
            ? 'bg-amber-500 text-white'
            : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
        }`}
      >
        الطلبات ({String(pendingCount)} معلّق)
      </button>
      <button
        type="button"
        onClick={() => {
          onSelectTab('rules');
        }}
        className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-black ${
          subTab === 'rules'
            ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
            : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
        }`}
      >
        <Sliders size={12} /> القواعد والحدود
      </button>
    </div>
  </div>
);

interface ApprovalsController {
  requests: ApprovalRequestRow[];
  rules: ApprovalRuleRow[];
  isLoading: boolean;
  isBusy: boolean;
  handleDecide: (id: string, decision: 'approved' | 'rejected' | 'cancelled', notes: string) => Promise<void>;
  handleToggleRule: (rule: ApprovalRuleRow) => Promise<void>;
}

const updateRuleItem = async (
  rule: ApprovalRuleRow,
  setRules: (fn: (prev: ApprovalRuleRow[]) => ApprovalRuleRow[]) => void,
  showToast: (msg: string, type: 'success' | 'error') => void
): Promise<void> => {
  try {
    const updated = await updateApprovalRule({
      ruleId: rule.id,
      isEnabled: !rule.is_enabled,
      thresholdAmount: rule.threshold_amount,
      thresholdPercent: rule.threshold_percent,
    });
    setRules(prev => prev.map(r => (r.id === updated.id ? updated : r)));
    showToast('تم تحديث القاعدة بنجاح', 'success');
  } catch {
    showToast('تعديل القواعد متاح للمالك والمدير فقط', 'error');
  }
};

const useApprovalsController = (companyId: string): ApprovalsController => {
  const showToast = useFeedbackStore(s => s.showToast);
  const [requests, setRequests] = useState<ApprovalRequestRow[]>([]);
  const [rules, setRules] = useState<ApprovalRuleRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isBusy, setIsBusy] = useState(false);

  const loadAll = useCallback(async (): Promise<void> => {
    if (companyId === '') return;
    setIsLoading(true);
    try {
      const [reqs, rls] = await Promise.all([fetchApprovalRequests(companyId), fetchApprovalRules(companyId)]);
      setRequests(reqs);
      setRules(rls);
    } catch {
      showToast('تعذر تحميل طلبات الاعتماد', 'error');
    } finally {
      setIsLoading(false);
    }
  }, [companyId, showToast]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleDecide = async (
    requestId: string,
    decision: 'approved' | 'rejected' | 'cancelled',
    notes: string
  ): Promise<void> => {
    setIsBusy(true);
    try {
      const updated = await decideApprovalRequest({ requestId, decision, notes });
      setRequests(prev => prev.map(r => (r.id === updated.id ? updated : r)));
      showToast('تم تسجيل القرار بنجاح', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر تنفيذ القرار', 'error');
    } finally {
      setIsBusy(false);
    }
  };

  const handleToggleRule = (rule: ApprovalRuleRow): Promise<void> =>
    updateRuleItem(rule, setRules, showToast);

  return { requests, rules, isLoading, isBusy, handleDecide, handleToggleRule };
};

export const ApprovalsPanel: FC = () => {
  const user = useAuthStore(s => s.user);
  const { data: company } = useCompany();
  const baseCurrency = company?.base_currency ?? 'SAR';
  const [subTab, setSubTab] = useState<'requests' | 'rules'>('requests');
  const ctrl = useApprovalsController(user?.company_id ?? '');
  const pendingCount = ctrl.requests.filter(r => r.status === 'pending').length;

  return (
    <div className="space-y-3 rounded-2xl border border-[var(--app-border)] bg-[var(--app-surface)] p-4 shadow-sm">
      <ApprovalsHeader subTab={subTab} pendingCount={pendingCount} onSelectTab={setSubTab} />
      {ctrl.isLoading ? (
        <div className="flex items-center justify-center gap-2 py-8 text-xs text-slate-500">
          <Clock size={16} className="animate-spin" />
          <span>جارٍ التحميل...</span>
        </div>
      ) : subTab === 'rules' ? (
        <ApprovalRulesList
          rules={ctrl.rules}
          baseCurrency={baseCurrency}
          onToggle={r => {
            void ctrl.handleToggleRule(r);
          }}
        />
      ) : ctrl.requests.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[var(--app-border)] p-6 text-center text-xs text-slate-500">
          لا توجد طلبات اعتماد حالياً — كل العمليات ضمن الحدود المسموحة.
        </div>
      ) : (
        <div className="space-y-2">
          {ctrl.requests.map(req => (
            <ApprovalRequestCard
              key={req.id}
              req={req}
              currentUserId={user?.id ?? ''}
              baseCurrency={baseCurrency}
              isBusy={ctrl.isBusy}
              onDecide={(id, decision, notes) => {
                void ctrl.handleDecide(id, decision, notes);
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
};

export default ApprovalsPanel;
