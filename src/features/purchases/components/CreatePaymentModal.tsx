import React, { useEffect, useState } from 'react';
import { X, Banknote } from 'lucide-react';
import { useCreatePayment } from '../hooks';
import { useParties } from '../../parties/hooks';
import type { Party } from '../../parties/types';
import {
  useCashPaymentAccounts,
  useExchangePaymentAccounts,
  type PaymentAccount,
} from '../../accounting/hooks/usePaymentAccounts';
import { formatLocalDate } from '../../../core/utils';
import { resolveAutoExchangeRate } from '../../../core/utils/currencyUtils';
import { useCurrencies } from '../../settings/hooks';
import {
  SupplierPicker,
  PaymentFields,
  TreasuryPicker,
  PaymentFooter,
} from './payment/PaymentFormSections';

interface CreatePaymentModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const CreatePaymentModal: React.FC<CreatePaymentModalProps> = ({ isOpen, onClose }) => {
  const { mutate: createPayment, isPending } = useCreatePayment();
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(() => formatLocalDate());
  const [method, setMethod] = useState<'cash' | 'bank'>('cash');
  const [notes, setNotes] = useState('');
  const [selectedSupplier, setSelectedSupplier] = useState<Party | null>(null);
  const [supplierQuery, setSupplierQuery] = useState('');
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [treasuryAccountId, setTreasuryAccountId] = useState<string | null>(null);
  const { data: suppliers } = useParties('supplier', supplierQuery, { allBranches: true });
  // نقداً → الصناديق النشطة، بنكياً → شركات الصرافة المرتبطة بحسابات دفترية
  const { data: cashAccounts } = useCashPaymentAccounts();
  const { data: exchangeAccounts } = useExchangePaymentAccounts();
  const { currencies, rates } = useCurrencies();
  const treasuryOptions: PaymentAccount[] =
    method === 'bank' ? (exchangeAccounts ?? []) : (cashAccounts ?? []);
  const selectedAccount = treasuryOptions.find(account => account.id === treasuryAccountId) ?? null;
  const accountCurrency = (selectedAccount?.currency_code || 'SAR').toUpperCase();

  // إبقاء الاختيار صالحاً عند تغيير طريقة الدفع أو تحميل القوائم، مع افتراضي أول حساب
  useEffect(() => {
    setTreasuryAccountId(prev =>
      prev !== null && treasuryOptions.some(account => account.id === prev)
        ? prev
        : (treasuryOptions[0]?.id ?? null)
    );
  }, [method, treasuryOptions.length]);

  const handleTreasurySelect = (id: string): void => {
    setTreasuryAccountId(id !== '' ? id : null);
  };

  const handleSubmit = (event: React.SyntheticEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (isPending) return;
    const parsedAmount = parseFloat(amount);
    if (
      selectedSupplier === null ||
      !Number.isFinite(parsedAmount) ||
      parsedAmount <= 0 ||
      treasuryAccountId === null
    ) {
      return;
    }

    const isForeign = accountCurrency !== 'SAR';
    const curMeta = (currencies.data as Array<{ code: string; exchange_operator?: 'multiply' | 'divide' }> | undefined)?.find(
      c => c.code.toUpperCase() === accountCurrency.toUpperCase()
    );
    const isDivide = curMeta?.exchange_operator === 'divide' || accountCurrency.toUpperCase() === 'YER';
    const resolvedRate = isForeign
      ? resolveAutoExchangeRate(
          accountCurrency,
          rates.data,
          currencies.data as Array<{ code: string; exchange_operator?: 'multiply' | 'divide' }>
        ) || (accountCurrency === 'YER' ? 430 : 1)
      : 1;
    const baseAmount = !isForeign
      ? parsedAmount
      : isDivide
        ? resolvedRate > 1
          ? Number((parsedAmount / resolvedRate).toFixed(2))
          : Number((parsedAmount * resolvedRate).toFixed(2))
        : Number((parsedAmount * resolvedRate).toFixed(2));

    createPayment(
      {
        supplierId: selectedSupplier.id,
        amount: baseAmount,
        date,
        method,
        notes,
        treasuryAccountId,
        currencyCode: accountCurrency,
        exchangeRate: isForeign ? resolvedRate : 1,
        foreignAmount: parsedAmount,
      },
      {
        onSuccess: () => {
          onClose();
          setAmount('');
          setSelectedSupplier(null);
          setSupplierQuery('');
          setNotes('');
          setMethod('cash');
        },
      }
    );
  };
  const selectSupplier = (supplier: Party): void => {
    setSelectedSupplier(supplier);
    setSupplierQuery('');
    setIsDropdownOpen(false);
  };
  if (!isOpen) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center overflow-y-auto bg-black/60 p-0 backdrop-blur-sm sm:items-center sm:p-4">
      <div className="animate-in fade-in zoom-in max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl border bg-[var(--app-surface)] pb-[env(safe-area-inset-bottom)] shadow-2xl duration-200 dark:border-slate-800 sm:my-auto sm:rounded-2xl sm:pb-0">
        <div className="flex items-center justify-between border-b border-gray-100 bg-gray-50/50 p-3.5 dark:border-slate-800 dark:bg-slate-800/30 sm:p-5">
          <div className="flex items-center gap-2.5 sm:gap-3">
            <div className="rounded-md bg-purple-600/10 p-1.5 text-purple-600 sm:p-2">
              <Banknote size={20} className="sm:h-6 sm:w-6" />
            </div>
            <div>
              <h2 className="text-base font-bold text-gray-800 dark:text-slate-100 sm:text-xl">سند صرف جديد</h2>
              <p className="text-xs font-medium text-gray-500 dark:text-slate-400">
                تسجيل دفعة نقدية أو بنكية للمورد
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-gray-400 transition-colors hover:text-red-500"
          >
            <X size={24} />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="space-y-6 p-6">
          <SupplierPicker
            selectedSupplier={selectedSupplier}
            supplierQuery={supplierQuery}
            isDropdownOpen={isDropdownOpen}
            suppliers={suppliers}
            onQueryChange={query => {
              setSupplierQuery(query);
              setIsDropdownOpen(true);
            }}
            onSelect={selectSupplier}
            onClear={() => {
              setSelectedSupplier(null);
            }}
          />
          <PaymentFields
            amount={amount}
            currencyCode={accountCurrency}
            method={method}
            date={date}
            onAmountChange={setAmount}
            onMethodChange={setMethod}
            onDateChange={setDate}
          />
          <TreasuryPicker
            accounts={treasuryOptions}
            selectedId={treasuryAccountId}
            onSelect={handleTreasurySelect}
          />
          <div className="space-y-2">
            <label
              htmlFor="purchase-payment-notes"
              className="block text-[10px] font-bold uppercase tracking-widest text-gray-400 dark:text-slate-500"
            >
              البيان / الوصف
            </label>
            <textarea
              id="purchase-payment-notes"
              value={notes}
              onChange={event => {
                setNotes(event.target.value);
              }}
              className="h-28 w-full resize-none rounded-lg border border-gray-200 bg-gray-50 p-4 transition-all focus:outline-none focus:ring-2 focus:ring-purple-500/20 dark:border-slate-700 dark:bg-slate-800/50 dark:text-slate-200"
            />
          </div>
          <PaymentFooter
            isPending={isPending}
            canSubmit={selectedSupplier !== null && amount !== '' && treasuryAccountId !== null}
            onClose={onClose}
          />
        </form>
      </div>
    </div>
  );
};

export default CreatePaymentModal;
