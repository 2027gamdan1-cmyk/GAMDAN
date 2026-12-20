import React, { useEffect, useState } from 'react';
import { RefreshCw, X, AlertCircle } from 'lucide-react';
import Button from '../../../ui/base/Button';
import { formatCurrency, formatLocalDate } from '../../../core/utils';

export interface RevaluationTargetAccount {
  id: string;
  name: string;
  currency_code: string;
  balance: number;
  unrealizedGain: number;
}

interface CurrencyRevaluationModalProps {
  account: RevaluationTargetAccount | null;
  isPending: boolean;
  onClose: () => void;
  onConfirm: (params: {
    accountId: string;
    closingRate: number;
    operator: 'multiply' | 'divide';
    periodDate: string;
  }) => void;
}

const defaultOperatorFor = (code: string): 'multiply' | 'divide' => {
  const upper = code.toUpperCase().trim();
  return upper === 'YER' ? 'divide' : 'multiply';
};

export const CurrencyRevaluationModal: React.FC<CurrencyRevaluationModalProps> = ({
  account,
  isPending,
  onClose,
  onConfirm,
}) => {
  const [rateText, setRateText] = useState('');
  const [operator, setOperator] = useState<'multiply' | 'divide'>('divide');
  const [periodDate, setPeriodDate] = useState(() => formatLocalDate());
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!account) return;
    setOperator(defaultOperatorFor(account.currency_code));
    setPeriodDate(formatLocalDate());
    setRateText(account.currency_code.toUpperCase() === 'USD' ? '3.75' : '');
    setError(null);
  }, [account]);

  useEffect(() => {
    if (!account) return undefined;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape' && !isPending) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, [account, isPending, onClose]);

  if (!account) return null;

  const parsedRate = Number(rateText);
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!Number.isFinite(parsedRate) || parsedRate <= 0) {
      setError('يرجى إدخال سعر صرف إقفال صحيح أكبر من الصفر');
      return;
    }
    if (!periodDate) {
      setError('يرجى تحديد تاريخ إعادة التقييم');
      return;
    }
    setError(null);
    onConfirm({
      accountId: account.id,
      closingRate: parsedRate,
      operator,
      periodDate,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="إعادة تقييم فروق العملة"
      onClick={e => {
        if (e.target === e.currentTarget && !isPending) onClose();
      }}
    >
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-[var(--app-border)] bg-[var(--app-surface)] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[var(--app-border)] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
              <RefreshCw size={16} />
            </div>
            <div>
              <h3 className="text-sm font-black text-[var(--app-text)]">إعادة تقييم فروق العملة</h3>
              <p className="text-[11px] font-bold text-[var(--app-text-secondary)]">
                {account.name} ({account.currency_code})
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isPending}
            onClick={onClose}
            aria-label="إغلاق"
            className="rounded-lg p-1.5 text-[var(--app-text-secondary)] hover:bg-[var(--app-surface-hover)]"
          >
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface-hover)] p-3 text-xs">
            <div>
              <span className="block text-[10px] font-bold text-[var(--app-text-secondary)]">
                الرصيد الأجنبي الجاري
              </span>
              <span dir="ltr" className="mt-0.5 block font-mono font-black text-[var(--app-text)]">
                {account.balance.toLocaleString(undefined, { minimumFractionDigits: 2 })}{' '}
                {account.currency_code}
              </span>
            </div>
            <div>
              <span className="block text-[10px] font-bold text-[var(--app-text-secondary)]">
                الفرق التقديري الحالي
              </span>
              <span
                dir="ltr"
                className={`mt-0.5 block font-mono font-black ${
                  account.unrealizedGain >= 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {account.unrealizedGain >= 0 ? '+' : ''}
                {formatCurrency(account.unrealizedGain)}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="space-y-1">
              <span className="text-[11px] font-bold text-[var(--app-text-secondary)]">
                سعر الإقفال ({account.currency_code})
              </span>
              <input
                type="number"
                step="any"
                min="0"
                dir="ltr"
                value={rateText}
                onChange={e => setRateText(e.target.value)}
                placeholder={account.currency_code === 'YER' ? '430' : '3.75'}
                className="h-10 w-full rounded-xl border border-[var(--app-border)] bg-[var(--app-surface-hover)] px-3 font-mono text-sm font-bold text-[var(--app-text)] outline-none focus:border-indigo-500"
              />
            </label>

            <label className="space-y-1">
              <span className="text-[11px] font-bold text-[var(--app-text-secondary)]">
                تاريخ قيد التقييم
              </span>
              <input
                type="date"
                value={periodDate}
                onChange={e => setPeriodDate(e.target.value)}
                className="h-10 w-full rounded-xl border border-[var(--app-border)] bg-[var(--app-surface-hover)] px-3 text-xs font-bold text-[var(--app-text)] outline-none focus:border-indigo-500"
              />
            </label>
          </div>

          <label className="block space-y-1">
            <span className="text-[11px] font-bold text-[var(--app-text-secondary)]">
              معامل التحويل إلى العملة الأساسية
            </span>
            <select
              value={operator}
              onChange={e => setOperator(e.target.value === 'divide' ? 'divide' : 'multiply')}
              className="h-10 w-full rounded-xl border border-[var(--app-border)] bg-[var(--app-surface-hover)] px-3 text-xs font-bold text-[var(--app-text)] outline-none focus:border-indigo-500"
            >
              <option value="divide">قسمة (مناسب لـ YER مثل ÷ 430)</option>
              <option value="multiply">ضرب (مناسب لـ USD / OMR مثل × 3.75)</option>
            </select>
          </label>

          <div className="flex gap-2.5 rounded-xl border border-indigo-500/20 bg-indigo-500/5 p-3 text-[11px] leading-relaxed text-indigo-900/80 dark:text-indigo-200">
            <AlertCircle size={15} className="mt-0.5 shrink-0 text-indigo-600 dark:text-indigo-400" />
            <p>
              سيتم ترحيل قيد يومية آلي متوازن لتسوية الفرق على حساب{' '}
              <strong>4400 (أرباح إعادة تقييم العملات)</strong> أو{' '}
              <strong>5800 (خسائر إعادة تقييم العملات)</strong> دون المساس بالرصيد الأجنبي الأصلي.
            </p>
          </div>

          {error && (
            <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs font-bold text-rose-600 dark:bg-rose-950/30 dark:text-rose-300">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <Button type="button" variant="outline" disabled={isPending} onClick={onClose}>
              إلغاء
            </Button>
            <Button
              type="submit"
              variant="primary"
              isLoading={isPending}
              disabled={isPending}
              leftIcon={<RefreshCw size={14} />}
            >
              ترحيل قيد إعادة التقييم
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
};
