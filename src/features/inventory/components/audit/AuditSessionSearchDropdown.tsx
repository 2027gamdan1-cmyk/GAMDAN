import React from 'react';
import { ScanBarcode, Plus, CheckCircle2 } from 'lucide-react';
import SearchInput from '../../../../ui/components/SearchInput';
import SearchDropdown from '../../../../ui/components/SearchDropdown';
import { formatNumberDisplay, cn } from '../../../../core/utils';
import type { Product } from '../../types';
import type { SearchResultProduct } from '../../services/productService';

interface AuditSessionSearchDropdownProps {
  filter: string;
  setFilter: (val: string) => void;
  showResults: boolean;
  setShowResults: (show: boolean) => void;
  isLoadingSearch: boolean;
  isAddingItem: boolean;
  searchResults: SearchResultProduct[] | undefined;
  onAddItem: (product: Product) => void;
  onOpenScanner: () => void;
  onOpenAddProduct?: () => void;
  /** معرّف فرع الجلسة الحالية لتمييز كمياته أولاً. */
  currentBranchId?: string | undefined;
  /** معرّفات الأصناف المضافة مسبقاً للجلسة لتنبيه المستخدم ومنع الإضافة المكررة. */
  existingProductIds?: Set<string> | undefined;
}

interface StockBranchSummary {
  branchLabel: string;
  warehouseLabel?: string;
  branchId?: string | undefined;
  quantity: number;
  isCurrentBranch: boolean;
}

const buildStockSummaries = (
  product: SearchResultProduct,
  currentBranchId?: string
): StockBranchSummary[] => {
  const dist = product.warehouse_distribution ?? [];
  const entries = dist
    .map(entry => ({
      branchLabel:
        entry.branch_name?.trim() ||
        entry.branch_code?.trim() ||
        entry.warehouse_name?.trim() ||
        'مستودع غير محدد',
      warehouseLabel: entry.warehouse_name?.trim() || '',
      branchId: entry.branch_id,
      quantity: Number(entry.quantity) || 0,
      isCurrentBranch: Boolean(currentBranchId && entry.branch_id === currentBranchId),
    }))
    .filter(e => e.quantity !== 0 || e.isCurrentBranch);

  // ضع فرع الجلسة الحالية أولاً ثم بقية الفروع حسب الأعلى كمية
  return entries.sort((a, b) => {
    if (a.isCurrentBranch !== b.isCurrentBranch) return a.isCurrentBranch ? -1 : 1;
    return b.quantity - a.quantity;
  });
};

const formatPrice = (value: number | undefined): string => {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return '—';
  return formatNumberDisplay(num);
};

export const AuditSessionSearchDropdown: React.FC<AuditSessionSearchDropdownProps> = ({
  filter,
  setFilter,
  showResults,
  setShowResults,
  isLoadingSearch,
  isAddingItem,
  searchResults,
  onAddItem,
  onOpenScanner,
  onOpenAddProduct,
  currentBranchId,
  existingProductIds,
}) => {
  return (
    <div className="sticky top-0 z-40 border-b border-gray-200 bg-[var(--app-surface)] p-2 shadow-sm dark:border-slate-800 sm:p-4">
      <div className="relative mx-auto max-w-[1600px]">
        <div className="relative flex gap-2">
          <SearchInput
            value={filter}
            onChange={val => {
              setFilter(val);
              if (val.trim()) setShowResults(true);
            }}
            placeholder="ابحث عن صنف لجرده..."
            loading={isLoadingSearch || isAddingItem}
            variant="default"
            size="md"
            className="h-12 flex-1 text-base font-bold sm:h-12 sm:text-lg"
            onEscape={() => {
              setShowResults(false);
            }}
          />
          <button
            onClick={onOpenScanner}
            className="flex w-12 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white shadow-lg shadow-blue-500/25 transition-all hover:bg-blue-700 active:scale-95"
            title="مسح الباركود"
          >
            <ScanBarcode size={22} />
          </button>
          {onOpenAddProduct && (
            <button
              onClick={onOpenAddProduct}
              className="flex h-12 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 text-sm font-bold text-white shadow-lg shadow-emerald-500/25 transition-all hover:bg-emerald-700 active:scale-95"
              title="إضافة منتج جديد للجلسة مباشرة"
            >
              <Plus size={18} />
              <span>منتج جديد</span>
            </button>
          )}
        </div>

        {/* Search Results Dropdown */}
        <SearchDropdown
          open={showResults && !!filter.trim()}
          onClose={() => {
            setShowResults(false);
          }}
          loading={isLoadingSearch || isAddingItem}
          hasResults={(searchResults?.length ?? 0) > 0}
          emptyMessage={
            onOpenAddProduct ? (
              <div className="px-3 py-4 text-center">
                <p className="text-sm font-bold text-gray-500 dark:text-slate-400">
                  لا توجد نتائج مطابقة لـ "{filter}"
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setShowResults(false);
                    onOpenAddProduct();
                  }}
                  className="mt-2.5 inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-bold text-white shadow-sm transition-all hover:bg-emerald-700 active:scale-95"
                >
                  <Plus size={16} />
                  إضافة كمنتج جديد في الجرد الآن
                </button>
              </div>
            ) : (
              'لا توجد نتائج مطابقة'
            )
          }
          className="z-50"
        >
          <div className="custom-scrollbar max-h-[65vh] overflow-x-auto overflow-y-auto">
            <table className="w-full min-w-[920px] border-collapse border border-gray-200 text-right text-sm dark:border-slate-700">
              <thead className="sticky top-0 z-10 bg-sky-100 shadow-sm dark:bg-slate-800">
                <tr className="text-xs font-black text-slate-800 dark:text-gray-100 sm:text-[13px]">
                  <th className="min-w-[260px] border border-gray-200 px-3 py-2.5 dark:border-slate-700">
                    الصنف
                  </th>
                  <th className="w-32 border border-gray-200 px-2.5 py-2.5 text-center dark:border-slate-700">
                    رقم القطعة / SKU
                  </th>
                  <th className="w-28 border border-gray-200 px-2.5 py-2.5 text-center dark:border-slate-700">
                    الشركة الصانعة
                  </th>
                  <th className="w-20 border border-gray-200 px-2 py-2.5 text-center dark:border-slate-700">
                    المقاس
                  </th>
                  <th className="w-36 border border-gray-200 px-2.5 py-2.5 text-center dark:border-slate-700">
                    الفرع
                  </th>
                  <th className="w-24 border border-gray-200 bg-emerald-50/80 px-2.5 py-2.5 text-center text-emerald-800 dark:border-slate-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                    الكمية الموجودة
                  </th>
                  <th className="w-28 border border-gray-200 bg-amber-50/80 px-2.5 py-2.5 text-center text-amber-800 dark:border-slate-700 dark:bg-amber-950/50 dark:text-amber-300">
                    سعر الشراء
                  </th>
                  <th className="w-28 border border-gray-200 bg-blue-50/80 px-2.5 py-2.5 text-center text-blue-800 dark:border-slate-700 dark:bg-blue-950/50 dark:text-blue-300">
                    سعر البيع
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200 dark:divide-slate-700">
                {searchResults?.map(p => {
                  const stockSummaries = buildStockSummaries(p, currentBranchId);
                  const purchasePrice = p.purchase_price ?? p.cost_price;
                  const isAlreadyAdded = existingProductIds?.has(p.id) ?? false;

                  return (
                    <tr
                      key={p.id}
                      onClick={() => {
                        onAddItem(p as unknown as Product);
                        setShowResults(false);
                      }}
                      className={cn(
                        'cursor-pointer transition-colors hover:bg-blue-50 dark:hover:bg-slate-700/80',
                        isAlreadyAdded && 'bg-emerald-50/40 dark:bg-emerald-950/20'
                      )}
                    >
                      <td className="border border-gray-200 bg-[var(--app-surface)] px-3 py-3 text-sm font-black leading-snug text-slate-900 dark:border-slate-700 dark:text-slate-50 sm:text-[15px]">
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
                      <td className="border border-gray-200 bg-[var(--app-surface)] px-2.5 py-3 text-center font-mono text-xs font-bold text-slate-700 dark:border-slate-700 dark:text-slate-200 sm:text-sm">
                        {p.part_number || p.sku || '-'}
                      </td>
                      <td className="border border-gray-200 bg-[var(--app-surface)] px-2.5 py-3 text-center text-xs font-bold text-slate-700 dark:border-slate-700 dark:text-slate-200 sm:text-sm">
                        {p.brand || '-'}
                      </td>
                      <td className="border border-gray-200 bg-[var(--app-surface)] px-2 py-3 text-center text-xs font-bold text-blue-600 dark:border-slate-700 dark:text-blue-400 sm:text-sm">
                        {p.size || '-'}
                      </td>
                      <td className="border border-gray-200 bg-[var(--app-surface)] px-2 py-2.5 text-center dark:border-slate-700">
                        {stockSummaries.length > 0 ? (
                          <div className="flex flex-col items-center gap-1">
                            {stockSummaries.map((entry, idx) => (
                              <span
                                key={`${entry.branchId ?? entry.branchLabel}-${idx}`}
                                className={cn(
                                  'inline-flex max-w-full items-center truncate rounded-md border px-2 py-0.5 text-xs font-bold',
                                  entry.isCurrentBranch
                                    ? 'border-blue-300 bg-blue-50 text-blue-800 dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-300'
                                    : 'border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200'
                                )}
                                title={entry.warehouseLabel || entry.branchLabel}
                              >
                                {entry.branchLabel}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-xs font-bold text-gray-400 dark:text-slate-500">
                            —
                          </span>
                        )}
                      </td>
                      <td className="border border-gray-200 bg-emerald-50/30 px-2 py-2.5 text-center dark:border-slate-700 dark:bg-emerald-950/15">
                        {stockSummaries.length > 0 ? (
                          <div className="flex flex-col items-center gap-1">
                            {stockSummaries.map((entry, idx) => (
                              <span
                                key={`qty-${entry.branchId ?? entry.branchLabel}-${idx}`}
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
                            0
                          </span>
                        )}
                      </td>
                      <td className="border border-gray-200 bg-amber-50/30 px-2.5 py-3 text-center font-mono text-xs font-black text-amber-700 dark:border-slate-700 dark:bg-amber-950/15 dark:text-amber-300 sm:text-sm">
                        {formatPrice(purchasePrice)}
                      </td>
                      <td className="border border-gray-200 bg-blue-50/30 px-2.5 py-3 text-center font-mono text-xs font-black text-blue-700 dark:border-slate-700 dark:bg-blue-950/15 dark:text-blue-300 sm:text-sm">
                        {formatPrice(p.sale_price)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </SearchDropdown>
      </div>
    </div>
  );
};
