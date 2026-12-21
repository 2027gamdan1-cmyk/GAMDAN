// ============================================
// QuickAuditPage — الجرد السريع (تسوية مخزون فورية)
// ============================================
import React, { useState, useCallback, useMemo, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Zap, CheckCircle2, Loader2, ArrowRight, AlertTriangle, Plus } from 'lucide-react';
import { useWarehouses, useInventoryMutations } from '../hooks/useInventoryManagement';
import { useSearchProducts, useProductMutations } from '../hooks/useProducts';
import { useBranchFilter } from '../../branches/hooks/useBranchFilter';
import { useAuthStore } from '../../auth/store';
import { useWorkspaceTabStore } from '../../../core/store/workspaceTabStore';
import MicroHeader from '../../../ui/base/MicroHeader';
import Button from '../../../ui/base/Button';
import { ConfirmModal } from '../../../ui/base/ConfirmModal';
import AddProductModal from '../components/AddProductModal';
import AuditSearchPanel, { getWarehouseStock } from '../components/audit/AuditSearchPanel';
import type { SearchResultProduct } from '../services/productSearchService';
import QuickAuditItemsTable, { type AdjustedItem } from '../components/audit/QuickAuditItemsTable';
import ScannerOverlay from '../../../ui/base/ScannerOverlay';
import { useFeedbackStore } from '../../feedback/store';
import { parseError } from '../../../core/utils/errorUtils';
import { useDebounce } from '../../../lib/hooks/useDebounce';
import { parseCountedInput } from '../utils/auditQuantity';
import type { Product, ProductFormData } from '../types';

const getQuickAuditDraftKey = (companyId: string | undefined, branchId: string | null | undefined) =>
  `quick_audit_draft_${companyId ?? 'anon'}_${branchId ?? 'all'}`;

const QuickAuditPage: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuthStore();
  const { showToast } = useFeedbackStore();
  const { branchId: activeBranchId } = useBranchFilter();
  const { data: warehouses, isLoading: isWarehousesLoading } = useWarehouses();
  const { quickAdjustStock, isQuickAdjusting } = useInventoryMutations();
  const { saveProduct, isSaving: isSavingProduct } = useProductMutations();

  const draftKey = useMemo(
    () => getQuickAuditDraftKey(user?.company_id, activeBranchId),
    [user?.company_id, activeBranchId]
  );

  const [selectedWarehouseId, setSelectedWarehouseId] = useState<string>(() => {
    try {
      const raw = sessionStorage.getItem(getQuickAuditDraftKey(user?.company_id, activeBranchId));
      if (!raw) return '';
      const parsed = JSON.parse(raw) as { warehouseId?: string };
      return parsed.warehouseId ?? '';
    } catch {
      return '';
    }
  });
  const [filter, setFilter] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const debouncedFilter = useDebounce(filter.trim(), 250);
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const [showAddProduct, setShowAddProduct] = useState(false);
  const [pendingWarehouseChange, setPendingWarehouseChange] = useState<string | null>(null);
  const [items, setItems] = useState<AdjustedItem[]>(() => {
    try {
      const raw = sessionStorage.getItem(getQuickAuditDraftKey(user?.company_id, activeBranchId));
      if (!raw) return [];
      const parsed = JSON.parse(raw) as { items?: AdjustedItem[] };
      return Array.isArray(parsed.items) ? parsed.items : [];
    } catch {
      return [];
    }
  });

  // حفظ فوري لمسودة الجرد السريع في sessionStorage حتى لا تضيع عند التحديث أو التنقل
  useEffect(() => {
    try {
      if (!selectedWarehouseId && items.length === 0) {
        sessionStorage.removeItem(draftKey);
      } else {
        sessionStorage.setItem(draftKey, JSON.stringify({ warehouseId: selectedWarehouseId, items }));
      }
    } catch {
      // Non-blocking storage fallback
    }
  }, [draftKey, selectedWarehouseId, items]);

  // حماية تبويب الجرد السريع من الإخلاء في MultiViewContainer أثناء وجود أصناف معدّلة
  useEffect(() => {
    const tabId = location.pathname;
    useWorkspaceTabStore.getState().setIsDirty(tabId, items.length > 0);
  }, [location.pathname, items.length]);

  useEffect(() => {
    const tabId = location.pathname;
    return () => {
      useWorkspaceTabStore.getState().setIsDirty(tabId, false);
    };
  }, [location.pathname]);

  // عزل البحث والكميات المعروضة بالفرع التابع له المستودع المختار أو الفرع النشط
  const selectedWarehouseBranchId = useMemo(() => {
    if (!selectedWarehouseId || !warehouses) return activeBranchId;
    const found = (warehouses as Array<{ id: string; branch_id?: string | null }>).find(
      w => w.id === selectedWarehouseId
    );
    return found?.branch_id ?? activeBranchId;
  }, [selectedWarehouseId, warehouses, activeBranchId]);

  // عند تبديل الفرع النشط (فقط بعد اكتمال التحميل ووجود مستودعات فعلية)، لا نمسح بصمت
  useEffect(() => {
    if (isWarehousesLoading || !selectedWarehouseId || !warehouses || warehouses.length === 0) return;
    const stillAllowed = (warehouses as Array<{ id: string }>).some(
      w => w.id === selectedWarehouseId
    );
    if (!stillAllowed) {
      if (items.length > 0) {
        showToast('تنبيه: المستودع المحدد لم يعد ضمن الفرع النشط — أعد اختيار المستودع', 'warning');
      }
      setSelectedWarehouseId('');
      setItems([]);
    }
  }, [warehouses, isWarehousesLoading, selectedWarehouseId, items.length, showToast]);

  const { data: searchResults, isLoading: isLoadingSearch } = useSearchProducts(
    debouncedFilter,
    selectedWarehouseBranchId
  );

  const existingProductIds = useMemo(() => new Set(items.map(i => i.product_id)), [items]);

  const getSystemQuantity = useCallback(
    (product: SearchResultProduct): number => getWarehouseStock(product, selectedWarehouseId) ?? 0,
    [selectedWarehouseId]
  );

  const handleAddItem = useCallback(
    (product: SearchResultProduct) => {
      if (!selectedWarehouseId) {
        showToast('يرجى اختيار المستودع أولاً', 'warning');
        return;
      }

      setItems(prev => {
        const exists = prev.find(i => i.product_id === product.id);
        if (exists) {
          showToast('الصنف موجود مسبقاً في القائمة', 'info');
          return prev;
        }

        const systemQty = getSystemQuantity(product) ?? 0;
        const newItem: AdjustedItem = {
          product_id: product.id,
          name_ar: product.name_ar || product.name || 'بدون اسم',
          sku: product.sku || '---',
          part_number: product.part_number || '',
          brand: product.brand || '',
          alternative_numbers: '',
          size: product.size || '',
          warehouse_id: selectedWarehouseId,
          system_quantity: systemQty,
          quantity: systemQty,
        };
        return [newItem, ...prev];
      });

      setFilter('');
      setDropdownOpen(false);
    },
    [selectedWarehouseId, getSystemQuantity, showToast]
  );

  const handleUpdateQuantity = useCallback((productId: string, qty: string) => {
    const parsed = parseCountedInput(qty);
    if (parsed !== null && parsed < 0) return;
    setItems(prev =>
      prev.map(item =>
        item.product_id === productId
          ? {
              ...item,
              quantity: parsed === null ? item.system_quantity : parsed,
            }
          : item
      )
    );
  }, []);

  const handleRemoveItem = useCallback((productId: string) => {
    setItems(prev => prev.filter(item => item.product_id !== productId));
  }, []);

  const handleScan = useCallback((barcode: string) => {
    setFilter(barcode);
    setDropdownOpen(true);
    setIsScannerOpen(false);
  }, []);

  const handleWarehouseChangeRequest = useCallback(
    (nextWarehouseId: string) => {
      if (nextWarehouseId === selectedWarehouseId) return;
      if (items.length > 0) {
        setPendingWarehouseChange(nextWarehouseId);
        return;
      }
      setSelectedWarehouseId(nextWarehouseId);
    },
    [selectedWarehouseId, items.length]
  );

  const handleSubmit = useCallback(() => {
    if (!selectedWarehouseId) {
      showToast('يرجى اختيار المستودع', 'warning');
      return;
    }
    if (items.length === 0) {
      showToast('لا توجد أصناف للتسوية', 'warning');
      return;
    }

    const changedItems = items.filter(i => i.quantity !== i.system_quantity);
    if (changedItems.length === 0) {
      showToast('لا توجد فروقات للتسوية', 'info');
      return;
    }

    const payload = changedItems.map(i => ({
      product_id: i.product_id,
      warehouse_id: selectedWarehouseId,
      quantity: i.quantity,
    }));

    // التنبيهات تُعرض مركزياً من useStockAudit لتجنّب تكرار التوست
    quickAdjustStock(payload, {
      onSuccess: () => {
        try {
          sessionStorage.removeItem(draftKey);
        } catch {
          // ignore
        }
        setItems([]);
        setSelectedWarehouseId('');
        void navigate('/inventory?tab=audit');
      },
    });
  }, [selectedWarehouseId, items, quickAdjustStock, showToast, draftKey, navigate]);

  const newProductInitialData = useMemo(() => {
    const trimmed = filter.trim();
    if (!trimmed) return null;
    const isBarcode = /^\d{6,}$/.test(trimmed);
    return {
      name: !isBarcode ? trimmed : '',
      name_ar: !isBarcode ? trimmed : '',
      barcode: isBarcode ? trimmed : '',
      sku: isBarcode ? '' : trimmed,
    } as unknown as Product;
  }, [filter]);

  const handleCreateNewProduct = async (formData: ProductFormData) => {
    try {
      const created = await saveProduct({ data: formData });
      setShowAddProduct(false);
      showToast('تمت إضافة المنتج الجديد بنجاح', 'success');

      if (created) {
        const rawCreated = created as Record<string, unknown>;
        const searchRes: SearchResultProduct = {
          id: String(rawCreated.id ?? ''),
          name_ar: String(rawCreated.name_ar ?? rawCreated.name ?? ''),
          sku: typeof rawCreated.sku === 'string' ? rawCreated.sku : '',
          part_number: typeof rawCreated.part_number === 'string' ? rawCreated.part_number : '',
          brand: typeof rawCreated.brand === 'string' ? rawCreated.brand : '',
          size: typeof rawCreated.size === 'string' ? rawCreated.size : '',
          warehouse_distribution: [],
          stock_quantity: 0,
        };
        handleAddItem(searchRes);
      }
    } catch (err) {
      showToast(parseError(err).message, 'error');
    }
  };

  const stats = useMemo(() => {
    const totalItems = items.length;
    const changedItems = items.filter(i => i.quantity !== i.system_quantity).length;
    const totalDiff = items.reduce((sum, i) => sum + (i.quantity - i.system_quantity), 0);
    return { totalItems, changedItems, totalDiff };
  }, [items]);

  return (
    <div className="flex h-full flex-col bg-gray-50 dark:bg-slate-950">
      <MicroHeader
        title="الجرد السريع"
        icon={Zap}
        actions={
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => void navigate('/inventory?tab=audit')}
              leftIcon={<ArrowRight size={14} />}
            >
              رجوع للمخزون
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setShowAddProduct(true);
              }}
              className="border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-800/50 dark:bg-emerald-950/40 dark:text-emerald-300"
              leftIcon={<Plus size={14} />}
            >
              منتج جديد
            </Button>
            <Button
              variant="success"
              size="sm"
              onClick={handleSubmit}
              isLoading={isQuickAdjusting}
              disabled={items.length === 0 || !selectedWarehouseId || stats.changedItems === 0}
              leftIcon={
                isQuickAdjusting ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <CheckCircle2 size={14} />
                )
              }
            >
              تطبيق التسوية ({stats.changedItems})
            </Button>
          </div>
        }
      />

      <div className="custom-scrollbar flex-1 overflow-y-auto p-4 pb-16">
        <div className="mx-auto max-w-[1600px] space-y-4">
          {/* Stats Row */}
          <div className="grid grid-cols-3 gap-3">
            <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-[var(--app-surface)] p-3 shadow-sm dark:border-slate-800">
              <div className="shrink-0 rounded-lg bg-blue-50 p-2 dark:bg-blue-900/30">
                <Zap size={16} className="text-blue-600 dark:text-blue-400" />
              </div>
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase text-gray-500 dark:text-slate-500">
                  أصناف مضافة
                </p>
                <p className="mt-0.5 text-xl font-black leading-none text-gray-900 dark:text-white">
                  {stats.totalItems}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-[var(--app-surface)] p-3 shadow-sm dark:border-slate-800">
              <div className="shrink-0 rounded-lg bg-amber-50 p-2 dark:bg-amber-900/30">
                <AlertTriangle size={16} className="text-amber-600 dark:text-amber-400" />
              </div>
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase text-gray-500 dark:text-slate-500">
                  أصناف متغيرة
                </p>
                <p className="mt-0.5 text-xl font-black leading-none text-amber-600 dark:text-amber-400">
                  {stats.changedItems}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-[var(--app-surface)] p-3 shadow-sm dark:border-slate-800">
              <div className="shrink-0 rounded-lg bg-emerald-50 p-2 dark:bg-emerald-900/30">
                <CheckCircle2 size={16} className="text-emerald-600 dark:text-emerald-400" />
              </div>
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase text-gray-500 dark:text-slate-500">
                  صافي الفرق
                </p>
                <p
                  className={`mt-0.5 text-xl font-black leading-none ${stats.totalDiff > 0 ? 'text-emerald-600' : stats.totalDiff < 0 ? 'text-rose-600' : 'text-gray-900 dark:text-white'}`}
                >
                  {stats.totalDiff > 0 ? `+${stats.totalDiff}` : stats.totalDiff}
                </p>
              </div>
            </div>
          </div>

          {/* Search Panel */}
          <AuditSearchPanel
            warehouses={warehouses || []}
            isLoadingWarehouses={isWarehousesLoading}
            selectedWarehouseId={selectedWarehouseId}
            onWarehouseChange={handleWarehouseChangeRequest}
            filter={filter}
            onFilterChange={setFilter}
            dropdownOpen={dropdownOpen}
            onDropdownOpenChange={setDropdownOpen}
            onScannerOpen={() => {
              setIsScannerOpen(true);
            }}
            onOpenAddProduct={() => {
              setShowAddProduct(true);
            }}
            searchResults={searchResults as unknown as SearchResultProduct[] | undefined}
            isLoadingSearch={isLoadingSearch}
            existingProductIds={existingProductIds}
            onAddItem={handleAddItem}
          />

          {/* Items Table */}
          <QuickAuditItemsTable
            items={items}
            onUpdateQuantity={handleUpdateQuantity}
            onRemoveItem={handleRemoveItem}
          />
        </div>
      </div>

      {isScannerOpen && (
        <ScannerOverlay
          onScan={handleScan}
          onClose={() => {
            setIsScannerOpen(false);
          }}
        />
      )}

      {showAddProduct && (
        <AddProductModal
          isOpen={showAddProduct}
          onClose={() => {
            setShowAddProduct(false);
          }}
          onSubmit={handleCreateNewProduct}
          isSubmitting={isSavingProduct}
          initialData={newProductInitialData}
        />
      )}

      <ConfirmModal
        isOpen={pendingWarehouseChange !== null}
        title="تغيير المستودع؟"
        message={`يوجد ${items.length} صنف في القائمة الحالية. تغيير المستودع سيمسح القائمة الحالية لتجنب خلط الأرصدة. هل تريد المتابعة؟`}
        confirmLabel="نعم، غيّر المستودع"
        cancelLabel="تراجع"
        variant="warning"
        onClose={() => {
          setPendingWarehouseChange(null);
        }}
        onConfirm={() => {
          if (pendingWarehouseChange !== null) {
            setSelectedWarehouseId(pendingWarehouseChange);
            setItems([]);
          }
          setPendingWarehouseChange(null);
        }}
      />
    </div>
  );
};

export default QuickAuditPage;
