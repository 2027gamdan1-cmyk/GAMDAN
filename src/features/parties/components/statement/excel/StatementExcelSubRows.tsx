import type React from 'react';
import { cn, formatCurrency } from '@/core/utils';
import type { StatementMovement, StatementTransactionDetails } from '../../../service';
import { formatStatementNumber, type ExcelDensityStyles } from './statementExcelHelpers';

type SemanticTone = 'emerald' | 'rose';

interface SubRowSpec {
  key: string;
  tag: string;
  colB: string;
  colBMono?: boolean;
  colC: string;
  colCMono?: boolean;
  currency: string;
  description: string;
  statusText: string;
  debitText: string;
  creditText: string;
  // Classic detailed statement columns:
  movementNote?: string;
  qtyText?: string;
  unitPriceText?: string;
  lineTotalText?: string;
  isSummaryBar?: boolean;
}

const PAYMENT_METHOD_LABELS = new Map<string, string>([
  ['cash', 'نقداً'],
  ['bank', 'تحويل بنكي'],
  ['bank_transfer', 'تحويل بنكي'],
  ['transfer', 'حوالة / تحويل'],
  ['check', 'شيك'],
  ['cheque', 'شيك'],
  ['card', 'بطاقة / شبكة'],
  ['pos', 'نقطة بيع'],
]);

function nonEmpty(val: string | null | undefined): string {
  return typeof val === 'string' && val.trim().length > 0 ? val.trim() : '';
}

function firstNonEmpty(fallback: string, ...vals: Array<string | null | undefined>): string {
  for (const v of vals) {
    const clean = nonEmpty(v);
    if (clean.length > 0) return clean;
  }
  return fallback;
}

function formatMethodLabel(method: string | undefined): string {
  const clean = nonEmpty(method);
  if (clean.length === 0) return 'سند مالي';
  return PAYMENT_METHOD_LABELS.get(clean.toLowerCase()) ?? clean;
}

function resolveAmountPair(
  amount: number,
  currency: string,
  isDebitParent: boolean,
  isCreditParent: boolean
): { debitText: string; creditText: string } {
  const formatted = formatCurrency(amount, currency);
  return {
    debitText: isDebitParent ? formatted : '—',
    creditText: isCreditParent ? formatted : '—',
  };
}

function buildInvoiceSpecs(
  row: StatementMovement,
  details: StatementTransactionDetails,
  currency: string
): SubRowSpec[] {
  const isDebitParent = row.debit > 0;
  const isCreditParent = !isDebitParent && row.credit > 0;
  const items = details.items ?? [];

  const specs: SubRowSpec[] = items.map((item, idx) => {
    const code = firstNonEmpty('', item.part_number, item.sku);
    const discount = item.discount_amount ?? 0;
    const amounts = resolveAmountPair(item.total_amount, currency, isDebitParent, isCreditParent);
    const noteParts: string[] = [];
    if (code) noteParts.push(code);
    if (discount > 0) noteParts.push(`خصم ${formatStatementNumber(discount)}`);

    return {
      key: firstNonEmpty(`${row.id}-it-${String(idx)}`, item.id),
      tag: 'صنف',
      colB: code || '—',
      colBMono: true,
      colC: `${String(item.quantity)} × ${formatCurrency(item.unit_price, currency)}`,
      colCMono: true,
      currency,
      description: item.item_name,
      statusText: discount > 0 ? `خصم: ${formatCurrency(discount, currency)}` : '—',
      debitText: amounts.debitText,
      creditText: amounts.creditText,
      movementNote: noteParts.join(' • '),
      qtyText: formatStatementNumber(item.quantity),
      unitPriceText: formatStatementNumber(item.unit_price),
      lineTotalText: formatStatementNumber(item.total_amount),
    };
  });

  const note = nonEmpty(details.notes);
  if (note.length > 0) {
    specs.push({
      key: `${row.id}-inv-note`,
      tag: 'ملاحظة',
      colB: '—',
      colC: 'بيان الفاتورة',
      currency,
      description: note,
      statusText: '—',
      debitText: '—',
      creditText: '—',
      movementNote: 'ملاحظة الفاتورة',
    });
  }

  // Classic invoice footer sub-row (matching "المتبقي: 740.00 | [ التاريخ: 2020/07/02 ]")
  if (items.length > 0) {
    const dateStr = row.date ? row.date.replace(/-/g, '/') : '';
    const remaining =
      typeof row.remaining_amount === 'number'
        ? row.remaining_amount
        : row.payment_status === 'paid'
          ? 0
          : Math.max(Number(row.debit) || 0, Number(row.credit) || 0);
    const summaryLabel =
      remaining > 0.005
        ? `المتبقي: ${formatStatementNumber(remaining)}${dateStr ? `  |  [ التاريخ: ${dateStr} ]` : ''}`
        : `مسدد بالكامل (خالص)${dateStr ? `  |  [ التاريخ: ${dateStr} ]` : ''}`;

    specs.push({
      key: `${row.id}-inv-remaining`,
      tag: 'ملخص',
      colB: '—',
      colC: '—',
      currency,
      description: summaryLabel,
      statusText: '—',
      debitText: '—',
      creditText: '—',
      isSummaryBar: true,
    });
  }

  return specs;
}

function buildBondSummarySpec(
  rowId: string,
  details: StatementTransactionDetails,
  currency: string
): SubRowSpec | null {
  const method = nonEmpty(details.payment_method);
  const account = nonEmpty(details.account_name);
  const note = nonEmpty(details.notes);
  const methodLabel = formatMethodLabel(method);
  const parts = [
    method.length > 0 ? `طريقة الدفع: ${methodLabel}` : '',
    account.length > 0 ? `الحساب: ${account}` : '',
    note.length > 0 ? `ملاحظة: ${note}` : '',
  ].filter(p => p.length > 0);
  if (parts.length === 0) return null;
  return {
    key: `${rowId}-bond-info`,
    tag: 'تفصيل سند',
    colB: methodLabel,
    colC: account.length > 0 ? account : '—',
    currency,
    description: parts.join(' • '),
    statusText: '—',
    debitText: '—',
    creditText: '—',
    movementNote: methodLabel,
  };
}

function buildBondSpecs(
  row: StatementMovement,
  details: StatementTransactionDetails,
  currency: string
): SubRowSpec[] {
  const isDebitParent = row.debit > 0;
  const isCreditParent = !isDebitParent && row.credit > 0;
  const summary = buildBondSummarySpec(row.id, details, currency);
  const allocSpecs: SubRowSpec[] = (details.allocations ?? []).map((alloc, idx) => {
    const amounts = resolveAmountPair(alloc.allocated_amount, currency, isDebitParent, isCreditParent);
    const invDate = nonEmpty(alloc.invoice_date).replace(/-/g, '/');
    return {
      key: firstNonEmpty(`${row.id}-alloc-${String(idx)}`, alloc.allocation_id),
      tag: 'تسوية',
      colB: alloc.invoice_number,
      colBMono: true,
      colC: invDate.length > 0 ? invDate : '—',
      colCMono: true,
      currency,
      description: `تسوية فاتورة رقم #${alloc.invoice_number}${invDate ? `  |  [ التاريخ: ${invDate} ]` : ''}`,
      statusText: 'مخصص',
      debitText: amounts.debitText,
      creditText: amounts.creditText,
      movementNote: 'تسوية فاتورة',
      lineTotalText: formatStatementNumber(alloc.allocated_amount),
    };
  });
  return summary !== null ? [summary, ...allocSpecs] : allocSpecs;
}

function buildExpenseSpecs(
  row: StatementMovement,
  details: StatementTransactionDetails,
  currency: string
): SubRowSpec[] {
  const isDebitParent = row.debit > 0;
  const isCreditParent = !isDebitParent && row.credit > 0;
  const amount = Number(details.amount ?? (isDebitParent ? row.debit : row.credit)) || 0;
  const amounts = resolveAmountPair(amount, currency, isDebitParent, isCreditParent);
  const dirLabel =
    details.party_charge_direction === 'credit_party'
      ? 'مدفوع نيابةً عن الشركة'
      : 'محمّل على حساب الطرف';
  const descParts = [
    nonEmpty(details.category_name) ? `التصنيف: ${details.category_name}` : '',
    dirLabel,
    nonEmpty(details.branch_name) ? `الفرع: ${details.branch_name}` : '',
    nonEmpty(details.description),
  ].filter(p => p.length > 0);
  return [
    {
      key: `${row.id}-expense-info`,
      tag: 'مصروف',
      colB: firstNonEmpty('—', details.voucher_number, row.ref),
      colBMono: true,
      colC: firstNonEmpty('—', details.category_name),
      currency,
      description: descParts.join(' • '),
      statusText: dirLabel,
      debitText: amounts.debitText,
      creditText: amounts.creditText,
      movementNote: 'مصروف محمّل',
      lineTotalText: formatStatementNumber(amount),
    },
  ];
}

function buildSubRowSpecs(
  row: StatementMovement,
  details: StatementTransactionDetails | null | undefined,
  isLoading: boolean
): SubRowSpec[] {
  const currency = firstNonEmpty('SAR', details?.currency_code, row.currency).toUpperCase();
  if (isLoading && (details === null || details === undefined)) {
    return [
      {
        key: `${row.id}-loading`,
        tag: 'تفاصيل',
        colB: '—',
        colC: '—',
        currency,
        description: 'جاري تحميل تفاصيل الأصناف...',
        statusText: '—',
        debitText: '—',
        creditText: '—',
      },
    ];
  }
  if (details === null || details === undefined) return [];
  if (details.kind === 'invoice') return buildInvoiceSpecs(row, details, currency);
  if (details.kind === 'bond') return buildBondSpecs(row, details, currency);
  if (details.kind === 'expense') return buildExpenseSpecs(row, details, currency);
  return [];
}

function getToneClasses(tone: SemanticTone): { rowBg: string; numBg: string } {
  return tone === 'emerald'
    ? {
        rowBg:
          'bg-emerald-50/55 border-r-4 border-r-emerald-400 hover:bg-emerald-100/55 dark:bg-emerald-950/20 dark:border-r-emerald-700 dark:hover:bg-emerald-950/35',
        numBg: 'bg-emerald-100/50 dark:bg-emerald-950/35',
      }
    : {
        rowBg:
          'bg-rose-50/55 border-r-4 border-r-rose-400 hover:bg-rose-100/55 dark:bg-rose-950/20 dark:border-r-rose-700 dark:hover:bg-rose-950/35',
        numBg: 'bg-rose-100/50 dark:bg-rose-950/35',
      };
}

interface ExcelGridSubRowProps {
  spec: SubRowSpec;
  gridBorder: string;
  density?: ExcelDensityStyles | undefined;
}

/**
 * Classic ERP 11-column item detail sub-row:
 * [Checkbox | التاريخ | مدين | دائن | الرصيد | البيان | بيان الحركة | الكمية | سعر الإفرادي | الإجمالي | الإجراءات]
 */
const ExcelGridSubRow: React.FC<ExcelGridSubRowProps> = ({ spec, gridBorder, density }) => {
  const b = gridBorder;
  const pad = density?.subCellPad ?? 'px-2.5 py-1';
  const numCls = cn(
    'whitespace-nowrap text-left align-middle font-mono font-bold tabular-nums text-slate-900 dark:text-slate-100',
    density?.monoText ?? 'text-[13px]',
    pad,
    b
  );

  if (spec.isSummaryBar === true) {
    return (
      <tr className="bg-sky-100/75 text-slate-900 dark:bg-sky-950/40 dark:text-sky-100">
        <td className={cn('no-print', pad, b)} />
        <td className={cn(pad, b)} />
        <td className={cn(pad, b)} />
        <td className={cn(pad, b)} />
        <td className={cn(pad, b)} />
        <td
          className={cn(
            'text-right font-extrabold text-slate-900 dark:text-sky-100',
            density?.tableText ?? 'text-[13px]',
            pad,
            b
          )}
        >
          {spec.description}
        </td>
        <td className={cn(pad, b)} />
        <td className={cn(pad, b)} />
        <td className={cn(pad, b)} />
        <td className={cn(pad, b)} />
        <td className={cn('no-print', pad, b)} />
      </tr>
    );
  }

  return (
    <tr className="bg-white transition-colors hover:bg-slate-50/90 dark:bg-slate-950 dark:hover:bg-slate-900/70">
      {/* Checkbox */}
      <td className={cn('no-print', pad, b)} />
      {/* التاريخ */}
      <td className={cn(pad, b)} />
      {/* مدين */}
      <td className={cn(pad, b)} />
      {/* دائن */}
      <td className={cn(pad, b)} />
      {/* الرصيد */}
      <td className={cn(pad, b)} />
      {/* البيان (اسم الصنف / التفصيل) */}
      <td
        className={cn(
          'text-right align-middle font-semibold text-slate-800 dark:text-slate-200',
          density?.tableText ?? 'text-[13px]',
          pad,
          b
        )}
      >
        <div className="pr-3">{spec.description}</div>
      </td>
      {/* بيان الحركة (رقم القطعة / ملاحظة الصنف) */}
      <td
        className={cn(
          'whitespace-nowrap text-center align-middle font-mono text-[11.5px] font-semibold text-slate-500 dark:text-slate-400',
          pad,
          b
        )}
      >
        {spec.movementNote ?? ''}
      </td>
      {/* الكمية */}
      <td dir="ltr" className={numCls}>
        {spec.qtyText ?? ''}
      </td>
      {/* سعر الإفرادي */}
      <td dir="ltr" className={numCls}>
        {spec.unitPriceText ?? ''}
      </td>
      {/* الإجمالي */}
      <td
        dir="ltr"
        className={cn(numCls, 'font-extrabold text-slate-950 dark:text-white')}
      >
        {spec.lineTotalText ?? ''}
      </td>
      {/* الإجراءات */}
      <td className={cn('no-print', pad, b)} />
    </tr>
  );
};

interface StatementExcelSubRowsProps {
  row: StatementMovement;
  parentIdx: number;
  details: StatementTransactionDetails | null | undefined;
  isLoading: boolean;
  tone: SemanticTone;
  gridBorder: string;
  density?: ExcelDensityStyles | undefined;
}

export const StatementExcelSubRows: React.FC<StatementExcelSubRowsProps> = ({
  row,
  details,
  isLoading,
  gridBorder,
  density,
}) => {
  const specs = buildSubRowSpecs(row, details, isLoading);
  if (specs.length === 0) return null;

  return (
    <>
      {specs.map(spec => (
        <ExcelGridSubRow
          key={spec.key}
          spec={spec}
          gridBorder={gridBorder}
          density={density}
        />
      ))}
    </>
  );
};

interface StandardGridSubRowProps {
  spec: SubRowSpec;
  subIdx: number;
  rowBg: string;
}

const StandardGridSubRow: React.FC<StandardGridSubRowProps> = ({ spec, subIdx, rowBg }) => {
  const b = 'border-l border-[var(--app-border)]';
  const muted = 'whitespace-nowrap px-2 py-1.5 text-center text-xs font-bold text-black dark:text-slate-200';
  const valCls = 'whitespace-nowrap px-2 py-1.5 text-center text-xs font-extrabold text-black dark:text-slate-100';
  const numCls = 'whitespace-nowrap px-2 py-1.5 text-center font-mono text-[13px] font-black tabular-nums';
  const dashCls = 'text-black/45 dark:text-slate-500';
  return (
    <tr className={cn('print:hidden text-xs transition-colors', rowBg)}>
      <td className={cn('no-print py-1.5', b)} />
      <td className={cn('no-print py-1.5 text-center font-mono text-xs font-extrabold text-black dark:text-slate-200', b)}>
        {subIdx + 1}
      </td>
      <td className={cn(muted, b)}>{spec.tag}</td>
      <td dir={spec.colBMono === true ? 'ltr' : undefined} className={cn(valCls, spec.colBMono === true && 'font-mono', b)}>
        {spec.colB}
      </td>
      <td dir={spec.colCMono === true ? 'ltr' : undefined} className={cn(valCls, spec.colCMono === true && 'font-mono', b)}>
        {spec.colC}
      </td>
      <td className={cn('px-3 py-1.5 text-right text-[13px] font-extrabold text-black dark:text-slate-100', b)}>
        <span className="ml-1.5 text-black dark:text-slate-400">↳</span>
        <span>{spec.description}</span>
      </td>
      <td className={cn(muted, b)}>{spec.statusText}</td>
      <td dir="ltr" className={cn(numCls, spec.debitText !== '—' ? 'text-rose-900 dark:text-rose-300' : dashCls, b)}>
        {spec.debitText}
      </td>
      <td dir="ltr" className={cn(numCls, spec.creditText !== '—' ? 'text-emerald-900 dark:text-emerald-300' : dashCls, b)}>
        {spec.creditText}
      </td>
      <td className={cn('px-2 py-1.5 text-center font-mono text-xs', dashCls, b)}>—</td>
      <td className="no-print py-1.5" />
    </tr>
  );
};

interface StatementStandardSubRowsProps {
  row: StatementMovement;
  details: StatementTransactionDetails | null | undefined;
  isLoading: boolean;
  tone: SemanticTone;
}

export const StatementStandardSubRows: React.FC<StatementStandardSubRowsProps> = ({
  row,
  details,
  isLoading,
  tone,
}) => {
  const specs = buildSubRowSpecs(row, details, isLoading).filter(s => s.isSummaryBar !== true);
  if (specs.length === 0) return null;
  const { rowBg } = getToneClasses(tone);

  return (
    <>
      {specs.map((spec, subIdx) => (
        <StandardGridSubRow key={spec.key} spec={spec} subIdx={subIdx} rowBg={rowBg} />
      ))}
    </>
  );
};
