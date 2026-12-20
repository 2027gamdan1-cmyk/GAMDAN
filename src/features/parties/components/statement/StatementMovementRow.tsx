/* eslint-disable complexity, max-lines-per-function, @typescript-eslint/no-confusing-void-expression, @typescript-eslint/strict-boolean-expressions, @typescript-eslint/prefer-nullish-coalescing, jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions */
import { getStatementKind } from './statementKinds';
import React from 'react';
import {
  AlertCircle,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Clock,
  Edit,
  Palette,
  Printer,
  Square,
} from 'lucide-react';
import { cn, formatCurrency } from '../../../../core/utils';
import type { StatementMovement, StatementTransactionDetails } from '../../service';
import type { PartyType } from '../../types';
import { StatementStandardSubRows } from './excel/StatementExcelSubRows';
import { EntityInfoDot } from '../../../entity-inspector';
import { getStatementRowSemanticTone } from './excel/statementExcelHelpers';

interface StatementMovementRowProps {
  row: StatementMovement;
  idx: number;
  partyType?: PartyType;
  isSelected: boolean;
  isExpanded: boolean;
  preloadedDetails?: StatementTransactionDetails | null;
  isBatchDetailsLoading?: boolean;
  customColor: string | undefined;
  activeColorPickerRowId: string | null;
  isPrintingSelectedOnly: boolean;
  partyName: string;
  onToggleSelect: (id: string, e?: React.MouseEvent) => void;
  onToggleExpand: (id: string, e?: React.MouseEvent) => void;
  onOpenColorPicker: (id: string | null) => void;
  onApplyColor: (row: StatementMovement, color: string | null) => void;
  onPrintSingleTransaction: (row: StatementMovement) => void;
  onOpenInvoiceModal: (id: string) => void;
  onEditInvoice?: ((id: string) => void) | undefined;
  onOpenBondModal: (bondId: string, movement: StatementMovement) => void;
}

export const StatementMovementRow: React.FC<StatementMovementRowProps> = ({
  row,
  idx: _idx,
  partyType = 'customer',
  isSelected,
  isExpanded,
  preloadedDetails,
  isBatchDetailsLoading = false,
  customColor,
  activeColorPickerRowId,
  isPrintingSelectedOnly,
  partyName: _partyName,
  onToggleSelect,
  onToggleExpand,
  onOpenColorPicker,
  onApplyColor,
  onPrintSingleTransaction,
  onOpenInvoiceModal,
  onEditInvoice,
  onOpenBondModal: _onOpenBondModal,
}) => {
  const semanticTone = getStatementRowSemanticTone(row, partyType);
  const kind = getStatementKind(row, partyType);
  // Highlighting styling (automatic Red & Green with manual override support)
  const highlightClass =
    customColor === 'emerald'
      ? 'bg-emerald-100/80 dark:bg-emerald-950/35 border-r-4 border-r-emerald-600 row-colored-emerald'
      : customColor === 'rose'
        ? 'bg-rose-100/80 dark:bg-rose-950/35 border-r-4 border-r-rose-600 row-colored-rose'
        : customColor === 'amber'
          ? 'bg-amber-100/80 dark:bg-amber-950/35 border-r-4 border-r-amber-500 row-colored-amber'
          : customColor === 'blue'
            ? 'bg-blue-100/80 dark:bg-blue-950/35 border-r-4 border-r-blue-600 row-colored-blue'
            : isSelected
              ? 'bg-blue-100 dark:bg-blue-950/50 border-r-4 border-r-blue-600'
              : kind.rowClass;

  // Payment Status Meta
  const statusBadge =
    row.payment_status === 'paid' ? (
      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-100 px-2.5 py-0.5 text-xs font-extrabold text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">
        <CheckCircle2 size={11} />
        خالص
      </span>
    ) : row.payment_status === 'partially_paid' || row.payment_status === 'partial' ? (
      <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-100 px-2.5 py-0.5 text-xs font-extrabold text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
        <Clock size={11} />
        جزئي
      </span>
    ) : row.payment_status === 'unpaid' ? (
      <span className="inline-flex items-center gap-1 rounded-full border border-rose-300 bg-rose-100 px-2.5 py-0.5 text-xs font-extrabold text-rose-900 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300">
        <AlertCircle size={11} />
        غير مسدد
      </span>
    ) : (
      <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
        تسوية
      </span>
    );

  const isRowHiddenInPrint = isPrintingSelectedOnly && !isSelected;

  return (
    <React.Fragment>
      <tr
        className={cn(
          'cursor-pointer transition-colors hover:bg-slate-100/60 dark:hover:bg-slate-800/50',
          highlightClass,
          isRowHiddenInPrint && 'print:hidden'
        )}
        onClick={() => onToggleExpand(row.id)}
      >
        {/* Selection Checkbox */}
        <td
          className="no-print border-l border-[var(--app-border)] p-3 text-center"
          onClick={e => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={e => onToggleSelect(row.id, e)}
            className="text-slate-400 transition-colors hover:text-blue-600"
          >
            {isSelected ? (
              <CheckSquare size={16} className="text-blue-600" />
            ) : (
              <Square size={16} />
            )}
          </button>
        </td>

        {/* Expander Chevron */}
        <td className="no-print border-l border-[var(--app-border)] p-3 text-center text-slate-400">
          {row.reference_id ? (
            <button
              type="button"
              onClick={e => onToggleExpand(row.id, e)}
              className="rounded p-1 transition-colors hover:bg-slate-200 dark:hover:bg-slate-700"
            >
              {isExpanded ? (
                <ChevronDown size={14} className="text-blue-600" />
              ) : (
                <ChevronRight size={14} className="rotate-180 text-slate-400" />
              )}
            </button>
          ) : (
            <span className="inline-block w-4" />
          )}
        </td>

        {/* Date & Time */}
        <td
          className="whitespace-nowrap border-l border-[var(--app-border)] p-3 text-center font-mono text-[13px] font-bold text-slate-800 dark:text-slate-200"
          dir="ltr"
        >
          <div>{row.date}</div>
          {row.created_at && row.created_at.includes('T') && row.is_bf !== 1 && (
            <div className="text-[10px] font-semibold text-slate-400 dark:text-slate-500">
              {new Date(row.created_at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}
            </div>
          )}
        </td>

        {/* Reference No */}
        <td
          className="whitespace-nowrap border-l border-[var(--app-border)] p-3 text-center font-mono text-[13px] font-black text-blue-700 dark:text-blue-400 sm:text-sm"
          dir="ltr"
        >
          <div className="flex flex-col items-center justify-center gap-0.5">
          <div className="inline-flex items-center justify-center gap-1.5">
            {row.reference_id ? (() => {
              const refType = row.reference_type || row.type || '';
              const isInv =
                refType.includes('invoice') || refType.includes('sale') || refType.includes('purchase');
              const isBond =
                refType.includes('bond') ||
                refType.includes('payment') ||
                refType.includes('receipt') ||
                refType.includes('voucher');
              const entType = isInv ? 'invoice' : isBond ? 'bond' : null;

              return entType ? (
                <>
                  <span className="text-blue-600 dark:text-blue-400">
                    {row.ref}
                  </span>
                  <EntityInfoDot
                    type={entType}
                    id={row.reference_id}
                    label={row.ref}
                    subType={refType}
                    size="xs"
                  />
                </>
              ) : (
                <span>{row.ref}</span>
              );
            })() : (
              <span>{row.ref}</span>
            )}
          </div>
          {row.entry_number && !row.ref.includes(row.entry_number) && (
            <span className="font-mono text-[10px] font-semibold text-slate-400 dark:text-slate-500">
              قيد #{row.entry_number}
            </span>
          )}
          </div>
        </td>

        {/* Operation Type & Currency */}
        <td className="whitespace-nowrap border-l border-[var(--app-border)] p-3 text-center">
          <div className="flex flex-col items-center">
            <span
              className={cn(
                'rounded-full px-2.5 py-0.5 text-[12px] font-black leading-tight',
                kind.chipClass
              )}
            >
              {kind.label}
            </span>
            {row.operation_type && row.operation_type !== kind.label && (
              <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                {row.operation_type}
              </span>
            )}
            <span className="font-mono text-[11px] font-bold text-slate-500 dark:text-slate-400">
              {row.currency}
            </span>
          </div>
        </td>

        {/* Description + Branch & Posting Status */}
        <td className="border-l border-[var(--app-border)] p-3 text-[13px] font-semibold text-slate-800 dark:text-slate-100 sm:text-sm">
          <div className="flex flex-col gap-0.5">
            <span className="line-clamp-1" title={row.desc}>
              {row.desc}
            </span>
            {(row.branch_name || row.posting_status) && (
              <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-bold">
                {row.branch_name && (
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    {row.branch_name}
                  </span>
                )}
                {row.posting_status && (
                  <span
                    className={cn(
                      'rounded px-1.5 py-0.5',
                      row.posting_status === 'posted'
                        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                        : row.posting_status === 'draft'
                          ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300'
                          : 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300'
                    )}
                  >
                    {row.posting_status === 'posted'
                      ? 'مرحّل'
                      : row.posting_status === 'draft'
                        ? 'مسودة'
                        : row.posting_status}
                  </span>
                )}
              </div>
            )}
          </div>
        </td>

        {/* Status Badge */}
        <td className="whitespace-nowrap border-l border-[var(--app-border)] p-3 text-center">
          <div className="flex flex-col items-center gap-0.5">
            {statusBadge}
            {row.remaining_amount !== undefined &&
              row.remaining_amount > 0 &&
              (row.payment_status === 'partial' ||
                row.payment_status === 'partially_paid' ||
                row.payment_status === 'unpaid') && (
                <span className="font-mono text-[11px] font-bold text-slate-600 dark:text-slate-300">
                  متبقي: {formatCurrency(row.remaining_amount, row.currency)}
                </span>
              )}
          </div>
        </td>

        {/* Debit */}
        <td
          className="whitespace-nowrap border-l border-[var(--app-border)] p-3 text-center font-mono text-sm font-black text-rose-700 dark:text-rose-300 sm:text-[15px]"
          dir="ltr"
        >
          {row.debit > 0 ? formatCurrency(row.debit, row.currency) : '-'}
        </td>

        {/* Credit */}
        <td
          className="whitespace-nowrap border-l border-[var(--app-border)] p-3 text-center font-mono text-sm font-black text-emerald-700 dark:text-emerald-300 sm:text-[15px]"
          dir="ltr"
        >
          {row.credit > 0 ? formatCurrency(row.credit, row.currency) : '-'}
        </td>

        {/* Balance */}
        <td
          className={cn(
            'whitespace-nowrap border-l border-[var(--app-border)] p-3 text-center font-mono text-sm font-black sm:text-[15px]',
            (row.balance || 0) >= 0
              ? 'text-emerald-700 dark:text-emerald-300'
              : 'text-rose-700 dark:text-rose-300'
          )}
          dir="ltr"
        >
          {formatCurrency(row.balance || 0, row.currency)}
        </td>

        {/* Individual Row Actions */}
        <td className="no-print p-3 text-center" onClick={e => e.stopPropagation()}>
          <div className="flex items-center justify-center gap-1">
            {/* Quick Palette Button */}
            <div className="relative">
              <button
                type="button"
                onClick={e => {
                  e.stopPropagation();
                  onOpenColorPicker(activeColorPickerRowId === row.id ? null : row.id);
                }}
                title={
                  customColor
                    ? 'تغيير أو إزالة اللون الثابت لهذه المعاملة'
                    : 'تلوين وتمييز المعاملة بلون دائم'
                }
                className={cn(
                  'rounded p-1 transition-colors',
                  customColor === 'emerald'
                    ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/60 dark:text-emerald-300'
                    : customColor === 'rose'
                      ? 'bg-rose-100 text-rose-700 dark:bg-rose-900/60 dark:text-rose-300'
                      : customColor === 'amber'
                        ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/60 dark:text-amber-300'
                        : customColor === 'blue'
                          ? 'bg-blue-100 text-blue-700 dark:bg-blue-900/60 dark:text-blue-300'
                          : 'text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800'
                )}
              >
                <Palette size={13} />
              </button>

              {activeColorPickerRowId === row.id && (
                <div
                  className="absolute bottom-full left-0 z-50 mb-1 flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 p-1.5 shadow-2xl backdrop-blur"
                  onClick={e => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={() => onApplyColor(row, 'emerald')}
                    className="h-4 w-4 rounded-full border border-white/40 bg-emerald-500 transition-transform hover:scale-125"
                    title="أخضر (خالص / مسدد)"
                  />
                  <button
                    type="button"
                    onClick={() => onApplyColor(row, 'rose')}
                    className="h-4 w-4 rounded-full border border-white/40 bg-rose-500 transition-transform hover:scale-125"
                    title="أحمر (مستحق / غير مسدد)"
                  />
                  <button
                    type="button"
                    onClick={() => onApplyColor(row, 'amber')}
                    className="h-4 w-4 rounded-full border border-white/40 bg-amber-500 transition-transform hover:scale-125"
                    title="كهرماني (جزئي)"
                  />
                  <button
                    type="button"
                    onClick={() => onApplyColor(row, 'blue')}
                    className="h-4 w-4 rounded-full border border-white/40 bg-blue-500 transition-transform hover:scale-125"
                    title="أزرق (هام)"
                  />
                  {customColor && (
                    <button
                      type="button"
                      onClick={() => onApplyColor(row, null)}
                      className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-bold text-rose-300 hover:bg-rose-900/60 hover:text-white"
                      title="إزالة اللون نهائياً"
                    >
                      مسح
                    </button>
                  )}
                </div>
              )}
            </div>

            {row.reference_id && (
              <button
                type="button"
                onClick={() => onPrintSingleTransaction(row)}
                title="عرض المستند والطباعة"
                className="rounded p-1 text-slate-500 transition-colors hover:bg-blue-50 hover:text-blue-600 dark:hover:bg-blue-950/40"
              >
                <Printer size={13} />
              </button>
            )}
            {(() => {
              const opType = (
                row.reference_type ||
                row.operation_type ||
                row.type ||
                ''
              ).toLowerCase();
              const isEditableSalesInvoice =
                Boolean(row.reference_id) &&
                opType.includes('invoice') &&
                !opType.includes('purchase') &&
                !opType.includes('return') &&
                !opType.includes('void');
              if (!isEditableSalesInvoice) return null;
              return (
                <button
                  type="button"
                  onClick={() => (onEditInvoice ?? onOpenInvoiceModal)(row.reference_id!)}
                  title="تعديل الفاتورة أو تحويل عملتها (ريال يمني ↔ سعودي)"
                  className="rounded p-1 text-amber-600 transition-colors hover:bg-amber-50 hover:text-amber-700 dark:text-amber-400 dark:hover:bg-amber-950/40"
                >
                  <Edit size={13} />
                </button>
              );
            })()}
          </div>
        </td>
      </tr>

      {/* Seamless Flat Colored Sub-Rows Directly Inside the Table (No Nested Boxes) */}
      {isExpanded && !isRowHiddenInPrint && (
        <StatementStandardSubRows
          row={row}
          details={preloadedDetails}
          isLoading={isBatchDetailsLoading}
          tone={semanticTone}
        />
      )}
    </React.Fragment>
  );
};
