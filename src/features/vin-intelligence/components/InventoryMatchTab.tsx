import type React from 'react';
import { useMemo, useState } from 'react';
import { PackagePlus, ScanLine, Search, CheckCircle2, Boxes, GitCompareArrows, X } from 'lucide-react';
import Button from '../../../ui/base/Button';
import Input from '../../../ui/base/Input';
import ExcelTable from '../../../ui/common/ExcelTable';
import type { MatchingInventoryProduct, VehicleProductLink } from '../types';
import {
  useCrossBranchStock,
  useOemCrossReferenceSearch,
} from '../hooks/useCrossBranchStock';
import {
  buildLinkedMap,
  countInStock,
  filterProductsByName,
  mergeMatchingAndLinkedProducts,
} from './inventory-match/inventoryMatchUtils';
import { createProductColumns } from './inventory-match/InventoryMatchColumns';

export { mergeMatchingAndLinkedProducts };

interface InventoryMatchTabProps {
  hasVehicle: boolean;
  companyId?: string | undefined;
  matchingProducts: MatchingInventoryProduct[];
  isMatching: boolean;
  linkedProducts: VehicleProductLink[];
  isLinkedLoading: boolean;
  isLinking: boolean;
  onLink: (productId: string) => void;
  onUnlink: (id: string) => void;
  onNavigateToExtract?: () => void;
  onNavigateToDecode?: () => void;
}

const NoVehicleMatchState: React.FC<{ onNavigateToDecode?: (() => void) | undefined }> = ({
  onNavigateToDecode,
}) => (
  <div className="rounded-2xl border border-slate-200 bg-white p-8 py-12 text-center shadow-sm dark:border-slate-800 dark:bg-slate-900">
    <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-blue-600 dark:bg-blue-950/40 dark:text-blue-400">
      <ScanLine size={24} />
    </div>
    <h3 className="mb-1.5 text-sm font-bold text-slate-800 dark:text-slate-100">
      لم يتم تحديد سيارة بعد
    </h3>
    <p className="mx-auto mb-5 max-w-md text-xs leading-relaxed text-slate-500 dark:text-slate-400">
      يمكنك البحث أعلاه برقم القطعة الأصلي (OEM) أو البديل لمعرفة التوفر عبر جميع الفروع مباشرةً،
      أو فك رقم الشاصي لعرض كافة القطع المتوافقة تلقائياً.
    </p>
    {onNavigateToDecode && (
      <Button
        size="md"
        onClick={onNavigateToDecode}
        className="rounded-xl bg-blue-600 font-bold text-white shadow-md shadow-blue-500/20"
      >
        <ScanLine size={16} className="ml-1.5" />
        الانتقال لفك الشاصي وتحديد السيارة
      </Button>
    )}
  </div>
);

const OemCrossRefBar: React.FC<{
  oemQuery: string;
  onOemQueryChange: (val: string) => void;
  isSearching: boolean;
  resultsCount: number;
  activeQuery: string;
}> = ({ oemQuery, onOemQueryChange, isSearching, resultsCount, activeQuery }) => (
  <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-indigo-200/80 bg-indigo-50/40 p-3 shadow-xs dark:border-indigo-900/50 dark:bg-indigo-950/20">
    <div className="flex items-center gap-2">
      <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-600 text-white">
        <GitCompareArrows size={15} />
      </div>
      <div>
        <h4 className="text-xs font-black text-indigo-900 dark:text-indigo-200">
          الربط التلقائي لبدائل OEM وتوفرها عبر الفروع
        </h4>
        <p className="text-[10px] font-medium text-indigo-700/80 dark:text-indigo-300/80">
          ابحث برقم القطعة الأصلي أو البديل لمقارنة الأرصدة الفعلية في كل فرع ومستودع
        </p>
      </div>
    </div>

    <div className="flex flex-1 flex-wrap items-center justify-end gap-2">
      <div className="relative w-full max-w-sm">
        <Input
          value={oemQuery}
          onChange={e => {
            onOemQueryChange(e.target.value);
          }}
          placeholder="مثال: 04465-0K240 أو رقم بديل..."
          icon={<GitCompareArrows size={14} className="text-indigo-500" />}
        />
        {oemQuery && (
          <button
            type="button"
            onClick={() => {
              onOemQueryChange('');
            }}
            className="absolute left-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700 dark:hover:bg-slate-800"
            aria-label="مسح بحث OEM"
          >
            <X size={13} />
          </button>
        )}
      </div>
      {activeQuery.length >= 2 && (
        <span className="rounded-lg border border-indigo-200 bg-white px-2.5 py-1 text-[10px] font-bold text-indigo-700 dark:border-indigo-800 dark:bg-slate-900 dark:text-indigo-300">
          {isSearching ? 'جاري البحث...' : `${resultsCount} بديل / مطابقة`}
        </span>
      )}
    </div>
  </div>
);

const InventoryMatchHeader: React.FC<{
  totalCount: number;
  inStockCount: number;
  linkedCount: number;
  searchFilter: string;
  onSearchChange: (val: string) => void;
  onNavigateToExtract?: (() => void) | undefined;
}> = ({ totalCount, inStockCount, linkedCount, searchFilter, onSearchChange, onNavigateToExtract }) => (
  <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
    <div className="flex flex-wrap items-center gap-2.5">
      <div className="flex items-center gap-2">
        <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-50 text-blue-600 dark:bg-blue-950/40 dark:text-blue-400">
          <Boxes size={17} />
        </div>
        <div>
          <h4 className="text-xs font-bold text-slate-800 dark:text-slate-100">
            قطع المخزون المتوافقة ({totalCount})
          </h4>
          <p className="text-[10px] text-slate-500 dark:text-slate-400">
            متوفر: {inStockCount} • مثبت بالمركبة: {linkedCount}
          </p>
        </div>
      </div>
      <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
        <CheckCircle2 size={12} /> {linkedCount} مثبتة
      </span>
    </div>
    <div className="flex flex-1 flex-wrap items-center justify-end gap-2">
      {totalCount > 0 && (
        <div className="w-full max-w-xs">
          <Input
            value={searchFilter}
            onChange={e => { onSearchChange(e.target.value); }}
            placeholder="بحث برقم القطعة أو اسم المنتج..."
            icon={<Search size={14} className="text-slate-400" />}
          />
        </div>
      )}
      {onNavigateToExtract && (
        <Button
          size="sm"
          onClick={onNavigateToExtract}
          className="h-9 rounded-xl bg-blue-600 px-3.5 text-xs font-bold text-white shadow-xs hover:bg-blue-700"
        >
          <PackagePlus size={14} className="ml-1.5" />
          استخراج قطع جديدة
        </Button>
      )}
    </div>
  </div>
);

export const InventoryMatchTab: React.FC<InventoryMatchTabProps> = ({
  hasVehicle,
  companyId,
  matchingProducts,
  isMatching,
  linkedProducts,
  isLinkedLoading,
  isLinking,
  onLink,
  onUnlink,
  onNavigateToExtract,
  onNavigateToDecode,
}) => {
  const [searchFilter, setSearchFilter] = useState('');
  const [oemQuery, setOemQuery] = useState('');

  const {
    results: oemResults,
    isSearching: isOemSearching,
    activeQuery: activeOemQuery,
  } = useOemCrossReferenceSearch(companyId, oemQuery);

  const isOemMode = activeOemQuery.length >= 2;

  const linkedMap = useMemo(() => buildLinkedMap(linkedProducts), [linkedProducts]);
  const allProducts = useMemo(
    () => mergeMatchingAndLinkedProducts(matchingProducts, linkedProducts),
    [matchingProducts, linkedProducts]
  );
  const filteredProducts = useMemo(
    () => filterProductsByName(allProducts, searchFilter),
    [allProducts, searchFilter]
  );

  const displayedRows = isOemMode ? oemResults : filteredProducts;
  const visibleProductIds = useMemo(
    () => displayedRows.slice(0, 80).map(r => r.product_id),
    [displayedRows]
  );

  const { crossBranchMap, isLoading: isCrossBranchLoading } = useCrossBranchStock(
    companyId,
    visibleProductIds
  );

  const columns = useMemo(
    () =>
      createProductColumns({
        linkedMap,
        isLinking,
        isLinkedLoading,
        onLink,
        onUnlink,
        crossBranchMap,
        isCrossBranchLoading,
        canLink: hasVehicle,
      }),
    [linkedMap, isLinking, isLinkedLoading, onLink, onUnlink, crossBranchMap, isCrossBranchLoading, hasVehicle]
  );

  return (
    <div className="space-y-3">
      <OemCrossRefBar
        oemQuery={oemQuery}
        onOemQueryChange={setOemQuery}
        isSearching={isOemSearching}
        resultsCount={oemResults.length}
        activeQuery={activeOemQuery}
      />

      {isOemMode ? (
        <ExcelTable
          columns={columns}
          data={oemResults}
          title={`نتائج بدائل OEM للرقم: ${activeOemQuery}`}
          enablePagination={oemResults.length > 25}
          pageSize={25}
          showSearch={false}
          isLoading={isOemSearching}
          colorTheme="indigo"
          isRTL
          emptyMessage="لا توجد بدائل أو مطابقات OEM مسجلة لهذا الرقم في المخزون"
        />
      ) : !hasVehicle ? (
        <NoVehicleMatchState onNavigateToDecode={onNavigateToDecode} />
      ) : (
        <>
          <InventoryMatchHeader
            totalCount={allProducts.length}
            inStockCount={countInStock(allProducts)}
            linkedCount={linkedProducts.length}
            searchFilter={searchFilter}
            onSearchChange={setSearchFilter}
            onNavigateToExtract={onNavigateToExtract}
          />
          <ExcelTable
            columns={columns}
            data={filteredProducts}
            title="قطع المخزون المتطابقة والمرتبطة بهذه المركبة (مع توفر الفروع)"
            enablePagination={filteredProducts.length > 25}
            pageSize={25}
            showSearch={false}
            isLoading={isMatching || isLinkedLoading}
            colorTheme="blue"
            isRTL
            emptyMessage={
              searchFilter !== ''
                ? 'لا توجد نتائج مطابقة لبحثك'
                : 'لا توجد قطع مطابقة أو مرتبطة بهذه المركبة في المخزون حالياً'
            }
          />
        </>
      )}
    </div>
  );
};

