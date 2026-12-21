// ============================================
// AuditSearchPanel — بحث الأصناف لجلسة الجرد السريع
// يحتوي: اختيار المستودع + حقل البحث + نتائج البحث كـ dropdown
// ============================================
import React, { useState } from 'react';
import { Database, ScanBarcode, Plus } from 'lucide-react';
import SearchInput from '../../../../ui/components/SearchInput';
import SearchDropdown from '../../../../ui/components/SearchDropdown';
import { formatNumberDisplay, cn } from '../../../../core/utils';

interface Warehouse {
  id: string;
  name_ar?: string;
  name?: string;
}

export interface SearchResult {
  id: string;
  name_ar?: string;
  sku: string;
  part_number?: string;
  brand?: string;
  alternative_numbers?: string;
  size?: string;
  purchase_price?: number;
  cost_price?: number;
  sale_price?: number;
  stock_quantity?: number;
  warehouse_distribution?: Array<{
    warehouse_id: string;
    quantity: number;
    warehouse_name?: string | undefined;
    branch_id?: string | undefined;
    branch_name?: string | undefined;
    branch_code?: string | undefined;
  }>;
}

interface Props {
  warehouses: Warehouse[];
  isLoadingWarehouses: boolean;
  selectedWarehouseId: string;
  onWarehouseChange: (id: string) => void;
  filter: string;
  onFilterChange: (value: string) => void;
  onScannerOpen: () => void;
  searchResults: SearchResult[] | undefined;
  isLoadingSearch: boolean;
  onAddItem: (product: SearchResult) => void;
  onOpenAddProduct?: () => void;
}

/** كمية الصنف في المستودع المحدد (تسوّى على أساسها، لا على الإجمالي لكل المستودعات).
 *  قبل اختيار مستودع تُعاد null ليُعرض "—" بدل رقم مضلل من مستودع آخر. */
export const getWarehouseStock = (p: SearchResult, warehouseId: string): number | null => {
  if (!warehouseId) return null;
  const dist = p.warehouse_distribution?.find(w => w.warehouse_id === warehouseId);
  return dist ? Number(dist.quantity) || 0 : 0;
};

const AuditSearchPanel: React.FC<Props> = ({
  warehouses,
  isLoadingWarehouses,
  selectedWarehouseId,
  onWarehouseChange,
  filter,
  onFilterChange,
  onScannerOpen,
  searchResults,
  isLoadingSearch,
  onAddItem,
  onOpenAddProduct,
}) => {
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const hasResults = (searchResults?.length ?? 0) > 0;

  return (
    <div className="space-y-4 rounded-xl border border-gray-100 bg-[var(--app-surface)] p-4 shadow-sm dark:border-slate-800">
      {/* Warehouse Selector */}
      <div className="space-y-1.5">
        <label className="flex items-center gap-1.5 text-xs font-bold uppercase text-gray-500">
          <Database size={14} className="text-blue-500" /> المستودع المستهدف
        </label>
        {isLoadingWarehouses ? (
          <div className="h-10 animate-pulse rounded-lg bg-gray-100 dark:bg-slate-800" />
        ) : (
          <select
            value={selectedWarehouseId}
            onChange={e => {
              onWarehouseChange(e.target.value);
            }}
            className="w-full rounded-lg border-none bg-gray-50 px-4 py-2.5 text-sm font-bold shadow-inner ring-1 ring-gray-200 dark:bg-slate-800 dark:ring-slate-700"
          >
            <option value="" disabled>
              -- اختر المستودع --
            </option>
            {warehouses.map(w => (
              <option key={w.id} value={w.id}>
                {w.name_ar || w.name}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Search Field + Scanner Button */}
      <div className="relative space-y-1.5 opacity-90">
        <label className="flex items-center gap-1.5 text-xs font-bold uppercase text-gray-500">
          <Database size={14} className="text-blue-500" /> البحث عن الأصناف للتسوية
        </label>
        <div className="flex gap-2">
          <SearchInput
            value={filter}
            onChange={val => {
              onFilterChange(val);
              if (val.trim()) setDropdownOpen(true);
            }}
            placeholder="ابحث بالاسم، SKU أو امسح الباركود..."
            disabled={!selectedWarehouseId}
            loading={isLoadingSearch}
            variant="default"
            size="md"
            className="flex-1"
            onEscape={() => {
              setDropdownOpen(false);
            }}
          />
          <button
            onClick={onScannerOpen}
            disabled={!selectedWarehouseId}
            className="shrink-0 rounded-lg bg-blue-600 p-2.5 text-white shadow transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
            title="مسح الباركود"
          >
            <ScanBarcode size={20} />
          </button>
          {onOpenAddProduct && (
            <button
              onClick={onOpenAddProduct}
              disabled={!selectedWarehouseId}
              className="flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white shadow transition hover:bg-emerald-700 active:scale-95 disabled:cursor-not-allowed disabled:opacity-50"
              title="إضافة منتج جديد دون مغادرة الجرد"
            >
              <Plus size={16} />
              <span>منتج جديد</span>
            </button>
          )}
        </div>

        <SearchDropdown
          open={dropdownOpen && !!filter.trim()}
          onClose={() => {
            setDropdownOpen(false);
          }}
          loading={isLoadingSearch}
          hasResults={hasResults}
          emptyMessage={
            onOpenAddProduct ? (
              <div className="p-4 text-center">
                <p className="text-xs text-gray-500 dark:text-slate-400">
                  لا توجد أصناف مطابقة لـ "{filter}"
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setDropdownOpen(false);
                    onOpenAddProduct();
                  }}
                  className="mt-2.5 inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white shadow-sm transition-all hover:bg-emerald-700 active:scale-95"
                >
                  <Plus size={14} />
                  إضافة كمنتج جديد في الجرد الآن
                </button>
              </div>
            ) : (
              'لا توجد أصناف مطابقة'
            )
          }
          className="max-h-[60vh] overflow-hidden"
        >
          <div className="custom-scrollbar max-h-[65vh] overflow-x-auto overflow-y-auto">
            <table className="w-full min-w-[920px] border-collapse text-right text-sm">
              <thead className="sticky top-0 z-20 border-b-2 border-slate-200 bg-sky-100 backdrop-blur-sm dark:border-slate-700 dark:bg-slate-800">
                <tr className="text-xs font-black text-slate-900 dark:text-gray-100 sm:text-[13px]">
                  <th className="min-w-[240px] border-l border-slate-200 px-3 py-2.5 text-start dark:border-slate-700">
                    اسم القطعة
                  </th>
                  <th className="w-[125px] border-l border-slate-200 px-2.5 py-2.5 text-center dark:border-slate-700">
                    رقم القطعة
                  </th>
                  <th className="w-[100px] border-l border-slate-200 px-2.5 py-2.5 text-center dark:border-slate-700">
                    الماركة
                  </th>
                  <th className="w-[80px] border-l border-slate-200 px-2 py-2.5 text-center dark:border-slate-700">
                    المقاس
                  </th>
                  <th className="w-[120px] border-l border-slate-200 px-2.5 py-2.5 text-center dark:border-slate-700">
                    الفرع
                  </th>
                  <th className="w-[105px] border-l border-slate-200 bg-emerald-50/80 px-2.5 py-2.5 text-center text-emerald-800 dark:border-slate-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                    الكمية الموجودة
                  </th>
                  <th className="w-[100px] border-l border-slate-200 bg-amber-50/80 px-2.5 py-2.5 text-center text-amber-800 dark:border-slate-700 dark:bg-amber-950/50 dark:text-amber-300">
                    سعر الشراء
                  </th>
                  <th className="w-[100px] bg-blue-50/80 px-2.5 py-2.5 text-center text-blue-800 dark:bg-blue-950/50 dark:text-blue-300">
                    سعر البيع
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {searchResults?.map(p => {
                  const purchasePrice = Number(p.purchase_price ?? p.cost_price) || 0;
                  const salePrice = Number(p.sale_price) || 0;
                  const activeBranches = (p.warehouse_distribution ?? [])
                    .filter(w => w.quantity !== 0 || w.warehouse_id === selectedWarehouseId)
                    .sort((a, b) => {
                      const aSel = a.warehouse_id === selectedWarehouseId;
                      const bSel = b.warehouse_id === selectedWarehouseId;
                      if (aSel !== bSel) return aSel ? -1 : 1;
                      return (Number(b.quantity) || 0) - (Number(a.quantity) || 0);
                    });
                  return (
                    <tr
                      key={p.id}
                      onClick={() => {
                        onAddItem(p);
                        setDropdownOpen(false);
                      }}
                      className="group cursor-pointer bg-[var(--app-surface)] transition-colors hover:bg-blue-50 dark:hover:bg-blue-500/10"
                    >
                      <td className="border-l border-slate-200 px-3 py-3 text-start text-sm font-black leading-snug text-slate-900 transition-colors group-hover:text-blue-600 dark:border-slate-800 dark:text-slate-50 sm:text-[15px]">
                        {p.name_ar}
                      </td>
                      <td className="border-l border-slate-200 px-2.5 py-3 text-center font-mono text-xs font-bold text-slate-700 dark:border-slate-800 dark:text-slate-300 sm:text-sm">
                        {p.part_number || p.sku}
                      </td>
                      <td className="border-l border-slate-200 px-2.5 py-3 text-center dark:border-slate-800">
                        <span className="rounded border border-slate-200 bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                          {p.brand || '-'}
                        </span>
                      </td>
                      <td className="border-l border-slate-200 px-2 py-3 text-center text-xs font-bold text-blue-600 dark:border-slate-800 dark:text-blue-400 sm:text-sm">
                        {p.size || '-'}
                      </td>
                      <td className="border-l border-slate-200 px-2 py-2.5 text-center dark:border-slate-800">
                        {activeBranches.length > 0 ? (
                          <div className="flex flex-col items-center gap-1">
                            {activeBranches.map((w, idx) => (
                              <span
                                key={`${w.warehouse_id}-${idx}`}
                                className={cn(
                                  'rounded border px-2 py-0.5 text-xs font-bold',
                                  w.warehouse_id === selectedWarehouseId
                                    ? 'border-blue-300 bg-blue-50 text-blue-800 dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-300'
                                    : 'border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                                )}
                              >
                                {w.branch_name || w.branch_code || w.warehouse_name || 'مستودع'}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-xs font-bold text-gray-400 dark:text-slate-500">
                            —
                          </span>
                        )}
                      </td>
                      <td className="border-l border-slate-200 bg-emerald-50/30 px-2.5 py-2.5 text-center font-mono dark:border-slate-800 dark:bg-emerald-950/15">
                        {activeBranches.length > 0 ? (
                          <div className="flex flex-col items-center gap-1">
                            {activeBranches.map((w, idx) => {
                              const q = Number(w.quantity) || 0;
                              return (
                                <span
                                  key={`qty-${w.warehouse_id}-${idx}`}
                                  className={cn(
                                    'text-sm font-black sm:text-[15px]',
                                    q > 0
                                      ? 'text-emerald-700 dark:text-emerald-400'
                                      : q < 0
                                        ? 'text-rose-600 dark:text-rose-400'
                                        : 'text-gray-400 dark:text-slate-500'
                                  )}
                                >
                                  {formatNumberDisplay(q)}
                                </span>
                              );
                            })}
                          </div>
                        ) : (
                          <span className="text-sm font-black text-gray-400 dark:text-slate-500">
                            {getWarehouseStock(p, selectedWarehouseId) ?? '—'}
                          </span>
                        )}
                      </td>
                      <td className="border-l border-slate-200 bg-amber-50/30 px-2.5 py-3 text-center font-mono text-xs font-black text-amber-700 dark:border-slate-800 dark:bg-amber-950/15 dark:text-amber-300 sm:text-sm">
                        {purchasePrice > 0 ? formatNumberDisplay(purchasePrice) : '—'}
                      </td>
                      <td className="bg-blue-50/30 px-2.5 py-3 text-center font-mono text-xs font-black text-blue-700 dark:bg-blue-950/15 dark:text-blue-300 sm:text-sm">
                        {salePrice > 0 ? formatNumberDisplay(salePrice) : '—'}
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

export default AuditSearchPanel;
