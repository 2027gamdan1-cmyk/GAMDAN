import type React from 'react';
import { useMemo, useState } from 'react';
import { PackagePlus, ScanLine, Search, CheckCircle2, Boxes, GitCompareArrows, X } from 'lucide-react';
import Button from '../../../ui/base/Button';
import Input from '../../../ui/base/Input';
import ExcelTable, { type Column } from '../../../ui/common/ExcelTable';
import type { MatchingInventoryProduct, VehicleProductLink } from '../types';
import { useCrossBranchStock, useOemCrossReferenceSearch } from '../hooks/useCrossBranchStock';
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

const getProductRowId = (row: MatchingInventoryProduct): string => row.product_id;

const NoVehicleMatchState: React.FC<{ onNavigateToDecode?: (() => void) | undefined }> = ({ onNavigateToDecode }) => (
  <div className="rounded-2xl border border-slate-200 bg-white p-8 py-12 text-center shadow-sm dark:border-slate-800 dark:bg-slate-900">
    <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-blue-600 dark:bg-blue-950/40 dark:text-blue-400">
      <ScanLine size={24} />
    </div>
    <h3 className="mb-1.5 text-sm font-bold text-slate-800 dark:text-slate-100">لم يتم تحديد سيارة بعد</h3>
    <p className="mx-auto mb-5 max-w-md text-xs leading-relaxed text-slate-500 dark:text-slate-400">
      يمكنك البحث أعلاه برقم القطعة الأصلي (OEM) أو البديل لمعرفة التوفر عبر جميع الفروع مباشرةً، أو فك رقم الشاصي لعرض كافة القطع المتوافقة تلقائياً.
    </p>
    {onNavigateToDecode && (
      <Button size="md" onClick={onNavigateToDecode} className="rounded-xl bg-blue-600 font-bold text-white shadow-md shadow-blue-500/20">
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
  isError: boolean;
  resultsCount: number;
  activeQuery: string;
}> = ({ oemQuery, onOemQueryChange, isSearching, isError, resultsCount, activeQuery }) => (
  <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-indigo-200/80 bg-indigo-50/40 p-3 shadow-xs dark:border-indigo-900/50 dark:bg-indigo-950/20">
    <div className="flex items-center gap-2">
      <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-600 text-white">
        <GitCompareArrows size={15} />
      </div>
      <div>
        <h4 className="text-xs font-black text-indigo-900 dark:text-indigo-200">الربط التلقائي لبدائل OEM وتوفرها عبر الفروع</h4>
        <p className="text-[10px] font-medium text-indigo-700/80 dark:text-indigo-300/80">
          ابحث برقم القطعة الأصلي أو البديل لمقارنة الأرصدة الفعلية في كل فرع ومستودع
        </p>
      </div>
    </div>
    <div className="flex flex-1 flex-wrap items-center justify-end gap-2">
      <div className="relative w-full max-w-sm">
        <Input
          value={oemQuery}
          onChange={e => { onOemQueryChange(e.target.value); }}
          placeholder="مثال: 04465-0K240 أو رقم بديل..."
          icon={<GitCompareArrows size={14} className="text-indigo-500" />}
        />
        {oemQuery !== '' && (
          <button
            type="button"
            onClick={() => { onOemQueryChange(''); }}
            className="absolute left-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700 dark:hover:bg-slate-800"
            aria-label="مسح بحث OEM"
          >
            <X size={13} />
          </button>
        )}
      </div>
      {activeQuery.length >= 2 && (
        <span className="rounded-lg border border-indigo-200 bg-white px-2.5 py-1 text-[10px] font-bold text-indigo-700 dark:border-indigo-800 dark:bg-slate-900 dark:text-indigo-300">
          {isSearching ? 'جاري البحث...' : isError ? 'تعذر البحث' : `${String(resultsCount)} بديل / مطابقة`}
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
          <h4 className="text-xs font-bold text-slate-800 dark:text-slate-100">قطع المخزون المتوافقة ({totalCount})</h4>
          <p className="text-[10px] text-slate-500 dark:text-slate-400">متوفر: {inStockCount} • مثبت بالمركبة: {linkedCount}</p>
        </div>
      </div>
      <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
        <CheckCircle2 size={12} /> {linkedCount} مثبتة
      </span>
    </div>
    <div className="flex flex-1 flex-wrap items-center justify-end gap-2">
      {totalCount > 0 && (
        <div className="w-full max-w-xs">
          <Input value={searchFilter} onChange={e => { onSearchChange(e.target.value); }} placeholder="بحث برقم القطعة أو اسم المنتج..." icon={<Search size={14} className="text-slate-400" />} />
        </div>
      )}
      {onNavigateToExtract && (
        <Button size="sm" onClick={onNavigateToExtract} className="h-9 rounded-xl bg-blue-600 px-3.5 text-xs font-bold text-white shadow-xs hover:bg-blue-700">
          <PackagePlus size={14} className="ml-1.5" />
          استخراج قطع جديدة
        </Button>
      )}
    </div>
  </div>
);

const OemResultsSection: React.FC<{
  activeOemQuery: string;
  columns: Array<Column<MatchingInventoryProduct>>;
  oemResults: MatchingInventoryProduct[];
  isOemSearching: boolean;
  isOemError: boolean;
}> = ({ activeOemQuery, columns, oemResults, isOemSearching, isOemError }) => (
  <>
    {isOemError && (
      <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
        تعذر البحث عن بدائل OEM في الخادم — يرجى التحقق من الاتصال والمحاولة مرة أخرى.
      </div>
    )}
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
      getRowId={getProductRowId}
      resizeStorageKey="vin-oem-cross-ref"
      emptyMessage="لا توجد بدائل أو مطابقات OEM مسجلة لهذا الرقم في المخزون"
    />
  </>
);

const MatchTabBody: React.FC<{
  isOemMode: boolean;
  hasVehicle: boolean;
  activeOemQuery: string;
  oemResults: MatchingInventoryProduct[];
  isOemSearching: boolean;
  isOemError: boolean;
  columns: Array<Column<MatchingInventoryProduct>>;
  allProducts: MatchingInventoryProduct[];
  filteredProducts: MatchingInventoryProduct[];
  linkedCount: number;
  searchFilter: string;
  onSearchChange: (val: string) => void;
  isMatching: boolean;
  isLinkedLoading: boolean;
  onNavigateToExtract?: (() => void) | undefined;
  onNavigateToDecode?: (() => void) | undefined;
}> = props => {
  if (props.isOemMode) {
    return (
      <OemResultsSection
        activeOemQuery={props.activeOemQuery}
        columns={props.columns}
        oemResults={props.oemResults}
        isOemSearching={props.isOemSearching}
        isOemError={props.isOemError}
      />
    );
  }
  if (!props.hasVehicle) {
    return <NoVehicleMatchState onNavigateToDecode={props.onNavigateToDecode} />;
  }
  return (
    <>
      <InventoryMatchHeader
        totalCount={props.allProducts.length}
        inStockCount={countInStock(props.allProducts)}
        linkedCount={props.linkedCount}
        searchFilter={props.searchFilter}
        onSearchChange={props.onSearchChange}
        onNavigateToExtract={props.onNavigateToExtract}
      />
      <ExcelTable
        columns={props.columns}
        data={props.filteredProducts}
        title="قطع المخزون المتطابقة والمرتبطة بهذه المركبة (مع توفر الفروع)"
        enablePagination={props.filteredProducts.length > 25}
        pageSize={25}
        showSearch={false}
        isLoading={props.isMatching || props.isLinkedLoading}
        colorTheme="blue"
        isRTL
        getRowId={getProductRowId}
        resizeStorageKey="vin-inventory-match"
        emptyMessage={props.searchFilter !== '' ? 'لا توجد نتائج مطابقة لبحثك' : 'لا توجد قطع مطابقة أو مرتبطة بهذه المركبة في المخزون حالياً'}
      />
    </>
  );
};

const useMatchColumns = (
  props: InventoryMatchTabProps,
  linkedMap: Map<string, string>,
  stock: ReturnType<typeof useCrossBranchStock>
): Array<Column<MatchingInventoryProduct>> =>
  useMemo(
    () =>
      createProductColumns({
        linkedMap,
        isLinking: props.isLinking,
        isLinkedLoading: props.isLinkedLoading,
        onLink: props.onLink,
        onUnlink: props.onUnlink,
        crossBranchMap: stock.crossBranchMap,
        isCrossBranchLoading: stock.isLoading,
        isCrossBranchError: stock.isError,
        canLink: props.hasVehicle,
      }),
    [linkedMap, props.isLinking, props.isLinkedLoading, props.onLink, props.onUnlink, stock.crossBranchMap, stock.isLoading, stock.isError, props.hasVehicle]
  );

export const InventoryMatchTab: React.FC<InventoryMatchTabProps> = props => {
  const [searchFilter, setSearchFilter] = useState('');
  const [oemQuery, setOemQuery] = useState('');
  const oem = useOemCrossReferenceSearch(props.companyId, oemQuery);
  const isOemMode = oem.activeQuery.length >= 2;
  const linkedMap = useMemo(() => buildLinkedMap(props.linkedProducts), [props.linkedProducts]);
  const allProducts = useMemo(() => mergeMatchingAndLinkedProducts(props.matchingProducts, props.linkedProducts), [props.matchingProducts, props.linkedProducts]);
  const filteredProducts = useMemo(() => filterProductsByName(allProducts, searchFilter), [allProducts, searchFilter]);
  const visibleIds = useMemo(() => (isOemMode ? oem.results : filteredProducts).slice(0, 80).map(r => r.product_id), [isOemMode, oem.results, filteredProducts]);
  const stock = useCrossBranchStock(props.companyId, visibleIds);
  const columns = useMatchColumns(props, linkedMap, stock);

  return (
    <div className="space-y-3">
      <OemCrossRefBar oemQuery={oemQuery} onOemQueryChange={setOemQuery} isSearching={oem.isSearching} isError={oem.isError} resultsCount={oem.results.length} activeQuery={oem.activeQuery} />
      <MatchTabBody
        isOemMode={isOemMode}
        hasVehicle={props.hasVehicle}
        activeOemQuery={oem.activeQuery}
        oemResults={oem.results}
        isOemSearching={oem.isSearching}
        isOemError={oem.isError}
        columns={columns}
        allProducts={allProducts}
        filteredProducts={filteredProducts}
        linkedCount={props.linkedProducts.length}
        searchFilter={searchFilter}
        onSearchChange={setSearchFilter}
        isMatching={props.isMatching}
        isLinkedLoading={props.isLinkedLoading}
        onNavigateToExtract={props.onNavigateToExtract}
        onNavigateToDecode={props.onNavigateToDecode}
      />
    </div>
  );
};
