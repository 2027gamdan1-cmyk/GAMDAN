/* eslint-disable */
import { useIsAnyFullscreen } from '../../ui/base/fullscreenState';
import React, { Suspense, lazy, useState, useMemo, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useProductsPaginated } from './hooks/useProductsPaginated';
import { useProductMutations } from './hooks/useProducts';
import { useInventoryView } from './hooks/useInventoryView';
import type { Product } from './types';
import ProductDetailPane from './components/ProductDetailPane';
import MicroHeader from '../../ui/base/MicroHeader';

const ProductDetailModal = lazy(() => import('./components/ProductDetailModal'));
const AddProductModal = lazy(() => import('./components/AddProductModal'));
import {
  Database,
  Plus,
  List,
  LayoutGrid,
  CheckCircle,
  AlertTriangle,
} from 'lucide-react';
import { useBreakpoint, useCurrentBreakpoint } from '../../lib/hooks/useBreakpoint';
import ContentContainer from '../../ui/layout/ContentContainer';
import { useTranslation } from '../../lib/hooks/useTranslation';
import ErrorDisplay from '../../ui/base/ErrorDisplay';
import FullscreenContainer from '../../ui/base/FullscreenContainer';
import { cn } from '../../core/utils';
import InventoryViewRenderer from './components/InventoryViewRenderer';
import { getInventoryTabs } from './constants';
import ServerPaginationBar from '../../ui/common/ServerPaginationBar';
import { logger } from '../../core/utils/logger';
import { parseError } from '../../core/utils/errorUtils';
import { useFeedbackStore } from '../feedback/store';

const InventoryPage: React.FC = () => {
  const { showToast } = useFeedbackStore();
  const {
    searchTerm,
    setSearchTerm,
    activeView,
    setActiveView,
    displayMode,
    setDisplayMode,
    selectedProduct,
    setSelectedProduct,
    editingProduct,
    isModalOpen,
    handleEdit,
    handleAdd,
    handleCloseModal,
  } = useInventoryView();

  const [searchParams, setSearchParams] = useSearchParams();
  const [pageSize, setPageSize] = useState(50);
  const [isMaximized, setIsMaximized] = useState(false);
  const [isZenMode, setIsZenMode] = useState(false);
  const [isDetailsMaximized, setIsDetailsMaximized] = useState(false);
  const [qualityFilter, setQualityFilter] = useState<'all' | 'loss_priced' | 'zero_cost' | 'zero_sale'>('all');

  // ✅ FIX: Split into two separate effects so the global event listener
  // is registered only once (on mount), not re-registered on every URL change.
  useEffect(() => {
    const handleOpenAdd = () => {
      handleAdd();
    };
    window.addEventListener('alzhra-open-add-product', handleOpenAdd);
    return () => {
      window.removeEventListener('alzhra-open-add-product', handleOpenAdd);
    };
  }, [handleAdd]);

  useEffect(() => {
    if (searchParams.get('action') === 'new') {
      handleAdd();
      const next = new URLSearchParams(searchParams);
      next.delete('action');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, handleAdd, setSearchParams]);

  const { t } = useTranslation();
  const isDesktop = useBreakpoint('lg');
  const isAnyFullscreen = useIsAnyFullscreen();
  const breakpoint = useCurrentBreakpoint();
  const isWideDesktop = breakpoint === '3xl' || breakpoint === '4xl' || breakpoint === '5xl';

  // Show split-view detail pane on wide desktops (1920px+) only when viewing products
  const showSplitDetail = activeView === 'products' && isWideDesktop && !!selectedProduct;

  const {
    products,
    totalCount,
    totalPages,
    page,
    isFetching,
    isLoading,
    isError,
    error,
    handleSearchChange,
    goToPage,
  } = useProductsPaginated({
    pageSize,
    initialSearch: searchTerm,
    enabled: activeView === 'products',
  });

  // Bridge: MicroHeader sets searchTerm in useInventoryView;
  // useProductsPaginated handles debounced server search.
  const handleSearch = (v: string) => {
    setSearchTerm(v);
    handleSearchChange(v);
  };

  const { saveProduct, isSaving, deleteProduct } = useProductMutations();

  const handleDeleteProduct = async (id: string) => {
    await deleteProduct(id);
    if (selectedProduct && selectedProduct.id === id) {
      setSelectedProduct(null);
    }
  };

  const tabs = useMemo(() => getInventoryTabs(t), [t]);

  // Stats from current page (server delivers totalCount for the badge)
  const { availableProducts, outOfStockProducts, filteredProducts } = useMemo(
    () => ({
      availableProducts: products.filter(p => p.stock_quantity > 0).length,
      outOfStockProducts: products.filter(p => p.item_type !== 'service' && p.stock_quantity <= 0).length,
      filteredProducts: products.filter(p => {
        if (qualityFilter === 'loss_priced') {
          return (p.sale_price ?? 0) > 0 && (p.cost_price ?? 0) > 0 && (p.sale_price ?? 0) < (p.cost_price ?? 0);
        }
        if (qualityFilter === 'zero_cost') {
          return p.item_type !== 'service' && (p.cost_price ?? 0) <= 0 && (p.purchase_price ?? 0) <= 0;
        }
        if (qualityFilter === 'zero_sale') {
          return (p.sale_price ?? 0) <= 0;
        }
        return true;
      }),
    }),
    [products, qualityFilter]
  );

  return (
    <FullscreenContainer
      isMaximized={isMaximized}
      onToggleMaximize={() => {
        setIsMaximized(false);
        setIsZenMode(false);
      }}
      isZenMode={isZenMode}
    >
      <div className="font-cairo flex h-full flex-col bg-[#f8fafc] dark:bg-slate-950">
        <MicroHeader
          title={t('inventory_management')}
          icon={Database}
          isMaximized={isMaximized}
          onToggleMaximize={() => {
            setIsMaximized(!isMaximized);
            if (isMaximized) setIsZenMode(false);
          }}
          isZenMode={isZenMode}
          onToggleZen={() => setIsZenMode(!isZenMode)}
          actions={
            <div className="flex items-center gap-2 max-md:gap-1">
              {activeView === 'products' && (
                <div
                  className="hidden items-center gap-3 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-[10px] font-bold shadow-sm dark:border-slate-700 dark:bg-slate-900 sm:text-xs md:flex"
                  title="إحصائيات المنتجات"
                >
                  <span
                    className="flex items-center gap-1 text-blue-600 dark:text-blue-400"
                    title="إجمالي المنتجات"
                  >
                    <Database size={12} /> {totalCount.toLocaleString('en-US')}
                  </span>
                  <span className="h-3 w-px bg-slate-300 dark:bg-slate-600"></span>
                  <span
                    className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400"
                    title="منتجات متوفرة (الصفحة الحالية)"
                  >
                    <CheckCircle size={12} /> {availableProducts}
                  </span>
                  <span className="h-3 w-px bg-slate-300 dark:bg-slate-600"></span>
                  <span
                    className="flex items-center gap-1 text-rose-600 dark:text-rose-400"
                    title="منتجات ناقصة (الصفحة الحالية)"
                  >
                    <AlertTriangle size={12} /> {outOfStockProducts}
                  </span>
                </div>
              )}
              <div className="flex gap-2">
                <button
                  onClick={handleAdd}
                  className="flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-[10px] font-bold text-white shadow-md shadow-blue-500/20 active:scale-95 max-md:px-2 max-md:py-1 max-md:text-[10px]"
                >
                  <Plus size={14} />
                  <span>{t('add_new_entity', { entity: t('product') })}</span>
                </button>
                {!isDesktop && activeView === 'products' && (
                  <div className="flex rounded-xl bg-gray-100 p-1 dark:bg-slate-800 max-md:p-0.5">
                    <button
                      onClick={() => setDisplayMode('table')}
                      className={`rounded-lg p-1.5 max-md:p-1 ${displayMode === 'table' ? 'bg-white text-blue-600 shadow-sm' : 'text-gray-400'}`}
                    >
                      <List size={14} />
                    </button>
                    <button
                      onClick={() => setDisplayMode('grid')}
                      className={`rounded-lg p-1.5 max-md:p-1 ${displayMode === 'grid' ? 'bg-white text-blue-600 shadow-sm' : 'text-gray-400'}`}
                    >
                      <LayoutGrid size={14} />
                    </button>
                  </div>
                )}
              </div>
            </div>
          }
          searchValue={searchTerm}
          onSearchChange={handleSearch}
          tabs={tabs}
          activeTab={activeView}
          onTabChange={setActiveView}
        />

        <div
          className={cn(
            'relative z-20 flex min-h-0 flex-1 flex-col overflow-hidden transition-all duration-500',
            isZenMode ? 'bg-[var(--app-surface)]' : ''
          )}
        >
          <ContentContainer fluid fillHeight className="flex h-full min-h-0 flex-1 flex-col">
            {showSplitDetail ? (
              <div className="flex h-full min-h-0 flex-1 gap-0 overflow-hidden">
                {/* Detail Pane — left side on RTL */}
                <div className="custom-scrollbar w-[480px] overflow-y-auto border-l border-[var(--app-border)] bg-[var(--app-surface)] 4xl:w-[560px] 5xl:w-[640px]">
                  <div className="p-4 max-md:p-2">
                    <div className="mb-4 flex items-center justify-between">
                      <h3 className="text-sm font-bold text-[var(--app-text)]">تفاصيل المنتج</h3>
                      <button
                        onClick={() => setSelectedProduct(null)}
                        className="rounded-lg p-1.5 text-[var(--app-text-secondary)] transition-colors hover:bg-[var(--app-surface-hover)]"
                      >
                        ✕
                      </button>
                    </div>
                    <ProductDetailPane
                      product={selectedProduct}
                      onEdit={handleEdit}
                      onDelete={handleDeleteProduct}
                    />
                  </div>
                </div>
                {/* Table/Grid — right side */}
                <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
                  {activeView === 'products' && isError ? (
                    <ErrorDisplay
                      error={error?.message || null}
                      onRetry={() => goToPage(page)}
                      variant="full"
                    />
                  ) : (
                    <>
                  {activeView === 'products' && (
                    <div className="mb-1.5 flex flex-wrap items-center gap-1.5 px-1">
                      <span className="text-[10px] font-bold text-slate-400">تدقيق التسعير:</span>
                      {[
                        { id: 'all', label: 'الكل' },
                        { id: 'loss_priced', label: 'سعر البيع أقل من التكلفة' },
                        { id: 'zero_cost', label: 'بدون تكلفة' },
                        { id: 'zero_sale', label: 'بدون سعر بيع' },
                      ].map(opt => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setQualityFilter(opt.id as typeof qualityFilter)}
                          className={cn(
                            'rounded-lg px-2 py-0.5 text-[10px] font-bold transition-colors',
                            qualityFilter === opt.id
                              ? 'bg-blue-600 text-white'
                              : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                          )}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  )}
                  <InventoryViewRenderer
                    activeView={activeView}
                    products={filteredProducts}
                    isLoading={isLoading}
                    isDesktop={isDesktop}
                    displayMode={displayMode}
                    selectedProduct={selectedProduct}
                    searchTerm={searchTerm}
                    setSearchTerm={handleSearch}
                    setActiveView={setActiveView}
                    setSelectedProduct={setSelectedProduct}
                    handleEdit={handleEdit}
                    deleteProduct={handleDeleteProduct}
                    onMaximizeProduct={() => setIsDetailsMaximized(true)}
                  />
                  {activeView === 'products' && (
                    <ServerPaginationBar
                      page={page}
                      totalPages={totalPages}
                      totalCount={totalCount}
                      pageSize={pageSize}
                      isFetching={isFetching}
                      onPageChange={goToPage}
                      onPageSizeChange={setPageSize}
                      pageSizeOptions={[25, 50, 100, 200]}
                    />
                  )}
                    </>
                  )}
                </div>
              </div>
            ) : (
              /* Standard Layout: single column */
              <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden transition-all duration-500">
                {activeView === 'products' && isError ? (
                  <ErrorDisplay
                    error={error?.message || null}
                    onRetry={() => goToPage(page)}
                    variant="full"
                  />
                ) : (
                  <>
                    {activeView === 'products' && (
                      <div className="mb-1.5 flex flex-wrap items-center gap-1.5 px-1">
                        <span className="text-[10px] font-bold text-slate-400">تدقيق التسعير:</span>
                        {[
                          { id: 'all', label: 'الكل' },
                          { id: 'loss_priced', label: 'سعر البيع أقل من التكلفة' },
                          { id: 'zero_cost', label: 'بدون تكلفة' },
                          { id: 'zero_sale', label: 'بدون سعر بيع' },
                        ].map(opt => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setQualityFilter(opt.id as typeof qualityFilter)}
                            className={cn(
                              'rounded-lg px-2 py-0.5 text-[10px] font-bold transition-colors',
                              qualityFilter === opt.id
                                ? 'bg-blue-600 text-white'
                                : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                            )}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    )}
                    <InventoryViewRenderer
                      activeView={activeView}
                      products={filteredProducts}
                      isLoading={isLoading}
                      isDesktop={isDesktop}
                      displayMode={displayMode}
                      selectedProduct={selectedProduct}
                      searchTerm={searchTerm}
                      setSearchTerm={handleSearch}
                      setActiveView={setActiveView}
                      setSelectedProduct={setSelectedProduct}
                      handleEdit={handleEdit}
                      deleteProduct={handleDeleteProduct}
                      onMaximizeProduct={() => setIsDetailsMaximized(true)}
                    />
                    {activeView === 'products' && (
                      <ServerPaginationBar
                        page={page}
                        totalPages={totalPages}
                        totalCount={totalCount}
                        pageSize={pageSize}
                        isFetching={isFetching}
                        onPageChange={goToPage}
                        onPageSizeChange={setPageSize}
                        pageSizeOptions={[25, 50, 100, 200]}
                      />
                    )}
                  </>
                )}
              </div>
            )}
          </ContentContainer>
        </div>

        {/* Show modal on mobile/non-wide desktop, or when explicitly maximized */}
        <Suspense fallback={null}>
          {selectedProduct && ((!isWideDesktop && (!isDesktop || isDetailsMaximized)) || isAnyFullscreen) && (
            <ProductDetailModal
              product={selectedProduct}
              onClose={() => {
                setSelectedProduct(null);
                setIsDetailsMaximized(false);
              }}
              onEdit={handleEdit}
              onDelete={handleDeleteProduct}
            />
          )}

          {isModalOpen && (
            <AddProductModal
              isOpen={isModalOpen}
              onClose={handleCloseModal}
              onSubmit={async data => {
                try {
                  await saveProduct(editingProduct?.id ? { data, id: editingProduct.id } : { data });
                  if (
                    selectedProduct &&
                    editingProduct &&
                    selectedProduct.id === editingProduct.id
                  ) {
                    const updated: Product = {
                      ...selectedProduct,
                      ...data,
                      name_ar: data.name,
                      name: data.name,
                      cost_price: Number(data.cost_price) || 0,
                      sale_price: Number(data.selling_price) || 0,
                      selling_price: Number(data.selling_price) || 0,
                      purchase_price: Number(data.cost_price) || 0,
                      min_stock_level: Number(data.min_stock_level) || 0,
                    } as unknown as Product;
                    setSelectedProduct(updated);
                  }
                  handleCloseModal();
                } catch (err) {
                  const appErr = parseError(err);
                  logger.error('InventoryPage', 'Validation or API error:', appErr);
                  showToast(appErr.message || 'فشل تحديث بيانات المنتج', 'error');
                }
              }}
              isSubmitting={isSaving}
              initialData={editingProduct}
            />
          )}
        </Suspense>
      </div>
    </FullscreenContainer>
  );
};

export default InventoryPage;
