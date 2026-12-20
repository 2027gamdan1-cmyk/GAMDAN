/* eslint-disable max-lines-per-function, max-params, @typescript-eslint/explicit-function-return-type */
import React, { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { useForm } from 'react-hook-form';
import type { BondFormData, BondType } from '../types';
import { useAccounts, usePaymentAccounts } from '../../accounting/hooks/index';
import { useParties } from '../../parties/hooks';
import { useFeedbackStore } from '../../feedback/store';
import { formatLocalDate } from '../../../core/utils';
import { createIdempotencyKey } from '../../../core/utils/idempotency';
import type { InvoiceDocumentAmountsInput } from '../invoiceAllocationGuard';
import { useBondNumericInputs } from './useBondNumericInputs';
import { useBondCurrencyConversion } from './useBondCurrencyConversion';
import { resolveBondPartyBalance } from '../utils/bondPartyBalance';
import {
  computeCrossCurrencySettlement,
  formatBondTransferRoute,
} from '../utils/bondTransferRoute';
import {
  doesAccountMatchCurrency,
  resolveCashboxForCurrency,
} from '../../accounting/utils/currencyCashboxBinding';
import {
  getBondTheme,
  partitionBondAccounts,
  validateBondSubmission,
} from './bond-form/bondFormHelpers';
import { useBondInvoiceLink } from './bond-form/useBondInvoiceLink';

export interface BondPrefill {
  partyId: string;
  partyName?: string;
  amount: number;
  currencyCode?: string;
  invoiceId?: string;
  invoiceNumber?: string;
  description?: string;
}

interface PartySelectOption {
  id: string;
  name: string;
}

export interface InvoiceSelectOption extends InvoiceDocumentAmountsInput {
  id: string;
  invoice_number?: string;
  issue_date?: string;
}

export interface SelectedInvoiceSnapshot {
  id: string;
  invoiceNumber: string;
  issueDate?: string;
  currency: string;
  isForeign: boolean;
  docTotal: number;
  docPaid: number;
  docRemaining: number;
  baseTotal: number;
  basePaid: number;
  baseRemaining: number;
  displayRate: number;
}

export type InvoicePaymentPreset = 'full' | 'half' | 'quarter' | 'custom';

export function useBondForm(
  isOpen: boolean,
  type: BondType,
  defaultAccountId: string | null | undefined,
  onSubmit: (data: BondFormData) => void,
  prefill?: BondPrefill | null
) {
  const { data: allAccounts } = useAccounts();
  const { data: paymentAccounts } = usePaymentAccounts();
  const { showToast } = useFeedbackStore();
  const [partyQuery, setPartyQuery] = useState('');
  const [showPartyDropdown, setShowPartyDropdown] = useState(false);

  const { data: allParties } = useParties('all', partyQuery);
  const parties = useMemo(() => allParties || [], [allParties]);

  const idempotencyKeyRef = React.useRef(createIdempotencyKey('bond'));
  const preserveNextRateRef = React.useRef<boolean>(false);

  const { register, handleSubmit, reset, watch, setValue } = useForm<BondFormData>({
    defaultValues: {
      type,
      date: formatLocalDate(),
      currency_code: 'SAR',
      exchange_rate: 1,
      counterparty_type: type === 'transfer' ? 'account' : 'party',
      payment_method: 'cash',
      cash_account_id: defaultAccountId || '',
    },
  });

  const selectedCurrency = watch('currency_code');
  const settlementCurrencyWatch = watch('settlement_currency_code');
  const counterpartyType = watch('counterparty_type');
  const counterpartyId = watch('counterparty_id');
  const selectedInvoiceId = watch('invoice_id');
  const cashAccountId = watch('cash_account_id');
  const commissionAmount = watch('commission_amount') || 0;
  const commissionAccountId = watch('commission_account_id');
  const [settlementRate, setSettlementRate] = useState<number>(430);
  const autoRouteDescRef = useRef<string>('');
  const manualSettlementChosenRef = useRef<boolean>(false);

  const numericInputs = useBondNumericInputs({ selectedCurrency, setValue, watch });
  const currencyConversion = useBondCurrencyConversion({
    selectedCurrency,
    setValue,
    watch,
    amountInputStr: numericInputs.amountInputStr,
    equivalentSarInputStr: numericInputs.equivalentSarInputStr,
    setRateInputStr: numericInputs.setRateInputStr,
    setEquivalentSarInputStr: numericInputs.setEquivalentSarInputStr,
    preserveNextRateRef,
  });

  const selectedParty = useMemo(
    () => (counterpartyType === 'party' ? parties.find(p => p.id === counterpartyId) : null),
    [counterpartyType, counterpartyId, parties]
  );

  // Determine effective settlement currency for party bonds
  const normalizedSelectedCur = (selectedCurrency || 'SAR').toUpperCase().trim();
  const effectiveSettlementCurrency =
    counterpartyType === 'party' && settlementCurrencyWatch
      ? settlementCurrencyWatch.toUpperCase().trim()
      : normalizedSelectedCur;
  const isCrossCurrency =
    counterpartyType === 'party' &&
    type !== 'transfer' &&
    effectiveSettlementCurrency !== normalizedSelectedCur;

  // Lookup live rate for a foreign currency from DB exchange_rates
  const lookupLiveRate = useCallback(
    (code: string): number => {
      const target = code.toUpperCase().trim();
      if (target === 'SAR') return 1;
      const found = currencyConversion.rates.data?.find(
        (r: { currency_code: string; rate_to_base: number }) =>
          r.currency_code.toUpperCase().trim() === target
      );
      const raw = found?.rate_to_base ?? 0;
      if (target === 'YER') {
        if (raw > 0 && raw < 1) return Math.round(1 / raw);
        if (raw > 1) return raw;
        return 430;
      }
      if (raw > 0 && raw !== 1) return raw;
      if (target === 'USD') return 3.75;
      if (target === 'OMR') return 9.74;
      return 1;
    },
    [currencyConversion.rates.data]
  );

  // Keep settlementRate initialized from live DB rates when settlementCurrency is foreign
  useEffect(() => {
    if (normalizedSelectedCur === 'SAR' && effectiveSettlementCurrency !== 'SAR') {
      setSettlementRate(lookupLiveRate(effectiveSettlementCurrency));
    }
  }, [normalizedSelectedCur, effectiveSettlementCurrency, lookupLiveRate]);

  // Auto-detect party's open debt currency when user chooses a different payment currency
  useEffect(() => {
    if (!isOpen || type === 'transfer' || counterpartyType !== 'party' || !selectedParty) return;
    if (selectedInvoiceId || manualSettlementChosenRef.current) return;
    const entries = selectedParty.balances_by_currency ?? [];
    const nonZero = entries.filter(b => Math.abs(Number(b.balance) || 0) >= 0.01);
    const hasSelectedCur = nonZero.some(
      b => (b.currency || 'SAR').toUpperCase().trim() === normalizedSelectedCur
    );
    if (!hasSelectedCur && nonZero.length === 1) {
      const debtCur = (nonZero[0]?.currency || 'SAR').toUpperCase().trim();
      if (debtCur && debtCur !== normalizedSelectedCur) {
        setValue('settlement_currency_code', debtCur);
        return;
      }
    }
    if (!settlementCurrencyWatch) {
      setValue('settlement_currency_code', normalizedSelectedCur);
    }
  }, [
    isOpen,
    type,
    counterpartyType,
    selectedParty,
    selectedInvoiceId,
    normalizedSelectedCur,
    settlementCurrencyWatch,
    setValue,
  ]);

  const currentExchangeRate = Number(watch('exchange_rate')) || 1;
  const effectiveFxRateForSettlement =
    normalizedSelectedCur === 'SAR' && effectiveSettlementCurrency !== 'SAR'
      ? settlementRate > 0
        ? settlementRate
        : lookupLiveRate(effectiveSettlementCurrency)
      : currentExchangeRate;

  const crossCurrencyCalc = useMemo(() => {
    const settleCurRate =
      normalizedSelectedCur !== 'SAR' &&
      effectiveSettlementCurrency !== 'SAR' &&
      effectiveSettlementCurrency !== normalizedSelectedCur
        ? lookupLiveRate(effectiveSettlementCurrency)
        : undefined;
    return computeCrossCurrencySettlement({
      paidAmount: currencyConversion.enteredAmount,
      paidCurrency: normalizedSelectedCur,
      settlementCurrency: effectiveSettlementCurrency,
      exchangeRate: effectiveFxRateForSettlement,
      ...(settleCurRate !== undefined ? { settlementCurrencyRateToBase: settleCurRate } : {}),
    });
  }, [
    currencyConversion.enteredAmount,
    normalizedSelectedCur,
    effectiveSettlementCurrency,
    effectiveFxRateForSettlement,
    lookupLiveRate,
  ]);

  // Sync calculated settlement fields into form state
  useEffect(() => {
    if (isCrossCurrency) {
      setValue('settlement_currency_code', effectiveSettlementCurrency);
      setValue('settlement_amount', crossCurrencyCalc.settlementAmount);
      setValue('settlement_exchange_rate', crossCurrencyCalc.settlementExchangeRate);
    } else {
      setValue('settlement_amount', undefined);
      setValue('settlement_exchange_rate', undefined);
    }
  }, [
    isCrossCurrency,
    effectiveSettlementCurrency,
    crossCurrencyCalc.settlementAmount,
    crossCurrencyCalc.settlementExchangeRate,
    setValue,
  ]);

  const handleSettlementCurrencyChange = useCallback(
    (code: string) => {
      manualSettlementChosenRef.current = true;
      const clean = code.toUpperCase().trim();
      setValue('settlement_currency_code', clean);
      if (normalizedSelectedCur === 'SAR' && clean !== 'SAR') {
        setSettlementRate(lookupLiveRate(clean));
      }
    },
    [setValue, normalizedSelectedCur, lookupLiveRate]
  );

  const {
    selectedInvoice,
    invoiceRemainingRef,
    resetInvoiceLink,
    handleInvoiceSelect,
    applyInvoicePaymentPreset,
    invoiceSettlementPreview,
  } = useBondInvoiceLink({
    type,
    selectedCurrency,
    enteredAmount: currencyConversion.enteredAmount,
    settledAmountInInvoiceCurrency: isCrossCurrency ? crossCurrencyCalc.settlementAmount : undefined,
    setValue,
    watch,
    setRateInputStr: numericInputs.setRateInputStr,
    setAmountInputStr: numericInputs.setAmountInputStr,
    setEquivalentSarInputStr: numericInputs.setEquivalentSarInputStr,
    preserveNextRateRef,
  });

  const allAccountsRef = useRef(allAccounts);
  allAccountsRef.current = allAccounts;

  useEffect(() => {
    if (!isOpen) return;
    idempotencyKeyRef.current = createIdempotencyKey('bond');
    preserveNextRateRef.current = false;
    manualSettlementChosenRef.current = false;
    autoRouteDescRef.current = '';
    resetInvoiceLink();
    const targetAccount = defaultAccountId
      ? allAccountsRef.current?.find(a => a.id === defaultAccountId)
      : undefined;
    reset({
      type,
      date: formatLocalDate(),
      currency_code: targetAccount?.currency_code || 'SAR',
      exchange_rate: 1,
      counterparty_type: type === 'transfer' ? 'account' : 'party',
      payment_method: 'cash',
      cash_account_id: defaultAccountId || '',
    });
    setPartyQuery('');
    setShowPartyDropdown(false);
    numericInputs.resetNumericInputs();
  }, [isOpen, type, reset, defaultAccountId, numericInputs.resetNumericInputs, resetInvoiceLink]);

  useEffect(() => {
    if (!isOpen || !prefill) return;
    const currency = prefill.currencyCode || 'SAR';
    const partyLabel = prefill.partyName ? `: ${prefill.partyName}` : '';
    setValue('counterparty_type', 'party');
    setValue('counterparty_id', prefill.partyId);
    setValue('currency_code', currency);
    setValue('settlement_currency_code', currency);
    const invDesc = prefill.invoiceNumber
      ? `سداد فاتورة مبيعات رقم ${prefill.invoiceNumber}${partyLabel}`
      : `تحصيل دفعة من العميل${partyLabel}`;
    setValue('description', prefill.description || invDesc);
    if (prefill.invoiceId) setValue('invoice_id', prefill.invoiceId);
    resetInvoiceLink();

    numericInputs.setAmountInputStr(prefill.amount > 0 ? String(prefill.amount) : '');
    if (currency === 'SAR') {
      setValue('amount', prefill.amount);
      setValue('foreign_amount', 0);
    } else {
      setValue('foreign_amount', prefill.amount);
    }
    setPartyQuery(prefill.partyName ?? '');
    setShowPartyDropdown(false);
  }, [isOpen, prefill, setValue, numericInputs.setAmountInputStr, resetInvoiceLink]);

  const { cashAccounts, otherAccounts } = useMemo(
    () => partitionBondAccounts(allAccounts, paymentAccounts),
    [allAccounts, paymentAccounts]
  );

  useEffect(() => {
    if (cashAccounts.length === 0) return;
    const targetCurrency = (selectedCurrency || 'SAR').toUpperCase();
    const currentCashId = watch('cash_account_id');
    const selectedCash = currentCashId ? cashAccounts.find(a => a.id === currentCashId) : undefined;
    const isCashValid = Boolean(
      selectedCash && doesAccountMatchCurrency(selectedCash, targetCurrency)
    );
    if (!isCashValid) {
      const matched = resolveCashboxForCurrency(cashAccounts, targetCurrency);
      if (matched) setValue('cash_account_id', matched.id);
    }
    if (type === 'transfer') {
      const currentTargetId = watch('counterparty_id');
      if (currentTargetId) {
        const targetAcc = cashAccounts.find(a => a.id === currentTargetId);
        if (targetAcc && !doesAccountMatchCurrency(targetAcc, targetCurrency)) {
          setValue('counterparty_id', '');
        }
      }
    }
  }, [cashAccounts, selectedCurrency, setValue, watch, type]);

  const handlePartySelect = useCallback(
    (party: PartySelectOption) => {
      manualSettlementChosenRef.current = false;
      setValue('counterparty_id', party.id);
      setValue('invoice_id', undefined);
      setValue('settlement_currency_code', undefined);
      setValue('settlement_amount', undefined);
      setValue('settlement_exchange_rate', undefined);
      // Clear stale invoice description/amount carried over from a previously selected party
      const curDesc = watch('description') || '';
      if (curDesc.includes('سداد فاتورة') || curDesc.includes('دفعة جزئية من فاتورة')) {
        setValue('description', '');
      }
      resetInvoiceLink();
      setPartyQuery(party.name);
      setShowPartyDropdown(false);
    },
    [setValue, resetInvoiceLink, watch]
  );

  const onValidSubmit = useCallback(
    (data: BondFormData) => {
      const validation = validateBondSubmission({
        data,
        type,
        selectedInvoice,
        invoiceRemaining: invoiceRemainingRef.current,
      });
      if (!validation.ok) {
        showToast(validation.error, 'error');
        return;
      }
      onSubmit({ ...validation.prepared, idempotency_key: idempotencyKeyRef.current });
    },
    [type, showToast, onSubmit, selectedInvoice, invoiceRemainingRef]
  );

  const selectedCashAccount = useMemo(
    () => cashAccounts.find(a => a.id === cashAccountId),
    [cashAccounts, cashAccountId]
  );

  const selectedCounterpartyAccount = useMemo(
    () =>
      counterpartyType === 'account'
        ? (type === 'transfer' ? cashAccounts : otherAccounts).find(a => a.id === counterpartyId)
        : null,
    [counterpartyType, counterpartyId, type, cashAccounts, otherAccounts]
  );

  // Auto-fill transfer description ("تحويل من X إلى Y") when both accounts are selected
  useEffect(() => {
    if (!isOpen || type !== 'transfer') return;
    if (!selectedCashAccount?.name || !selectedCounterpartyAccount?.name) return;
    const routeText = formatBondTransferRoute({
      type: 'transfer',
      account_name: selectedCashAccount.name,
      counterparty_account_name: selectedCounterpartyAccount.name,
    });
    const currentDesc = (watch('description') || '').trim();
    if (currentDesc === '' || currentDesc === autoRouteDescRef.current) {
      setValue('description', routeText);
      autoRouteDescRef.current = routeText;
    }
  }, [isOpen, type, selectedCashAccount?.name, selectedCounterpartyAccount?.name, setValue, watch]);

  const partyBalanceSummary = useMemo(() => {
    if (counterpartyType !== 'party' || !selectedParty) return null;
    return resolveBondPartyBalance({
      party: selectedParty,
      bondType: type,
      bondCurrency: selectedCurrency,
      bondAmount: currencyConversion.enteredAmount,
      exchangeRate: effectiveFxRateForSettlement,
      exchangeOperator: currencyConversion.isDivide ? 'divide' : 'multiply',
      ...(isCrossCurrency
        ? {
            settlementCurrency: effectiveSettlementCurrency,
            settlementAmount: crossCurrencyCalc.settlementAmount,
          }
        : {}),
    });
  }, [
    counterpartyType,
    selectedParty,
    type,
    selectedCurrency,
    currencyConversion.enteredAmount,
    effectiveFxRateForSettlement,
    currencyConversion.isDivide,
    isCrossCurrency,
    effectiveSettlementCurrency,
    crossCurrencyCalc.settlementAmount,
  ]);

  const selectedCommissionAccount = useMemo(
    () => otherAccounts.find(a => a.id === commissionAccountId),
    [otherAccounts, commissionAccountId]
  );

  const theme = useMemo(() => getBondTheme(type), [type]);

  return {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    parties,
    partyQuery,
    setPartyQuery,
    showPartyDropdown,
    setShowPartyDropdown,
    selectedCurrency,
    settlementCurrency: effectiveSettlementCurrency,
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
    cashAccountId,
    commissionAmount,
    cashAccounts,
    otherAccounts,
    handlePartySelect,
    handleInvoiceSelect,
    applyInvoicePaymentPreset,
    onValidSubmit,
    selectedCashAccount,
    selectedCounterpartyAccount,
    selectedParty,
    partyBalanceSummary,
    selectedCommissionAccount,
    theme,
    ...currencyConversion,
    ...numericInputs,
  };
}
