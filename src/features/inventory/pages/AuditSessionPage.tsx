/**
 * صفحة جلسة الجرد (مرتّبة ومقسّمة بلا كود RHF الميت).
 * - مغلّفة بـ `AuditSessionPage` مع `key={sessionId}` لمنع تسرّب الحالة بين الجلسات (P0-6).
 * - توحّد حفظ التقدّم اليدوي والتلقائي والتعبئة الجماعية والإغلاق عبر `saveNowAsync()` المتسلسل.
 * - تربط `setIsDirty` و`updateTabTitle` بتبويبات مساحة العمل لمنع إخلاء التبويب وتمييز أسماء الجلسات.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { AlertCircle, ArrowRight, Loader2, RefreshCw } from 'lucide-react';
import { useDebounce } from 'use-debounce';
import {
  useAuditSession,
  useInventoryCategories,
  useInventoryMutations,
} from '../hooks/useInventoryManagement';
import { useProductMutations, useSearchProducts } from '../hooks/useProducts';
import { useInventorySession } from '../hooks/useInventorySession';
import { useAuditSessionForm } from '../hooks/useAuditSessionForm';
import { useAuditItemActions } from '../hooks/useAuditItemActions';
import { useAuditProductCreation } from '../hooks/useAuditProductCreation';
import { useAuditProgressPersistence } from '../hooks/useAuditProgressPersistence';
import { useAuthStore } from '../../auth/store';
import { useWorkspaceTabStore } from '../../../core/store/workspaceTabStore';
import { parseError } from '../../../core/utils/errorUtils';
import { calculateAuditStats } from '../utils/auditStats';
import { itemProductId } from '../utils/auditItemHelpers';
import { AuditSessionLayout } from '../components/audit/AuditSessionLayout';
import type { AuditStatusFilter } from '../components/audit/AuditItemsTable';
import type { SearchResultProduct } from '../services/productSearchService';
import type { Product, ProductFormData } from '../types';
import Button from '../../../ui/base/Button';

const isManagementRole = (role: string | undefined): boolean =>
  role === 'owner' || role === 'admin' || role === 'manager';

const AuditSessionPageInner: React.FC<{ sessionId: string | undefined }> = ({ sessionId }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuthStore();
  const { data, isLoading, isError, error, refetch } = useAuditSession(sessionId);
  const { data: categories } = useInventoryCategories();
  const { saveProduct, isSaving: isSavingProduct } = useProductMutations();
  const {
    finalizeAudit,
    addItemToAudit,
    removeItemFromAudit,
    isFinalizing,
    isAddingItem,
    isRemovingItem,
    populateWarehouseItems,
    isPopulatingWarehouse,
  } = useInventoryMutations();

  const [statusFilter, setStatusFilter] = useState<AuditStatusFilter>('all');
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const [showBulkConfirm, setShowBulkConfirm] = useState(false);
  const [showFinalizeConfirm, setShowFinalizeConfirm] = useState(false);
  const [showAddProduct, setShowAddProduct] = useState(false);
  const [highlightedProductId, setHighlightedProductId] = useState<string | null>(null);
  const highlightTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const finalizeInFlightRef = useRef(false);
  // مرجع مشترك بين useInventorySession وuseAuditSessionForm (يمنع فقدان آخر ضغطة عند F5/الإغلاق)
  const liveQuantitiesRef = useRef<Map<string, number | null>>(new Map());

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current !== null) clearTimeout(highlightTimerRef.current);
    };
  }, []);

  const focusExistingProduct = useCallback((productId: string): void => {
    setHighlightedProductId(productId);
    if (highlightTimerRef.current !== null) clearTimeout(highlightTimerRef.current);
    highlightTimerRef.current = setTimeout(() => {
      setHighlightedProductId(prev => (prev === productId ? null : prev));
    }, 2600);
  }, []);

  const session = data?.session;
  const serverItems = useMemo(() => data?.items ?? [], [data?.items]);
  const isCompleted = session?.status === 'completed';
  const canManageAudit = isManagementRole(user?.role);
  const warehouseId = (session as { warehouse_id?: string } | undefined)?.warehouse_id;
  const sessionTitle = typeof session?.title === 'string' ? session.title : 'جلسة جرد';

  const {
    items: sessionItems,
    isRestoring,
    saveStatus,
    updateItems,
    patchItemServerId,
    markDirty,
    markFinalized: markSessionFinalized,
    mergeWithServer,
    clearSession,
  } = useInventorySession({
    sessionId: sessionId ?? '',
    ...(warehouseId === undefined ? {} : { warehouseId }),
    initialItems: serverItems,
    liveQuantitiesRef,
    isCompleted,
  });

  const {
    displayItems,
    statsItems,
    quantitiesByProductId,
    syncItemsMutation,
    patchServerItemId,
    recordQuantityChange,
    forgetProductQuantity,
    dirtyProductIdsRef,
    lastSyncedRef,
    hasUnsavedChanges,
  } = useAuditSessionForm({
    sessionId,
    warehouseId,
    serverItems,
    sessionItems,
    liveQuantitiesRef,
    isCompleted,
    isRestoring,
    updateItems,
    patchItemServerId,
    markDirty,
    mergeWithServer,
  });

  const {
    prepareProgressItems,
    handleSaveProgress,
    scheduleAutoSaveProgress,
    saveNowAsync,
    markFinalized: markPersistenceFinalized,
    serverSaveStatus,
  } = useAuditProgressPersistence({
    sessionId,
    isCompleted,
    displayItems,
    serverItems,
    updateItems,
    liveQuantitiesRef,
    dirtyProductIdsRef,
    lastSyncedRef,
  });

  const effectiveSaveStatus = serverSaveStatus !== 'idle' ? serverSaveStatus : saveStatus;
  const sessionType = (session as { session_type?: 'regular' | 'opening' } | undefined)?.session_type;

  // تمييز عنوان تبويب الجلسة وحمايته من الإخلاء في MultiViewContainer أثناء وجود تعديلات
  useEffect(() => {
    const tabStore = useWorkspaceTabStore.getState();
    const tabId = location.pathname;
    if (typeof session?.title === 'string' && session.title.trim() !== '') {
      tabStore.updateTabTitle(tabId, session.title.trim());
    }
    tabStore.setIsDirty(tabId, !isCompleted && (hasUnsavedChanges || serverSaveStatus === 'saving'));
  }, [location.pathname, session?.title, isCompleted, hasUnsavedChanges, serverSaveStatus]);

  useEffect(() => {
    const tabId = location.pathname;
    return () => {
      useWorkspaceTabStore.getState().setIsDirty(tabId, false);
    };
  }, [location.pathname]);

  const handleQuantityChange = useCallback(
    (productId: string, quantity: number | null): void => {
      recordQuantityChange(productId, quantity);
      scheduleAutoSaveProgress();
    },
    [recordQuantityChange, scheduleAutoSaveProgress]
  );

  const actions = useAuditItemActions({
    sessionId,
    isCompleted,
    warehouseId,
    displayItems,
    liveQuantitiesRef,
    syncItems: syncItemsMutation,
    patchServerItemId,
    forgetProductQuantity,
    onFocusExistingProduct: focusExistingProduct,
    addItemToAudit,
    removeItemFromAudit,
  });

  const existingProductIds = useMemo(() => {
    const ids = new Set<string>();
    for (const item of displayItems) {
      const pid = itemProductId(item);
      if (pid !== '') ids.add(pid);
    }
    return ids;
  }, [displayItems]);

  const [debouncedFilter] = useDebounce(actions.filter, 300);
  const sessionBranchId = (session as { branch_id?: string } | undefined)?.branch_id;
  const { data: searchResults, isLoading: isLoadingSearch } = useSearchProducts(
    debouncedFilter,
    sessionBranchId
  );
  const stats = useMemo(() => calculateAuditStats(statsItems), [statsItems]);

  const closeAddProduct = useCallback((): void => {
    setShowAddProduct(false);
  }, []);

  const createProduct = useAuditProductCreation({
    companyId: user?.company_id ?? '',
    saveProduct,
    onCreated: actions.handleAddItem,
    onClose: closeAddProduct,
  });

  const handleSave = useCallback((): void => {
    void saveNowAsync();
  }, [saveNowAsync]);

  const executeFinalize = useCallback((): void => {
    if (sessionId === undefined || finalizeInFlightRef.current) return;
    finalizeInFlightRef.current = true;
    void (async () => {
      // حفظ أي تفريغ/تعديل معلّق قبل الترحيل النهائي (P2-5)
      const saved = await saveNowAsync();
      if (!saved) {
        finalizeInFlightRef.current = false;
        return;
      }
      finalizeAudit(
        { sessionId, items: prepareProgressItems() },
        {
          onSuccess: () => {
            markPersistenceFinalized();
            markSessionFinalized();
            clearSession();
            setShowFinalizeConfirm(false);
            finalizeInFlightRef.current = false;
            void navigate('/inventory?tab=audit');
          },
          onError: () => {
            finalizeInFlightRef.current = false;
          },
        }
      );
    })();
  }, [
    sessionId,
    saveNowAsync,
    prepareProgressItems,
    finalizeAudit,
    markPersistenceFinalized,
    markSessionFinalized,
    clearSession,
    navigate,
  ]);

  const handleFinalize = useCallback((): void => {
    if (stats.pending > 0) {
      setShowFinalizeConfirm(true);
      return;
    }
    executeFinalize();
  }, [stats.pending, executeFinalize]);

  const { setFilter, setShowResults } = actions;
  const handleScan = useCallback(
    (barcode: string): void => {
      setFilter(barcode);
      setShowResults(true);
      setIsScannerOpen(false);
    },
    [setFilter, setShowResults]
  );

  const handleBulkAddWarehouseProducts = useCallback(async (): Promise<void> => {
    if (sessionId === undefined) return;
    const saved = await saveNowAsync();
    if (!saved) {
      setShowBulkConfirm(false);
      return;
    }
    populateWarehouseItems(sessionId, {
      onSuccess: () => {
        setShowBulkConfirm(false);
      },
      onError: () => {
        setShowBulkConfirm(false);
      },
    });
  }, [sessionId, saveNowAsync, populateWarehouseItems]);

  const newProductInitialData = useMemo(() => {
    const trimmed = actions.filter.trim();
    if (trimmed === '') return null;
    const isBarcode = /^\d{6,}$/.test(trimmed);
    return {
      name: isBarcode ? '' : trimmed,
      name_ar: isBarcode ? '' : trimmed,
      barcode: isBarcode ? trimmed : '',
      sku: isBarcode ? '' : trimmed,
    } as unknown as Product;
  }, [actions.filter]);

  const handleCreateProduct = useCallback(
    (formData: ProductFormData): void => {
      void createProduct(formData);
    },
    [createProduct]
  );

  if (!sessionId) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 p-12 text-center">
        <AlertCircle size={32} className="text-rose-500" />
        <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
          معرّف جلسة الجرد غير صالح.
        </p>
        <Button
          variant="outline"
          size="sm"
          leftIcon={<ArrowRight size={14} />}
          onClick={() => void navigate('/inventory?tab=audit')}
        >
          العودة إلى سجل الجرد
        </Button>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="flex h-64 items-center justify-center p-20 text-center">
        <Loader2 className="animate-spin text-blue-500" size={32} />
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 p-12 text-center">
        <AlertCircle size={32} className="text-rose-500" />
        <p className="text-sm font-bold text-rose-600 dark:text-rose-400">
          {error ? parseError(error).message : 'حدث خطأ أثناء تحميل بيانات الجرد.'}
        </p>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            leftIcon={<RefreshCw size={14} />}
            onClick={() => void refetch()}
          >
            إعادة المحاولة
          </Button>
          <Button
            variant="outline"
            size="sm"
            leftIcon={<ArrowRight size={14} />}
            onClick={() => void navigate('/inventory?tab=audit')}
          >
            رجوع للجرد
          </Button>
        </div>
      </div>
    );
  }

  return (
    <AuditSessionLayout
      header={{
        title: sessionTitle,
        sessionType,
        isCompleted,
        isRestoring,
        saveStatus: effectiveSaveStatus,
        canManageAudit,
        isSavingProgress: effectiveSaveStatus === 'saving',
        isFinalizing,
        isPopulatingWarehouse,
        onOpenBulkConfirm: () => {
          setShowBulkConfirm(true);
        },
        onSave: handleSave,
        onFinalize: handleFinalize,
      }}
      search={
        isCompleted
          ? null
          : {
              filter: actions.filter,
              setFilter: actions.setFilter,
              showResults: actions.showResults,
              setShowResults: actions.setShowResults,
              isLoadingSearch,
              isAddingItem,
              searchResults: searchResults as unknown as SearchResultProduct[] | undefined,
              onAddItem: actions.handleAddItem,
              onOpenScanner: () => {
                setIsScannerOpen(true);
              },
              onOpenAddProduct: () => {
                setShowAddProduct(true);
              },
              currentBranchId: sessionBranchId,
              existingProductIds,
            }
      }
      workspace={{
        stats,
        session: session ?? {},
        categories,
        selectedCategory,
        onSelectCategory: setSelectedCategory,
        statusFilter,
        onSelectStatusFilter: setStatusFilter,
        items: displayItems,
        quantitiesByProductId,
        highlightedProductId,
        debouncedFilter,
        isCompleted,
        onRemoveItem: actions.setItemToDelete,
        onQuantityChange: handleQuantityChange,
        onSave: handleSaveProgress,
        onBackgroundClick: () => {
          actions.setShowResults(false);
        },
      }}
      modals={{
        isScannerOpen,
        onScan: handleScan,
        onCloseScanner: () => {
          setIsScannerOpen(false);
        },
        itemToDelete: actions.itemToDelete,
        onCloseDeleteModal: () => {
          actions.setItemToDelete(null);
        },
        onConfirmDelete: actions.confirmRemoveItem,
        isRemovingItem,
        showBulkConfirm,
        onCloseBulkConfirm: () => {
          setShowBulkConfirm(false);
        },
        onConfirmBulkAdd: () => {
          void handleBulkAddWarehouseProducts();
        },
        isPopulatingWarehouse,
        showFinalizeConfirm,
        onCloseFinalizeConfirm: () => {
          setShowFinalizeConfirm(false);
        },
        onConfirmFinalize: executeFinalize,
        isFinalizing,
        pendingCount: stats.pending,
        showAddProduct,
        onCloseAddProduct: closeAddProduct,
        onCreateProduct: handleCreateProduct,
        isSavingProduct,
        newProductInitialData,
      }}
    />
  );
};

const AuditSessionPage: React.FC = () => {
  const { sessionId } = useParams<{ sessionId: string }>();
  return <AuditSessionPageInner key={sessionId ?? 'none'} sessionId={sessionId} />;
};

export default AuditSessionPage;
