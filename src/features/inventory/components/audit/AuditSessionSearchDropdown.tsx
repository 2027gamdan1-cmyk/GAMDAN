import React from 'react';
import { ScanBarcode, Plus } from 'lucide-react';
import SearchInput from '../../../../ui/components/SearchInput';
import SearchDropdown from '../../../../ui/components/SearchDropdown';
import type { Product } from '../../types';
import type { SearchResultProduct } from '../../services/productSearchService';
import { AuditSearchResultsTable } from './AuditSearchResultsTable';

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
  currentBranchId?: string | undefined;
  existingProductIds?: Set<string> | undefined;
}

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
}) => (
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
          type="button"
          onClick={onOpenScanner}
          className="flex w-12 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white shadow-lg shadow-blue-500/25 transition-all hover:bg-blue-700 active:scale-95"
          title="مسح الباركود"
          aria-label="مسح الباركود"
        >
          <ScanBarcode size={22} />
        </button>
        {onOpenAddProduct && (
          <button
            type="button"
            onClick={onOpenAddProduct}
            className="flex h-12 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 text-sm font-bold text-white shadow-lg shadow-emerald-500/25 transition-all hover:bg-emerald-700 active:scale-95"
            title="إضافة منتج جديد للجلسة مباشرة"
          >
            <Plus size={18} />
            <span>منتج جديد</span>
          </button>
        )}
      </div>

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
        <AuditSearchResultsTable
          results={searchResults}
          highlightMode={{ type: 'branch', id: currentBranchId }}
          existingProductIds={existingProductIds}
          emptyQtyLabel="0"
          onSelect={p => {
            onAddItem(p as unknown as Product);
            setShowResults(false);
          }}
        />
      </SearchDropdown>
    </div>
  </div>
);
