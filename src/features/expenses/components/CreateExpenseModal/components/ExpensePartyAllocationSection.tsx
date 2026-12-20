import React from 'react';
import type { UseFormWatch, UseFormSetValue } from 'react-hook-form';
import { ArrowDownLeft, ArrowUpRight, Info, UserCheck } from 'lucide-react';
import type { ExpenseFormData } from '../../../types';
import { useParties } from '../../../../parties/hooks';
import { SmartPartySelect } from '../../../../parties/components/SmartPartySelect';
import { cn } from '../../../../../core/utils';

interface ExpensePartyAllocationSectionProps {
  watch: UseFormWatch<ExpenseFormData>;
  setValue: UseFormSetValue<ExpenseFormData>;
}

export const ExpensePartyAllocationSection: React.FC<ExpensePartyAllocationSectionProps> = ({
  watch,
  setValue,
}) => {
  const isChargeable = Boolean(watch('is_chargeable_to_party'));
  const selectedPartyId = watch('party_id') ?? '';
  const direction = watch('party_charge_direction') ?? 'debit_party';
  const amount = Number(watch('amount') || 0);
  const currency = watch('currency_code') || 'SAR';

  const { data: parties = [] } = useParties('all', '', { allBranches: false });
  const selectedParty = parties.find(p => p.id === selectedPartyId);

  const handleToggle = (checked: boolean): void => {
    setValue('is_chargeable_to_party', checked, { shouldValidate: true });
    if (checked) {
      if (!watch('party_charge_direction')) {
        setValue('party_charge_direction', 'debit_party', { shouldValidate: true });
      }
    } else {
      setValue('party_id', null, { shouldValidate: true });
      setValue('party_charge_direction', null, { shouldValidate: true });
    }
  };

  return (
    <div className="border-t border-[var(--app-border)] bg-slate-50/70 px-4 py-3 dark:bg-slate-900/40">
      <label className="flex cursor-pointer items-center justify-between gap-2">
        <span className="flex items-center gap-2 text-xs font-extrabold text-slate-800 dark:text-slate-100">
          <UserCheck
            size={15}
            className={cn(isChargeable ? 'text-violet-600 dark:text-violet-400' : 'text-slate-400')}
          />
          <span>تحميل المصروف على حساب عميل أو مورد؟</span>
        </span>
        <input
          type="checkbox"
          checked={isChargeable}
          onChange={e => {
            handleToggle(e.target.checked);
          }}
          className="h-4 w-4 cursor-pointer rounded border-slate-300 accent-violet-600"
        />
      </label>

      {!isChargeable ? (
        <p className="mt-1 flex items-center gap-1 text-[10px] font-bold text-slate-500 dark:text-slate-400">
          <Info size={11} className="shrink-0" />
          مصروف داخلي للشركة — لن يؤثر على رصيد أي عميل أو مورد.
        </p>
      ) : (
        <div className="mt-3 space-y-2.5">
          <div>
            <span className="mb-1 block text-[11px] font-extrabold text-slate-700 dark:text-slate-200">
              العميل / المورد المعني <span className="text-rose-500">*</span>
            </span>
            <SmartPartySelect
              partyType="all"
              parties={parties}
              selectedPartyId={selectedPartyId}
              onSelectPartyId={id => {
                setValue('party_id', id || null, { shouldValidate: true });
              }}
              placeholder="ابحث واختر العميل أو المورد..."
              usePortal={true}
              compact={true}
            />
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => {
                setValue('party_charge_direction', 'debit_party', { shouldValidate: true });
              }}
              className={cn(
                'flex items-center justify-center gap-1.5 rounded-lg border px-2 py-2 text-[11px] font-extrabold transition-colors',
                direction === 'debit_party'
                  ? 'border-rose-500 bg-rose-50 text-rose-800 dark:border-rose-500 dark:bg-rose-950/40 dark:text-rose-200'
                  : 'border-[var(--app-border)] bg-[var(--app-surface)] text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              )}
            >
              <ArrowUpRight size={13} />
              <span>محمّل على الطرف (مدين)</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setValue('party_charge_direction', 'credit_party', { shouldValidate: true });
              }}
              className={cn(
                'flex items-center justify-center gap-1.5 rounded-lg border px-2 py-2 text-[11px] font-extrabold transition-colors',
                direction === 'credit_party'
                  ? 'border-emerald-500 bg-emerald-50 text-emerald-800 dark:border-emerald-500 dark:bg-emerald-950/40 dark:text-emerald-200'
                  : 'border-[var(--app-border)] bg-[var(--app-surface)] text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              )}
            >
              <ArrowDownLeft size={13} />
              <span>مدفوع نيابةً عن الشركة (دائن)</span>
            </button>
          </div>

          <div
            className={cn(
              'rounded-lg border px-2.5 py-1.5 text-[10px] font-bold leading-relaxed',
              direction === 'debit_party'
                ? 'border-rose-200 bg-rose-50/80 text-rose-900 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-200'
                : 'border-emerald-200 bg-emerald-50/80 text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200'
            )}
          >
            {direction === 'debit_party' ? (
              <>
                الأثر المحاسبي: قيد <span className="font-black">مدين</span> بمبلغ{' '}
                <span className="font-mono font-black">
                  {amount > 0 ? amount.toLocaleString('en-US') : '—'} {currency}
                </span>{' '}
                على حساب {selectedParty ? `«${selectedParty.name}»` : 'الطرف المحدد'} مقابل صرف من
                الصندوق/البنك (يزيد مديونية العميل أو يخفض رصيده الدائن).
              </>
            ) : (
              <>
                الأثر المحاسبي: قيد <span className="font-black">دائن</span> بمبلغ{' '}
                <span className="font-mono font-black">
                  {amount > 0 ? amount.toLocaleString('en-US') : '—'} {currency}
                </span>{' '}
                لحساب {selectedParty ? `«${selectedParty.name}»` : 'الطرف المحدد'} مقابل إثبات
                المصروف (بدون سحب مباشر من الصندوق).
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
