import React from 'react';
import { CustomizableTableWrapper } from '@/ui/table-settings/TableSettingsButton';
import { CheckCircle2, AlertTriangle, Clock } from 'lucide-react';
import { formatNumberDisplay, cn } from '../../../../core/utils';
import { normalizeSearch } from '../../../../core/utils/search';
import { toCountedQuantity } from '../../utils/auditQuantity';
import { resolveAuditProductId, type AuditItems } from '../../utils/auditItemHelpers';
import { AuditItemRow, type AuditItemRowProduct, type AuditItemTarget } from './AuditItemRow';

export type { AuditItemTarget };
export type AuditStatusFilter = 'all' | 'discrepancy' | 'matched' | 'uncounted';

interface Props {
  items: AuditItems;
  quantitiesByProductId?: Record<string, number | null> | undefined;
  highlightedProductId?: string | null | undefined;
  filter: string;
  category?: string | null;
  statusFilter?: AuditStatusFilter;
  isCompleted: boolean;
  onRemoveItem?: (target: AuditItemTarget) => void;
  onQuantityChange?: ((productId: string, quantity: number | null) => void) | undefined;
  onSave?: () => void;
}

const resolveRowCounted = (
  field: Record<string, unknown>,
  productId: string,
  quantitiesByProductId?: Record<string, number | null>
): number | null => {
  if (
    quantitiesByProductId &&
    productId !== '' &&
    Object.prototype.hasOwnProperty.call(quantitiesByProductId, productId)
  ) {
    return quantitiesByProductId[productId] ?? null;
  }
  return toCountedQuantity(field.counted_quantity);
};

const AuditItemsTable: React.FC<Props> = ({
  items,
  quantitiesByProductId,
  highlightedProductId,
  filter,
  category,
  statusFilter = 'all',
  isCompleted,
  onRemoveItem,
  onQuantityChange,
  onSave,
}) => {
  // حماية الصف المُركَّز عليه من الاختفاء أثناء الكتابة تحت فلتر الحالة (P2-1)
  const [editingProductId, setEditingProductId] = React.useState<string | null>(null);

  const filteredFields = React.useMemo(() => {
    const searchTokens = normalizeSearch(filter).split(/\s+/).filter(Boolean);
    return items.filter(field => {
      const product = field.products as AuditItemRowProduct | null | undefined;
      if (!product) return false;
      const productId = resolveAuditProductId(field);

      const haystack = normalizeSearch(
        [product.name_ar, product.name, product.sku, product.part_number, product.brand]
          .filter(Boolean)
          .join(' ')
      );
      const matchesSearch = searchTokens.every(token => haystack.includes(token));
      const matchesCategory = !category || product.category === category;
      if (!matchesSearch || !matchesCategory) return false;

      if (editingProductId !== null && productId === editingProductId) return true;

      const counted = resolveRowCounted(field, productId, quantitiesByProductId);
      const isCounted = counted !== null;
      const expected = toCountedQuantity(field.expected_quantity) ?? 0;

      if (statusFilter === 'discrepancy') return counted !== null && counted !== expected;
      if (statusFilter === 'matched') return counted !== null && counted === expected;
      if (statusFilter === 'uncounted') return !isCounted;
      return true;
    });
  }, [items, filter, category, statusFilter, quantitiesByProductId, editingProductId]);

  const stats = React.useMemo(() => {
    let totalExpected = 0;
    let totalCounted = 0;
    let totalDiff = 0;
    let countedCount = 0;
    let discrepancyCount = 0;

    for (const field of filteredFields) {
      const productId = resolveAuditProductId(field);
      const expected = toCountedQuantity(field.expected_quantity) ?? 0;
      totalExpected += expected;

      const counted = resolveRowCounted(field, productId, quantitiesByProductId);
      if (counted === null) continue;

      const difference = counted - expected;
      totalCounted += counted;
      totalDiff += difference;
      countedCount += 1;
      if (difference !== 0) discrepancyCount += 1;
    }

    return {
      totalExpected,
      totalCounted,
      totalDiff,
      countedCount,
      pendingCount: filteredFields.length - countedCount,
      discrepancyCount,
    };
  }, [filteredFields, quantitiesByProductId]);

  const showActions = !isCompleted && !!onRemoveItem;

  if (filteredFields.length === 0) {
    const isSessionEmpty = items.length === 0;
    return (
      <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-gray-200 bg-[var(--app-surface)] py-16 text-center dark:border-slate-800">
        <Clock size={32} className="mb-3 text-gray-300 dark:text-slate-600" strokeWidth={1.5} />
        <p className="text-sm font-bold text-gray-500 dark:text-slate-400">
          {isSessionEmpty ? 'لم تتم إضافة أصناف إلى هذه الجلسة بعد' : 'لا توجد أصناف مطابقة'}
        </p>
        <p className="mt-1 text-xs text-gray-400 dark:text-slate-500">
          {isSessionEmpty
            ? 'ابحث عن صنف في الأعلى أو امسح الباركود أو اضغط «جرد كامل» للبدء'
            : 'جرّب تغيير فلتر البحث أو الفئة أو الحالة'}
        </p>
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-xl border border-gray-100 bg-[var(--app-surface)] shadow-sm dark:border-slate-800">
      <CustomizableTableWrapper tableId="inventory.audit_items" tableTitle="جدول الجرد">
        <div className="table-scroll-viewport custom-scrollbar overflow-x-auto">
          <table className="w-full border-collapse text-right text-xs">
            <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-100/95 font-bold uppercase tracking-wider text-slate-800 dark:border-slate-700 dark:bg-slate-900/95 dark:text-slate-100">
              <tr>
                <th className="w-8 border-l border-slate-200 p-2 text-center text-[10px] dark:border-slate-700 sm:w-10 sm:p-3 sm:text-xs">
                  #
                </th>
                <th className="min-w-[120px] border-l border-slate-200 p-2 text-[10px] dark:border-slate-700 sm:min-w-[180px] sm:p-3 sm:text-xs">
                  الصنف
                </th>
                <th className="hidden w-28 border-l border-slate-200 p-3 text-center dark:border-slate-700 md:table-cell">
                  رقم القطعة
                </th>
                <th className="hidden w-20 border-l border-slate-200 p-3 text-center text-[10px] dark:border-slate-700 sm:text-xs lg:table-cell">
                  المقاس
                </th>
                <th className="hidden w-20 border-l border-slate-200 p-3 text-center text-[10px] dark:border-slate-700 sm:text-xs lg:table-cell">
                  الفئة
                </th>
                <th className="w-16 border-l border-slate-200 bg-blue-50/70 p-2 text-center text-[10px] text-blue-800 dark:border-slate-700 dark:bg-blue-950/40 dark:text-blue-300 sm:w-28 sm:p-3 sm:text-xs">
                  الدفتر
                </th>
                <th className="w-24 border-l border-slate-200 bg-emerald-50/70 p-2 text-center text-[10px] text-emerald-800 dark:border-slate-700 dark:bg-emerald-950/40 dark:text-emerald-300 sm:w-36 sm:p-3 sm:text-xs">
                  الفعلي
                </th>
                <th className="w-16 border-l border-slate-200 p-2 text-center text-[10px] dark:border-slate-700 sm:w-24 sm:p-3 sm:text-xs">
                  الفرق
                </th>
                {showActions && (
                  <th className="w-10 p-2 text-center text-[10px] dark:border-slate-700 sm:w-12 sm:p-3 sm:text-xs">
                    حذف
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y dark:divide-slate-800">
              {filteredFields.map((field, index) => {
                const product = (field.products ?? {}) as AuditItemRowProduct;
                const productId = resolveAuditProductId(field);
                const expectedQty = toCountedQuantity(field.expected_quantity) ?? 0;
                const countedQty = resolveRowCounted(field, productId, quantitiesByProductId);
                const rowItemId =
                  typeof field.id === 'string' && field.id.length > 0
                    ? field.id
                    : typeof field.audit_item_id === 'string' && field.audit_item_id.length > 0
                      ? field.audit_item_id
                      : undefined;

                return (
                  <AuditItemRow
                    key={productId || `item-${index}`}
                    rowIndex={index}
                    productId={productId}
                    rowItemId={rowItemId}
                    product={product}
                    expectedQty={expectedQty}
                    countedQty={countedQty}
                    isCompleted={isCompleted}
                    isHighlighted={Boolean(highlightedProductId && productId === highlightedProductId)}
                    showActions={showActions}
                    onRemoveItem={onRemoveItem}
                    onQuantityChange={onQuantityChange}
                    onFocusChange={setEditingProductId}
                    onSave={onSave}
                  />
                );
              })}
            </tbody>

            <tfoot className="border-t-2 border-slate-200 bg-slate-100 dark:border-slate-700 dark:bg-slate-800/60">
              <tr className="text-xs font-black">
                <td colSpan={2} className="border-l p-3 dark:border-slate-700">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="text-gray-600 dark:text-slate-300">
                      الإجمالي:{' '}
                      <span className="text-blue-600 dark:text-blue-400">
                        {filteredFields.length} صنف
                      </span>
                    </span>
                    {stats.pendingCount > 0 && (
                      <span className="flex items-center gap-1 text-amber-600 dark:text-amber-400">
                        <Clock size={10} /> {stats.pendingCount} متبقٍ
                      </span>
                    )}
                    {stats.countedCount > 0 && (
                      <span className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                        <CheckCircle2 size={10} /> {stats.countedCount} مجرود
                      </span>
                    )}
                  </div>
                </td>
                <td colSpan={3} className="hidden border-l p-3 dark:border-slate-700 lg:table-cell" />
                <td className="hidden border-l p-3 dark:border-slate-700 md:table-cell lg:hidden" />
                <td className="border-l bg-blue-50/30 p-3 text-center font-mono text-blue-600 dark:border-slate-700 dark:bg-blue-950/20 dark:text-blue-400">
                  {formatNumberDisplay(stats.totalExpected)}
                </td>
                <td className="border-l bg-emerald-50/20 p-3 text-center font-mono text-emerald-600 dark:border-slate-700 dark:bg-emerald-950/20 dark:text-emerald-400">
                  {formatNumberDisplay(stats.totalCounted)}
                </td>
                <td
                  className={cn(
                    'border-l p-3 text-center font-mono text-lg dark:border-slate-700',
                    stats.totalDiff > 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : stats.totalDiff < 0
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-gray-500 dark:text-slate-400'
                  )}
                >
                  {stats.totalDiff > 0
                    ? `+${String(stats.totalDiff)}`
                    : stats.totalDiff !== 0
                      ? stats.totalDiff
                      : '—'}
                </td>
                {showActions && <td />}
              </tr>
            </tfoot>
          </table>
        </div>
      </CustomizableTableWrapper>

      {stats.discrepancyCount > 0 && (
        <div className="flex items-center gap-2 border-t border-slate-100 bg-rose-50/30 p-3 dark:border-slate-800 dark:bg-rose-900/5 md:hidden">
          <AlertTriangle size={14} className="shrink-0 text-rose-500" />
          <p className="text-[10px] font-bold text-rose-600 dark:text-rose-400">
            يوجد فروقات في {stats.discrepancyCount} صنف — راجع الأرقام قبل الإغلاق
          </p>
        </div>
      )}
    </div>
  );
};

export default React.memo(AuditItemsTable);
