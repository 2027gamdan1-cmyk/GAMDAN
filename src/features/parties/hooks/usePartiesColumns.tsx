import { useMemo } from 'react';
import {
  Edit,
  Trash2,
  History,
  MessageCircle,
  FileText,
  AlertTriangle,
  Phone,
} from 'lucide-react';
import type { Party, PartyCurrencyFilter, PartyType } from '../types';
import type { Column } from '../../../ui/common/ExcelTable';
import Avatar from '../../../ui/base/Avatar';
import { formatCurrency, cn } from '../../../core/utils';
import { useTranslation } from '../../../lib/hooks/useTranslation';
import { hasValidWhatsAppPhone, resolveWhatsAppPhone } from '@/core/utils/whatsapp';
import { shareTextViaWhatsApp } from '@/core/utils/shareUtils';
import { buildWarmStatementGreeting } from '@/core/utils/whatsappGreeting';
import { EntityInfoDot } from '../../entity-inspector';
import {
  classifyPartyBalance,
  getPartyActiveCurrencies,
  getPartyCurrencyBalance,
  hasMultipleActiveCurrencies,
  PARTY_BALANCE_EPSILON,
} from '../services/partyStatementService';

interface UsePartiesColumnsProps {
  partyType: PartyType;
  currencyFilter?: PartyCurrencyFilter;
  onEdit: (party: Party) => void;
  onDelete: (partyId: string) => void;
  onOpenTimeline: (party: Party) => void;
  onViewStatement?: (party: Party, currencyCode?: string) => void;
}

const renderCurrencyBalanceCell = (params: {
  row: Party;
  currency: 'SAR' | 'YER';
  onViewStatement?: ((party: Party, currencyCode?: string) => void) | undefined;
  isHighlighted: boolean;
}) => {
  const { row, currency, onViewStatement, isHighlighted } = params;
  const val = getPartyCurrencyBalance(row, currency);

  if (Math.abs(val) <= PARTY_BALANCE_EPSILON) {
    return <span className="font-mono text-xs text-slate-300 dark:text-slate-600">—</span>;
  }

  const isDebit = val > 0;
  const dirLabel = isDebit ? 'عليه' : 'له';

  const content = (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-xs font-bold tracking-tighter transition-all',
        isDebit
          ? 'border-emerald-200/70 bg-emerald-50 text-emerald-700 dark:border-emerald-800/40 dark:bg-emerald-950/40 dark:text-emerald-400'
          : 'border-rose-200/70 bg-rose-50 text-rose-700 dark:border-rose-800/40 dark:bg-rose-950/40 dark:text-rose-400',
        isHighlighted && 'ring-1 ring-blue-400/60',
        onViewStatement && 'cursor-pointer hover:brightness-95'
      )}
    >
      <span dir="ltr">{formatCurrency(Math.abs(val), currency)}</span>
      <span className="font-sans text-[10px] font-black opacity-80">{dirLabel}</span>
    </span>
  );

  if (!onViewStatement) return content;

  return (
    <button
      type="button"
      onClick={e => {
        e.stopPropagation();
        onViewStatement(row, currency);
      }}
      title={`عرض كشف حساب ${row.name} بعملة ${currency}`}
    >
      {content}
    </button>
  );
};

const renderCurrencyFooterTotal = (rows: Party[], currency: 'SAR' | 'YER') => {
  const net = rows.reduce((sum, row) => sum + getPartyCurrencyBalance(row, currency), 0);
  if (Math.abs(net) <= PARTY_BALANCE_EPSILON) {
    return <span className="font-mono text-[11px] font-bold text-slate-400">0.00 {currency}</span>;
  }
  const isDebit = net > 0;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 font-mono text-[11px] font-black',
        isDebit
          ? 'text-emerald-700 dark:text-emerald-400'
          : 'text-rose-700 dark:text-rose-400'
      )}
    >
      <span dir="ltr">{formatCurrency(Math.abs(net), currency)}</span>
      <span className="font-sans text-[10px] opacity-80">{isDebit ? 'عليه' : 'له'}</span>
    </span>
  );
};

/* eslint-disable max-lines-per-function */
export function usePartiesColumns({
  partyType,
  currencyFilter = 'ALL',
  onEdit,
  onDelete,
  onOpenTimeline,
  onViewStatement,
}: UsePartiesColumnsProps): Array<Column<Party>> {
  const { t } = useTranslation();

  return useMemo(
    () => [
      {
        header: t('name'),
        accessor: (row: Party) => {
          const isMulti = hasMultipleActiveCurrencies(row);
          const isOppositeSign = classifyPartyBalance(row) === 'mixed_currency';
          return (
            <div className="flex items-center gap-3">
              <Avatar name={row.name} size="sm" />
              <div className="flex translate-y-[1px] flex-col items-start">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-bold leading-tight text-gray-900 dark:text-white">
                    {row.name}
                  </span>
                  <EntityInfoDot type="party" id={row.id} label={row.name} subType={partyType} />
                  {row.type === 'both' && (
                    <span
                      title="حساب مشترك (عميل ومورد معاً)"
                      className="rounded bg-violet-100 px-1.5 py-0.5 text-[10px] font-black text-violet-700 dark:bg-violet-900/40 dark:text-violet-300"
                    >
                      عميل ومورد
                    </span>
                  )}
                  {row.is_collectible === false && (
                    <span
                      title="حساب داخلي/غير تحصيلي — مستبعد من متابعة الديون"
                      className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-600 ring-1 ring-slate-200/80 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700"
                    >
                      غير تحصيلي
                    </span>
                  )}
                  {isOppositeSign ? (
                    <span
                      title="رصيد مدين بعملة ودائن بعملة أخرى — يتم الفصل بين العملتين بدقة"
                      className="inline-flex items-center gap-0.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-black text-amber-800 dark:bg-amber-900/40 dark:text-amber-300"
                    >
                      <AlertTriangle size={9} />
                      متعاكس العملات
                    </span>
                  ) : isMulti ? (
                    <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-black text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300">
                      SAR + YER
                    </span>
                  ) : null}
                </div>
                {(row.address || row.email) && (
                  <span className="line-clamp-1 text-[10px] font-medium text-slate-400">
                    {row.address || row.email}
                  </span>
                )}
              </div>
            </div>
          );
        },
        accessorKey: 'name',
        sortKey: 'name',
        align: 'right',
        width: '210px',
      },
      {
        header: t('phone'),
        accessor: (row: Party) =>
          row.phone ? (
            <div className="flex flex-col items-center gap-0.5">
              <a
                href={`tel:${row.phone}`}
                onClick={e => e.stopPropagation()}
                dir="ltr"
                className="inline-flex items-center gap-1 rounded-md border border-slate-200/80 bg-slate-50 px-2 py-0.5 font-mono text-xs font-bold text-slate-700 transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-200 dark:hover:border-blue-700 dark:hover:text-blue-300"
              >
                <Phone size={10} className="shrink-0 opacity-70" />
                <span>{row.phone}</span>
              </a>
              {row.phone_secondary && (
                <span dir="ltr" className="font-mono text-[10px] text-slate-400">
                  {row.phone_secondary}
                </span>
              )}
            </div>
          ) : (
            <span className="font-mono text-xs text-slate-300 dark:text-slate-600">—</span>
          ),
        accessorKey: 'phone',
        width: '145px',
        align: 'center',
      },
      {
        header: t('category'),
        accessor: (row: Party) => {
          const hasCustomCategory = Boolean(row.category);
          const label = row.category || t('general');
          return (
            <span
              title={label}
              className={cn(
                'inline-block max-w-[135px] truncate rounded-lg px-2 py-0.5 text-[10px] font-bold tracking-tighter',
                hasCustomCategory
                  ? 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200/70 dark:bg-indigo-950/40 dark:text-indigo-300 dark:ring-indigo-800/40'
                  : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
              )}
            >
              {label}
            </span>
          );
        },
        accessorKey: 'category',
        width: '145px',
        align: 'center',
      },
      {
        header: 'رصيد (ر.س SAR)',
        accessor: (row: Party) =>
          renderCurrencyBalanceCell({
            row,
            currency: 'SAR',
            onViewStatement,
            isHighlighted: currencyFilter === 'SAR',
          }),
        footer: (rows: Party[]) => renderCurrencyFooterTotal(rows, 'SAR'),
        accessorKey: 'sar_balance',
        sortKey: 'sar_balance',
        width: '150px',
        align: 'center',
      },
      {
        header: 'رصيد (ر.ي YER)',
        accessor: (row: Party) =>
          renderCurrencyBalanceCell({
            row,
            currency: 'YER',
            onViewStatement,
            isHighlighted: currencyFilter === 'YER',
          }),
        footer: (rows: Party[]) => renderCurrencyFooterTotal(rows, 'YER'),
        accessorKey: 'yer_balance',
        sortKey: 'yer_balance',
        width: '155px',
        align: 'center',
      },
      {
        header: t('status'),
        accessor: (row: Party) => {
          const isActive = (row.status ?? 'active') === 'active';
          return (
            <span
              className={cn(
                'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase',
                isActive
                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400'
                  : 'bg-rose-50 text-rose-700 dark:bg-rose-900/30 dark:text-rose-400'
              )}
            >
              <span
                className={cn(
                  'h-1.5 w-1.5 rounded-full',
                  isActive ? 'bg-emerald-500' : 'bg-rose-500'
                )}
              />
              {isActive ? t('active') : t('blocked')}
            </span>
          );
        },
        accessorKey: 'status',
        width: '85px',
        align: 'center',
      },
      {
        header: t('actions'),
        accessor: (row: Party) => (
          <div className="flex items-center justify-center gap-1">
            {hasValidWhatsAppPhone(resolveWhatsAppPhone(row.phone, row.name)) && (
              <button
                type="button"
                onClick={e => {
                  e.stopPropagation();
                  const targetPhone = resolveWhatsAppPhone(row.phone, row.name);
                  const activeCurrencies = getPartyActiveCurrencies(row);
                  const msg = buildWarmStatementGreeting({
                    partyName: row.name,
                    partyType,
                    isBalanceSummaryOnly: true,
                    isSeparateDualFiles: false,
                    currencies:
                      activeCurrencies.length > 0
                        ? activeCurrencies.map(c => ({
                            currency: c.currency,
                            // balances_by_currency uses (debit - credit); flip for suppliers so positive = owed TO supplier
                            finalBalance: partyType === 'supplier' ? -c.balance : c.balance,
                          }))
                        : [{ currency: 'SAR', finalBalance: 0 }],
                  });
                  shareTextViaWhatsApp(msg, targetPhone);
                }}
                className="rounded-lg border border-transparent p-1.5 text-emerald-600 transition-colors hover:border-emerald-200 hover:bg-emerald-50 dark:hover:border-emerald-800/50 dark:hover:bg-emerald-900/20"
                title="مراسلة عبر واتساب (بأرصدة كل عملة على حدة)"
              >
                <MessageCircle size={14} />
              </button>
            )}
            {onViewStatement && (
              <button
                type="button"
                onClick={e => {
                  e.stopPropagation();
                  const targetCurr =
                    currencyFilter === 'SAR' || currencyFilter === 'YER'
                      ? currencyFilter
                      : undefined;
                  onViewStatement(row, targetCurr);
                }}
                className="rounded-lg border border-transparent p-1.5 text-sky-600 transition-colors hover:border-sky-200 hover:bg-sky-50 dark:hover:border-sky-800/50 dark:hover:bg-sky-900/20"
                title="عرض كشف الحساب"
              >
                <FileText size={14} />
              </button>
            )}
            {partyType === 'customer' && (
              <button
                type="button"
                onClick={e => {
                  e.stopPropagation();
                  onOpenTimeline(row);
                }}
                className="rounded-lg border border-transparent p-1.5 text-purple-600 transition-colors hover:border-purple-200 hover:bg-purple-50 dark:hover:border-purple-800/50 dark:hover:bg-purple-900/20"
                title="تاريخ العميل"
              >
                <History size={14} />
              </button>
            )}
            <button
              type="button"
              onClick={e => {
                e.stopPropagation();
                onEdit(row);
              }}
              className="rounded-lg border border-transparent p-1.5 text-blue-600 transition-colors hover:border-blue-200 hover:bg-blue-50 dark:hover:border-blue-800/50 dark:hover:bg-blue-900/20"
              title={t('edit')}
            >
              <Edit size={14} />
            </button>
            <button
              type="button"
              onClick={e => {
                e.stopPropagation();
                if (window.confirm(t('confirm_delete'))) onDelete(row.id);
              }}
              className="rounded-lg border border-transparent p-1.5 text-rose-600 transition-colors hover:border-rose-200 hover:bg-rose-50 dark:hover:border-rose-800/50 dark:hover:bg-rose-900/20"
              title={t('delete')}
            >
              <Trash2 size={14} />
            </button>
          </div>
        ),
        width: '175px',
        align: 'center',
      },
    ],
    [t, partyType, currencyFilter, onEdit, onDelete, onOpenTimeline, onViewStatement]
  );
}
/* eslint-enable max-lines-per-function */

export default usePartiesColumns;
