import React, { useRef } from 'react';
import {
  Upload,
  FileSpreadsheet,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Download,
  RotateCcw,
} from 'lucide-react';
import Button from '../../../ui/base/Button';
import { formatCurrency } from '../../../core/utils';
import { useExchangeReconciliation } from './useExchangeReconciliation';
import type { ReconciliationMatchStatus } from './exchangeReconciliationMatcher';

const STATUS_META: Record<
  ReconciliationMatchStatus,
  { label: string; badgeClass: string }
> = {
  matched_exact: {
    label: 'مطابق تماماً',
    badgeClass: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  },
  matched_fuzzy: {
    label: 'مطابق (ضمن المهلة)',
    badgeClass: 'bg-blue-500/10 text-blue-700 dark:text-blue-300',
  },
  duplicate_suspect: {
    label: 'مشتبه بتكراره',
    badgeClass: 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
  },
  exchange_only: {
    label: 'بالصرافة فقط',
    badgeClass: 'bg-rose-500/10 text-rose-700 dark:text-rose-300',
  },
  system_only: {
    label: 'بالنظام فقط',
    badgeClass: 'bg-purple-500/10 text-purple-700 dark:text-purple-300',
  },
};

const FILTER_TABS: Array<{ value: ReconciliationMatchStatus | 'all'; label: string }> = [
  { value: 'all', label: 'الكل' },
  { value: 'exchange_only', label: 'بالصرافة فقط (غير مقيد)' },
  { value: 'system_only', label: 'بالنظام فقط' },
  { value: 'duplicate_suspect', label: 'مشتبه بتكراره' },
  { value: 'matched_exact', label: 'مطابق' },
];

export const ExchangeReconciliationPanel: React.FC = () => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const ctrl = useExchangeReconciliation();
  const currency = ctrl.ledgerData?.currencyCode || ctrl.selectedAccount?.currency_code || 'SAR';
  const summary = ctrl.reconciliation?.summary;

  return (
    <div className="space-y-3">
      {/* Controls Card */}
      <div className="rounded-2xl border border-[var(--app-border)] bg-[var(--app-surface)] p-4 shadow-sm">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-black text-[var(--app-text)]">
              مطابقة كشوفات الصرافات والبنوك (Excel / CSV)
            </h2>
            <p className="text-[11px] text-[var(--app-text-secondary)]">
              ارفع كشف الصرافة (العمقي، البسيري، الكريمي…) لمطابقته تلقائياً مع قيود النظام واكتشاف
              الحوالات غير المقيدة أو المكررة.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => void ctrl.handleDownloadTemplate()}
              leftIcon={<Download size={14} />}
              className="text-xs font-bold"
            >
              نموذج Excel
            </Button>
            {(ctrl.parsedStatement || ctrl.ledgerData) && (
              <Button
                type="button"
                variant="outline"
                onClick={ctrl.handleReset}
                leftIcon={<RotateCcw size={14} />}
                className="text-xs font-bold"
              >
                مسح
              </Button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 lg:grid-cols-5">
          <label className="space-y-1 lg:col-span-2">
            <span className="text-[10px] font-bold text-[var(--app-text-secondary)]">
              حساب الصرافة / البنك / الصندوق
            </span>
            <select
              value={ctrl.selectedAccountId}
              onChange={e => ctrl.setSelectedAccountId(e.target.value)}
              disabled={ctrl.accountsLoading}
              className="h-9 w-full rounded-xl border border-[var(--app-border)] bg-[var(--app-surface-hover)] px-3 text-xs font-bold text-[var(--app-text)] outline-none focus:border-blue-500"
            >
              <option value="">-- اختر الحساب --</option>
              {ctrl.accounts.map(acc => (
                <option key={acc.id} value={acc.id}>
                  {acc.code} - {acc.name_ar} ({acc.currency_code})
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1">
            <span className="text-[10px] font-bold text-[var(--app-text-secondary)]">من تاريخ</span>
            <input
              type="date"
              value={ctrl.fromDate}
              onChange={e => ctrl.setFromDate(e.target.value)}
              className="h-9 w-full rounded-xl border border-[var(--app-border)] bg-[var(--app-surface-hover)] px-3 text-xs font-bold text-[var(--app-text)] outline-none focus:border-blue-500"
            />
          </label>

          <label className="space-y-1">
            <span className="text-[10px] font-bold text-[var(--app-text-secondary)]">إلى تاريخ</span>
            <input
              type="date"
              value={ctrl.toDate}
              onChange={e => ctrl.setToDate(e.target.value)}
              className="h-9 w-full rounded-xl border border-[var(--app-border)] bg-[var(--app-surface-hover)] px-3 text-xs font-bold text-[var(--app-text)] outline-none focus:border-blue-500"
            />
          </label>

          <label className="space-y-1">
            <span className="text-[10px] font-bold text-[var(--app-text-secondary)]">
              سماحية فرق الأيام
            </span>
            <select
              value={ctrl.dateToleranceDays}
              onChange={e => ctrl.setDateToleranceDays(Number(e.target.value))}
              className="h-9 w-full rounded-xl border border-[var(--app-border)] bg-[var(--app-surface-hover)] px-3 text-xs font-bold text-[var(--app-text)] outline-none focus:border-blue-500"
            >
              <option value={0}>نفس اليوم فقط</option>
              <option value={1}>± 1 يوم</option>
              <option value={2}>± 2 يوم</option>
              <option value={5}>± 5 أيام</option>
            </select>
          </label>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2.5">
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            className="hidden"
            onChange={e => {
              const file = e.target.files?.[0];
              if (file) {
                void ctrl.handleFileUpload(file);
                e.target.value = '';
              }
            }}
          />
          <Button
            type="button"
            variant="secondary"
            onClick={() => fileInputRef.current?.click()}
            leftIcon={<Upload size={14} />}
            className="text-xs font-bold"
          >
            {ctrl.uploadedFileName ? `ملف: ${ctrl.uploadedFileName}` : 'رفع كشف الصرافة (Excel / CSV)'}
          </Button>

          {ctrl.parsedStatement && (
            <span className="rounded-lg bg-emerald-500/10 px-2.5 py-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
              تمت قراءة {ctrl.parsedStatement.entries.length} حركة
            </span>
          )}

          <div className="flex-1" />

          <Button
            type="button"
            variant="primary"
            isLoading={ctrl.isRunning}
            disabled={ctrl.isRunning || !ctrl.selectedAccountId || !ctrl.parsedStatement}
            onClick={() => void ctrl.handleRunComparison()}
            leftIcon={<RefreshCw size={14} />}
            className="text-xs font-black"
          >
            تشغيل المطابقة الآلية
          </Button>
        </div>
      </div>

      {/* KPI Summary */}
      {summary && (
        <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-5">
          <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3">
            <span className="flex items-center gap-1 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 size={12} /> مطابق
            </span>
            <p className="mt-1 font-mono text-base font-black text-[var(--app-text)]">
              {summary.matchedCount}
            </p>
            <p dir="ltr" className="text-[10px] font-bold text-[var(--app-text-secondary)]">
              {formatCurrency(summary.matchedAmount, currency)}
            </p>
          </div>

          <div className="rounded-xl border border-rose-500/20 bg-rose-500/5 p-3">
            <span className="flex items-center gap-1 text-[10px] font-bold text-rose-600 dark:text-rose-400">
              <AlertTriangle size={12} /> بالصرافة فقط
            </span>
            <p className="mt-1 font-mono text-base font-black text-rose-700 dark:text-rose-300">
              {summary.exchangeOnlyCount}
            </p>
            <p dir="ltr" className="text-[10px] font-bold text-rose-600/80">
              {formatCurrency(summary.exchangeOnlyAmount, currency)}
            </p>
          </div>

          <div className="rounded-xl border border-purple-500/20 bg-purple-500/5 p-3">
            <span className="text-[10px] font-bold text-purple-600 dark:text-purple-400">
              بالنظام فقط
            </span>
            <p className="mt-1 font-mono text-base font-black text-purple-700 dark:text-purple-300">
              {summary.systemOnlyCount}
            </p>
            <p dir="ltr" className="text-[10px] font-bold text-purple-600/80">
              {formatCurrency(summary.systemOnlyAmount, currency)}
            </p>
          </div>

          <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-3">
            <span className="text-[10px] font-bold text-amber-700 dark:text-amber-400">
              مشتبه بتكراره
            </span>
            <p className="mt-1 font-mono text-base font-black text-amber-800 dark:text-amber-300">
              {summary.duplicateSuspectCount}
            </p>
            <p className="text-[10px] font-bold text-amber-700/80">تحقق من عدم التكرار</p>
          </div>

          <div
            className={`col-span-2 rounded-xl border p-3 lg:col-span-1 ${
              Math.abs(summary.variance) < 1
                ? 'border-emerald-500/30 bg-emerald-500/10'
                : 'border-rose-500/30 bg-rose-500/10'
            }`}
          >
            <span className="text-[10px] font-bold text-[var(--app-text-secondary)]">
              فارق الرصيد / الصافي
            </span>
            <p
              dir="ltr"
              className={`mt-1 font-mono text-base font-black ${
                Math.abs(summary.variance) < 1
                  ? 'text-emerald-700 dark:text-emerald-300'
                  : 'text-rose-700 dark:text-rose-300'
              }`}
            >
              {formatCurrency(summary.variance, currency)}
            </p>
            <p className="text-[10px] font-bold text-[var(--app-text-secondary)]">
              {Math.abs(summary.variance) < 1 ? 'متطابق' : 'يحتاج مراجعة'}
            </p>
          </div>
        </div>
      )}

      {/* Results Table */}
      {ctrl.reconciliation && (
        <div className="overflow-hidden rounded-2xl border border-[var(--app-border)] bg-[var(--app-surface)] shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--app-border)] p-3">
            <div className="flex flex-wrap gap-1.5">
              {FILTER_TABS.map(tab => (
                <button
                  key={tab.value}
                  type="button"
                  onClick={() => ctrl.setStatusFilter(tab.value)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition-colors ${
                    ctrl.statusFilter === tab.value
                      ? 'bg-blue-600 text-white'
                      : 'bg-[var(--app-surface-hover)] text-[var(--app-text-secondary)] hover:text-[var(--app-text)]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <Button
              type="button"
              variant="outline"
              onClick={() => void ctrl.handleExportDiscrepancies()}
              leftIcon={<FileSpreadsheet size={14} />}
              className="text-xs font-bold"
            >
              تصدير الفروقات Excel
            </Button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead>
                <tr className="border-b border-[var(--app-border)] bg-[var(--app-surface-hover)] text-[10px] font-bold text-[var(--app-text-secondary)]">
                  <th className="px-3 py-2.5">الحالة</th>
                  <th className="px-3 py-2.5">التاريخ</th>
                  <th className="px-3 py-2.5">الاتجاه</th>
                  <th className="px-3 py-2.5">المبلغ ({currency})</th>
                  <th className="px-3 py-2.5">بيان كشف الصرافة</th>
                  <th className="px-3 py-2.5">بيان النظام / المرجع</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--app-border)]">
                {ctrl.filteredRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="p-8 text-center text-xs font-bold text-[var(--app-text-secondary)]"
                    >
                      لا توجد حركات ضمن هذا الفلتر
                    </td>
                  </tr>
                ) : (
                  ctrl.filteredRows.map(row => {
                    const meta = STATUS_META[row.status];
                    const isSystemOnly = row.status === 'system_only';
                    const isInflow = isSystemOnly
                      ? row.direction === 'debit'
                      : row.direction === 'credit';
                    const directionLabel = isSystemOnly
                      ? row.direction === 'debit'
                        ? 'وارد / مدين'
                        : 'صادر / دائن'
                      : row.direction === 'credit'
                        ? 'وارد (إيداع)'
                        : 'صادر (سحب)';
                    return (
                      <tr key={row.id} className="hover:bg-[var(--app-surface-hover)]">
                        <td className="px-3 py-2">
                          <span
                            className={`inline-block rounded-md px-2 py-0.5 text-[10px] font-bold ${meta.badgeClass}`}
                          >
                            {meta.label}
                          </span>
                        </td>
                        <td className="px-3 py-2 font-mono text-[11px] text-[var(--app-text-secondary)]">
                          {row.date}
                          {row.dateDiffDays !== null && row.dateDiffDays > 0 && (
                            <span className="mr-1 text-[10px] text-amber-600">
                              (±{row.dateDiffDays}ي)
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2 text-[11px] font-bold">
                          <span
                            className={
                              isInflow
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }
                          >
                            {directionLabel}
                          </span>
                        </td>
                        <td
                          dir="ltr"
                          className="px-3 py-2 text-left font-mono text-xs font-black text-[var(--app-text)]"
                        >
                          {row.amount.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                        </td>
                        <td className="max-w-xs px-3 py-2 text-[11px] text-[var(--app-text)]">
                          {row.exchange ? (
                            <>
                              <span className="block truncate">{row.exchange.description || '—'}</span>
                              {row.exchange.reference && (
                                <span className="font-mono text-[10px] text-[var(--app-text-secondary)]">
                                  مرجع: {row.exchange.reference}
                                </span>
                              )}
                            </>
                          ) : (
                            <span className="text-[var(--app-text-secondary)]">—</span>
                          )}
                        </td>
                        <td className="max-w-xs px-3 py-2 text-[11px] text-[var(--app-text)]">
                          {row.system ? (
                            <>
                              <span className="block truncate">{row.system.description || '—'}</span>
                              <span className="font-mono text-[10px] text-[var(--app-text-secondary)]">
                                قيد #{row.system.reference || '—'}
                              </span>
                            </>
                          ) : (
                            <span className="text-rose-500">غير مقيد بالنظام</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

export default ExchangeReconciliationPanel;
