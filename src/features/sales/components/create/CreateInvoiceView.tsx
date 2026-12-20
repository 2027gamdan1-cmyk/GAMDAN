import React, { useState, useEffect, useRef } from 'react';
import { AlertTriangle } from 'lucide-react';
import InvoiceHeader from './InvoiceHeader';
import InvoiceMeta from './InvoiceMeta';
import InteractiveInvoiceTable from './InteractiveInvoiceTable';
import InvoiceTotals from './InvoiceTotals';
import InvoiceActions from './InvoiceActions';
import PrintableInvoice from '../PrintableInvoice';
import PageLoader from '../../../../ui/base/PageLoader';
import ErrorDisplay from '../../../../ui/base/ErrorDisplay';
import DraftStatusBanner from '../../../../ui/common/DraftStatusBanner';
import { InvoiceConfirmationModal } from '../../../../ui/common/InvoiceConfirmationModal';
import { InvoiceNavigatorBar } from './InvoiceNavigatorBar';
import { PreviousInvoiceView } from './PreviousInvoiceView';
import { OpenInvoicesTabs } from './OpenInvoicesTabs';
import { useCreateInvoiceController } from '../../hooks/useCreateInvoiceController';

interface CreateInvoiceViewProps {
  onSuccess: () => void;
}

const CreateInvoiceView: React.FC<CreateInvoiceViewProps> = ({ onSuccess }) => {
  const {
    comp,
    companyLoading,
    companyError,
    nextInvoiceNumber,
    numberLoading,
    navigation,
    printRef,
    handlePrint,
    enteredItemsCount,
    selectedCustomer,
    summary,
    resetCart,
    invoiceType,
    currency,
    exchangeRate,
    exchangeOperator,
    notes,
    paidAmount,
    setMetadata,
    handleSave,
    handleSaveAsQuotation,
    isSavingQuotation,
    executeSave,
    showConfirmModal,
    setShowConfirmModal,
    targetStatus,
    isPending,
    invoiceForPrint,
    confirmModalItems,
    cashboxName,
    warehouseName,
  } = useCreateInvoiceController(onSuccess);

  const [isEditingPrevious, setIsEditingPrevious] = useState(false);
  const editSaveTriggerRef = useRef<(() => void) | null>(null);

  const currentViewingId = navigation.currentViewingInvoice?.id ?? null;
  useEffect(() => {
    setIsEditingPrevious(false);
  }, [currentViewingId]);

  const handleExitViewing = () => {
    setIsEditingPrevious(false);
    navigation.exitViewingMode();
  };

  if (companyLoading && !comp) return <PageLoader />;
  if (companyError && !comp)
    return <ErrorDisplay error={companyError?.message || null} variant="full" />;

  return (
    <>
      <div className="animate-in fade-in mx-auto max-w-none space-y-1 px-1 pb-24 pt-0 duration-500 sm:space-y-1.5 sm:px-1.5 sm:pb-24 sm:pt-0">
        {/* شريط تبويبات الفواتير المفتوحة المتعددة بالتوازي */}
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <OpenInvoicesTabs disabled={Boolean(navigation.currentViewingInvoice)} />
        </div>

        {navigation.currentViewingInvoice ? (
          /* وضع استعراض وتعديل فاتورة سابقة بنظام الميزان */
          <PreviousInvoiceView
            invoiceId={navigation.currentViewingInvoice.id}
            onClose={handleExitViewing}
            onCopiedToNewInvoice={handleExitViewing}
            isEditing={isEditingPrevious}
            onEditingChange={setIsEditingPrevious}
            editSaveTriggerRef={editSaveTriggerRef}
            onInvoiceUpdated={info => {
              const curr = navigation.currentViewingInvoice;
              if (curr) {
                navigation.setCurrentViewingInvoice({
                  ...curr,
                  party_name: info.partyName,
                  total_amount: info.totalAmount,
                });
              }
            }}
          />
        ) : (
          /* وضع تحرير الفاتورة الجديدة المفتوحة */
          <>
            <DraftStatusBanner
              itemCount={enteredItemsCount}
              onClearDraft={resetCart}
              entityName={selectedCustomer?.name}
            />
            {/* Modern Enterprise Invoice Workspace Container */}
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
                      وضع البيع الآجل (Credit) مفعّل — العملة:{' '}
                      {currency === 'YER'
                        ? 'ريال يمني (YER)'
                        : currency === 'SAR'
                          ? 'ريال سعودي (SAR)'
                          : currency || 'SAR'}{' '}
                      — سيتم قيد المبلغ على حساب العميل
                    </span>
                  </div>
                  <span className="hidden rounded-full bg-white px-2.5 py-0.5 text-[11px] font-black text-rose-700 sm:inline-block">
                    فاتورة آجلة
                  </span>
                </div>
              )}
              {comp && (
                <div className="hidden md:block">
                  <InvoiceHeader company={comp} isCredit={invoiceType === 'credit'} />
                </div>
              )}
              <InvoiceMeta invoiceNumber={nextInvoiceNumber ?? (numberLoading ? '...' : '---')} />
              <InteractiveInvoiceTable />
              <InvoiceTotals
                notes={notes}
                onNotesChange={value => {
                  setMetadata('notes', value);
                }}
              />
            </div>

            <div className="flex justify-end">
              <InvoiceActions
                onSave={handleSave}
                onSaveAsQuotation={() => {
                  void handleSaveAsQuotation();
                }}
                isSavingQuotation={isSavingQuotation}
                onPrint={() => {
                  handlePrint();
                }}
                isSaving={isPending}
              />
            </div>
          </>
        )}

        {/* شريط الميزان الثابت للتنقل وإجراءات الفاتورة مع الأيقونات المطورة */}
        <InvoiceNavigatorBar
          navigation={navigation}
          defaultNextNumber={nextInvoiceNumber ?? undefined}
          onNewInvoiceClick={handleExitViewing}
          onSave={handleSave}
          onSaveAsQuotation={() => {
            void handleSaveAsQuotation();
          }}
          isSavingQuotation={isSavingQuotation}
          onPrint={() => {
            handlePrint();
          }}
          isSaving={isPending}
          totalAmount={summary.totalAmount}
          currencyCode={currency}
          isEditingPrevious={isEditingPrevious}
          canEditPrevious={Boolean(navigation.currentViewingInvoice)}
          onEditPrevious={() => setIsEditingPrevious(true)}
          onCancelEditPrevious={() => setIsEditingPrevious(false)}
          onSaveEditPrevious={() => editSaveTriggerRef.current?.()}
        />
      </div>

      {/* [FIX #4] PrintableInvoice مركّب خارج الشاشة (بلا display:none) لتهيئة الشعار والهيدر فوراً للطباعة */}
      <div
        className="pointer-events-none fixed -left-[10000px] top-0 w-[210mm] opacity-0"
        aria-hidden="true"
      >
        <div ref={printRef}>
          <PrintableInvoice invoice={invoiceForPrint} />
        </div>
      </div>

      {/* Interactive Confirmation Modal */}
      <InvoiceConfirmationModal
        isOpen={showConfirmModal}
        onClose={() => {
          setShowConfirmModal(false);
        }}
        onConfirm={() => {
          executeSave(targetStatus);
        }}
        onConfirmAndWhatsApp={() => {
          executeSave(targetStatus, { sendWhatsApp: true });
        }}
        isSubmitting={isPending}
        mode="sale"
        invoiceNumber={nextInvoiceNumber ?? undefined}
        partyName={selectedCustomer?.name ?? 'عميل نقدي'}
        invoiceType={invoiceType}
        currency={currency}
        exchangeRate={currency === 'SAR' ? 1 : exchangeRate || 1}
        exchangeOperator={exchangeOperator}
        cashboxName={cashboxName}
        warehouseName={warehouseName}
        items={confirmModalItems}
        subtotal={summary.subtotal}
        discount={summary.discountAmount}
        tax={0}
        total={summary.totalAmount}
        paidAmount={invoiceType === 'credit' ? paidAmount : undefined}
        notes={notes}
      />
    </>
  );
};

export default CreateInvoiceView;
