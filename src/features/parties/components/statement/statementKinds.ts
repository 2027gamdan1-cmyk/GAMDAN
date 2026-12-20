import type { StatementMovement } from '../../service';
import type { PartyType } from '../../types';

export type StatementKindKey =
  | 'sales_invoice'
  | 'sales_return'
  | 'purchase_invoice'
  | 'purchase_return'
  | 'receipt_voucher'
  | 'payment_voucher'
  | 'expense'
  | 'reversal'
  | 'invoice_payment'
  | 'opening_balance'
  | 'other';

export interface StatementKind {
  key: StatementKindKey;
  label: string;
  /** Row background + right accent bar (screen). */
  rowClass: string;
  /** Small label chip next to the document title (screen). */
  chipClass: string;
  /** Solid dot used in the legend. */
  dotClass: string;
  /** Print / PDF colors (hex, applied inline). */
  printBg: string;
  printBar: string;
  printText: string;
}

const KINDS: Record<StatementKindKey, StatementKind> = {
  sales_invoice: {
    key: 'sales_invoice',
    label: 'فاتورة مبيعات',
    rowClass:
      'bg-sky-100 border-r-[4px] border-r-sky-600 dark:bg-sky-950/40 dark:border-r-sky-400',
    chipClass: 'bg-sky-600 text-white dark:bg-sky-500',
    dotClass: 'bg-sky-600',
    printBg: '#e0f2fe',
    printBar: '#0284c7',
    printText: '#075985',
  },
  sales_return: {
    key: 'sales_return',
    label: 'مرتجع مبيعات',
    rowClass:
      'bg-orange-100 border-r-[4px] border-r-orange-500 dark:bg-orange-950/40 dark:border-r-orange-400',
    chipClass: 'bg-orange-500 text-white',
    dotClass: 'bg-orange-500',
    printBg: '#ffedd5',
    printBar: '#f97316',
    printText: '#9a3412',
  },
  purchase_invoice: {
    key: 'purchase_invoice',
    label: 'فاتورة مشتريات',
    rowClass:
      'bg-indigo-100 border-r-[4px] border-r-indigo-600 dark:bg-indigo-950/40 dark:border-r-indigo-400',
    chipClass: 'bg-indigo-600 text-white dark:bg-indigo-500',
    dotClass: 'bg-indigo-600',
    printBg: '#e0e7ff',
    printBar: '#4f46e5',
    printText: '#3730a3',
  },
  purchase_return: {
    key: 'purchase_return',
    label: 'مرتجع مشتريات',
    rowClass:
      'bg-fuchsia-100 border-r-[4px] border-r-fuchsia-600 dark:bg-fuchsia-950/40 dark:border-r-fuchsia-400',
    chipClass: 'bg-fuchsia-600 text-white',
    dotClass: 'bg-fuchsia-600',
    printBg: '#fae8ff',
    printBar: '#c026d3',
    printText: '#86198f',
  },
  receipt_voucher: {
    key: 'receipt_voucher',
    label: 'سند قبض',
    rowClass:
      'bg-emerald-100 border-r-[4px] border-r-emerald-600 dark:bg-emerald-950/40 dark:border-r-emerald-400',
    chipClass: 'bg-emerald-600 text-white dark:bg-emerald-500',
    dotClass: 'bg-emerald-600',
    printBg: '#d1fae5',
    printBar: '#059669',
    printText: '#065f46',
  },
  payment_voucher: {
    key: 'payment_voucher',
    label: 'سند صرف',
    rowClass:
      'bg-rose-100 border-r-[4px] border-r-rose-600 dark:bg-rose-950/40 dark:border-r-rose-400',
    chipClass: 'bg-rose-600 text-white dark:bg-rose-500',
    dotClass: 'bg-rose-600',
    printBg: '#ffe4e6',
    printBar: '#e11d48',
    printText: '#9f1239',
  },
  expense: {
    key: 'expense',
    label: 'مصروف محمّل',
    rowClass:
      'bg-violet-100 border-r-[4px] border-r-violet-600 dark:bg-violet-950/40 dark:border-r-violet-400',
    chipClass: 'bg-violet-600 text-white dark:bg-violet-500',
    dotClass: 'bg-violet-600',
    printBg: '#ede9fe',
    printBar: '#7c3aed',
    printText: '#5b21b6',
  },
  reversal: {
    key: 'reversal',
    label: 'قيد عكسي / إلغاء',
    rowClass:
      'bg-stone-100 border-r-[4px] border-r-stone-500 dark:bg-stone-900/50 dark:border-r-stone-400',
    chipClass: 'bg-stone-600 text-white dark:bg-stone-500',
    dotClass: 'bg-stone-500',
    printBg: '#f5f5f4',
    printBar: '#78716c',
    printText: '#44403c',
  },
  invoice_payment: {
    key: 'invoice_payment',
    label: 'سداد فاتورة',
    rowClass:
      'bg-teal-100 border-r-[4px] border-r-teal-600 dark:bg-teal-950/40 dark:border-r-teal-400',
    chipClass: 'bg-teal-600 text-white dark:bg-teal-500',
    dotClass: 'bg-teal-600',
    printBg: '#ccfbf1',
    printBar: '#0d9488',
    printText: '#115e59',
  },
  opening_balance: {
    key: 'opening_balance',
    label: 'رصيد افتتاحي',
    rowClass:
      'bg-amber-100 border-r-[4px] border-r-amber-500 dark:bg-amber-950/40 dark:border-r-amber-400',
    chipClass: 'bg-amber-500 text-white',
    dotClass: 'bg-amber-500',
    printBg: '#fef3c7',
    printBar: '#f59e0b',
    printText: '#92400e',
  },
  other: {
    key: 'other',
    label: 'قيد / تسوية',
    rowClass:
      'bg-slate-200 border-r-[4px] border-r-slate-500 dark:bg-slate-800/70 dark:border-r-slate-400',
    chipClass: 'bg-slate-600 text-white dark:bg-slate-500',
    dotClass: 'bg-slate-500',
    printBg: '#f1f5f9',
    printBar: '#64748b',
    printText: '#334155',
  },
};

export const STATEMENT_KIND_LEGEND_ORDER: Record<PartyType, StatementKindKey[]> = {
  customer: [
    'sales_invoice',
    'sales_return',
    'receipt_voucher',
    'payment_voucher',
    'expense',
    'reversal',
    'invoice_payment',
    'opening_balance',
    'other',
  ],
  supplier: [
    'purchase_invoice',
    'purchase_return',
    'payment_voucher',
    'receipt_voucher',
    'expense',
    'reversal',
    'invoice_payment',
    'opening_balance',
    'other',
  ],
  both: [
    'sales_invoice',
    'sales_return',
    'purchase_invoice',
    'purchase_return',
    'receipt_voucher',
    'payment_voucher',
    'expense',
    'reversal',
    'invoice_payment',
    'opening_balance',
    'other',
  ],
  all: [
    'sales_invoice',
    'sales_return',
    'purchase_invoice',
    'purchase_return',
    'receipt_voucher',
    'payment_voucher',
    'expense',
    'reversal',
    'invoice_payment',
    'opening_balance',
    'other',
  ],
  employee: [
    'payment_voucher',
    'receipt_voucher',
    'opening_balance',
    'other',
  ],
};

const KIND_BY_KEY = new Map<StatementKindKey, StatementKind>(
  Object.entries(KINDS) as Array<[StatementKindKey, StatementKind]>
);

export function getStatementKindByKey(key: StatementKindKey): StatementKind {
  return KIND_BY_KEY.get(key) ?? KINDS.other;
}

type KindRow = Pick<
  StatementMovement,
  'debit' | 'credit' | 'type' | 'reference_type' | 'operation_type'
>;

function classifyInvoiceKind(
  isPurchase: boolean,
  partyType: PartyType,
  debit: number,
  credit: number
): StatementKind {
  const isPaymentLeg =
    partyType === 'supplier' ? debit > 0 && credit === 0 : credit > 0 && debit === 0;
  if (isPaymentLeg) return KINDS.invoice_payment;
  return isPurchase ? KINDS.purchase_invoice : KINDS.sales_invoice;
}

/**
 * Classifies a statement movement into one visual kind (sales invoice, return,
 * receipt voucher, payment voucher...) so each operation type gets its own color.
 */
export function getStatementKind(row: KindRow, partyType: PartyType = 'customer'): StatementKind {
  const ref = (row.reference_type ?? '').toLowerCase();
  const typ = row.type.toLowerCase();
  const op = (row.operation_type ?? '').toLowerCase();
  const all = `${ref} ${typ} ${op}`;
  const has = (...words: string[]): boolean => words.some(w => all.includes(w));

  if (has('opening', 'افتتاح', 'رصيد سابق', 'رصيد ما قبل', 'رصيد مرحل')) return KINDS.opening_balance;
  if (has('void', 'reversal', 'عكسي', 'إلغاء')) return KINDS.reversal;
  if (has('expense', 'مصروف')) return KINDS.expense;
  const isPurchase = has('purchase', 'مشتريات', 'شراء');
  if (has('return', 'مرتجع')) {
    return isPurchase ? KINDS.purchase_return : KINDS.sales_return;
  }
  if (has('invoice', 'فاتورة', 'sale', 'مبيعات')) {
    return classifyInvoiceKind(isPurchase, partyType, row.debit, row.credit);
  }
  if (has('receipt', 'قبض')) return KINDS.receipt_voucher;
  if (has('payment', 'صرف', 'دفع', 'bond', 'voucher', 'سند')) return KINDS.payment_voucher;
  return KINDS.other;
}
