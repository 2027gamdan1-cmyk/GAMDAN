import type { FC } from 'react';
import { ArrowLeftRight, Calendar, Edit, Eye, FileSpreadsheet, Package, Printer, Trash2, User } from 'lucide-react';
import type { PurchaseTableRow } from './purchasesTableTypes';
import { cn, formatCurrency } from '../../../core/utils';
import { CardActionsMenu } from '../../../ui/common/CardActionsMenu';

interface PurchasesCardsGridProps {
  data: PurchaseTableRow[];
  isDeleting: boolean;
  onView: (id: string) => void;
  onEdit?: ((id: string) => void) | undefined;
  onShareExcel?: ((e: React.MouseEvent, row: PurchaseTableRow) => void) | undefined;
  onDelete: (id: string) => void;
  getSupplierName: (row: PurchaseTableRow) => string;
  getDocumentAmount: (row: PurchaseTableRow) => number;
  getBaseAmount: (row: PurchaseTableRow) => number;
  hasForeignCurrency: (row: PurchaseTableRow) => boolean;
  getStatusMeta: (status: string) => { label: string; badgeCls: string };
}

interface PurchaseTone {
  bar: string;
  border: string;
  payBadge: string;
  payLabel: string;
  amountCls: string;
}

const getPurchaseTone = (row: PurchaseTableRow): PurchaseTone => {
  if (row.type === 'purchase_return') {
    return {
      bar: 'from-rose-600 via-red-500 to-orange-500',
      border: 'border-rose-200/80 hover:border-rose-400 dark:border-rose-900/50',
      payBadge: 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300',
      payLabel: 'مرتجع',
      amountCls: 'text-rose-700 dark:text-rose-400',
    };
  }
  if (row.payment_method === 'credit') {
    return {
      bar: 'from-amber-500 via-orange-500 to-rose-500',
      border: 'border-amber-200/80 hover:border-amber-400 dark:border-amber-900/50',
      payBadge: 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300',
      payLabel: 'آجل',
      amountCls: 'text-blue-700 dark:text-blue-400',
    };
  }
  return {
    bar: 'from-blue-600 via-indigo-500 to-teal-500',
    border: 'border-blue-200/80 hover:border-blue-400 dark:border-blue-900/50',
    payBadge: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
    payLabel: 'نقدي',
    amountCls: 'text-emerald-700 dark:text-emerald-400',
  };
};

const PurchaseCardBody: FC<{
  row: PurchaseTableRow;
  tone: PurchaseTone;
  supplierName: string;
  docAmount: number;
  baseAmount: number;
  isForeign: boolean;
  statusMeta: { label: string; badgeCls: string };
}> = ({ row, tone, supplierName, docAmount, baseAmount, isForeign, statusMeta }) => {
  const itemsCount = row.matched_items?.length ?? 0;
  return (
    <div className="flex flex-1 flex-col gap-1.5 p-2 sm:p-3">
      <div className="flex items-center justify-between gap-1">
        <span dir="ltr" className="inline-flex items-center gap-0.5 truncate font-mono text-[10px] font-black text-blue-700 dark:text-blue-400 sm:text-xs">
          {row.type === 'purchase_return' && <ArrowLeftRight size={10} className="text-rose-500" />}
          #{row.invoice_number ?? ''}
        </span>
        <span className={cn('shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-black', tone.payBadge)}>
          {tone.payLabel}
        </span>
      </div>
      <div className="flex items-center gap-1 text-slate-900 dark:text-white">
        <User size={11} className="hidden shrink-0 text-slate-400 sm:inline" />
        <h4 className="line-clamp-1 text-[11px] font-extrabold sm:text-[13px]">{supplierName}</h4>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-1">
        <span className={cn('rounded-md px-1.5 py-0.5 text-[10px] font-extrabold', statusMeta.badgeCls)}>{statusMeta.label}</span>
        {itemsCount > 0 && (
          <span className="inline-flex items-center gap-0.5 font-mono text-[10px] font-bold text-slate-500 dark:text-slate-400">
            <Package size={10} className="hidden sm:inline" />
            {itemsCount}
          </span>
        )}
      </div>
      <div className="mt-auto pt-1">
        <div dir="ltr" className={cn('truncate text-right font-mono text-xs font-black sm:text-base', tone.amountCls)}>
          {formatCurrency(docAmount, row.currency_code ?? undefined)}
        </div>
        {isForeign && (
          <div dir="ltr" className="truncate text-right font-mono text-[10px] font-bold text-blue-600 dark:text-blue-400">
            ≈ {formatCurrency(baseAmount, 'SAR')}
          </div>
        )}
      </div>
    </div>
  );
};

const PurchaseCardFooter: FC<{
  row: PurchaseTableRow;
  isDeleting: boolean;
  onView: (id: string) => void;
  onEdit?: ((id: string) => void) | undefined;
  onShareExcel?: ((e: React.MouseEvent, row: PurchaseTableRow) => void) | undefined;
  onDelete: (id: string) => void;
}> = ({ row, isDeleting, onView, onEdit, onShareExcel, onDelete }) => (
  <div
    className="flex items-center justify-between gap-1 border-t border-[var(--app-border)]/70 bg-slate-50/70 px-1.5 py-1.5 dark:bg-slate-900/50 sm:px-3"
    onClick={e => { e.stopPropagation(); }}
  >
    <span className="inline-flex items-center gap-0.5 truncate font-mono text-[10px] font-bold text-slate-500 dark:text-slate-400">
      <Calendar size={10} className="hidden sm:inline" />
      {row.issue_date}
    </span>
    <div data-card-actions="" className="flex shrink-0 items-center gap-0.5 sm:gap-1">
        <CardActionsMenu title={`#${row.id}`} actions={[
        ...(onShareExcel ? [{ label: 'تصدير / مشاركة Excel', icon: <FileSpreadsheet size={16} />, onClick: (e: React.MouseEvent<HTMLButtonElement>) => { onShareExcel(e, row); } }] : []),
        ...(onEdit && row.type === 'purchase' && row.status !== 'void' && row.status !== 'cancelled' ? [{ label: 'تعديل الفاتورة', icon: <Edit size={16} />, onClick: () => { onEdit(row.id); } }] : []),
        { label: 'معاينة / طباعة', icon: <Eye size={16} />, onClick: () => { onView(row.id); } },
        { label: 'حذف', icon: <Trash2 size={16} />, danger: true, disabled: isDeleting, onClick: () => { if (window.confirm('هل أنت متأكد من حذف فاتورة الشراء؟ سيتم عكس الأثر المالي والمخزني تلقائياً.')) { onDelete(row.id); } } },
      ]} />
      {onShareExcel && (
        <button
          type="button"
          onClick={e => { onShareExcel(e, row); }}
          title="تصدير / مشاركة Excel"
          className="hidden rounded-md p-1 text-emerald-600 hover:bg-emerald-50 dark:text-emerald-400 sm:inline-flex"
        >
          <FileSpreadsheet size={13} />
        </button>
      )}
      {onEdit && row.type === 'purchase' && row.status !== 'void' && row.status !== 'cancelled' && (
        <button
          type="button"
          onClick={() => { onEdit(row.id); }}
          title="تعديل الفاتورة"
          className="rounded-md p-1 text-amber-600 hover:bg-amber-50 dark:text-amber-400"
        >
          <Edit size={12} />
        </button>
      )}
      <button type="button" onClick={() => { onView(row.id); }} title="طباعة / معاينة" className="hidden rounded-md p-1 text-slate-600 hover:bg-blue-50 hover:text-blue-600 dark:text-slate-300 sm:inline-flex">
        <Printer size={13} />
      </button>
      <button type="button" onClick={() => { onView(row.id); }} title="معاينة" className="rounded-md p-1 text-blue-600 hover:bg-blue-50 dark:text-blue-400">
        <Eye size={12} />
      </button>
      <button
        type="button"
        disabled={isDeleting}
        onClick={() => {
          if (window.confirm('هل أنت متأكد من حذف فاتورة الشراء؟ سيتم عكس الأثر المالي والمخزني تلقائياً.')) {
            onDelete(row.id);
          }
        }}
        title="حذف"
        className="rounded-md p-1 text-rose-600 hover:bg-rose-50 disabled:opacity-40 dark:text-rose-400"
      >
        <Trash2 size={12} />
      </button>
    </div>
  </div>
);

const PurchaseCard: FC<{
  row: PurchaseTableRow;
  isDeleting: boolean;
  onView: (id: string) => void;
  onEdit?: ((id: string) => void) | undefined;
  onShareExcel?: ((e: React.MouseEvent, row: PurchaseTableRow) => void) | undefined;
  onDelete: (id: string) => void;
  supplierName: string;
  docAmount: number;
  baseAmount: number;
  isForeign: boolean;
  statusMeta: { label: string; badgeCls: string };
}> = ({ row, isDeleting, onView, onEdit, onShareExcel, onDelete, supplierName, docAmount, baseAmount, isForeign, statusMeta }) => {
  const tone = getPurchaseTone(row);
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => { onView(row.id); }}
      onKeyDown={e => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onView(row.id);
        }
      }}
      className={cn(
        'group flex cursor-pointer flex-col justify-between overflow-hidden rounded-xl border bg-[var(--app-surface)] shadow-xs transition-all hover:-translate-y-0.5 hover:shadow-md',
        tone.border
      )}
    >
      <div className={`h-1.5 w-full bg-gradient-to-l ${tone.bar}`} />
      <PurchaseCardBody
        row={row}
        tone={tone}
        supplierName={supplierName}
        docAmount={docAmount}
        baseAmount={baseAmount}
        isForeign={isForeign}
        statusMeta={statusMeta}
      />
      <PurchaseCardFooter
        row={row}
        isDeleting={isDeleting}
        onView={onView}
        onEdit={onEdit}
        onShareExcel={onShareExcel}
        onDelete={onDelete}
      />
    </div>
  );
};

export const PurchasesCardsGrid: FC<PurchasesCardsGridProps> = ({
  data,
  isDeleting,
  onView,
  onEdit,
  onShareExcel,
  onDelete,
  getSupplierName,
  getDocumentAmount,
  getBaseAmount,
  hasForeignCurrency,
  getStatusMeta,
}) => (
  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 p-1 sm:gap-3 sm:p-2">
    {data.map(row => (
      <PurchaseCard
        key={row.id}
        row={row}
        isDeleting={isDeleting}
        onView={onView}
        onEdit={onEdit}
        onShareExcel={onShareExcel}
        onDelete={onDelete}
        supplierName={getSupplierName(row)}
        docAmount={getDocumentAmount(row)}
        baseAmount={getBaseAmount(row)}
        isForeign={hasForeignCurrency(row)}
        statusMeta={getStatusMeta(row.status)}
      />
    ))}
  </div>
);

export default PurchasesCardsGrid;
