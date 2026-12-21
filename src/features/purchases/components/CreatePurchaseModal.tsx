import React, { Suspense, lazy, useState, useCallback, useEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useReactToPrint } from 'react-to-print';
import { AlertTriangle, Edit, Eye, FilePlus2, Loader2, Printer } from 'lucide-react';
import { purchasesService } from '../service';
import { useAuthStore } from '../../auth/store';
import { useBranchFilter } from '../../branches/hooks/useBranchFilter';
import { formatCurrency } from '@/core/utils';
import { distributePurchaseInvoiceDiscount, usePurchaseStore } from '../store';
import { useDiscountStore } from '../../settings/taxDiscountStore';
import { useCreatePurchase, usePurchaseDetails } from '../hooks';
import { useCompany } from '../../settings/hooks';
import { useSettingsStore } from '../../settings/settingsStore';
import { useFeedbackStore } from '../../feedback/store';
import { usePaymentAccounts } from '../../accounting/hooks/index';
import { useWarehouses } from '../../inventory/hooks/useWarehouses';
import InvoiceHeader from '../../sales/components/create/InvoiceHeader';
import InvoiceActions from '../../sales/components/create/InvoiceActions';
import { InvoiceNavigatorBar } from '../../sales/components/create/InvoiceNavigatorBar';
import { useInvoiceNavigation } from '../../sales/hooks/useInvoiceNavigation';
const EditInvoiceModal = lazy(() => import('../../sales/components/edit/EditInvoiceModal'));
import PurchaseMeta from './create/PurchaseMeta';
import InteractivePurchaseTable from './create/InteractivePurchaseTable';
import { getDefaultExchangeOperator } from '../../../core/utils/currencyUtils';
import DraftStatusBanner from '../../../ui/common/DraftStatusBanner';
import { InvoiceConfirmationModal } from '../../../ui/common/InvoiceConfirmationModal';
import {
  filterValidPurchaseItems,
  hasText,
  validatePurchase,
} from './create/purchaseValidation';
import { PurchaseTotalsSection } from './create/PurchaseTotalsSection';
import PurchaseInvoicePrintTemplate, {
  type PurchasePrintInvoice,
} from './PurchaseInvoicePrintTemplate';

interface Props {
  onSuccess: () => void;
}

const CreatePurchaseModal: React.FC<Props> = ({ onSuccess }) => {
  const { data: company } = useCompany();
  const {
    items,
    supplier,
    totals,
    resetCart,
    initializeItems,
    invoiceNumber,
    issueDate,
    invoiceType,
    cashboxId,
    paidAmount,
    invoiceDiscount,
    showDiscount,
    warehouseId,
    notes,
    currency,
    exchangeRate,
    setMetadata,
  } = usePurchaseStore();
  const { discountEnabled } = useDiscountStore();
  const { mutate: createPurchase, isPending } = useCreatePurchase();
  const { invoice: invoiceSettings } = useSettingsStore();
  const { showToast } = useFeedbackStore();
  const purchaseIdempotencyKeyRef = useRef<string>(`pur_${Date.now()}_${crypto.randomUUID()}`);
  const { data: rawCashAccounts } = usePaymentAccounts();
  const { data: rawWarehouses } = useWarehouses();
  const { user } = useAuthStore();
  const { branchId: activeBranchId } = useBranchFilter();
  const companyId = user?.company_id ?? '';
  const typedWarehouses = (rawWarehouses ?? []) as Array<{ id: string; branch_id?: string | null }>;
  const matchedWh = typedWarehouses.find(w => w.id === warehouseId);
  const selectedWarehouseBranchId: string | null = matchedWh?.branch_id ?? activeBranchId ?? null;
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [editingPreviousId, setEditingPreviousId] = useState<string | null>(null);
  const navigation = useInvoiceNavigation('purchase');
  const viewingInvoiceId = navigation.currentViewingInvoice?.id ?? null;
  const { data: viewingPurchaseDetails, isLoading: viewingLoading } =
    usePurchaseDetails(viewingInvoiceId);

  // اكتشاف تكرار فاتورة المشتريات (نفس رقم الفاتورة أو نفس المورد والتاريخ والإجمالي)
  const trimmedInvNum = invoiceNumber.trim();
  const { data: duplicateInvoiceMatch } = useQuery({
    queryKey: [
      'purchase_duplicate_check',
      companyId,
      selectedWarehouseBranchId ?? '',
      supplier?.id ?? '',
      trimmedInvNum,
      issueDate,
      Math.round((totals.grandTotal || 0) * 100),
    ],
    queryFn: async () => {
      if (!companyId) return null;
      return await purchasesService.findDuplicatePurchaseInvoice(companyId, {
        invoiceNumber: trimmedInvNum,
        supplierId: supplier?.id ?? null,
        issueDate,
        grandTotal: totals.grandTotal,
        branchId: selectedWarehouseBranchId,
      });
    },
    enabled: Boolean(companyId) && !viewingInvoiceId && (trimmedInvNum.length > 0 || (Boolean(supplier?.id) && totals.grandTotal > 0)),
    staleTime: 15_000,
  });

  const printRef = useRef<HTMLDivElement>(null);
  const previousPrintRef = useRef<HTMLDivElement>(null);
  const handlePrint = useReactToPrint({
    contentRef: viewingInvoiceId ? previousPrintRef : printRef,
    documentTitle: viewingInvoiceId
      ? `فاتورة_مشتريات_${navigation.currentViewingInvoice?.invoice_number ?? ''}`
      : 'مسودة_فاتورة_مشتريات',
  });

  useEffect(() => {
    initializeItems(6);
    // العملة الأساسية للمشتريات هي الريال السعودي (SAR) دائماً عند الفتح
    setMetadata('currency', 'SAR');
    setMetadata('exchangeRate', 1);
    setMetadata('invoiceType', invoiceSettings.default_invoice_type);
  }, [initializeItems, invoiceSettings.default_invoice_type, setMetadata]);

  useEffect((): (() => void) => {
    const handleBeforeUnload = (event: BeforeUnloadEvent): void => {
      const hasWork = items.some(item => item.productId !== '' && item.quantity > 0);
      if (hasWork) {
        event.preventDefault();
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return (): void => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [items]);

  const handleSave = useCallback((): void => {
    const validItems = filterValidPurchaseItems(items);
    const availableWarehouseIds = (rawWarehouses ?? []).map(w => w.id);
    const validationError = validatePurchase({
      supplier,
      issueDate,
      warehouseId,
      availableWarehouseIds,
      invoiceType,
      cashboxId,
      validItems,
    });
    if (validationError !== null) {
      showToast(
        validationError,
        invoiceType === 'cash' && !hasText(cashboxId) ? 'warning' : 'error'
      );
      return;
    }
    if (supplier === null) return;

    if (invoiceType === 'credit' && (paidAmount || 0) > totals.grandTotal) {
      showToast('مبلغ الدفعة المسددة لا يمكن أن يتجاوز إجمالي الفاتورة', 'error');
      return;
    }

    if (invoiceType === 'credit' && (paidAmount || 0) > 0 && !hasText(cashboxId)) {
      showToast('يرجى اختيار الصندوق / البنك لسداد الدفعة النقدية', 'warning');
      return;
    }

    setShowConfirmModal(true);
  }, [
    cashboxId,
    invoiceType,
    issueDate,
    items,
    paidAmount,
    rawWarehouses,
    showToast,
    supplier,
    totals.grandTotal,
    warehouseId,
  ]);

  const handleActionSave = useCallback(
    (status: 'draft' | 'posted' | string): void => {
      if (status === 'draft') {
        const validItems = filterValidPurchaseItems(items);
        if (validItems.length === 0) {
          showToast('لا توجد أصناف لحفظها كمسودة', 'warning');
          return;
        }
        showToast('تم حفظ مسودة فاتورة المشتريات محلياً بنجاح', 'success');
        return;
      }
      handleSave();
    },
    [items, showToast, handleSave]
  );

  const executeConfirm = useCallback((): void => {
    if (!supplier || isPending) return;
    const validItems = distributePurchaseInvoiceDiscount(
      filterValidPurchaseItems(items),
      invoiceDiscount,
      discountEnabled && showDiscount
    );
    const primaryWh =
      (rawWarehouses ?? []).find(w => w.is_primary) ?? (rawWarehouses ?? [])[0];
    const effectiveWarehouseId =
      hasText(warehouseId) && (rawWarehouses ?? []).some(w => w.id === warehouseId)
        ? warehouseId
        : (primaryWh?.id ?? warehouseId);

    createPurchase(
      {
        supplierId: supplier.id,
        invoiceNumber: hasText(invoiceNumber) ? invoiceNumber : '',
        issueDate,
        items: validItems.map(item => ({
          productId: item.productId,
          name: item.name,
          sku: item.sku,
          partNumber: item.partNumber,
          brand: item.brand,
          quantity: item.quantity,
          costPrice: item.costPrice,
          discount: item.effectiveDiscount,
          warehouseId: effectiveWarehouseId,
          total: Math.max(0, item.quantity * item.costPrice - item.effectiveDiscount),
        })),
        status: 'posted',
        notes: hasText(notes.trim()) ? notes.trim() : undefined,
        paymentMethod: invoiceType,
        cashAccountId: cashboxId,
        currency,
        exchangeRate: currency === 'SAR' ? 1 : exchangeRate,
        paidAmount: invoiceType === 'credit' ? paidAmount || 0 : 0,
        idempotencyKey: purchaseIdempotencyKeyRef.current,
      },
      {
        onSuccess: () => {
          purchaseIdempotencyKeyRef.current = `pur_${Date.now()}_${crypto.randomUUID()}`;
          setShowConfirmModal(false);
          resetCart();
          onSuccess();
        },
      }
    );
  }, [
    cashboxId,
    createPurchase,
    currency,
    discountEnabled,
    exchangeRate,
    invoiceDiscount,
    invoiceNumber,
    invoiceType,
    isPending,
    issueDate,
    items,
    notes,
    onSuccess,
    paidAmount,
    rawWarehouses,
    resetCart,
    showDiscount,
    supplier,
    warehouseId,
  ]);

  const enteredItemsCount = items.filter(item => item.productId !== '').length;

  const selectedCashbox = (
    rawCashAccounts as Array<{ id: string; name_ar: string }> | undefined
  )?.find(acc => acc.id === cashboxId);
  const selectedWarehouse = (
    rawWarehouses as Array<{ id: string; name_ar: string }> | undefined
  )?.find(w => w.id === warehouseId);

  const distributedItems = distributePurchaseInvoiceDiscount(
    filterValidPurchaseItems(items),
    invoiceDiscount,
    discountEnabled && showDiscount
  );

  const confirmationItems = distributedItems.map(item => ({
    name: item.name,
    sku: item.sku,
    partNumber: item.partNumber,
    brand: item.brand,
    quantity: item.quantity,
    price: item.costPrice,
    discount: item.effectiveDiscount,
    total: Math.max(0, item.quantity * item.costPrice - item.effectiveDiscount),
  }));

  const draftPrintInvoice: PurchasePrintInvoice = {
    invoice_number: hasText(invoiceNumber) ? invoiceNumber : 'مسودة',
    issue_date: issueDate,
    due_date: null,
    type: 'purchase',
    party: supplier ? { name: supplier.name, phone: null, address: null } : null,
    invoice_items: distributedItems.map((item, idx) => ({
      id: item.productId || String(idx + 1),
      description: item.name,
      quantity: item.quantity,
      unit_price: item.costPrice,
      total: Math.max(0, item.quantity * item.costPrice - item.effectiveDiscount),
      product: {
        name_ar: item.name,
        sku: item.sku || null,
        part_number: item.partNumber || null,
        brand: item.brand || null,
      },
    })),
    subtotal: totals.subTotal,
    subtotal_document_amount: totals.subTotal,
    discount_amount: totals.totalDiscount,
    paid_amount: invoiceType === 'credit' ? paidAmount || 0 : totals.grandTotal,
    currency_code: currency || 'SAR',
    payment_method: invoiceType,
    total_amount: totals.grandTotal,
    total_document_amount: totals.grandTotal,
    notes: hasText(notes.trim()) ? notes.trim() : null,
  };

  return (
    <div className="animate-in fade-in mx-auto max-w-none space-y-1 px-1 pb-28 pt-0 duration-500 sm:space-y-1.5 sm:px-1.5 sm:pb-28 sm:pt-0">
      {navigation.currentViewingInvoice ? (
        <div className="space-y-3 rounded-2xl border-2 border-amber-300/80 bg-[var(--app-surface)] p-3 shadow-xl dark:border-amber-700/60 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--app-border)] pb-3">
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
                <Eye size={16} />
              </span>
              <div>
                <h3 className="text-sm font-black text-[var(--app-text)]">
                  معاينة فاتورة مشتريات #{navigation.currentViewingInvoice.invoice_number}
                </h3>
                <p className="text-xs font-semibold text-[var(--app-text-secondary)]">
                  المورد: {navigation.currentViewingInvoice.party_name ?? 'مورد عام'} • التاريخ:{' '}
                  {navigation.currentViewingInvoice.issue_date}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setEditingPreviousId(navigation.currentViewingInvoice?.id ?? null)}
                className="flex items-center gap-1.5 rounded-xl bg-amber-600 px-3 py-1.5 text-xs font-black text-white shadow-sm transition-all hover:bg-amber-700 active:scale-95"
              >
                <Edit size={14} />
                <span>تعديل الفاتورة</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  handlePrint();
                }}
                className="flex items-center gap-1.5 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-1.5 text-xs font-bold text-[var(--app-text)] transition-colors hover:bg-[var(--app-surface-hover)]"
              >
                <Printer size={14} className="text-indigo-600 dark:text-indigo-400" />
                <span>طباعة</span>
              </button>
              <button
                type="button"
                onClick={navigation.exitViewingMode}
                className="flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-800 transition-colors hover:bg-emerald-100 dark:bg-emerald-950/50 dark:text-emerald-300"
              >
                <FilePlus2 size={14} />
                <span>فاتورة جديدة</span>
              </button>
            </div>
          </div>

          {viewingLoading ? (
            <div className="flex h-64 items-center justify-center gap-2 text-xs font-bold text-[var(--app-text-secondary)]">
              <Loader2 size={20} className="animate-spin text-blue-600" />
              <span>جاري تحميل تفاصيل فاتورة المشتريات...</span>
            </div>
          ) : viewingPurchaseDetails ? (
            <div className="custom-scrollbar flex justify-center overflow-auto rounded-xl border border-slate-200 bg-slate-100 p-3 dark:border-slate-800 dark:bg-slate-900">
              <div
                ref={previousPrintRef}
                className="w-full max-w-3xl rounded-sm border border-slate-300 bg-white p-2 text-black shadow-lg"
              >
                <PurchaseInvoicePrintTemplate
                  invoice={viewingPurchaseDetails as unknown as PurchasePrintInvoice}
                />
              </div>
            </div>
          ) : null}
        </div>
      ) : (
        <>
          <DraftStatusBanner
            itemCount={enteredItemsCount}
            onClearDraft={resetCart}
            entityName={supplier?.name}
          />
          {duplicateInvoiceMatch && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-rose-400 bg-rose-50 px-3 py-2 text-xs font-extrabold text-rose-900 shadow-sm dark:border-rose-700 dark:bg-rose-950/50 dark:text-rose-200">
              <div className="flex items-center gap-2">
                <AlertTriangle size={16} className="shrink-0 animate-pulse text-rose-600 dark:text-rose-400" />
                <span>
                  {duplicateInvoiceMatch.reason === 'number'
                    ? `تحذير تكرار رقم الفاتورة: توجد فاتورة مشتريات مسجلة مسبقاً بنفس الرقم (#${duplicateInvoiceMatch.invoice.invoice_number}) بتاريخ ${duplicateInvoiceMatch.invoice.issue_date} للمورد (${duplicateInvoiceMatch.invoice.party?.name ?? 'مورد عام'})`
                    : `تحذير فاتورة مكررة محتملة: توجد فاتورة مشتريات مسجلة اليوم لنفس المورد (${duplicateInvoiceMatch.invoice.party?.name ?? supplier?.name ?? ''}) بنفس الإجمالي (${formatCurrency(Number(duplicateInvoiceMatch.invoice.total_document_amount || duplicateInvoiceMatch.invoice.total_amount || 0), duplicateInvoiceMatch.invoice.currency_code || currency)}) برقم #${duplicateInvoiceMatch.invoice.invoice_number}`}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  void navigation.jumpToInvoiceNumber(
                    duplicateInvoiceMatch.invoice.invoice_number ?? ''
                  );
                }}
                className="flex shrink-0 items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1 text-xs font-black text-white shadow-xs transition-all hover:bg-rose-700 active:scale-95"
              >
                <Eye size={13} />
                <span>معاينة الفاتورة المسجلة</span>
              </button>
            </div>
          )}
          <div
            className={`flex flex-col rounded-2xl border-2 shadow-xl transition-all duration-300 ${
              invoiceType === 'credit'
                ? 'border-rose-500 bg-rose-50/35 ring-2 ring-rose-500/30 dark:border-rose-500 dark:bg-rose-950/20 dark:ring-rose-500/35'
                : 'border-slate-200 bg-[var(--app-surface)] dark:border-slate-800'
            }`}
          >
            {invoiceType === 'credit' && (
              <div className="flex items-center justify-between gap-2 rounded-t-xl border-b border-rose-300 bg-gradient-to-l from-rose-600 via-red-600 to-rose-700 px-3 py-1.5 text-xs font-extrabold text-white shadow-sm">
                <div className="flex items-center gap-2">
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-white/20 text-white">
                    <AlertTriangle size={13} className="animate-pulse" />
                  </span>
                  <span>
                    وضع الشراء الآجل (Credit) مفعّل — العملة:{' '}
                    {currency === 'SAR' ? 'ريال سعودي (SAR)' : currency} — سيتم قيد المبلغ على حساب المورد
                  </span>
                </div>
                <span className="hidden rounded-full bg-white px-2.5 py-0.5 text-[11px] font-black text-rose-700 sm:inline-block">
                  فاتورة آجلة
                </span>
              </div>
            )}
            {company && (
              <div className="hidden md:block">
                <InvoiceHeader
                  company={company}
                  documentTypeTitle="فاتورة توريد مشتريات"
                  isCredit={invoiceType === 'credit'}
                />
              </div>
            )}
            <PurchaseMeta />
            <InteractivePurchaseTable />
            <PurchaseTotalsSection
              totals={totals}
              invoiceType={invoiceType}
              paidAmount={paidAmount}
              invoiceDiscount={invoiceDiscount}
              currency={currency}
              exchangeRate={exchangeRate}
              notes={notes}
              onNotesChange={val => {
                setMetadata('notes', val);
              }}
              onPaidAmountChange={val => {
                setMetadata('paidAmount', val);
              }}
              onInvoiceDiscountChange={val => {
                setMetadata('invoiceDiscount', val);
              }}
              onSwitchToYER={() => {
                setMetadata('currency', 'YER');
              }}
            />
          </div>

          <div className="flex justify-end print:hidden">
            <InvoiceActions
              onSave={handleActionSave}
              onPrint={() => {
                handlePrint();
              }}
              isSaving={isPending}
            />
          </div>
        </>
      )}

      {/* Isolated official A4 purchase print template for react-to-print */}
      <div style={{ display: 'none' }} aria-hidden="true">
        <div ref={printRef}>
          <PurchaseInvoicePrintTemplate invoice={draftPrintInvoice} />
        </div>
      </div>

      {/* شريط الميزان الثابت أسفل فاتورة المشتريات مع جميع الأزرار والأيقونات */}
      <InvoiceNavigatorBar
        mode="purchase"
        navigation={navigation}
        defaultNextNumber={hasText(invoiceNumber) ? invoiceNumber : undefined}
        onNewInvoiceClick={navigation.exitViewingMode}
        onSave={handleActionSave}
        onPrint={() => {
          handlePrint();
        }}
        isSaving={isPending}
        totalAmount={totals.grandTotal}
        currencyCode={currency}
        canEditPrevious={Boolean(navigation.currentViewingInvoice)}
        onEditPrevious={() => {
          if (navigation.currentViewingInvoice) {
            setEditingPreviousId(navigation.currentViewingInvoice.id);
          }
        }}
      />

      {editingPreviousId && (
        <Suspense fallback={null}>
          <EditInvoiceModal
            invoiceId={editingPreviousId}
            mode="purchase"
            isOpen={true}
            onClose={() => setEditingPreviousId(null)}
            onSuccess={() => {
              setEditingPreviousId(null);
            }}
          />
        </Suspense>
      )}

      {/* Interactive Invoice Confirmation Modal */}
      <InvoiceConfirmationModal
        isOpen={showConfirmModal}
        onClose={() => {
          setShowConfirmModal(false);
        }}
        onConfirm={executeConfirm}
        isSubmitting={isPending}
        mode="purchase"
        invoiceNumber={invoiceNumber || undefined}
        partyName={supplier?.name || 'مورد غير محدد'}
        invoiceType={invoiceType}
        currency={currency}
        exchangeRate={currency === 'SAR' ? 1 : exchangeRate}
        exchangeOperator={getDefaultExchangeOperator(currency)}
        cashboxName={selectedCashbox?.name_ar}
        warehouseName={selectedWarehouse?.name_ar}
        items={confirmationItems}
        subtotal={totals.subTotal}
        discount={totals.totalDiscount}
        total={totals.grandTotal}
        paidAmount={invoiceType === 'credit' ? paidAmount : undefined}
        notes={notes}
      />
    </div>
  );
};

export default CreatePurchaseModal;
