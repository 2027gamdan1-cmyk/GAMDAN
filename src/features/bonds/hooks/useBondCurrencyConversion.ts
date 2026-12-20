/* eslint-disable max-lines-per-function, complexity, @typescript-eslint/explicit-function-return-type, @typescript-eslint/strict-boolean-expressions, @typescript-eslint/no-unnecessary-condition, @typescript-eslint/prefer-nullish-coalescing */
import { useEffect, useMemo, useCallback } from 'react';
import type { UseFormSetValue, UseFormWatch } from 'react-hook-form';
import type { BondFormData } from '../types';
import { useCurrencies } from '../../settings/hooks';
import { useFeedbackStore } from '../../feedback/store';
import { convertToBaseCurrency } from '../../../core/utils/currencyUtils';
import { tafqeet } from '../../../core/utils/tafqeet';
import { logger } from '../../../core/utils/logger';

interface UseBondCurrencyConversionProps {
  selectedCurrency: string;
  setValue: UseFormSetValue<BondFormData>;
  watch: UseFormWatch<BondFormData>;
  amountInputStr: string;
  equivalentSarInputStr: string;
  setRateInputStr: (val: string) => void;
  setEquivalentSarInputStr: (val: string) => void;
  /** عند التحديد من فاتورة أجنبية، يحفظ سعر صرف الفاتورة بدل استبداله تلقائياً بالسعر الافتراضي */
  preserveNextRateRef?: { current: boolean } | undefined;
}

export function useBondCurrencyConversion({
  selectedCurrency,
  setValue,
  watch,
  amountInputStr,
  equivalentSarInputStr,
  setRateInputStr,
  setEquivalentSarInputStr,
  preserveNextRateRef,
}: UseBondCurrencyConversionProps) {
  const { currencies, rates } = useCurrencies();
  const { showToast } = useFeedbackStore();

  const enteredAmount = watch(selectedCurrency === 'SAR' ? 'amount' : 'foreign_amount') || 0;
  const foreignAmount = watch('foreign_amount');
  const exchangeRate = watch('exchange_rate');

  const currencyObj = useMemo(() => {
    return currencies.data?.find(
      (c: { code: string; exchange_operator?: string }) => c.code === selectedCurrency
    );
  }, [currencies.data, selectedCurrency]);

  const isDivide = currencyObj?.exchange_operator === 'divide';

  // Tafqeet text for quick confirmation
  const tafqeetText = useMemo(() => {
    if (!enteredAmount || enteredAmount <= 0) return '';
    const label =
      selectedCurrency === 'YER'
        ? 'ريال يمني'
        : selectedCurrency === 'SAR'
          ? 'ريال سعودي'
          : selectedCurrency;
    try {
      return tafqeet(enteredAmount, label);
    } catch {
      return '';
    }
  }, [enteredAmount, selectedCurrency]);

  // Currency switch and default rate loader
  useEffect(() => {
    if (selectedCurrency === 'SAR') {
      if (preserveNextRateRef) preserveNextRateRef.current = false;
      setValue('exchange_rate', 1);
      setValue('foreign_amount', 0);
      setRateInputStr('1');
      setEquivalentSarInputStr('');
    } else {
      if (preserveNextRateRef?.current) {
        preserveNextRateRef.current = false;
        return;
      }
      const rate = rates.data?.find(
        (r: { currency_code: string; rate_to_base: number }) => r.currency_code === selectedCurrency
      );
      const rawRate = rate?.rate_to_base ?? 0;
      const shouldUseDivisor = currencyObj?.exchange_operator === 'divide' || selectedCurrency === 'YER';
      const normalizedRate =
        selectedCurrency === 'YER'
          ? shouldUseDivisor
            ? rawRate > 0 && rawRate < 1
              ? Math.round(1 / rawRate)
              : rawRate > 1
                ? rawRate
                : 430
            : rawRate > 0 && rawRate < 1
              ? Number(rawRate.toFixed(6))
              : rawRate > 1
                ? Number((1 / rawRate).toFixed(6))
                : 0.002326
          : rawRate > 0 && rawRate !== 1
            ? rawRate
            : 1;

      setValue('exchange_rate', normalizedRate);
      setRateInputStr(String(normalizedRate));
    }
  }, [selectedCurrency, rates.data, currencyObj?.exchange_operator, setValue, setRateInputStr, setEquivalentSarInputStr, preserveNextRateRef]);

  // Sync equivalent base amount (SAR)
  useEffect(() => {
    if (selectedCurrency !== 'SAR' && foreignAmount && exchangeRate) {
      try {
        const baseAmount = convertToBaseCurrency({
          amount: foreignAmount,
          currencyCode: selectedCurrency,
          exchangeRate: exchangeRate,
          exchangeOperator:
            (currencyObj?.exchange_operator as 'multiply' | 'divide') || 'multiply',
        });
        setValue('amount', baseAmount);
        setEquivalentSarInputStr(String(baseAmount));
      } catch (e) {
        logger.error('useBondCurrencyConversion', 'Conversion failed', e);
      }
    } else if (selectedCurrency === 'SAR') {
      const sarAmount = watch('amount') || 0;
      setEquivalentSarInputStr(sarAmount > 0 ? String(sarAmount) : '');
    }
  }, [
    selectedCurrency,
    foreignAmount,
    exchangeRate,
    currencyObj,
    setValue,
    watch,
    setEquivalentSarInputStr,
  ]);

  // Smart Bi-directional Auto Calculation of Exchange Rate
  const handleCalculateRateFromEquivalent = useCallback(() => {
    const sarVal = parseFloat(equivalentSarInputStr);
    const foreignVal = parseFloat(amountInputStr);
    if (isNaN(sarVal) || sarVal <= 0 || isNaN(foreignVal) || foreignVal <= 0) {
      showToast('يجب إدخال المبلغ والمقابل بالريال السعودي لحساب سعر الصرف تلقائياً', 'warning');
      return;
    }
    const currentIsDivide = currencyObj?.exchange_operator === 'divide';
    let calculatedRate = 1;
    if (currentIsDivide) {
      // SAR = YER / Rate => Rate = YER / SAR
      calculatedRate = Math.round((foreignVal / sarVal) * 10000) / 10000;
    } else {
      // SAR = Foreign * Rate => Rate = SAR / Foreign (6 decimals for YER e.g. 0.002326)
      calculatedRate = Math.round((sarVal / foreignVal) * 1_000_000) / 1_000_000;
    }
    setValue('exchange_rate', calculatedRate);
    setRateInputStr(String(calculatedRate));
    setValue('amount', sarVal);
    showToast(`تم حساب وتثبيت سعر الصرف تلقائياً: ${String(calculatedRate)}`, 'success');
  }, [
    equivalentSarInputStr,
    amountInputStr,
    currencyObj,
    selectedCurrency,
    setValue,
    setRateInputStr,
    showToast,
  ]);

  const handleCurrencyQuickSwitch = useCallback(
    (newCurrency: string) => {
      setValue('currency_code', newCurrency);
      // Reset settlement_currency_code when switching payment currency so normal YER->YER/USD->USD
      // bonds never silently stay locked to SAR (auto-detect picks a single open debt currency if any).
      setValue('settlement_currency_code', newCurrency);
      setValue('settlement_amount', undefined);
      setValue('settlement_exchange_rate', undefined);
      if (newCurrency === 'SAR') {
        setValue('exchange_rate', 1);
        setRateInputStr('1');
        const curAmount = parseFloat(amountInputStr) || 0;
        setValue('amount', curAmount);
        setValue('foreign_amount', 0);
      } else {
        const rate = rates.data?.find(
          (r: { currency_code: string; rate_to_base: number }) => r.currency_code === newCurrency
        );
        const rawRate = rate?.rate_to_base ?? 0;
        const targetCurrencyObj = currencies.data?.find(
          (c: { code: string; exchange_operator?: string }) => c.code === newCurrency
        );
        const shouldUseDivisor = targetCurrencyObj?.exchange_operator === 'divide' || newCurrency === 'YER';
        const defaultRate =
          newCurrency === 'YER'
            ? shouldUseDivisor
              ? rawRate > 0 && rawRate < 1
                ? Math.round(1 / rawRate)
                : rawRate > 1
                  ? rawRate
                  : 430
              : rawRate > 0 && rawRate < 1
                ? Number(rawRate.toFixed(6))
                : rawRate > 1
                  ? Number((1 / rawRate).toFixed(6))
                  : 0.002326
            : rawRate > 0 && rawRate !== 1
              ? rawRate
              : 1;
        setValue('exchange_rate', defaultRate);
        setRateInputStr(String(defaultRate));
        const curAmount = parseFloat(amountInputStr) || 0;
        setValue('foreign_amount', curAmount);
      }
    },
    [rates.data, currencies.data, amountInputStr, setValue, setRateInputStr]
  );

  return {
    currencies,
    rates,
    currencyObj,
    isDivide,
    tafqeetText,
    enteredAmount,
    handleCalculateRateFromEquivalent,
    handleCurrencyQuickSwitch,
  };
}
