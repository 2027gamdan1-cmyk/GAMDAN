/* eslint-disable max-lines-per-function, complexity */
import React, { useState, useMemo, useEffect } from 'react';
import {
  Phone,
  FileText,
  MessageCircle,
  History,
  Edit,
  Trash2,
  AlertTriangle,
  Users,
  ChevronRight,
  ChevronLeft,
  RotateCcw,
  MapPin,
} from 'lucide-react';
import type { Party, PartyCurrencyFilter, PartyType } from '../types';
import Avatar from '../../../ui/base/Avatar';
import { formatCurrency, cn } from '../../../core/utils';
import { useTranslation } from '../../../lib/hooks/useTranslation';
import { hasValidWhatsAppPhone, resolveWhatsAppPhone } from '@/core/utils/whatsapp';
import { shareTextViaWhatsApp } from '@/core/utils/shareUtils';
import { buildWarmStatementGreeting } from '@/core/utils/whatsappGreeting';
import { EntityInfoDot } from '../../entity-inspector';
import { useAccompanyingInfoStore } from '../../accompanying-info';
import {
  classifyPartyBalance,
  getPartyActiveCurrencies,
  getPartyCurrencyBalance,
  hasMultipleActiveCurrencies,
  PARTY_BALANCE_EPSILON,
} from '../services/partyStatementService';

interface PartiesCardsViewProps {
  partyType: PartyType;
  parties: Party[];
  isLoading: boolean;
  currencyFilter: PartyCurrencyFilter;
  isFiltered?: boolean;
  onResetFilters?: () => void;
  onEdit: (party: Party) => void;
  onDelete?: (partyId: string) => void;
  onOpenTimeline?: (party: Party) => void;
  onViewStatement?: (party: Party, currencyCode?: string) => void;
}

const PAGE_SIZE_OPTIONS = [12, 24, 48, 96] as const;

export const PartiesCardsView: React.FC<PartiesCardsViewProps> = ({
  partyType,
  parties,
  isLoading,
  currencyFilter,
  isFiltered = false,
  onResetFilters,
  onEdit,
  onDelete,
  onOpenTimeline,
  onViewStatement,
}) => {
  const { t } = useTranslation();
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(24);

  useEffect(() => {
    setCurrentPage(1);
  }, [parties.length, pageSize, partyType]);

  const totalCount = parties.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const startIndex = (safePage - 1) * pageSize;
  const endIndex = Math.min(startIndex + pageSize, totalCount);

  const visibleParties = useMemo(
    () => parties.slice(startIndex, endIndex),
    [parties, startIndex, endIndex]
  );

  const pageNumbers = useMemo(() => {
    const pages: number[] = [];
    const maxButtons = 5;
    let start = Math.max(1, safePage - 2);
    const end = Math.min(totalPages, start + maxButtons - 1);
    start = Math.max(1, end - maxButtons + 1);
    for (let i = start; i <= end; i += 1) {
      pages.push(i);
    }
    return pages;
  }, [safePage, totalPages]);

  if (isLoading) {
    return (
      <div
        data-testid="parties-cards-skeleton"
        className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3"
      >
        {Array.from({ length: 6 }).map((_, idx) => (
          <div
            key={idx}
            className="h-52 animate-pulse rounded-xl border border-slate-200/80 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="mb-3 flex items-center gap-3">
              <div className="h-10 w-10 rounded-full bg-slate-200 dark:bg-slate-800" />
              <div className="flex-1 space-y-1.5">
                <div className="h-4 w-2/3 rounded bg-slate-200 dark:bg-slate-800" />
                <div className="h-3 w-1/3 rounded bg-slate-100 dark:bg-slate-800/70" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="h-16 rounded-lg bg-slate-100 dark:bg-slate-800/60" />
              <div className="h-16 rounded-lg bg-slate-100 dark:bg-slate-800/60" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (totalCount === 0) {
    return (
      <div className="flex min-h-[300px] flex-col items-center justify-center rounded-xl border border-slate-200/80 bg-white p-8 text-center shadow-2xs dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400 dark:bg-slate-800 dark:text-slate-500">
          <Users size={24} />
        </div>
        <h3 className="text-sm font-black text-slate-800 dark:text-slate-100">
          {partyType === 'customer'
            ? 'لا يوجد عملاء مطابقون لمعايير البحث أو الفلترة'
            : partyType === 'supplier'
              ? 'لا يوجد موردون مطابقون لمعايير البحث أو الفلترة'
              : 'لا توجد سجلات مطابقة'}
        </h3>
        <p className="mt-1 text-xs font-medium text-slate-500 dark:text-slate-400">
          جرّب تعديل كلمات البحث أو إعادة ضبط الفلاتر لعرض جميع السجلات.
        </p>
        {isFiltered && onResetFilters && (
          <button
            type="button"
            onClick={onResetFilters}
            className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-bold text-white shadow-sm transition-colors hover:bg-blue-700"
          >
            <RotateCcw size={13} />
            <span>إعادة ضبط الفلاتر</span>
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div
        data-testid="parties-cards-grid"
        className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3"
      >
        {visibleParties.map(party => {
          const isActive = (party.status ?? 'active') === 'active';
          const cls = classifyPartyBalance(party);
          const isOppositeSign = cls === 'mixed_currency';
          const isMulti = hasMultipleActiveCurrencies(party);
          const sarBal = getPartyCurrencyBalance(party, 'SAR');
          const yerBal = getPartyCurrencyBalance(party, 'YER');

          const accentBarClass = !isActive
            ? 'bg-rose-500'
            : isOppositeSign
              ? 'bg-amber-500'
              : cls === 'debtor'
                ? 'bg-emerald-500'
                : cls === 'creditor'
                  ? 'bg-rose-500'
                  : 'bg-slate-300 dark:bg-slate-700';

          const renderBalanceTile = (currency: 'SAR' | 'YER', amount: number) => {
            const hasBalance = Math.abs(amount) > PARTY_BALANCE_EPSILON;
            const isDebit = amount > 0;
            const isHighlighted = currencyFilter === currency;

            return (
              <button
                type="button"
                onClick={e => {
                  e.stopPropagation();
                  onViewStatement?.(party, currency);
                }}
                disabled={!onViewStatement}
                title={`عرض كشف حساب ${party.name} بعملة ${currency}`}
                className={cn(
                  'flex flex-col items-start justify-between rounded-lg border px-2.5 py-2 text-right transition-all',
                  !hasBalance
                    ? 'border-slate-200/70 bg-slate-50/60 hover:bg-slate-100/80 dark:border-slate-800 dark:bg-slate-800/40 dark:hover:bg-slate-800'
                    : isDebit
                      ? 'border-emerald-200/80 bg-emerald-50/70 hover:bg-emerald-100/70 dark:border-emerald-800/40 dark:bg-emerald-950/30 dark:hover:bg-emerald-950/50'
                      : 'border-rose-200/80 bg-rose-50/70 hover:bg-rose-100/70 dark:border-rose-800/40 dark:bg-rose-950/30 dark:hover:bg-rose-950/50',
                  isHighlighted && 'ring-2 ring-blue-500/50',
                  onViewStatement ? 'cursor-pointer' : 'cursor-default'
                )}
              >
                <div className="flex w-full items-center justify-between gap-1">
                  <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400">
                    {currency === 'SAR' ? 'سعودي (SAR)' : 'يمني (YER)'}
                  </span>
                  <span
                    className={cn(
                      'rounded px-1 py-0.5 text-[10px] font-black',
                      !hasBalance
                        ? 'bg-slate-200/70 text-slate-500 dark:bg-slate-700 dark:text-slate-400'
                        : isDebit
                          ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300'
                          : 'bg-rose-100 text-rose-700 dark:bg-rose-900/50 dark:text-rose-300'
                    )}
                  >
                    {!hasBalance ? 'مسوّى' : isDebit ? 'عليه' : 'له'}
                  </span>
                </div>
                <span
                  dir="ltr"
                  className={cn(
                    'mt-1 w-full truncate text-left font-mono text-sm font-black tracking-tight',
                    !hasBalance
                      ? 'text-slate-400 dark:text-slate-500'
                      : isDebit
                        ? 'text-emerald-700 dark:text-emerald-300'
                        : 'text-rose-700 dark:text-rose-300'
                  )}
                >
                  {hasBalance ? formatCurrency(Math.abs(amount), currency) : '0.00'}
                </span>
              </button>
            );
          };

          return (
            <div
              key={party.id}
              data-testid={`party-card-${party.id}`}
              onClick={() => {
                const store = useAccompanyingInfoStore.getState();
                if (store.isOpen) {
                  store.setTarget({
                    type: partyType === 'supplier' ? 'supplier' : 'customer',
                    id: party.id,
                    title: party.name,
                  });
                }
              }}
              onDoubleClick={() => onEdit(party)}
              className="group flex flex-col overflow-hidden rounded-xl border border-slate-200/85 bg-white shadow-2xs transition-all hover:border-blue-300/80 hover:shadow-md dark:border-slate-800 dark:bg-slate-900 dark:hover:border-blue-700/70"
            >
              {/* Top Accent Strip */}
              <div className={cn('h-1 w-full', accentBarClass)} />

              <div className="flex flex-1 flex-col gap-2.5 p-3">
                {/* Card Header */}
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 flex-1 items-center gap-2.5">
                    <Avatar name={party.name} size="sm" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1">
                        <h3
                          title={party.name}
                          className="line-clamp-1 text-sm font-black text-slate-900 dark:text-white"
                        >
                          {party.name}
                        </h3>
                        <EntityInfoDot
                          type="party"
                          id={party.id}
                          label={party.name}
                          subType={partyType}
                        />
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1">
                        <span
                          className={cn(
                            'rounded px-1.5 py-0.5 text-[10px] font-bold',
                            party.category
                              ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-300'
                              : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                          )}
                        >
                          {party.category || t('general')}
                        </span>
                        {party.type === 'both' && (
                          <span className="rounded bg-violet-100 px-1.5 py-0.5 text-[10px] font-black text-violet-700 dark:bg-violet-900/40 dark:text-violet-300">
                            عميل ومورد
                          </span>
                        )}
                        {party.is_collectible === false && (
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-600 ring-1 ring-slate-200/80 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700">
                            غير تحصيلي
                          </span>
                        )}
                        {isOppositeSign ? (
                          <span className="inline-flex items-center gap-0.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-black text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
                            <AlertTriangle size={9} />
                            متعاكس العملات
                          </span>
                        ) : isMulti ? (
                          <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-black text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300">
                            SAR + YER
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </div>

                  <span
                    className={cn(
                      'inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold',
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
                </div>

                {/* Contact Details */}
                <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                  {party.phone ? (
                    <a
                      href={`tel:${party.phone}`}
                      onClick={e => e.stopPropagation()}
                      dir="ltr"
                      className="inline-flex items-center gap-1 rounded-md bg-slate-100/80 px-2 py-0.5 font-mono font-bold text-slate-700 transition-colors hover:bg-blue-50 hover:text-blue-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:text-blue-300"
                    >
                      <Phone size={10} />
                      <span>{party.phone}</span>
                      {party.phone_secondary ? (
                        <span className="text-[10px] font-normal text-slate-400">
                          / {party.phone_secondary}
                        </span>
                      ) : null}
                    </a>
                  ) : (
                    <span className="text-[10px] text-slate-400">بدون رقم هاتف</span>
                  )}

                  {(party.address || party.email) && (
                    <span className="inline-flex max-w-[160px] items-center gap-1 truncate text-[10px]">
                      <MapPin size={10} className="shrink-0 opacity-70" />
                      <span className="truncate">{party.address || party.email}</span>
                    </span>
                  )}
                </div>

                {/* Strict Per-Currency Balances */}
                <div className="mt-auto grid grid-cols-2 gap-2">
                  {renderBalanceTile('SAR', sarBal)}
                  {renderBalanceTile('YER', yerBal)}
                </div>
              </div>

              {/* Card Action Footer */}
              <div className="flex items-center justify-between gap-1.5 border-t border-slate-100 bg-slate-50/70 px-3 py-1.5 dark:border-slate-800 dark:bg-slate-800/40">
                {onViewStatement ? (
                  <button
                    type="button"
                    onClick={e => {
                      e.stopPropagation();
                      const targetCurr =
                        currencyFilter === 'SAR' || currencyFilter === 'YER'
                          ? currencyFilter
                          : undefined;
                      onViewStatement(party, targetCurr);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-sky-50 px-2.5 py-1 text-[11px] font-bold text-sky-700 transition-colors hover:bg-sky-100 dark:bg-sky-950/40 dark:text-sky-300 dark:hover:bg-sky-900/50"
                  >
                    <FileText size={12} />
                    <span>كشف حساب</span>
                  </button>
                ) : (
                  <span />
                )}

                <div className="flex items-center gap-0.5">
                  {hasValidWhatsAppPhone(resolveWhatsAppPhone(party.phone, party.name)) && (
                    <button
                      type="button"
                      onClick={e => {
                        e.stopPropagation();
                        const targetPhone = resolveWhatsAppPhone(party.phone, party.name);
                        const activeCurrencies = getPartyActiveCurrencies(party);
                        const msg = buildWarmStatementGreeting({
                          partyName: party.name,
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
                      className="rounded-lg p-1.5 text-emerald-600 transition-colors hover:bg-emerald-50 dark:hover:bg-emerald-900/20"
                      title="مراسلة عبر واتساب (بأرصدة كل عملة على حدة)"
                    >
                      <MessageCircle size={14} />
                    </button>
                  )}
                  {partyType === 'customer' && onOpenTimeline && (
                    <button
                      type="button"
                      onClick={e => {
                        e.stopPropagation();
                        onOpenTimeline(party);
                      }}
                      className="rounded-lg p-1.5 text-purple-600 transition-colors hover:bg-purple-50 dark:hover:bg-purple-900/20"
                      title="تاريخ العميل"
                    >
                      <History size={14} />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={e => {
                      e.stopPropagation();
                      onEdit(party);
                    }}
                    className="rounded-lg p-1.5 text-blue-600 transition-colors hover:bg-blue-50 dark:hover:bg-blue-900/20"
                    title={t('edit')}
                  >
                    <Edit size={14} />
                  </button>
                  {onDelete && (
                    <button
                      type="button"
                      onClick={e => {
                        e.stopPropagation();
                        if (window.confirm(t('confirm_delete'))) onDelete(party.id);
                      }}
                      className="rounded-lg p-1.5 text-rose-600 transition-colors hover:bg-rose-50 dark:hover:bg-rose-900/20"
                      title={t('delete')}
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Pagination Bar */}
      <div
        data-testid="parties-cards-pagination"
        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-white px-3 py-2 text-xs font-bold text-slate-600 shadow-2xs dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
      >
        <div className="flex items-center gap-3">
          <span>
            عرض{' '}
            <span className="font-mono text-slate-900 dark:text-white">
              {startIndex + 1}–{endIndex}
            </span>{' '}
            من{' '}
            <span className="font-mono text-slate-900 dark:text-white">{totalCount}</span>
          </span>

          <div className="flex items-center gap-1.5">
            <span className="text-[11px] text-slate-400">بطاقات بالصفحة:</span>
            <select
              aria-label="عدد البطاقات في الصفحة"
              value={pageSize}
              onChange={e => setPageSize(Number(e.target.value))}
              className="cursor-pointer rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-xs font-bold text-slate-700 outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              {PAGE_SIZE_OPTIONS.map(opt => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>
        </div>

        {totalPages > 1 && (
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700"
            >
              <ChevronRight size={13} />
              <span>السابق</span>
            </button>

            {pageNumbers.map(num => (
              <button
                key={num}
                type="button"
                onClick={() => setCurrentPage(num)}
                className={cn(
                  'h-7 min-w-[28px] rounded-lg px-2 font-mono text-[11px] font-bold transition-colors',
                  safePage === num
                    ? 'bg-blue-600 text-white shadow-2xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                )}
              >
                {num}
              </button>
            ))}

            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700"
            >
              <span>التالي</span>
              <ChevronLeft size={13} />
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
/* eslint-enable max-lines-per-function, complexity */

export default PartiesCardsView;
