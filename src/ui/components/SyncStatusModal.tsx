import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  X,
  RefreshCcw,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Trash2,
  Wifi,
  WifiOff,
  History,
  CloudOff,
  Download,
  RotateCcw,
  ChevronDown,
  ChevronUp,
  Send,
} from 'lucide-react';
import {
  syncStore,
  SYNC_STORE_CHANGED_EVENT,
  requestManualSync,
  type DeadLetterMutation,
  type PendingMutation,
} from '../../core/lib/sync-store';
import { subscribeSyncQueueProcessing } from '../../core/lib/react-query';
import { useNetworkStatus } from '../../lib/hooks/useNetworkStatus';
import { logger } from '../../core/utils/logger';
import { cn } from '../../core/utils';
import { classifySyncError } from './syncErrorClassifier';

interface SyncStatusModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTab?: 'pending' | 'dead_letter';
}

type ActiveTab = 'pending' | 'dead_letter';

const MAX_SYNC_RETRIES = 5;

const MUTATION_LABELS: Record<string, string> = {
  'products:save': 'حفظ منتج',
  'inventory:transfer': 'مناقلة مخزنية',
  'inventory:start_audit': 'بدء جلسة جرد',
  'inventory:save_audit_progress': 'حفظ تقدم الجرد',
  'inventory:audit': 'تحديث الجرد',
  'parties:save': 'حفظ عميل / مورد',
  'parties:save_category': 'حفظ تصنيف طرف',
  'sales:create': 'إنشاء فاتورة مبيعات',
  'expenses:create': 'تسجيل مصروف',
  'purchases:create': 'فاتورة مشتريات',
  'purchases:payment': 'سند صرف مورد',
  'accounting:create_account': 'إنشاء حساب محاسبي',
  'accounting:journal': 'قيد يومية',
  'bonds:create': 'سند مالي',
};

const getLabel = (mutationKey: unknown[]): string => {
  const [feature = '', action = ''] = mutationKey.map(String);
  return MUTATION_LABELS[`${feature}:${action}`] ?? `${feature} ${action}`.trim();
};

const formatTimestamp = (value: number | string): string => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-GB', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const downloadJsonFile = (payload: unknown, filename: string): void => {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 4000);
};

// eslint-disable-next-line max-lines-per-function
const SyncStatusModal: React.FC<SyncStatusModalProps> = ({ isOpen, onClose, initialTab }) => {
  const { isOnline } = useNetworkStatus();
  const [pending, setPending] = useState<PendingMutation[]>([]);
  const [deadLetter, setDeadLetter] = useState<DeadLetterMutation[]>([]);
  const [activeTab, setActiveTab] = useState<ActiveTab>(initialTab ?? 'pending');
  const [isSyncing, setIsSyncing] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  const loadAll = useCallback(async (allowAutoSwitch = false): Promise<void> => {
    try {
      const [pendingItems, deadItems] = await Promise.all([
        syncStore.getPending(),
        syncStore.getDeadLetter(),
      ]);
      const sortedPending = [...pendingItems].sort((a, b) => a.timestamp - b.timestamp);
      setPending(sortedPending);
      setDeadLetter(deadItems);
      if (allowAutoSwitch && sortedPending.length === 0 && deadItems.length > 0) {
        setActiveTab('dead_letter');
      }
    } catch (error) {
      logger.error('SyncStatusModal', 'Failed to load sync queues:', error);
    }
  }, []);

  useEffect(() => {
    if (!isOpen) {
      setExpandedId(null);
      return undefined;
    }

    if (initialTab) {
      setActiveTab(initialTab);
    } else {
      setActiveTab('pending');
    }
    void loadAll(!initialTab);

    const unsubscribeSync = subscribeSyncQueueProcessing(setIsSyncing);
    const handleSyncChanged = (): void => {
      void loadAll(false);
    };
    const handleKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onCloseRef.current();
    };
    window.addEventListener(SYNC_STORE_CHANGED_EVENT, handleSyncChanged);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      unsubscribeSync();
      window.removeEventListener(SYNC_STORE_CHANGED_EVENT, handleSyncChanged);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, initialTab, loadAll]);

  const handleManualSync = (): void => {
    if (!isOnline || isSyncing || pending.length === 0) return;
    requestManualSync();
  };

  const handleExportDiagnostics = async (): Promise<void> => {
    try {
      const snapshot = await syncStore.exportDiagnostics();
      const dateStr = new Date().toISOString().slice(0, 10);
      downloadJsonFile(snapshot, `sync-diagnostics-${dateStr}.json`);
    } catch (error) {
      logger.error('SyncStatusModal', 'Failed to export diagnostics:', error);
    }
  };

  const runBusyAction = async (key: string, action: () => Promise<void>): Promise<void> => {
    if (busyId !== null) return;
    setBusyId(key);
    try {
      await action();
    } catch (error) {
      logger.error('SyncStatusModal', `Sync queue action failed (${key}):`, error);
    } finally {
      setBusyId(null);
    }
  };

  const handleRemovePending = async (id: string): Promise<void> => {
    await runBusyAction(`pending-del:${id}`, async () => {
      await syncStore.dequeue(id);
      await loadAll(false);
    });
  };

  const handleClearAllPending = async (): Promise<void> => {
    if (
      window.confirm(
        'هل أنت متأكد من حذف جميع العمليات المعلقة؟ ستبقى العمليات المتعذرة محفوظة للمراجعة.'
      )
    ) {
      await runBusyAction('pending-clear', async () => {
        await syncStore.clearPending();
        await loadAll(false);
      });
    }
  };

  const handleRetryDeadLetter = async (id: string): Promise<void> => {
    await runBusyAction(`dead-retry:${id}`, async () => {
      await syncStore.retryDeadLetter(id);
      await loadAll(false);
    });
  };

  const handleRetryAllDeadLetter = async (): Promise<void> => {
    await runBusyAction('dead-retry-all', async () => {
      const count = await syncStore.retryAllDeadLetter();
      await loadAll(false);
      if (count > 0) {
        setActiveTab('pending');
      }
    });
  };

  const handleRemoveDeadLetter = async (id: string): Promise<void> => {
    await runBusyAction(`dead-del:${id}`, async () => {
      await syncStore.removeDeadLetter(id);
      await loadAll(false);
    });
  };

  const handleClearDeadLetter = async (): Promise<void> => {
    if (window.confirm('هل أنت متأكد من مسح جميع العمليات المتعذرة نهائياً؟')) {
      await runBusyAction('dead-clear', async () => {
        await syncStore.clearDeadLetter();
        await loadAll(false);
      });
    }
  };

  if (!isOpen) return null;

  const canSyncNow = isOnline && !isSyncing && pending.length > 0;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="مركز المزامنة والعمل دون اتصال"
      onClick={e => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="animate-in fade-in fixed inset-0 z-[100] flex items-end justify-center bg-black/60 p-0 backdrop-blur-sm duration-200 sm:items-center sm:p-4"
    >
      <div className="animate-in zoom-in-95 flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl border border-[var(--app-border)] bg-[var(--app-surface)] pb-[env(safe-area-inset-bottom)] shadow-2xl duration-200 sm:rounded-2xl sm:pb-0">
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--app-border)] bg-[var(--app-surface-hover)] px-4 py-3">
          <div className="flex items-center gap-2.5">
            <div className="rounded-lg bg-blue-100 p-2 text-blue-600 dark:bg-blue-900/30 dark:text-blue-400">
              <History size={18} />
            </div>
            <div>
              <h2 className="text-sm font-black text-[var(--app-text)] sm:text-base">
                مركز المزامنة والعمل دون اتصال
              </h2>
              <p className="text-[11px] font-medium text-[var(--app-text-secondary)]">
                متابعة الطابور المحلي وإعادة محاولة العمليات المتعذرة
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span
              className={cn(
                'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-extrabold',
                isOnline
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                  : 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300'
              )}
            >
              {isOnline ? <Wifi size={11} /> : <WifiOff size={11} />}
              {isOnline ? (isSyncing ? 'جاري المزامنة' : 'متصل بالإنترنت') : 'غير متصل'}
            </span>
            <button
              type="button"
              aria-label="إغلاق"
              onClick={onClose}
              className="rounded-full p-1.5 text-[var(--app-text-secondary)] transition-colors hover:bg-slate-200 dark:hover:bg-slate-800"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Action Bar + Tabs */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--app-border)] bg-[var(--app-bg)] px-4 py-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setActiveTab('pending')}
              className={cn(
                'flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-extrabold transition-colors',
                activeTab === 'pending'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'border border-[var(--app-border)] bg-[var(--app-surface)] text-[var(--app-text-secondary)] hover:bg-[var(--app-surface-hover)]'
              )}
            >
              <span>العمليات المعلقة</span>
              <span
                className={cn(
                  'rounded-full px-1.5 py-0.5 text-[10px] font-black',
                  activeTab === 'pending'
                    ? 'bg-white/20 text-white'
                    : 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                )}
              >
                {pending.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('dead_letter')}
              className={cn(
                'flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-extrabold transition-colors',
                activeTab === 'dead_letter'
                  ? 'bg-rose-600 text-white shadow-sm'
                  : deadLetter.length > 0
                    ? 'border border-rose-300 bg-rose-50 text-rose-700 hover:bg-rose-100 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300'
                    : 'border border-[var(--app-border)] bg-[var(--app-surface)] text-[var(--app-text-secondary)] hover:bg-[var(--app-surface-hover)]'
              )}
            >
              <span>المتعذرة</span>
              <span
                className={cn(
                  'rounded-full px-1.5 py-0.5 text-[10px] font-black',
                  activeTab === 'dead_letter'
                    ? 'bg-white/20 text-white'
                    : deadLetter.length > 0
                      ? 'bg-rose-200 text-rose-800 dark:bg-rose-900 dark:text-rose-200'
                      : 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                )}
              >
                {deadLetter.length}
              </span>
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleManualSync}
              disabled={!canSyncNow}
              className={cn(
                'inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-extrabold transition-all',
                canSyncNow
                  ? 'bg-emerald-600 text-white hover:bg-emerald-700 active:scale-95'
                  : 'cursor-not-allowed border border-[var(--app-border)] bg-[var(--app-surface)] text-slate-400'
              )}
            >
              <Send size={12} className={cn(isSyncing && 'animate-pulse')} />
              <span>مزامنة الآن</span>
            </button>

            <button
              type="button"
              onClick={() => {
                void handleExportDiagnostics();
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-2.5 py-1.5 text-[11px] font-bold text-[var(--app-text-secondary)] transition-colors hover:bg-[var(--app-surface-hover)]"
              title="تصدير سجل التشخيص بصيغة JSON"
            >
              <Download size={12} />
              <span>تصدير تشخيص JSON</span>
            </button>

            <button
              type="button"
              onClick={() => {
                void loadAll(false);
              }}
              className="inline-flex items-center justify-center rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] p-1.5 text-[var(--app-text-secondary)] transition-colors hover:bg-[var(--app-surface-hover)]"
              title="تحديث القوائم"
              aria-label="تحديث"
            >
              <RefreshCcw size={13} className={cn(isSyncing && 'animate-spin')} />
            </button>
          </div>
        </div>

        {/* Content */}
        <div className="max-h-[58vh] flex-1 overflow-y-auto p-4">
          {activeTab === 'pending' ? (
            pending.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-10 text-center">
                <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 dark:bg-emerald-950/40">
                  <CheckCircle2 size={26} className="text-emerald-500" />
                </div>
                <h3 className="text-sm font-bold text-[var(--app-text)]">جميع البيانات متزامنة</h3>
                <p className="mt-1 text-xs text-[var(--app-text-secondary)]">
                  لا توجد عمليات معلقة في الطابور حالياً
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="flex items-center justify-between pb-1">
                  <span className="text-[11px] font-bold text-[var(--app-text-secondary)]">
                    الترتيب حسب وقت الإنشاء (الأقدم يُرسل أولاً)
                  </span>
                  <button
                    type="button"
                    disabled={busyId !== null}
                    onClick={() => {
                      void handleClearAllPending();
                    }}
                    className="text-[11px] font-bold text-rose-600 hover:underline disabled:opacity-50"
                  >
                    حذف الكل
                  </button>
                </div>

                {pending.map(item => {
                  const isExpanded = expandedId === item.id;
                  return (
                    <div
                      key={item.id}
                      className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3 transition-colors hover:border-blue-300 dark:hover:border-blue-700"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 items-start gap-2.5">
                          <div
                            className={cn(
                              'mt-0.5 rounded-lg p-1.5',
                              item.retryCount > 0
                                ? 'bg-amber-100 text-amber-600 dark:bg-amber-950/50 dark:text-amber-400'
                                : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                            )}
                          >
                            {item.retryCount > 0 ? <AlertCircle size={15} /> : <CloudOff size={15} />}
                          </div>
                          <div className="min-w-0">
                            <h4 className="text-xs font-black text-[var(--app-text)]">
                              {getLabel(item.mutationKey)}
                            </h4>
                            <div className="mt-1 flex flex-wrap items-center gap-1.5 font-mono text-[10px] text-[var(--app-text-secondary)]">
                              <span>#{item.id.slice(0, 8)}</span>
                              {item.metadata?.idempotencyKey && (
                                <span className="rounded bg-slate-100 px-1.5 py-0.5 dark:bg-slate-800">
                                  key: {item.metadata.idempotencyKey.slice(0, 8)}
                                </span>
                              )}
                              <span>{formatTimestamp(item.timestamp)}</span>
                              <span
                                className={cn(
                                  'rounded px-1.5 py-0.5 font-sans font-bold',
                                  item.retryCount > 0
                                    ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300'
                                    : 'bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300'
                                )}
                              >
                                المحاولة {item.retryCount} / {MAX_SYNC_RETRIES}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setExpandedId(isExpanded ? null : item.id)}
                            className="rounded-lg p-1.5 text-[var(--app-text-secondary)] hover:bg-[var(--app-surface-hover)]"
                            title={isExpanded ? 'إخفاء البيانات' : 'معاينة JSON'}
                            aria-label={isExpanded ? 'إخفاء البيانات' : 'معاينة JSON'}
                          >
                            {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                          </button>
                          <button
                            type="button"
                            disabled={busyId !== null}
                            onClick={() => {
                              void handleRemovePending(item.id);
                            }}
                            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50 dark:hover:bg-rose-950/40"
                            title="حذف العملية"
                            aria-label="حذف العملية"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>

                      {isExpanded && (
                        <pre
                          dir="ltr"
                          className="mt-2 max-h-40 overflow-auto rounded-lg border border-[var(--app-border)] bg-slate-950 p-2 text-[10px] text-emerald-300"
                        >
                          {JSON.stringify(item.variables, null, 2)}
                        </pre>
                      )}
                    </div>
                  );
                })}
              </div>
            )
          ) : deadLetter.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-10 text-center">
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 dark:bg-slate-800">
                <CheckCircle2 size={26} className="text-emerald-500" />
              </div>
              <h3 className="text-sm font-bold text-[var(--app-text)]">لا توجد عمليات متعذرة</h3>
              <p className="mt-1 text-xs text-[var(--app-text-secondary)]">
                سجل العمليات الفاشلة فارغ حالياً
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
                <span className="text-[11px] font-bold text-rose-600 dark:text-rose-400">
                  تحتاج مراجعة أو إعادة محاولة ({deadLetter.length})
                </span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    disabled={busyId !== null}
                    onClick={() => {
                      void handleRetryAllDeadLetter();
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-extrabold text-blue-600 hover:underline disabled:opacity-50 dark:text-blue-400"
                  >
                    <RotateCcw size={12} />
                    <span>إعادة محاولة الكل</span>
                  </button>
                  <button
                    type="button"
                    disabled={busyId !== null}
                    onClick={() => {
                      void handleClearDeadLetter();
                    }}
                    className="text-[11px] font-bold text-rose-600 hover:underline disabled:opacity-50"
                  >
                    مسح المتعذرة
                  </button>
                </div>
              </div>

              {deadLetter.map(item => {
                const isExpanded = expandedId === item.id;
                return (
                  <div
                    key={item.id}
                    className="rounded-xl border border-rose-200 bg-rose-50/40 p-3 dark:border-rose-900/60 dark:bg-rose-950/20"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex min-w-0 items-start gap-2.5">
                        <div className="mt-0.5 rounded-lg bg-rose-100 p-1.5 text-rose-600 dark:bg-rose-900/50 dark:text-rose-300">
                          <AlertTriangle size={15} />
                        </div>
                        <div className="min-w-0 space-y-1">
                          {(() => {
                            const diag = classifySyncError(item.reason);
                            return (
                              <>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <h4 className="text-xs font-black text-[var(--app-text)]">
                                    {getLabel(item.mutationKey)}
                                  </h4>
                                  <span
                                    className={cn(
                                      'rounded-full px-2 py-0.5 text-[10px] font-black',
                                      diag.badgeClass
                                    )}
                                  >
                                    {diag.labelAr}
                                  </span>
                                </div>
                                <p className="break-words text-[11px] font-bold text-rose-700 dark:text-rose-300">
                                  {item.reason}
                                </p>
                                <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                                  💡 {diag.adviceAr}
                                </p>
                              </>
                            );
                          })()}
                          <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] text-[var(--app-text-secondary)]">
                            <span>#{item.id.slice(0, 8)}</span>
                            <span>أُرشف في: {formatTimestamp(item.archivedAt)}</span>
                          </div>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setExpandedId(isExpanded ? null : item.id)}
                          className="rounded-lg p-1.5 text-[var(--app-text-secondary)] hover:bg-rose-100/60 dark:hover:bg-rose-950/40"
                          title={isExpanded ? 'إخفاء البيانات' : 'معاينة JSON'}
                          aria-label={isExpanded ? 'إخفاء البيانات' : 'معاينة JSON'}
                        >
                          {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                        </button>
                        <button
                          type="button"
                          disabled={busyId !== null}
                          onClick={() => {
                            void handleRetryDeadLetter(item.id);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-blue-300 bg-blue-50 px-2 py-1 text-[11px] font-extrabold text-blue-700 transition-colors hover:bg-blue-100 disabled:opacity-50 dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-300"
                        >
                          <RotateCcw size={12} />
                          <span>إعادة المحاولة</span>
                        </button>
                        <button
                          type="button"
                          disabled={busyId !== null}
                          onClick={() => {
                            void handleRemoveDeadLetter(item.id);
                          }}
                          className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-rose-100 hover:text-rose-600 disabled:opacity-50 dark:hover:bg-rose-950/50"
                          title="حذف نهائي"
                          aria-label="حذف نهائي"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>

                    {isExpanded && (
                      <pre
                        dir="ltr"
                        className="mt-2 max-h-40 overflow-auto rounded-lg border border-rose-200 bg-slate-950 p-2 text-[10px] text-amber-200 dark:border-rose-900"
                      >
                        {JSON.stringify(item.variables, null, 2)}
                      </pre>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex shrink-0 items-center justify-between border-t border-[var(--app-border)] bg-[var(--app-surface-hover)] px-4 py-2.5">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--app-text-secondary)]">
            {isOnline ? (
              <Wifi size={13} className="text-emerald-500" />
            ) : (
              <WifiOff size={13} className="text-rose-500" />
            )}
            <span>تتم المزامنة تلقائياً عند استقرار الاتصال وبمفاتيح عدم تكرار</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-extrabold text-white transition-opacity hover:opacity-90 dark:bg-white dark:text-slate-900"
          >
            إغلاق
          </button>
        </div>
      </div>
    </div>
  );
};

export default SyncStatusModal;
