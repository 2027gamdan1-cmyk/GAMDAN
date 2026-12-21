import { useState, useEffect, useRef } from 'react';
import { useForm } from 'react-hook-form';
import type { ExpenseFormData } from '../../../types';
import {
  useExpenseCategories,
  useExpenseCategoryMutation,
  useNextExpenseNumber,
} from '../../../hooks';
import { useCurrencies } from '../../../../settings/hooks';
import { usePaymentAccounts } from '../../../../accounting/hooks/usePaymentAccounts';
import {
  isCashboxLikeAccount,
  resolveCashboxForCurrency,
} from '../../../../accounting/utils/currencyCashboxBinding';
import { formatLocalDate } from '../../../../../core/utils/dateUtils';
import { resolveAutoExchangeRate } from '../../../../../core/utils/currencyUtils';

interface AutoRateRow {
  currency_code: string;
  rate_to_base: number;
}

interface AutoCurrencyRow {
  code: string;
  exchange_operator?: 'multiply' | 'divide';
}

const toAutoRates = (rows: unknown): AutoRateRow[] =>
  Array.isArray(rows)
    ? rows.filter(
        (r): r is AutoRateRow =>
          typeof r === 'object' &&
          r !== null &&
          typeof (r as { currency_code?: unknown }).currency_code === 'string' &&
          typeof (r as { rate_to_base?: unknown }).rate_to_base === 'number'
      )
    : [];

const toAutoCurrencies = (rows: unknown): AutoCurrencyRow[] =>
  Array.isArray(rows)
    ? rows.filter(
        (c): c is AutoCurrencyRow =>
          typeof c === 'object' &&
          c !== null &&
          typeof (c as { code?: unknown }).code === 'string'
      )
    : [];

const LAST_EXPENSE_CURRENCY_KEY = 'alzhra_last_expense_currency';

const getInitialExpenseCurrency = (): string => {
  try {
    const saved = localStorage.getItem(LAST_EXPENSE_CURRENCY_KEY);
    if (saved) return saved;
  } catch {
    // Ignore localStorage errors
  }
  // التفضيل الافتراضي للريال اليمني للمصروفات النثرية التشغيلية اليومية
  return 'YER';
};

export const useExpenseForm = (isOpen: boolean) => {
  const { data: categories } = useExpenseCategories();
  const { data: nextVoucher } = useNextExpenseNumber();
  const { currencies, rates } = useCurrencies();
  const { data: paymentAccounts = [] } = usePaymentAccounts();
  const { mutate: addCategory, isPending: isAddingCategory } = useExpenseCategoryMutation();

  const [newCatMode, setNewCatMode] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [newCatGroup, setNewCatGroup] = useState<'operating' | 'rent'>('operating');
  const [isManualRate, setIsManualRate] = useState(false);

  const initialCurrency = getInitialExpenseCurrency();

  const form = useForm<ExpenseFormData>({
    defaultValues: {
      expense_date: formatLocalDate(),
      status: 'posted',
      currency_code: initialCurrency,
      exchange_rate: 1,
      payment_method: 'cash',
      payment_account_id: null,
      is_recurring: false,
      is_chargeable_to_party: false,
      party_id: null,
      party_charge_direction: null,
    },
  });

  const { watch, setValue } = form;
  const selectedCurrency = watch('currency_code');
  const selectedCategoryId = watch('category_id');
  const paymentMethod = watch('payment_method');
  const selectedPaymentAccountId = watch('payment_account_id');

  // تعبئة المبلغ والعملة الافتراضيين تلقائياً عند اختيار فئة إيجار لها قيمة شهرية محددة (مثل إيجار غمدان 2000 ر.س)
  useEffect(() => {
    if (!isOpen || !selectedCategoryId || !Array.isArray(categories)) return;
    const cat = categories.find(c => c.id === selectedCategoryId);
    if (!cat) return;
    if (cat.default_currency && cat.default_currency !== form.getValues('currency_code')) {
      setValue('currency_code', cat.default_currency, { shouldValidate: true });
    }
    if (cat.default_amount && Number(cat.default_amount) > 0 && !form.getValues('amount')) {
      setValue('amount', Number(cat.default_amount), { shouldValidate: true });
    }
    if (cat.category_group === 'rent' && !form.getValues('description')?.trim()) {
      setValue('description', cat.name, { shouldValidate: false });
    }
  }, [isOpen, selectedCategoryId, categories, form, setValue]);

  // حفظ آخر عملة اختارها المستخدم تلقائياً
  useEffect(() => {
    if (selectedCurrency) {
      try {
        localStorage.setItem(LAST_EXPENSE_CURRENCY_KEY, selectedCurrency);
      } catch {
        // Ignore localStorage errors
      }
    }
  }, [selectedCurrency]);

  const wasOpenRef = useRef(false);

  // Reset form cleanly whenever modal opens from closed state
  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      const savedCur = getInitialExpenseCurrency();
      setIsManualRate(false);
      form.reset({
        expense_date: formatLocalDate(),
        status: 'posted',
        currency_code: savedCur,
        exchange_rate: 1,
        payment_method: 'cash',
        payment_account_id: null,
        is_recurring: false,
        is_chargeable_to_party: false,
        party_id: null,
        party_charge_direction: null,
        description: '',
        category_id: '',
        voucher_number: nextVoucher || '',
      });
    } else if (isOpen && nextVoucher && !form.getValues('voucher_number')) {
      setValue('voucher_number', nextVoucher);
    }
    wasOpenRef.current = isOpen;
  }, [isOpen, nextVoucher, setValue, form]);

  // Automatically update exchange rate unless user has manually customized it
  useEffect(() => {
    if (!isManualRate) {
      const autoRate = resolveAutoExchangeRate(
        selectedCurrency,
        toAutoRates(rates.data),
        toAutoCurrencies(currencies.data)
      );
      setValue('exchange_rate', autoRate, { shouldValidate: true });
    }
  }, [selectedCurrency, rates.data, currencies.data, isManualRate, setValue]);

  // Reset to automatic rate when switching currency or when modal opens
  useEffect(() => {
    setIsManualRate(false);
  }, [selectedCurrency, isOpen]);

  // Tightly bind expense treasury/cashbox account to selectedCurrency + paymentMethod
  useEffect(() => {
    if (!isOpen || paymentAccounts.length === 0) return;
    const pool =
      paymentMethod === 'bank'
        ? (() => {
            const nonCash = paymentAccounts.filter(a => !isCashboxLikeAccount(a));
            return nonCash.length > 0 ? nonCash : paymentAccounts;
          })()
        : paymentAccounts;
    const matched = resolveCashboxForCurrency(
      pool,
      selectedCurrency || 'YER',
      selectedPaymentAccountId
    );
    if (matched && matched.id !== selectedPaymentAccountId) {
      setValue('payment_account_id', matched.id, { shouldValidate: false });
    }
  }, [isOpen, selectedCurrency, paymentMethod, paymentAccounts, selectedPaymentAccountId, setValue]);

  const handleToggleManualRate = () => {
    setIsManualRate(prev => {
      const next = !prev;
      if (!next) {
        // Resetting back to auto
        const autoRate = resolveAutoExchangeRate(
          selectedCurrency,
          toAutoRates(rates.data),
          toAutoCurrencies(currencies.data)
        );
        setValue('exchange_rate', autoRate, { shouldValidate: true });
      }
      return next;
    });
  };

  const handleAddCategory = () => {
    if (!newCatName.trim()) return;
    addCategory(
      { name: newCatName.trim(), categoryGroup: newCatGroup },
      {
        onSuccess: () => {
          setNewCatMode(false);
          setNewCatName('');
          setNewCatGroup('operating');
        },
      }
    );
  };

  return {
    form,
    categories,
    currencies,
    newCatMode,
    setNewCatMode,
    newCatName,
    setNewCatName,
    newCatGroup,
    setNewCatGroup,
    handleAddCategory,
    isAddingCategory,
    isManualRate,
    handleToggleManualRate,
  };
};
