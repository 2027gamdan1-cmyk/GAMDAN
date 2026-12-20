import React, { useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import ExcelTable from '../../../ui/common/ExcelTable';
import { formatCurrency } from '../../../core/utils';
import { Eye, Trash2, ArrowLeftRight, Package, Edit, FileSpreadsheet } from 'lucide-react';
import { useDeletePurchase } from '../hooks';
import { purchasesApi } from '../api';
import { useAuthStore } from '../../auth/store';
import { useFeedbackStore } from '../../feedback/store';
import { useAccompanyingInfoStore } from '../../accompanying-info';
import type { MatchedInvoiceItem } from '@/core/types/invoiceSearch';
import { EntityInfoDot } from '../../entity-inspector';
import { PurchasesCardsGrid } from './PurchasesCardsGrid';
import { ViewModeToggle, useResponsiveViewMode } from '../../../ui/common/ViewModeToggle';

export interface PurchaseTableRow {
  id: string;
  type: string;
  party: { name: string | null } | null;
  invoice_number: string | null;
  issue_date: string;
  status: string;
  payment_method: string | null;
  total_amount: number;
  total_document_amount?: number | null;
  currency_code: string | null;
  exchange_rate: number | null;
  matched_items?: MatchedInvoiceItem[];
  party_phone?: string | null;
  total_matching_count?: number;
}
interface PurchasesTableProps {
  data: PurchaseTableRow[];
  isLoading: boolean;
  onView: (id: string) => void;
  onEdit?: ((id: string) => void) | undefined;
  page?: number | undefined;
  limit?: number | undefined;
  onPageChange?: ((page: number) => void) | undefined;
}
type DeletePurchase = (id: string) => void;

const getSupplierName = (row: PurchaseTableRow): string => row.party?.name ?? 'مورد عام';
// invoices.total_amount is ALREADY in base currency (SAR); derive document amount when foreign
const getBaseAmount = (row: PurchaseTableRow): number => Number(row.total_amount) || 0;
const getDocumentAmount = (row: PurchaseTableRow): number => {
  if (!hasForeignCurrency(row)) return getBaseAmount(row);
  if (Number(row.total_document_amount) > 0) return Number(row.total_document_amount);
  const items = Array.isArray(row.matched_items) ? row.matched_items : [];
  if (items.length > 0 && items.length < 5) {
    const exactItemsSum = items.reduce((s, it) => s + (Number(it.total) || 0), 0);
    if (exactItemsSum > 0) return Math.round(exactItemsSum * 100) / 100;
  }
  const rate = Number(row.exchange_rate);
  if (rate > 0 && rate !== 1) return Math.round((getBaseAmount(row) / rate) * 100) / 100;
  return getBaseAmount(row);
};
const hasForeignCurrency = (row: PurchaseTableRow): boolean =>
  row.currency_code !== null && row.currency_code !== '' && row.currency_code !== 'SAR';

const getPurchaseStatusMeta = (
  status: string
): { label: string; color: 'emerald' | 'blue' | 'amber' | 'rose' | 'slate'; badgeCls: string } => {
  if (status === 'paid') {
    return {
      label: 'مدفوع',
      color: 'emerald',
      badgeCls: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400',
    };
  }
  if (status === 'posted') {
    return {
      label: 'مرحّل',
      color: 'blue',
      badgeCls: 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400',
    };
  }
  if (status === 'partially_paid') {
    return {
      label: 'مدفوع جزئياً',
      color: 'amber',
      badgeCls: 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400',
    };
  }
  if (status === 'void' || status === 'cancelled') {
    return {
      label: 'ملغي (عكسي)',
      color: 'rose',
      badgeCls: 'bg-rose-100 text-rose-700 dark:bg-rose-900/30 dark:text-rose-400',
    };
  }
  return {
    label: 'مسودة',
    color: 'slate',
    badgeCls: 'bg-gray-100 text-gray-600 dark:bg-slate-800 dark:text-slate-400',
  };
};

const invoiceColumn = {
  header: 'رقم الفاتورة',
  accessor: (row: PurchaseTableRow): React.ReactElement => (
    <div className="flex items-center gap-2">
      {row.type === 'purchase_return' && <ArrowLeftRight size={14} className="text-red-500" />}
      <span
        dir="ltr"
        className={`font-mono text-[13px] font-black sm:text-sm ${row.type === 'purchase_return' ? 'text-rose-700 dark:text-rose-400' : 'text-blue-700 dark:text-blue-400'}`}
      >
        {row.invoice_number ?? ''}
      </span>
      <EntityInfoDot
        type="invoice"
        id={row.id}
        label={row.invoice_number ?? undefined}
        subType={row.type}
        size="xs"
      />
    </div>
  ),
  width: '160px',
};
const dateColumn = {
  header: 'التاريخ',
  accessor: (row: PurchaseTableRow): React.ReactElement => (
    <span dir="ltr" className="font-mono text-[13px] font-bold text-slate-700 dark:text-slate-300">
      {row.issue_date}
    </span>
  ),
  width: '130px',
};
const PurchaseItemsCell = ({
  items,
}: {
  items?: MatchedInvoiceItem[] | undefined;
}): React.ReactElement => {
  const [expanded, setExpanded] = React.useState(false);
  const list = items || [];
  if (list.length === 0) {
    return <span className="text-[11px] text-gray-400 dark:text-slate-500">لا توجد أصناف مسجلة</span>;
  }

  const visibleItems = expanded ? list : list.slice(0, 2);
  const remainingCount = list.length - visibleItems.length;

  return (
    <div className="flex flex-col gap-1 py-1">
      <div className="flex flex-wrap gap-1">
        {visibleItems.map(item => (
          <span
            key={item.id}
            className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium ${
              item.is_direct_match
                ? 'bg-blue-100 text-blue-800 ring-1 ring-blue-500/30 dark:bg-blue-950/40 dark:text-blue-300'
                : 'bg-slate-100 text-slate-800 ring-1 ring-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700'
            }`}
            title={`التكلفة: ${item.unit_price} | الكمية: ${item.quantity}${item.part_number ? ` | رقم القطعة: ${item.part_number}` : ''}${item.brand ? ` | الماركة: ${item.brand}` : ''}`}
          >
            <Package size={11} className="shrink-0 text-blue-600 dark:text-blue-400" />
            <span className="font-semibold">{item.product_name}</span>
            {item.part_number && (
              <span className="font-mono text-[10px] font-bold text-indigo-600 dark:text-indigo-400">
                [{item.part_number}]
              </span>
            )}
            <span className="font-mono text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
              ×{item.quantity}
            </span>
            {item.product_id && (
              <EntityInfoDot
                type="product"
                id={item.product_id}
                label={item.product_name}
                size="xs"
              />
            )}
          </span>
        ))}
      </div>
      {list.length > 2 && (
        <button
          type="button"
          onClick={e => {
            e.stopPropagation();
            setExpanded(!expanded);
          }}
          className="cursor-pointer self-start text-[10px] font-bold text-blue-600 hover:text-blue-700 hover:underline dark:text-blue-400"
        >
          {expanded ? 'عرض أقل ▴' : `+${remainingCount} أصناف أخرى ▾`}
        </button>
      )}
    </div>
  );
};

const supplierColumn = {
  header: 'المورد',
  accessor: (row: PurchaseTableRow): React.ReactElement => (
    <div className="flex flex-col gap-0.5">
      <span className="text-[13.5px] font-extrabold text-slate-900 dark:text-white sm:text-sm">
        {getSupplierName(row)}
      </span>
      {row.party_phone && (
        <span className="font-mono text-xs font-bold text-slate-600 dark:text-slate-300">
          {row.party_phone}
        </span>
      )}
    </div>
  ),
  width: '160px',
};

const itemsColumn = {
  header: 'الأصناف والقطع',
  accessor: (row: PurchaseTableRow): React.ReactElement => (
    <PurchaseItemsCell items={row.matched_items} />
  ),
  width: '320px',
};

const paymentColumn = {
  header: 'طريقة الدفع',
  accessor: (row: PurchaseTableRow): React.ReactElement => (
    <span
      className={`inline-flex items-center rounded-md border px-2.5 py-1 text-xs font-extrabold ${
        row.payment_method === 'cash'
          ? 'border-emerald-200 bg-emerald-100 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300'
          : 'border-rose-200 bg-rose-100 text-rose-800 dark:border-rose-800 dark:bg-rose-900/40 dark:text-rose-300'
      }`}
    >
      {row.payment_method === 'cash' ? 'نقدي' : 'آجل'}
    </span>
  ),
  width: '105px',
  className: 'text-center',
};
const totalColumn = {
  header: 'إجمالي (الأساسي)',
  accessor: (row: PurchaseTableRow): React.ReactElement => (
    <div className="flex flex-col items-end">
      <span
        dir="ltr"
        className={`font-mono text-sm font-black leading-none md:text-base ${row.type === 'purchase_return' ? 'text-rose-700 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400'}`}
      >
        {formatCurrency(getDocumentAmount(row), row.currency_code ?? undefined)}
      </span>
      {hasForeignCurrency(row) && (
        <span dir="ltr" className="mt-1 text-xs font-extrabold text-blue-600 dark:text-blue-400">
          {formatCurrency(getBaseAmount(row), 'SAR')}
        </span>
      )}
    </div>
  ),
  className: 'text-left',
};
const statusColumn = {
  header: 'الحالة',
  accessor: (row: PurchaseTableRow): React.ReactElement => {
    const statusMeta = getPurchaseStatusMeta(row.status);
    return (
      <span className={`inline-flex items-center rounded-md px-2.5 py-1 text-xs font-extrabold ${statusMeta.badgeCls}`}>
        {statusMeta.label}
      </span>
    );
  },
  width: '100px',
  className: 'text-center',
};

const actionColumn = (
  onView: (id: string) => void,
  onEdit: ((id: string) => void) | undefined,
  onShareExcel: (e: React.MouseEvent, row: PurchaseTableRow) => void,
  onPrefetch: (id: string) => void,
  deletePurchase: DeletePurchase,
  isDeleting: boolean
): {
  header: string;
  accessor: (row: PurchaseTableRow) => React.ReactElement;
  width: string;
  className: string;
} => ({
  header: 'إجراءات',
  accessor: (row: PurchaseTableRow): React.ReactElement => {
    const handleDelete = (event: React.MouseEvent<HTMLButtonElement>): void => {
      event.stopPropagation();
      if (
        window.confirm(
          'هل أنت متأكد من حذف هذه الفاتورة؟ سيتم عكس أثرها المالي والمحاسبي والمخزني تلقائياً.'
        )
      )
        deletePurchase(row.id);
    };
    return (
      <div className="flex items-center justify-center gap-1">
        <button
          type="button"
          title="تنزيل / مشاركة Excel"
          onClick={e => {
            onShareExcel(e, row);
          }}
          className="rounded-lg p-1.5 text-emerald-600 transition-colors hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-900/20"
        >
          <FileSpreadsheet size={15} />
        </button>
        {onEdit && row.type === 'purchase' && row.status !== 'void' && row.status !== 'cancelled' && (
          <button
            type="button"
            title="تعديل الفاتورة"
            onClick={e => {
              e.stopPropagation();
              onEdit(row.id);
            }}
            className="rounded-lg p-1.5 text-amber-600 transition-colors hover:bg-amber-50 dark:text-amber-400 dark:hover:bg-amber-900/20"
          >
            <Edit size={15} />
          </button>
        )}
        <button
          type="button"
          title="عرض التفاصيل / طباعة"
          onMouseEnter={() => {
            onPrefetch(row.id);
          }}
          onClick={e => {
            e.stopPropagation();
            onView(row.id);
          }}
          className="rounded-lg p-1.5 text-blue-600 transition-colors hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-slate-800"
        >
          <Eye size={15} />
        </button>
        <button
          type="button"
          title="حذف الفاتورة"
          onClick={handleDelete}
          disabled={isDeleting}
          className="rounded-lg p-1.5 text-rose-500 transition-colors hover:bg-rose-50 disabled:opacity-40 dark:hover:bg-rose-900/20"
        >
          <Trash2 size={15} />
        </button>
      </div>
    );
  },
  width: '135px',
  className: 'text-center',
});

const DesktopPurchaseTable = ({
  data,
  onView,
  onEdit,
  onShareExcel,
  onPrefetch,
}: {
  data: PurchaseTableRow[];
  onView: (id: string) => void;
  onEdit?: ((id: string) => void) | undefined;
  onShareExcel: (e: React.MouseEvent, row: PurchaseTableRow) => void;
  onPrefetch: (id: string) => void;
}): React.ReactElement => {
  const { mutate: deletePurchase, isPending: isDeleting } = useDeletePurchase();
  const columns = [
    invoiceColumn,
    dateColumn,
    supplierColumn,
    itemsColumn,
    paymentColumn,
    totalColumn,
    statusColumn,
    actionColumn(onView, onEdit, onShareExcel, onPrefetch, deletePurchase, isDeleting),
  ];
  return (
    <div className="flex min-h-[380px] flex-1 flex-col overflow-hidden rounded-2xl border border-gray-100 bg-[var(--app-surface)] shadow-sm dark:border-slate-800">
      <ExcelTable
        columns={columns}
        data={data}
        colorTheme="blue"
        onRowDoubleClick={row => {
          onView(row.id);
        }}
        onRowClick={row => {
          onPrefetch(row.id);
          const store = useAccompanyingInfoStore.getState();
          if (store.isOpen) {
            store.setTarget({
              type: 'invoice',
              id: row.id,
              title: `فاتورة مشتريات ${row.invoice_number || row.id.slice(0, 8)}`,
            });
          }
        }}
      />
    </div>
  );
};

const PurchasesTable: React.FC<PurchasesTableProps> = ({
  data,
  isLoading,
  onView,
  onEdit,
  page = 0,
  limit = 50,
  onPageChange,
}) => {
  const { mutate: deletePurchase, isPending: isDeleting } = useDeletePurchase();
  const [viewMode, setViewMode] = useResponsiveViewMode();
  const queryClient = useQueryClient();
  const { user } = useAuthStore();
  const { showToast } = useFeedbackStore();

  const handlePrefetch = useCallback(
    (id: string) => {
      void queryClient.prefetchQuery({
        queryKey: ['purchase_details', id],
        queryFn: async () => {
          const { data: details, error } = await purchasesApi.getPurchaseDetails(
            id,
            user?.company_id
          );
          if (error) throw error;
          return details;
        },
        staleTime: 1000 * 60 * 5,
      });
    },
    [queryClient, user?.company_id]
  );

  const handleShareExcel = useCallback(
    async (e: React.MouseEvent, row: PurchaseTableRow) => {
      e.stopPropagation();
      try {
        const { generateInvoiceExcelBlob } =
          await import('../../../core/utils/invoiceExcelExporter');
        const { data: fullInvoice } = await purchasesApi.getPurchaseDetails(
          row.id,
          user?.company_id
        );
        const rawItems = ((fullInvoice as any)?.invoice_items ?? []) as Array<any>;
        const mappedItems = rawItems.map(item => ({
          name: item.product?.name_ar ?? item.description ?? 'صنف',
          sku: item.product?.part_number ?? item.product?.sku ?? '',
          quantity: Number(item.quantity ?? 0),
          unitPrice: Number(item.unit_price ?? 0),
          total: Number(item.total ?? 0),
        }));
        const docTotal = getDocumentAmount(row);
        const invCurrency = (fullInvoice as { currency_code?: string } | null)?.currency_code || row.currency_code || 'SAR';
        const supplierPhone =
          (fullInvoice as { party?: { phone?: string | null } } | null)?.party?.phone || undefined;
        const excelData = {
          companyName: '',
          companyAddress: '',
          taxNumber: '',
          invoiceNumber: row.invoice_number || '',
          issueDate: row.issue_date,
          customerName: getSupplierName(row),
          issuedBy: '',
          items: mappedItems,
          subtotal: docTotal,
          totalAmount: docTotal,
          currency: invCurrency,
        };
        const blob = await generateInvoiceExcelBlob(excelData);
        const { shareExcelViaWhatsApp } = await import('../../../core/utils/shareUtils');
        const result = await shareExcelViaWhatsApp({
          blob,
          fileName: `فاتورة_مشتريات_${row.invoice_number || row.id}.xlsx`,
          shareTitle: `فاتورة مشتريات ${row.invoice_number}`,
          shareText: `السلام عليكم ورحمة الله وبركاته، مرفق لكم فاتورة مشتريات رقم ${row.invoice_number || row.id} — ${getSupplierName(row)}.`,
          ...(supplierPhone ? { phone: supplierPhone } : {}),
          openWhatsAppOnDesktop: true,
        });
        if (result === 'download_and_wa') {
          showToast('تم تنزيل ملف Excel وفتح واتساب بنجاح', 'success');
        } else if (result === 'downloaded') {
          showToast('تم تنزيل ملف Excel بنجاح', 'success');
        }
      } catch {
        showToast('فشل في مشاركة فاتورة المشتريات', 'error');
      }
    },
    [showToast, user?.company_id]
  );

  if (isLoading)
    return (
      <div className="animate-pulse p-12 text-center text-gray-500">
        جاري مزامنة سجلات التوريد...
      </div>
    );

  const totalServer = data[0]?.total_matching_count ?? data.length;
  const totalPages = Math.max(1, Math.ceil(totalServer / limit));

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] px-2.5 py-1.5 shadow-2xs">
        <span className="text-xs font-extrabold text-[var(--app-text-secondary)]">
          سجل فواتير المشتريات ({data.length})
        </span>
        <ViewModeToggle mode={viewMode} onChange={setViewMode} />
      </div>
      {viewMode === 'cards' ? (
        <PurchasesCardsGrid
          data={data}
          isDeleting={isDeleting}
          onView={onView}
          onEdit={onEdit}
          onShareExcel={handleShareExcel}
          onDelete={deletePurchase}
          getSupplierName={getSupplierName}
          getDocumentAmount={getDocumentAmount}
          getBaseAmount={getBaseAmount}
          hasForeignCurrency={hasForeignCurrency}
          getStatusMeta={getPurchaseStatusMeta}
        />
      ) : (
        <DesktopPurchaseTable
          data={data}
          onView={onView}
          onEdit={onEdit}
          onShareExcel={handleShareExcel}
          onPrefetch={handlePrefetch}
        />
      )}
      {onPageChange && (totalPages > 1 || page > 0) && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface-hover)]/40 px-4 py-2 text-xs font-bold text-[var(--app-text-secondary)]">
          <span>
            عرض {page * limit + 1}–{page * limit + data.length} من أصل {totalServer} فاتورة (صفحة{' '}
            {page + 1} من {totalPages})
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={page <= 0}
              onClick={() => onPageChange(Math.max(0, page - 1))}
              className="rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-1 text-xs font-bold text-[var(--app-text)] transition-colors hover:bg-blue-50 disabled:opacity-40 dark:hover:bg-blue-900/20"
            >
              السابق
            </button>
            <button
              type="button"
              disabled={page + 1 >= totalPages}
              onClick={() => onPageChange(page + 1)}
              className="rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-1 text-xs font-bold text-[var(--app-text)] transition-colors hover:bg-blue-50 disabled:opacity-40 dark:hover:bg-blue-900/20"
            >
              التالي
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default PurchasesTable;
