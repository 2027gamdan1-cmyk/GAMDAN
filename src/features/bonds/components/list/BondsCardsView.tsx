import type { FC } from 'react';
import {
  ArrowDownCircle,
  ArrowRightLeft,
  ArrowUpCircle,
  Calendar,
  Download,
  Eye,
  FileText,
  MessageCircle,
  Printer,
  Trash2,
  User,
} from 'lucide-react';
import type { Bond } from '../../types';
import { cn, formatCurrency } from '../../../../core/utils';
import { CardActionsMenu } from '../../../../ui/common/CardActionsMenu';
import { formatBondTransferRoute } from '../../utils/bondTransferRoute';

interface BondsCardsViewProps {
  bonds: Bond[];
  onPreviewBond?: ((bond: Bond) => void) | undefined;
  onPrintBond?: ((bond: Bond) => void) | undefined;
  onWhatsAppShare: (bond: Bond) => void;
  onExport: (bond: Bond) => void;
  onDelete: (id: string, number: string) => void;
}

const getBondCardTheme = (type: Bond['type']): {
  bar: string;
  border: string;
  iconBg: string;
  amountCls: string;
  sign: string;
  label: string;
} => {
  if (type === 'receipt') {
    return {
      bar: 'from-emerald-500 via-teal-500 to-green-500',
      border: 'border-emerald-200/80 hover:border-emerald-400 dark:border-emerald-900/50',
      iconBg: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300',
      amountCls: 'text-emerald-700 dark:text-emerald-400',
      sign: '+',
      label: 'قبض',
    };
  }
  if (type === 'transfer') {
    return {
      bar: 'from-indigo-500 via-blue-500 to-cyan-500',
      border: 'border-indigo-200/80 hover:border-indigo-400 dark:border-indigo-900/50',
      iconBg: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300',
      amountCls: 'text-indigo-700 dark:text-indigo-400',
      sign: '⇄',
      label: 'تحويل',
    };
  }
  return {
    bar: 'from-rose-600 via-red-500 to-pink-500',
    border: 'border-rose-200/80 hover:border-rose-400 dark:border-rose-900/50',
    iconBg: 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300',
    amountCls: 'text-rose-700 dark:text-rose-400',
    sign: '-',
    label: 'صرف',
  };
};

const BondCard: FC<{
  bond: Bond;
  onPreviewBond?: ((bond: Bond) => void) | undefined;
  onPrintBond?: ((bond: Bond) => void) | undefined;
  onWhatsAppShare: (bond: Bond) => void;
  onExport: (bond: Bond) => void;
  onDelete: (id: string, number: string) => void;
}> = ({ bond, onPreviewBond, onPrintBond, onWhatsAppShare, onExport, onDelete }) => {
  const theme = getBondCardTheme(bond.type);
  const Icon =
    bond.type === 'receipt'
      ? ArrowDownCircle
      : bond.type === 'transfer'
        ? ArrowRightLeft
        : ArrowUpCircle;

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => { onPreviewBond?.(bond); }}
      onKeyDown={e => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onPreviewBond?.(bond);
        }
      }}
      className={cn(
        'group flex cursor-pointer flex-col justify-between overflow-hidden rounded-xl border bg-[var(--app-surface)] shadow-xs transition-all hover:-translate-y-0.5 hover:shadow-md',
        theme.border
      )}
    >
      <div className={`h-1.5 w-full bg-gradient-to-l ${theme.bar}`} />

      <div className="flex flex-1 flex-col gap-1.5 p-2 sm:p-3">
        <div className="flex items-center justify-between gap-1">
          <span className={cn('inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[10px] font-black', theme.iconBg)}>
            <Icon size={11} />
            {theme.label}
          </span>
          <span className="inline-flex items-center gap-0.5 truncate font-mono text-[10px] font-bold text-slate-500 dark:text-slate-400">
            <FileText size={10} className="hidden sm:inline" />
            {bond.payment_number}
          </span>
        </div>

        <div className="flex items-center gap-1 text-slate-900 dark:text-white">
          <User size={11} className="hidden shrink-0 text-slate-400 sm:inline" />
          <h4 className="line-clamp-1 text-[11px] font-extrabold sm:text-[13px]">
            {bond.type === 'transfer'
              ? formatBondTransferRoute(bond)
              : bond.party_name || bond.counterparty_account_name || bond.account_name}
          </h4>
        </div>

        <p className="line-clamp-1 text-[10px] font-semibold text-slate-500 dark:text-slate-400 sm:text-xs">
          {bond.type === 'transfer'
            ? bond.description && bond.description.trim() !== formatBondTransferRoute(bond)
              ? bond.description
              : `سند تحويل رقم ${bond.payment_number}`
            : bond.description || formatBondTransferRoute(bond) || 'بدون بيان'}
        </p>

        <div className="mt-auto pt-0.5">
          <span
            dir="ltr"
            className={cn('block truncate text-right font-mono text-xs font-black tracking-tight sm:text-base', theme.amountCls)}
          >
            {theme.sign}
            {formatCurrency(bond.amount, bond.currency_code)}
          </span>
          {bond.settlement_currency_code &&
            bond.settlement_currency_code.toUpperCase().trim() !== (bond.currency_code || 'SAR').toUpperCase().trim() &&
            typeof bond.settlement_amount === 'number' && (
              <span className="block truncate text-right font-mono text-[10px] font-bold text-indigo-600 dark:text-indigo-400">
                تسوية: {formatCurrency(bond.settlement_amount, bond.settlement_currency_code)}
              </span>
            )}
        </div>
      </div>

      <div
        className="flex items-center justify-between gap-1 border-t border-[var(--app-border)]/70 bg-slate-50/70 px-1.5 py-1.5 dark:bg-slate-900/50 sm:px-3"
        onClick={e => { e.stopPropagation(); }}
      >
        <span className="inline-flex items-center gap-0.5 truncate font-mono text-[10px] font-bold text-slate-500 dark:text-slate-400">
          <Calendar size={10} className="hidden sm:inline" />
          {bond.date}
        </span>

        <div data-card-actions="" className="flex shrink-0 items-center gap-0.5 sm:gap-1">
        <CardActionsMenu title={bond.payment_number} actions={[
            ...(onPreviewBond ? [{ label: 'معاينة السند', icon: <Eye size={16} />, onClick: () => { onPreviewBond(bond); } }] : []),
            { label: 'إرسال عبر واتساب', icon: <MessageCircle size={16} />, onClick: () => { onWhatsAppShare(bond); } },
            { label: 'طباعة السند', icon: <Printer size={16} />, onClick: () => { (onPrintBond ?? onPreviewBond)?.(bond); } },
            { label: 'تصدير إكسل', icon: <Download size={16} />, onClick: () => { onExport(bond); } },
            { label: 'حذف السند', icon: <Trash2 size={16} />, danger: true, onClick: () => { onDelete(bond.id, bond.payment_number); } },
          ]} />
          {onPreviewBond && (
            <button
              type="button"
              onClick={() => { onPreviewBond(bond); }}
              className="hidden rounded-md p-1 text-slate-500 hover:bg-blue-50 hover:text-blue-600 sm:inline-flex"
              title="معاينة السند"
            >
              <Eye size={13} />
            </button>
          )}
          <button
            type="button"
            onClick={() => { onWhatsAppShare(bond); }}
            className="rounded-md bg-emerald-50 p-1 text-emerald-600 hover:bg-emerald-600 hover:text-white dark:bg-emerald-950/40 dark:text-emerald-400"
            title="إرسال عبر واتساب"
          >
            <MessageCircle size={12} />
          </button>
          <button
            type="button"
            onClick={() => { (onPrintBond ?? onPreviewBond)?.(bond); }}
            className="rounded-md bg-indigo-50 p-1 text-indigo-600 hover:bg-indigo-600 hover:text-white dark:bg-indigo-950/40 dark:text-indigo-400"
            title="طباعة السند"
          >
            <Printer size={12} />
          </button>
          <button
            type="button"
            onClick={() => { onExport(bond); }}
            className="hidden rounded-md p-1 text-slate-500 hover:bg-slate-200 hover:text-slate-800 sm:inline-flex"
            title="تصدير إكسل"
          >
            <Download size={13} />
          </button>
          <button
            type="button"
            onClick={() => { onDelete(bond.id, bond.payment_number); }}
            className="rounded-md p-1 text-rose-500 hover:bg-rose-50 hover:text-rose-600 dark:text-rose-400"
            title="حذف السند"
          >
            <Trash2 size={12} />
          </button>
        </div>
      </div>
    </div>
  );
};

export const BondsCardsView: FC<BondsCardsViewProps> = ({
  bonds,
  onPreviewBond,
  onPrintBond,
  onWhatsAppShare,
  onExport,
  onDelete,
}) => (
  <div className="animate-in fade-in slide-in-from-bottom-2 grid grid-cols-2 sm:grid-cols-3 gap-1.5 duration-300 sm:gap-3.5">
    {bonds.map(bond => (
      <BondCard
        key={bond.id}
        bond={bond}
        onPreviewBond={onPreviewBond}
        onPrintBond={onPrintBond}
        onWhatsAppShare={onWhatsAppShare}
        onExport={onExport}
        onDelete={onDelete}
      />
    ))}
  </div>
);

export default BondsCardsView;
