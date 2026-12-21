import React from 'react';
import { Trash2, Calendar, Receipt } from 'lucide-react';
import ExcelTable from '../../../ui/common/ExcelTable';
import { toBaseCurrency } from '../../../core/utils';
import type { Expense } from '../types';
import EmptyState from '../../../ui/base/EmptyState';
import { exportGenericTableToExcel } from '../../../core/utils/genericExcelExporter';

interface ExpenseTableProps {
  expenses: Expense[];
  isLoading: boolean;
  onDelete: (id: string) => void;
  onViewLedger?: (categoryId?: string) => void;
}

interface ExpenseWithLegacyRef extends Expense {
  voucher_no?: string | null;
  reference_no?: string | null;
}

const getExpenseVoucherRef = (row: Expense): string => {
  const legacy = row as ExpenseWithLegacyRef;
  return row.voucher_number || legacy.voucher_no || legacy.reference_no || '---';
};

const ExpenseTable: React.FC<ExpenseTableProps> = ({
  expenses,
  isLoading,
  onDelete,
  onViewLedger,
}) => {
  const handleExport = () => {
    const headers = ['رقم السند', 'البيان', 'التصنيف', 'التاريخ', 'المبلغ', 'العملة', 'الحالة'];
    const rows = expenses.map(e => [
      getExpenseVoucherRef(e),
      e.description,
      e.category_name,
      e.expense_date,
      e.amount,
      e.currency_code,
      e.status === 'paid'
        ? 'مدفوع'
        : e.status === 'posted'
          ? 'مرحل'
          : e.status === 'void'
            ? 'ملغي'
            : 'مسودة',
    ]);
    void exportGenericTableToExcel({
      title: 'سجل المصروفات التشغيلية',
      subtitle: `إجمالي المصروفات: ${expenses.length} سند`,
      headers,
      rows,
      colorTheme: 'orange',
    });
  };

  const columns = [
    {
      header: 'رقم السند',
      accessor: (row: Expense) => {
        const val = getExpenseVoucherRef(row);
        return (
          <span dir="ltr" className="font-mono font-bold text-gray-400 dark:text-slate-500">
            {val}
          </span>
        );
      },
      width: '100px',
      sortKey: 'voucher_number',
    },
    {
      header: 'البيان / الوصف',
      accessor: (row: Expense) => (
        <div className="flex flex-col">
          <span className="font-bold text-gray-800 dark:text-slate-200">{row.description}</span>
          <span className="mt-0.5 w-fit rounded border bg-gray-50 px-1.5 text-[10px] text-gray-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-500">
            {row.category_name}
          </span>
        </div>
      ),
      sortKey: 'description',
    },
    {
      header: 'التاريخ',
      accessor: (row: Expense) => (
        <div className="flex items-center gap-2 font-mono text-xs text-gray-600 dark:text-slate-400">
          <Calendar size={14} className="opacity-50" />
          <span dir="ltr">{row.expense_date}</span>
        </div>
      ),
      width: '130px',
      sortKey: 'expense_date',
    },
    {
      header: 'المبلغ (الأساسي)',
      accessor: (row: Expense) => {
        const baseAmount = toBaseCurrency(row);
        return (
          <div className="flex flex-col items-end">
            <span
              dir="ltr"
              className="font-mono text-sm font-bold leading-none text-rose-600 dark:text-rose-400"
            >
              {row.amount.toLocaleString('en-US', { minimumFractionDigits: 2 })}
              <span className="ml-1 text-[10px] font-bold uppercase tracking-widest text-gray-400">
                {row.currency_code}
              </span>
            </span>
            {row.currency_code !== 'SAR' && (
              <span dir="ltr" className="mt-1 text-xs font-bold text-blue-500">
                {baseAmount.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                <span className="ml-1 text-[10px]">SAR</span>
              </span>
            )}
          </div>
        );
      },
      className: 'text-left',
      sortKey: 'amount',
    },
    {
      header: 'الحالة',
      accessor: (row: Expense) => {
        const isVoid = row.status === 'void';
        const isPaid = row.status === 'paid';
        const isPosted = row.status === 'posted';

        return (
          <span
            className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-tighter ${
              isVoid
                ? 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                : isPaid
                  ? 'border-emerald-100 bg-emerald-50 text-emerald-700 dark:border-emerald-900/30 dark:bg-emerald-900/20 dark:text-emerald-400'
                  : isPosted
                    ? 'border-blue-100 bg-blue-50 text-blue-700 dark:border-blue-900/30 dark:bg-blue-900/20 dark:text-blue-400'
                    : 'border-gray-200 bg-gray-50 text-gray-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-500'
            }`}
          >
            {isVoid ? 'ملغي (عكسي)' : isPaid ? 'مدفوع' : isPosted ? 'مرحل' : 'مسودة'}
          </span>
        );
      },
      width: '100px',
      className: 'text-center',
    },
    {
      header: 'إجراءات',
      accessor: (row: Expense) => (
        <div className="flex items-center justify-center gap-1.5">
          {onViewLedger && row.category_id && (
            <button
              onClick={() => {
                onViewLedger(row.category_id);
              }}
              className="p-1.5 text-gray-400 transition-colors hover:text-blue-600 dark:hover:text-blue-400"
              title="عرض كشف الحساب لهذا التصنيف"
            >
              <Receipt size={15} />
            </button>
          )}
          {row.status !== 'void' && !row.is_journal_sourced && (
            <button
              onClick={() => {
                if (
                  window.confirm(
                    'هل أنت متأكد من إلغاء هذا المصروف؟ سيتم إيقاف المصروف وإنشاء قيد عكسي لتسوية الحسابات تلقائياً.'
                  )
                )
                  onDelete(row.id);
              }}
              className="p-1.5 text-gray-300 transition-colors hover:text-red-500 dark:text-slate-600 dark:hover:text-red-400"
              title="إلغاء المصروف وعكس قيده"
            >
              <Trash2 size={15} />
            </button>
          )}
        </div>
      ),
      width: '90px',
      className: 'text-center',
    },
  ];

  if (!isLoading && expenses.length === 0) {
    return (
      <EmptyState
        icon={Receipt}
        title="سجل مصروفات خالٍ"
        description="لم يتم تسجيل أي مصروفات تشغيلية حتى الآن. المصروفات تساعدك في تتبع التدفق النقدي بدقة."
      />
    );
  }

  return (
    <div className="flex min-h-[480px] flex-1 flex-col overflow-hidden rounded-2xl border border-gray-100 bg-[var(--app-surface)] shadow-sm transition-colors dark:border-slate-800">
      <ExcelTable
        columns={columns}
        data={expenses}
        colorTheme="orange"
        title="سجل المصروفات التشغيلية"
        onExport={handleExport}
      />
    </div>
  );
};

export default ExpenseTable;
