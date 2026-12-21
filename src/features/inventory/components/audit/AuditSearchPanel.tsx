// ============================================
// AuditSearchPanel — بحث الأصناف لجلسة الجرد السريع
// يستخدم الجدول الموحّد AuditSearchResultsTable ويدعم فتح القائمة عند مسح الباركود.
// ============================================
import React, { useId, useState } from 'react';
import { Database, ScanBarcode, Search, Plus } from 'lucide-react';
import SearchInput from '../../../../ui/components/SearchInput';
import SearchDropdown from '../../../../ui/components/SearchDropdown';
import type { SearchResultProduct } from '../../services/productSearchService';
import { getWarehouseStock } from '../../utils/branchStockSummary';
import { AuditSearchResultsTable } from './AuditSearchResultsTable';

export { getWarehouseStock };
export type SearchResult = SearchResultProduct;

interface Warehouse {
  id: string;
  name_ar?: string;
  name?: string;
}

interface Props {
  warehouses: Warehouse[];
  isLoadingWarehouses: boolean;
  selectedWarehouseId: string;
  onWarehouseChange: (id: string) => void;
  filter: string;
  onFilterChange: (value: string) => void;
  dropdownOpen?: boolean | undefined;
  onDropdownOpenChange?: ((open: boolean) => void) | undefined;
  onScannerOpen: () => void;
  searchResults: SearchResultProduct[] | undefined;
  isLoadingSearch: boolean;
  existingProductIds?: Set<string> | undefined;
  onAddItem: (product: SearchResultProduct) => void;
  onOpenAddProduct?: () => void;
}

const AuditSearchPanel: React.FC<Props> = ({
  warehouses,
  isLoadingWarehouses,
  selectedWarehouseId,
  onWarehouseChange,
  filter,
  onFilterChange,
  dropdownOpen: controlledOpen,
  onDropdownOpenChange,
  onScannerOpen,
  searchResults,
  isLoadingSearch,
  existingProductIds,
  onAddItem,
  onOpenAddProduct,
}) => {
  const [internalOpen, setInternalOpen] = useState(false);
  const warehouseSelectId = useId();
  const isOpen = controlledOpen ?? internalOpen;
  const setOpen = (next: boolean) => {
    setInternalOpen(next);
    onDropdownOpenChange?.(next);
  };

  const hasResults = (searchResults?.length ?? 0) > 0;

  return (
    <div className="space-y-4 rounded-xl border border-gray-100 bg-[var(--app-surface)] p-4 shadow-sm dark:border-slate-800">
      <div className="space-y-1.5">
        <label
          htmlFor={warehouseSelectId}
          className="flex items-center gap-1.5 text-xs font-bold uppercase text-gray-500 dark:text-slate-400"
        >
          <Database size={14} className="text-blue-500" /> المستودع المستهدف
        </label>
        {isLoadingWarehouses ? (
          <div className="h-10 animate-pulse rounded-lg bg-gray-100 dark:bg-slate-800" />
        ) : (
          <select
            id={warehouseSelectId}
            value={selectedWarehouseId}
            onChange={e => {
              onWarehouseChange(e.target.value);
            }}
            className="w-full rounded-lg border-none bg-gray-50 px-4 py-2.5 text-sm font-bold text-slate-900 shadow-inner ring-1 ring-gray-200 focus:ring-2 focus:ring-blue-500 dark:bg-slate-800 dark:text-slate-100 dark:ring-slate-700"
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

      <div className="relative space-y-1.5">
        <span className="flex items-center gap-1.5 text-xs font-bold uppercase text-gray-500 dark:text-slate-400">
          <Search size={14} className="text-blue-500" /> البحث عن الأصناف للتسوية
        </span>
        <div className="flex gap-2">
          <SearchInput
            value={filter}
            onChange={val => {
              onFilterChange(val);
              if (val.trim()) setOpen(true);
            }}
            placeholder="ابحث بالاسم، SKU أو امسح الباركود..."
            disabled={!selectedWarehouseId}
            loading={isLoadingSearch}
            variant="default"
            size="md"
            className="flex-1"
            onEscape={() => {
              setOpen(false);
            }}
          />
          <button
            type="button"
            onClick={onScannerOpen}
            disabled={!selectedWarehouseId}
            className="shrink-0 rounded-lg bg-blue-600 p-2.5 text-white shadow transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
            title="مسح الباركود"
            aria-label="مسح الباركود"
          >
            <ScanBarcode size={20} />
          </button>
          {onOpenAddProduct && (
            <button
              type="button"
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
          open={isOpen && !!filter.trim()}
          onClose={() => {
            setOpen(false);
          }}
          loading={isLoadingSearch}
          hasResults={hasResults}
          emptyMessage={
            onOpenAddProduct ? (
              <div className="p-4 text-center">
                <p className="text-sm font-bold text-gray-500 dark:text-slate-400">
                  لا توجد أصناف مطابقة لـ "{filter}"
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onOpenAddProduct();
                  }}
                  className="mt-2.5 inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-bold text-white shadow-sm transition-all hover:bg-emerald-700 active:scale-95"
                >
                  <Plus size={16} />
                  إضافة كمنتج جديد في الجرد الآن
                </button>
              </div>
            ) : (
              'لا توجد أصناف مطابقة'
            )
          }
          className="max-h-[65vh] overflow-hidden"
        >
          <AuditSearchResultsTable
            results={searchResults}
            highlightMode={{ type: 'warehouse', id: selectedWarehouseId }}
            existingProductIds={existingProductIds}
            emptyQtyLabel="—"
            onSelect={p => {
              onAddItem(p);
              setOpen(false);
            }}
          />
        </SearchDropdown>
      </div>
    </div>
  );
};

export default AuditSearchPanel;
