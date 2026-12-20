import React, { useCallback, useRef, useState } from 'react';
import { Calendar, FileText, Maximize2, Minimize2, Tag, DollarSign, ChevronDown, ChevronUp } from 'lucide-react';
import type { BondFormData, BondType } from '../types';
import { useBondForm, type BondPrefill } from '../hooks/useBondForm';
import type { BondPostSaveMeta } from '../utils/bondPostSaveWhatsApp';
import { openWhatsAppDraftWindow } from '../../../core/utils/shareUtils';

import Modal from '../../../ui/base/Modal';
import { BondModalFooter } from './BondModalFooter';
import { CalculatorInput } from '../../../ui/common/CalculatorInput';
import Input from '../../../ui/base/Input';
import { cn, formatLocalDate } from '../../../core/utils';
import PartyInvoicesList from './PartyInvoicesList';
import { BondAmountSection } from './BondAmountSection';
import { BondPartySection, AccountSelector } from './BondPartySection';
import { BondJournalPreview } from './BondJournalPreview';
import { BondSummary } from './BondSummary';

interface CreateBondModalProps {
  isOpen: boolean;
  onClose: () => void;
  type: BondType;
  onSubmit: (data: BondFormData) => void;
  /** Optional handler invoked when the user clicks «حفظ وإرسال واتساب». */
  onSubmitAndWhatsApp?:
    | ((data: BondFormData, meta: BondPostSaveMeta, preOpenedWindow: Window | null) => void)
    | undefined;
  isSubmitting: boolean;
  defaultAccountId?: string | null;
  /** تعبئة مسبقة (منظومة الديون): طرف/مبلغ/عملة/فاتورة — كائن ثابت الهوية. */
  prefill?: BondPrefill | null;
}

/* eslint-disable max-lines-per-function, complexity -- modal composition hub: binds useBondForm state to four presentational sections (per-section JSX lives in dedicated components); the remaining complexity is prop passthrough + conditional sections, not branching logic. */
const CreateBondModal: React.FC<CreateBondModalProps> = ({
  isOpen,
  onClose,
  type,
  onSubmit,
  onSubmitAndWhatsApp,
  isSubmitting,
  defaultAccountId,
  prefill,
}) => {
  const [isFullscreen, setIsFullscreen] = useState(true);
  const [showCommission, setShowCommission] = useState(false);
  const [showMobileInsights, setShowMobileInsights] = useState(false);
  const pendingWhatsAppRef = useRef<{ meta: BondPostSaveMeta; popup: Window | null } | null>(null);

  const handleFormSubmit = useCallback(
    (data: BondFormData) => {
      const pending = pendingWhatsAppRef.current;
      pendingWhatsAppRef.current = null;
      if (pending && onSubmitAndWhatsApp) {
        onSubmitAndWhatsApp(data, pending.meta, pending.popup);
        return;
      }
      if (pending?.popup && !pending.popup.closed) {
        pending.popup.close();
      }
      onSubmit(data);
    },
    [onSubmit, onSubmitAndWhatsApp]
  );

  const bond = useBondForm(isOpen, type, defaultAccountId, handleFormSubmit, prefill);
  const {
    register,
    handleSubmit,
    watch,
    setValue,
    currencies,
    parties,
    partyQuery,
    setPartyQuery,
    showPartyDropdown,
    setShowPartyDropdown,
    selectedCurrency,
    settlementCurrency,
    isCrossCurrency,
    settlementRate,
    setSettlementRate,
    crossCurrencyCalc,
    handleSettlementCurrencyChange,
    counterpartyType,
    counterpartyId,
    selectedInvoiceId,
    selectedInvoice,
    invoiceSettlementPreview,
    enteredAmount,
    commissionAmount,
    isDivide,
    cashAccounts,
    otherAccounts,
    handlePartySelect,
    handleInvoiceSelect,
    applyInvoicePaymentPreset,
    handleQuickAmount,
    handleClearAmount,
    onValidSubmit,
    selectedCashAccount,
    selectedCounterpartyAccount,
    selectedParty,
    partyBalanceSummary,
    selectedCommissionAccount,
    tafqeetText,
    theme,
    amountInputStr,
    setAmountInputStr,
    rateInputStr,
    setRateInputStr,
    equivalentSarInputStr,
    setEquivalentSarInputStr,
    commissionInputStr,
    setCommissionInputStr,
    setAmountNumeric,
    setRateNumeric,
    setCommissionNumeric,
    handleCalculateRateFromEquivalent,
    handleCurrencyQuickSwitch,
  } = bond;

  const canSaveAndWhatsApp = Boolean(
    onSubmitAndWhatsApp && type !== 'transfer' && counterpartyType === 'party'
  );

  const handleSaveAndWhatsApp = () => {
    if (isSubmitting) return;
    const popup = openWhatsAppDraftWindow();
    const meta: BondPostSaveMeta = {
      partyName: selectedParty?.name,
      partyPhone: selectedParty?.phone ?? undefined,
      accountName: selectedCashAccount?.name,
      counterpartyAccountName: selectedCounterpartyAccount?.name,
    };
    pendingWhatsAppRef.current = { meta, popup };
    void handleSubmit(
      validData => {
        onValidSubmit(validData);
        if (pendingWhatsAppRef.current) {
          if (pendingWhatsAppRef.current.popup && !pendingWhatsAppRef.current.popup.closed) {
            pendingWhatsAppRef.current.popup.close();
          }
          pendingWhatsAppRef.current = null;
        }
      },
      () => {
        if (popup && !popup.closed) {
          popup.close();
        }
        pendingWhatsAppRef.current = null;
      }
    )();
  };

  const footer = (
    <BondModalFooter
      type={type}
      loading={isSubmitting}
      onCancel={onClose}
      onSave={() => {
        pendingWhatsAppRef.current = null;
        void handleSubmit(onValidSubmit)();
      }}
      showWhatsAppSave={canSaveAndWhatsApp}
      onSaveAndWhatsApp={handleSaveAndWhatsApp}
    />
  );

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      icon={theme.icon}
      title={theme.title}
      description={theme.description}
      footer={footer}
      size={isFullscreen ? 'full' : '5xl'}
    >
      <div className="font-cairo w-full space-y-4">
        {/* Fullscreen desktop switch banner */}
        <div className="hidden items-center justify-between rounded-xl border border-slate-200/60 bg-slate-50 px-4 py-2 text-xs dark:border-slate-800 dark:bg-slate-800/40 sm:flex">
          <div className="flex items-center gap-2 font-bold text-slate-600 dark:text-slate-300">
            <span
              className={cn(
                'h-2 w-2 rounded-full',
                type === 'receipt'
                  ? 'bg-emerald-500'
                  : type === 'payment'
                    ? 'bg-rose-500'
                    : 'bg-blue-500'
              )}
            ></span>
            <span>وضع سطح المكتب عالي الكثافة (Desktop Ergonomic Workspace)</span>
          </div>
          <button
            type="button"
            onClick={() => {
              setIsFullscreen(!isFullscreen);
            }}
            className="flex items-center gap-1 text-[11px] font-bold text-blue-600 hover:text-blue-700 dark:text-blue-400"
          >
            {isFullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
            <span>{isFullscreen ? 'استعادة الحجم المخصص' : 'توسيع إلى ملء الشاشة'}</span>
          </button>
        </div>

        <form
          onSubmit={e => {
            void handleSubmit(onValidSubmit)(e);
          }}
          className="w-full"
        >
          {/* Main Desktop 2-Column Split Workspace */}
          <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12 lg:gap-6">
            {/* Right Column: Primary Bond Entry Inputs (7 columns on desktop) */}
            <div className="space-y-5 lg:col-span-7">
              {/* Step 1: Head - Amount & Currency & Quick Presets */}
              <BondAmountSection
                type={type}
                register={register}
                watch={watch}
                currencies={currencies}
                selectedCurrency={selectedCurrency}
                amountInputStr={amountInputStr}
                setAmountInputStr={setAmountInputStr}
                setAmountNumeric={setAmountNumeric}
                rateInputStr={rateInputStr}
                setRateInputStr={setRateInputStr}
                setRateNumeric={setRateNumeric}
                equivalentSarInputStr={equivalentSarInputStr}
                setEquivalentSarInputStr={setEquivalentSarInputStr}
                isDivide={isDivide}
                enteredAmount={enteredAmount}
                tafqeetText={tafqeetText}
                handleCalculateRateFromEquivalent={handleCalculateRateFromEquivalent}
                handleCurrencyQuickSwitch={handleCurrencyQuickSwitch}
                handleQuickAmount={handleQuickAmount}
                handleClearAmount={handleClearAmount}
                showSettlementCurrency={type !== 'transfer' && counterpartyType === 'party'}
                settlementCurrency={settlementCurrency}
                isCrossCurrency={isCrossCurrency}
                settlementAmount={crossCurrencyCalc.settlementAmount}
                settlementRate={settlementRate}
                setSettlementRate={setSettlementRate}
                settlementDisplayRateText={crossCurrencyCalc.displayRateText}
                onSettlementCurrencyChange={handleSettlementCurrencyChange}
              />

              {/* Accounts & Parties Selection Section */}
              <BondPartySection
                type={type}
                register={register}
                setValue={setValue}
                counterpartyType={counterpartyType}
                partyQuery={partyQuery}
                setPartyQuery={setPartyQuery}
                showPartyDropdown={showPartyDropdown}
                setShowPartyDropdown={setShowPartyDropdown}
                parties={parties}
                cashAccounts={cashAccounts}
                otherAccounts={otherAccounts}
                handlePartySelect={handlePartySelect}
                selectedParty={selectedParty}
                partyBalanceSummary={partyBalanceSummary}
                selectedCurrency={selectedCurrency}
                enteredAmount={enteredAmount}
              />

              {/* Step 2: Date, Reference & Description */}
              <div className="space-y-4 rounded-2xl border border-gray-100 bg-[var(--app-surface)] p-4 shadow-sm dark:border-slate-800 sm:rounded-3xl sm:p-6">
                <div className="flex items-center gap-2">
                  <div className="rounded-lg bg-amber-50 p-1 px-3 text-[10px] font-black uppercase tracking-tighter text-amber-600 dark:bg-amber-900/20 dark:text-amber-400">
                    بيانات السند المرجعية والشرح
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5 sm:gap-4">
                  <div>
                    <div className="mb-1 flex items-center justify-between">
                      <span className="text-[10px] font-bold uppercase text-gray-400">
                        تاريخ السند
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setValue('date', formatLocalDate());
                        }}
                        className="text-[10px] font-bold text-blue-600 hover:underline"
                      >
                        تاريخ اليوم
                      </button>
                    </div>
                    <Input
                      type="date"
                      {...register('date', { required: true })}
                      dir="ltr"
                      icon={<Calendar className="text-gray-400" />}
                    />
                  </div>
                  <div>
                    <span className="mb-1 block text-[10px] font-bold uppercase text-gray-400">
                      رقم المرجع (يدوي/إيصال)
                    </span>
                    <Input
                      placeholder="مثال: REC-9821"
                      {...register('reference_number')}
                      dir="ltr"
                      icon={<FileText className="text-gray-400" />}
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <span className="px-1 text-[10px] font-bold uppercase tracking-widest text-gray-400">
                    البيان (شرح السند المحاسبي)
                  </span>
                  <div className="group relative">
                    <textarea
                      {...register('description', { required: true })}
                      rows={2}
                      placeholder="اكتب شرحاً واضحاً للعملية المالية لتوثيقها في دفتر الأستاذ..."
                      className="w-full resize-none rounded-2xl border-2 border-transparent bg-slate-50 p-3.5 text-sm font-bold text-slate-800 outline-none transition-all placeholder:text-gray-400 focus:border-blue-500/30 dark:bg-slate-800 dark:text-slate-100"
                    ></textarea>
                    <Tag
                      className="absolute bottom-3 left-3 text-gray-400 transition-colors group-focus-within:text-blue-500"
                      size={16}
                    />
                  </div>
                </div>
              </div>

              {/* Commission / Discount (Optional — collapsible on mobile to reduce scroll clutter) */}
              {(type === 'receipt' || type === 'payment') && (
                <div className="flex flex-col gap-3 rounded-2xl border border-amber-100 bg-amber-50/30 p-3.5 shadow-sm dark:border-amber-900/30 dark:bg-amber-900/10 sm:p-4">
                  <button
                    type="button"
                    onClick={() => {
                      setShowCommission(prev => !prev);
                    }}
                    className="flex w-full items-center justify-between gap-2 text-right"
                  >
                    <div className="flex items-center gap-2">
                      <div className="rounded-lg bg-amber-100 p-1.5 text-amber-600 dark:bg-amber-900/50 dark:text-amber-400">
                        <Tag size={14} />
                      </div>
                      <div className="text-xs font-bold text-amber-900 dark:text-amber-100">
                        {type === 'receipt'
                          ? 'إضافة عمولة أو خصم مسموح به (اختياري)'
                          : 'توثيق خصم مكتسب من المورد (اختياري)'}
                      </div>
                    </div>
                    <span className="text-amber-600 dark:text-amber-400 sm:hidden">
                      {showCommission || commissionAmount > 0 ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                    </span>
                  </button>
                  <div
                    className={cn(
                      'grid grid-cols-2 gap-2.5 sm:grid sm:gap-3',
                      !(showCommission || commissionAmount > 0) && 'hidden'
                    )}
                  >
                    <div className="space-y-1">
                      <span className="px-1 text-[10px] font-bold uppercase tracking-widest text-gray-400">
                        مبلغ الخصم / العمولة
                      </span>
                      <div className="relative">
                        <CalculatorInput
                          value={commissionAmount}
                          rawValue={commissionInputStr}
                          onRawChange={setCommissionInputStr}
                          onValueChange={setCommissionNumeric}
                          showKeypadToggle={true}
                          compact={true}
                          allowNegative={false}
                          className="w-full rounded-xl border-2 border-gray-100 bg-white p-2.5 pr-9 font-mono text-xs font-bold outline-none focus:border-amber-500/50 dark:border-slate-700 dark:bg-slate-800"
                          placeholder="0.00"
                        />
                        <DollarSign
                          className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-gray-400"
                          size={14}
                        />
                      </div>
                    </div>
                    <AccountSelector
                      label="حساب توجيه الخصم"
                      icon={Tag}
                      {...register('commission_account_id')}
                    >
                      <option value="">-- اختر الحساب المحاسبي --</option>
                      {otherAccounts.map(acc => (
                        <option key={acc.id} value={acc.id}>
                          {acc.code} - {acc.name}
                        </option>
                      ))}
                    </AccountSelector>
                  </div>
                </div>
              )}
            </div>

            {/* Left Column: Unpaid Invoices, Live Journal Simulation & Summary (5 columns on desktop) */}
            <div className="space-y-5 lg:col-span-5">
              {/* Unpaid Invoices */}
              {(type === 'receipt' || type === 'payment') &&
                counterpartyType === 'party' &&
                counterpartyId !== '' && (
                  <div className="animate-in fade-in slide-in-from-top-2 duration-300">
                    <PartyInvoicesList
                      partyId={counterpartyId}
                      partyType={type === 'receipt' ? 'customer' : 'supplier'}
                      selectedInvoiceId={selectedInvoiceId}
                      selectedInvoice={selectedInvoice}
                      settlementPreview={invoiceSettlementPreview}
                      onSelectInvoice={handleInvoiceSelect}
                      onApplyPreset={applyInvoicePaymentPreset}
                    />
                  </div>
                )}

              {/* Mobile Toggle for Journal Preview & Executive Summary */}
              <button
                type="button"
                onClick={() => {
                  setShowMobileInsights(prev => !prev);
                }}
                className="flex w-full items-center justify-between rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs font-bold text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 lg:hidden"
              >
                <span>معاينة القيد المحاسبي وملخص السند</span>
                {showMobileInsights ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
              </button>

              <div className={cn('space-y-5 lg:block', !showMobileInsights && 'hidden')}>
                {/* Live Journal Simulation Card (محاكي القيد المحاسبي المباشر) */}
                <BondJournalPreview
                  type={type}
                  enteredAmount={enteredAmount}
                  commissionAmount={commissionAmount}
                  selectedCurrency={selectedCurrency}
                  settlementCurrency={settlementCurrency}
                  settlementAmount={crossCurrencyCalc.settlementAmount}
                  baseAmountSar={crossCurrencyCalc.baseAmountSar}
                  selectedCashAccount={selectedCashAccount}
                  selectedCounterpartyAccount={selectedCounterpartyAccount}
                  selectedParty={selectedParty}
                  selectedCommissionAccount={selectedCommissionAccount}
                />

                {/* Executive Summary Card */}
                <BondSummary
                  type={type}
                  themeTitle={theme.title}
                  counterpartyType={counterpartyType}
                  enteredAmount={enteredAmount}
                  selectedCurrency={selectedCurrency}
                  settlementCurrency={settlementCurrency}
                  settlementAmount={crossCurrencyCalc.settlementAmount}
                  selectedCashAccount={selectedCashAccount}
                  selectedCounterpartyAccount={selectedCounterpartyAccount}
                  selectedParty={selectedParty}
                  partyBalanceSummary={partyBalanceSummary}
                  selectedInvoiceId={selectedInvoiceId}
                  selectedInvoice={selectedInvoice}
                  invoiceSettlementPreview={invoiceSettlementPreview}
                />
              </div>
            </div>
          </div>
        </form>
      </div>
    </Modal>
  );
};

/* eslint-enable max-lines-per-function, complexity */

export default CreateBondModal;
