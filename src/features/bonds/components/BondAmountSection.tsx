import type React from 'react';
import { Tag, Calculator, Coins } from 'lucide-react';
import type { UseFormRegister, UseFormWatch } from 'react-hook-form';
import { cn, formatCurrency, formatNumber } from '../../../core/utils';
import type { BondType, BondFormData } from '../types';
import { CalculatorInput } from '../../../ui/common/CalculatorInput';

interface CurrencyOption {
  code: string;
}

interface BondAmountSectionProps {
  type: BondType;
  register: UseFormRegister<BondFormData>;
  watch: UseFormWatch<BondFormData>;
  currencies: { data: CurrencyOption[] | undefined };

  selectedCurrency: string;
  amountInputStr: string;
  setAmountInputStr: (val: string) => void;
  setAmountNumeric: (val: number) => void;
  rateInputStr: string;
  setRateInputStr: (val: string) => void;
  setRateNumeric: (val: number) => void;
  equivalentSarInputStr: string;
  setEquivalentSarInputStr: (val: string) => void;
  isDivide: boolean;
  enteredAmount: number;
  tafqeetText: string;
  handleAmountChange?: (e: React.ChangeEvent<HTMLInputElement>) => void;
  handleRateChange?: (e: React.ChangeEvent<HTMLInputElement>) => void;
  handleEquivalentSarChange?: (e: React.ChangeEvent<HTMLInputElement>) => void;
  handleCalculateRateFromEquivalent: () => void;
  handleCurrencyQuickSwitch: (code: string) => void;
  handleQuickAmount: (amount: number) => void;
  handleClearAmount: () => void;
  showSettlementCurrency?: boolean | undefined;
  settlementCurrency?: string | undefined;
  isCrossCurrency?: boolean | undefined;
  settlementAmount?: number | undefined;
  settlementRate?: number | undefined;
  setSettlementRate?: ((rate: number) => void) | undefined;
  settlementDisplayRateText?: string | undefined;
  onSettlementCurrencyChange?: ((code: string) => void) | undefined;
}

const QUICK_AMOUNTS_YER = [10000, 50000, 100000, 500000, 1000000, 5000000];
const QUICK_AMOUNTS_DEFAULT = [100, 500, 1000, 5000, 10000];

const CURRENCY_TABS: Array<{ code: string; label: string }> = [
  { code: 'SAR', label: 'SAR (سعودي)' },
  { code: 'YER', label: 'YER (ريال يمني)' },
  { code: 'USD', label: 'USD' },
];

/** Compact label for a quick-amount preset (e.g. 1000000 renders as 1M). */
const formatPresetValue = (val: number): string => {
  if (val >= 1000000) return `+${String(val / 1000000)}M`;
  if (val >= 1000) return `+${String(val / 1000)}K`;
  return `+${String(val)}`;
};

/** Amount, currency switcher, exchange-rate controls and quick presets. */
/* eslint-disable max-lines-per-function, complexity -- single amount/currency workspace: currency tabs + amount + FX controls + presets share one formatting contract; the per-row JSX is simple markup. */
export const BondAmountSection: React.FC<BondAmountSectionProps> = ({
  type,
  register,
  watch,
  currencies,
  selectedCurrency,
  amountInputStr,
  setAmountInputStr,
  setAmountNumeric,
  rateInputStr,
  setRateInputStr,
  setRateNumeric,
  equivalentSarInputStr,
  setEquivalentSarInputStr,
  isDivide,
  enteredAmount,
  tafqeetText,
  handleCalculateRateFromEquivalent,
  handleCurrencyQuickSwitch,
  handleQuickAmount,
  handleClearAmount,
  showSettlementCurrency = false,
  settlementCurrency,
  isCrossCurrency = false,
  settlementAmount = 0,
  settlementRate = 430,
  setSettlementRate,
  settlementDisplayRateText = '',
  onSettlementCurrencyChange,
}) => {
  const otherCurrencyOptions = (currencies.data ?? []).filter(
    c => c.code !== 'SAR' && c.code !== 'YER'
  );
  const quickAmounts = selectedCurrency === 'YER' ? QUICK_AMOUNTS_YER : QUICK_AMOUNTS_DEFAULT;

  return (
    <div
      className={cn(
        'flex flex-col gap-4 rounded-2xl border-2 p-4 shadow-sm transition-all sm:rounded-3xl sm:p-6',
        type === 'receipt'
          ? 'border-emerald-100 bg-emerald-50/40 dark:border-emerald-800/20 dark:bg-emerald-900/10'
          : type === 'transfer'
            ? 'border-blue-100 bg-blue-50/40 dark:border-blue-800/20 dark:bg-blue-900/10'
            : 'border-rose-100 bg-rose-50/40 dark:border-rose-800/20 dark:bg-rose-900/10'
      )}
    >
      {/* Currency quick switcher tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/60 pb-2.5 dark:border-slate-800/60 sm:pb-3">
        <div className="flex min-w-0 flex-1 items-center gap-1.5 sm:flex-none">
          <Coins size={15} className="hidden shrink-0 text-slate-500 dark:text-slate-400 sm:block" />
          <span className="hidden text-[11px] font-black text-slate-700 dark:text-slate-300 sm:inline">
            عملة السند:
          </span>
          <div className="flex flex-1 items-center gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800 sm:flex-none">
            {CURRENCY_TABS.map(tab => {
              const isActive = (selectedCurrency || 'SAR').toUpperCase() === tab.code;
              return (
                <button
                  key={tab.code}
                  type="button"
                  onClick={() => {
                    handleCurrencyQuickSwitch(tab.code);
                  }}
                  className={cn(
                    'flex-1 rounded-lg px-2 py-1.5 font-mono text-[11px] font-black transition-all sm:flex-none sm:px-2.5 sm:py-1',
                    isActive
                      ? 'bg-blue-600 text-white shadow-sm dark:bg-blue-500'
                      : 'text-slate-600 hover:bg-white/80 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-700'
                  )}
                >
                  <span className="sm:hidden">{tab.code}</span>
                  <span className="hidden sm:inline">{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <span className="hidden text-[10px] font-bold text-slate-400 sm:inline">عملات أخرى:</span>
          <div className="relative">
            <select
              {...register('currency_code')}
              onChange={e => {
                handleCurrencyQuickSwitch(e.target.value);
              }}
              className="cursor-pointer appearance-none rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 pr-6 text-xs font-bold text-slate-800 outline-none hover:border-blue-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 sm:px-3 sm:py-1"
            >
              <option value="SAR">SAR</option>
              <option value="YER">YER</option>
              {otherCurrencyOptions.map(c => (
                <option key={c.code} value={c.code}>
                  {c.code}
                </option>
              ))}
            </select>
            <Tag
              className="pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2 text-gray-400"
              size={11}
            />
          </div>
        </div>
      </div>

      <div className="flex flex-col items-start gap-4 lg:flex-row lg:items-center">
        {/* Primary Amount Input */}
        <div className="relative w-full flex-1">
          <div className="mb-1 flex items-center justify-between gap-2">
            <span
              className={cn(
                'inline-block rounded-t-xl px-3 py-0.5 text-xs font-black uppercase tracking-widest text-white',
                type === 'receipt'
                  ? 'bg-emerald-600'
                  : type === 'transfer'
                    ? 'bg-blue-600'
                    : 'bg-rose-600'
              )}
            >
              المبلغ المطلوب ({selectedCurrency})
            </span>
            <span className="hidden text-[10px] font-bold text-slate-500 dark:text-slate-400 sm:inline">
              {selectedCurrency === 'YER'
                ? '⚡ يدعم مبالغ YER والحاسبة (+ - × ÷)'
                : '🧮 يدعم الحاسبة مباشرة (+ - × ÷)'}
            </span>
          </div>
          <div className="group relative">
            <CalculatorInput
              value={enteredAmount}
              rawValue={amountInputStr}
              onRawChange={setAmountInputStr}
              onValueChange={setAmountNumeric}
              showKeypadToggle={true}
              allowNegative={false}
              placeholder="0.00"
              aria-label={`المبلغ المطلوب (${selectedCurrency})`}
              className={cn(
                'w-full rounded-2xl border-2 bg-white px-4 py-3 font-mono text-2xl font-black outline-none transition-all dark:bg-slate-950 sm:px-5 sm:py-3.5 sm:text-3xl',
                type === 'receipt'
                  ? 'border-emerald-200 text-emerald-600 focus:border-emerald-500 dark:border-emerald-800/50'
                  : type === 'transfer'
                    ? 'border-blue-200 text-blue-600 focus:border-blue-500 dark:border-blue-800/50'
                    : 'border-rose-200 text-rose-600 focus:border-rose-500 dark:border-rose-800/50'
              )}
            />
          </div>

          {/* Instant Tafqeet & Digit Formatting */}
          {enteredAmount > 0 && (
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              <span className="rounded-md bg-white/80 px-2 py-0.5 font-mono text-[11px] font-black text-slate-800 shadow-sm dark:bg-slate-800 dark:text-slate-100">
                {formatNumber(enteredAmount)} {selectedCurrency}
              </span>
              {tafqeetText !== '' && (
                <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                  ({tafqeetText})
                </span>
              )}
            </div>
          )}
        </div>

        {/* Foreign Currency & Auto Exchange Rate Controls */}
        {selectedCurrency !== 'SAR' && (
          <div className="grid w-full grid-cols-2 items-start gap-2.5 rounded-2xl border border-slate-200/80 bg-white p-2.5 shadow-sm dark:border-slate-800 dark:bg-slate-850 sm:flex sm:w-auto sm:flex-row sm:items-center sm:gap-3 sm:p-3">
            {/* Exchange Rate Input */}
            <div className="w-full sm:w-36">
              <div className="mb-1 flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">
                  سعر الصرف {isDivide ? '(÷)' : '(×)'}
                </span>
                {selectedCurrency === 'YER' && (
                  <span className="font-mono text-[10px] text-amber-600 dark:text-amber-400">
                    YER
                  </span>
                )}
              </div>
              <CalculatorInput
                value={watch('exchange_rate') || 1}
                rawValue={rateInputStr}
                onRawChange={setRateInputStr}
                onValueChange={setRateNumeric}
                maxDecimals={6}
                compact={true}
                placeholder="1.0"
                className="w-full rounded-xl border-2 border-slate-200 bg-slate-50 px-2 py-1.5 text-center font-mono text-xs font-black text-slate-800 outline-none transition-colors focus:border-blue-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
              {selectedCurrency === 'YER' && (() => {
                const numericRate = parseFloat(rateInputStr) || Number(watch('exchange_rate')) || 0;
                const yerPerSar =
                  numericRate > 0 && numericRate < 1
                    ? Math.round(1 / numericRate)
                    : numericRate >= 1
                      ? Math.round(numericRate)
                      : 430;
                return (
                  <div className="mt-0.5 text-center font-mono text-[10px] font-bold text-slate-400">
                    1 ر.س ≈ {yerPerSar} ر.ي
                  </div>
                );
              })()}
            </div>

            {/* Equivalent in Base Currency (SAR) with Auto-Rate Button */}
            <div className="w-full sm:w-44">
              <div className="mb-1 flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">
                  المقابل (SAR)
                </span>
                <button
                  type="button"
                  onClick={handleCalculateRateFromEquivalent}
                  title="حساب سعر الصرف تلقائياً من المقابل"
                  className="flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-bold text-blue-600 transition-colors hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-900/30"
                >
                  <Calculator size={11} />
                  <span>احسب الصرف</span>
                </button>
              </div>
              <CalculatorInput
                value={Number(equivalentSarInputStr) || 0}
                rawValue={equivalentSarInputStr}
                onRawChange={setEquivalentSarInputStr}
                onValueChange={val => {
                  setEquivalentSarInputStr(val > 0 ? String(val) : '');
                }}
                compact={true}
                placeholder="0.00"
                className="w-full rounded-xl border-2 border-dashed border-blue-300 bg-blue-50/60 px-2 py-1.5 text-center font-mono text-xs font-black text-blue-700 outline-none transition-colors focus:border-blue-500 dark:border-blue-800/60 dark:bg-blue-900/20 dark:text-blue-300"
              />
              <div className="mt-0.5 text-center text-[10px] text-slate-400">
                {formatCurrency(watch('amount') || 0)}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Cross-Currency Settlement Strip (e.g. owes SAR, pays YER at live rate, or vice versa) */}
      {showSettlementCurrency && onSettlementCurrencyChange && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-indigo-200/80 bg-indigo-50/60 px-3 py-2.5 dark:border-indigo-900/50 dark:bg-indigo-950/25">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-black text-indigo-900 dark:text-indigo-200">
              تسوية حساب الطرف بعملة:
            </span>
            {['SAR', 'YER', 'USD', 'OMR'].map(code => {
              const active = (settlementCurrency || selectedCurrency).toUpperCase() === code;
              return (
                <button
                  key={code}
                  type="button"
                  onClick={() => onSettlementCurrencyChange(code)}
                  className={cn(
                    'rounded-lg px-2.5 py-1 font-mono text-[10px] font-black transition-all',
                    active
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'border border-indigo-200 bg-white text-indigo-700 hover:bg-indigo-100 dark:border-indigo-800 dark:bg-slate-800 dark:text-indigo-300'
                  )}
                >
                  {code}
                </button>
              );
            })}
          </div>

          {isCrossCurrency && (
            <div className="flex flex-wrap items-center gap-2">
              {((selectedCurrency === 'SAR' || (settlementCurrency && settlementCurrency !== 'SAR')) && setSettlementRate) && (
                <label className="flex items-center gap-1 text-[10px] font-bold text-indigo-800 dark:text-indigo-200">
                  <span>سعر الصرف ({settlementCurrency}):</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    dir="ltr"
                    value={settlementRate || ''}
                    onChange={e => {
                      const raw = e.target.value.replace(/[^0-9.]/g, '');
                      if (raw === '') {
                        setSettlementRate(0);
                        return;
                      }
                      const v = parseFloat(raw);
                      if (Number.isFinite(v) && v >= 0) setSettlementRate(v);
                    }}
                    className="w-20 rounded-lg border border-indigo-300 bg-white px-2 py-0.5 text-center font-mono text-[11px] font-black text-indigo-900 focus:border-indigo-500 focus:outline-none dark:border-indigo-700 dark:bg-slate-800 dark:text-indigo-100"
                  />
                </label>
              )}
              <span className="rounded-lg bg-indigo-600 px-2.5 py-1 font-mono text-[11px] font-black text-white">
                = {formatCurrency(settlementAmount, settlementCurrency || selectedCurrency)}
                {settlementDisplayRateText ? ` (${settlementDisplayRateText})` : ''}
              </span>
            </div>
          )}
        </div>
      )}

      {/* Quick Presets row adaptive to currency (horizontal scroll on mobile) */}
      <div className="no-scrollbar flex flex-nowrap items-center gap-1.5 overflow-x-auto border-t border-slate-200/50 pt-2 dark:border-slate-800/50 sm:flex-wrap">
        <span className="hidden shrink-0 ml-1 text-[10px] font-bold text-slate-400 sm:inline">
          إضافة سريعة ({selectedCurrency}):
        </span>
        {quickAmounts.map(val => (
          <button
            key={val}
            type="button"
            onClick={() => {
              handleQuickAmount(val);
            }}
            className="shrink-0 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-[11px] font-bold text-slate-600 transition-all hover:border-blue-400 hover:text-blue-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 sm:px-2 sm:py-1"
          >
            {formatPresetValue(val)}
          </button>
        ))}
        <button
          type="button"
          onClick={handleClearAmount}
          className="mr-auto shrink-0 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[10px] font-bold text-rose-600 transition-all hover:bg-rose-100 dark:border-rose-900/40 dark:bg-rose-950/30 dark:text-rose-400 sm:px-2 sm:py-1"
        >
          تصفير
        </button>
      </div>
    </div>
  );
};

export default BondAmountSection;
