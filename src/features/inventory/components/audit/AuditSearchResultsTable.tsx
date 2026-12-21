/**
 * AuditSearchResultsTable — جدول نتائج البحث الموحّد لجلسات الجرد والجرد السريع.
 * يعرض: الصنف، رقم القطعة/SKU، الشركة الصانعة، المقاس، الفرع، الكمية الموجودة، سعر الشراء، وسعر البيع
 * بخطوط واضحة ومكبّرة وتنسيق داكن/فاتح متّسق.
 */
import React from 'react';
import { CheckCircle2 } from 'lucide-react';
import { formatNumberDisplay, cn } from '../../../../core/utils';
import type { SearchResultProduct } from '../../services/productSearchService';

export type SearchHighlightMode =
  | { type: 'branch'; id?: string | undefined }
  | { type: 'warehouse'; id: string };

interface AuditSearchResultsTableProps {
  results: SearchResultProduct[] | undefined;
  highlightMode: SearchHighlightMode;
  existingProductIds?: Set<string> | undefined;
  emptyQtyLabel?: '0' | '—';
  onSelect: (product: SearchResultProduct) => void;
}

interface StockRowEntry {
  key: string;
  label: string;
  tooltip: string;
  quantity: number;
  isHighlighted: boolean;
}

const buildStockEntries = (
  product: SearchResultProduct,
  mode: SearchHighlightMode
): StockRowEntry[] => {
  const dist = product.warehouse_distribution ?? [];
  const entries = dist
    .map((entry, idx) => {
      const isHighlighted =
        mode.type === 'warehouse'
          ? Boolean(mode.id && entry.warehouse_id === mode.id)
          : Boolean(mode.id && entry.branch_id === mode.id);
      const label =
        entry.branch_name?.trim() ||
        entry.branch_code?.trim() ||
        entry.warehouse_name?.trim() ||
        'مستودع غير محدد';
      return {
        key: `${entry.warehouse_id || entry.branch_id || label}-${idx}`,
        label,
        tooltip: entry.warehouse_name?.trim() || label,
        quantity: Number(entry.quantity) || 0,
        isHighlighted,
      };
    })
    .filter(e => e.quantity !== 0 || e.isHighlighted);

  return entries.sort((a, b) => {
    if (a.isHighlighted !== b.isHighlighted) return a.isHighlighted ? -1 : 1;
    return b.quantity - a.quantity;
  });
};

const formatPrice = (value: number | undefined): string => {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return '—';
  return formatNumberDisplay(num);
};

export const AuditSearchResultsTable: React.FC<AuditSearchResultsTableProps> = ({
  results,
  highlightMode,
  existingProductIds,
  emptyQtyLabel = '0',
  onSelect,
}) => (
  <div className="custom-scrollbar max-h-[65vh] overflow-x-auto overflow-y-auto">
    <table className="w-full min-w-[920px] border-collapse border border-slate-200 text-right text-sm dark:border-slate-700">
      <thead className="sticky top-0 z-10 bg-slate-100/95 shadow-sm backdrop-blur-sm dark:bg-slate-900/95">
        <tr className="text-xs font-black text-slate-800 dark:text-slate-100 sm:text-[13px]">
          <th className="min-w-[260px] border border-slate-200 px-3 py-2.5 dark:border-slate-700">
            الصنف
          </th>
          <th className="w-32 border border-slate-200 px-2.5 py-2.5 text-center dark:border-slate-700">
            رقم القطعة / SKU
          </th>
          <th className="w-28 border border-slate-200 px-2.5 py-2.5 text-center dark:border-slate-700">
            الشركة الصانعة
          </th>
          <th className="w-20 border border-slate-200 px-2 py-2.5 text-center dark:border-slate-700">
            المقاس
          </th>
          <th className="w-36 border border-slate-200 px-2.5 py-2.5 text-center dark:border-slate-700">
            الفرع
          </th>
          <th className="w-24 border border-slate-200 bg-emerald-50/70 px-2.5 py-2.5 text-center text-emerald-800 dark:border-slate-700 dark:bg-emerald-950/40 dark:text-emerald-300">
            الكمية الموجودة
          </th>
          <th className="w-28 border border-slate-200 bg-amber-50/70 px-2.5 py-2.5 text-center text-amber-800 dark:border-slate-700 dark:bg-amber-950/40 dark:text-amber-300">
            سعر الشراء
          </th>
          <th className="w-28 border border-slate-200 bg-blue-50/70 px-2.5 py-2.5 text-center text-blue-800 dark:border-slate-700 dark:bg-blue-950/40 dark:text-blue-300">
            سعر البيع
          </th>
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-200 dark:divide-slate-700">
        {results?.map(p => {
          const entries = buildStockEntries(p, highlightMode);
          const purchasePrice = p.purchase_price ?? p.cost_price;
          const isAlreadyAdded = existingProductIds?.has(p.id) ?? false;

          return (
            <tr
              key={p.id}
              onClick={() => {
                onSelect(p);
              }}
              className={cn(
                'cursor-pointer bg-[var(--app-surface)] transition-colors hover:bg-blue-50 dark:hover:bg-slate-700/80',
                isAlreadyAdded && 'bg-emerald-50/60 dark:bg-emerald-950/30'
              )}
            >
              <td className="border border-slate-200 px-3 py-3 text-sm font-black leading-snug text-slate-900 dark:border-slate-700 dark:text-slate-50 sm:text-[15px]">
                <div className="flex flex-wrap items-center gap-2">
                  <span>{p.name_ar || p.name}</span>
                  {isAlreadyAdded && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                      <CheckCircle2 size={12} />
                      موجود بالجرد
                    </span>
                  )}
                </div>
              </td>
              <td className="border border-slate-200 px-2.5 py-3 text-center font-mono text-xs font-bold text-slate-700 dark:border-slate-700 dark:text-slate-200 sm:text-sm">
                {p.part_number || p.sku || '-'}
              </td>
              <td className="border border-slate-200 px-2.5 py-3 text-center text-xs font-bold text-slate-700 dark:border-slate-700 dark:text-slate-200 sm:text-sm">
                {p.brand || '-'}
              </td>
              <td className="border border-slate-200 px-2 py-3 text-center text-xs font-bold text-blue-600 dark:border-slate-700 dark:text-blue-400 sm:text-sm">
                {p.size || '-'}
              </td>
              <td className="border border-slate-200 px-2 py-2.5 text-center dark:border-slate-700">
                {entries.length > 0 ? (
                  <div className="flex flex-col items-center gap-1">
                    {entries.map(entry => (
                      <span
                        key={entry.key}
                        className={cn(
                          'inline-flex max-w-full items-center truncate rounded-md border px-2 py-0.5 text-xs font-bold',
                          entry.isHighlighted
                            ? 'border-blue-300 bg-blue-50 text-blue-800 dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-300'
                            : 'border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200'
                        )}
                        title={entry.tooltip}
                      >
                        {entry.label}
                      </span>
                    ))}
                  </div>
                ) : (
                  <span className="text-xs font-bold text-gray-400 dark:text-slate-500">—</span>
                )}
              </td>
              <td className="border border-slate-200 bg-emerald-50/30 px-2 py-2.5 text-center dark:border-slate-700 dark:bg-emerald-950/15">
                {entries.length > 0 ? (
                  <div className="flex flex-col items-center gap-1">
                    {entries.map(entry => (
                      <span
                        key={`qty-${entry.key}`}
                        className={cn(
                          'font-mono text-sm font-black sm:text-[15px]',
                          entry.quantity > 0
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : entry.quantity < 0
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-gray-400 dark:text-slate-500'
                        )}
                      >
                        {formatNumberDisplay(entry.quantity)}
                      </span>
                    ))}
                  </div>
                ) : (
                  <span className="font-mono text-sm font-black text-gray-400 dark:text-slate-500">
                    {emptyQtyLabel}
                  </span>
                )}
              </td>
              <td className="border border-slate-200 bg-amber-50/30 px-2.5 py-3 text-center font-mono text-xs font-black text-amber-700 dark:border-slate-700 dark:bg-amber-950/15 dark:text-amber-300 sm:text-sm">
                {formatPrice(purchasePrice)}
              </td>
              <td className="border border-slate-200 bg-blue-50/30 px-2.5 py-3 text-center font-mono text-xs font-black text-blue-700 dark:border-slate-700 dark:bg-blue-950/15 dark:text-blue-300 sm:text-sm">
                {formatPrice(p.sale_price)}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  </div>
);
