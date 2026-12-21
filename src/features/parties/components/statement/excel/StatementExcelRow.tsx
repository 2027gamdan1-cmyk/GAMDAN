import React from 'react';
import {
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  Edit,
  Eye,
  Palette,
  Printer,
  Square,
} from 'lucide-react';
import type { StatementMovement, StatementTransactionDetails } from '../../../service';
import type { PartyType } from '../../../types';
import { cn } from '@/core/utils';
import { EntityInfoDot } from '../../../../entity-inspector';
import { StatementExcelSubRows } from './StatementExcelSubRows';
import { getStatementKind } from '../statementKinds';
import {
  COLOR_MAP,
  buildDocumentHeaderTitle,
  classifyStatementMovement,
  formatClassicBalance,
  formatStatementNumber,
  getStatementRowSemanticTone,
  isInvoicePaymentLeg,
  type ExcelDensityStyles,
} from './statementExcelHelpers';

interface StatementExcelRowProps {
  row: StatementMovement;
  idx: number;
  partyName: string;
  partyType?: PartyType;
  showCurrencyBadge?: boolean;
  density: ExcelDensityStyles;
  gridBorder: string;
  isSelected: boolean;
  isExpanded: boolean;
  preloadedDetails?: StatementTransactionDetails | null;
  isBatchDetailsLoading?: boolean;
  colorKey: string | undefined;
  isColorPickerOpen: boolean;
  activeCellCol: number | null;
  onSelectCell: (col: number) => void;
  onToggleSelection: (id: string, e?: React.MouseEvent) => void;
  onToggleExpand: (id: string, e?: React.MouseEvent) => void;
  onOpenColorPicker: (id: string | null) => void;
  onApplyColor: (row: StatementMovement, color: string | null) => void;
  onPrintSingleTransaction: (row: StatementMovement) => void;
  onOpenInvoiceModal: (id: string) => void;
  onOpenBondModal: (bondId: string, movement: StatementMovement) => void;
  onEditInvoice: (invoiceId: string) => void;
}

const COLOR_OPTIONS: Array<{ key: string; title: string; className: string }> = [
  { key: 'emerald', title: 'أخضر', className: 'bg-emerald-500' },
  { key: 'rose', title: 'أحمر', className: 'bg-rose-500' },
  { key: 'amber', title: 'كهرماني', className: 'bg-amber-500' },
  { key: 'blue', title: 'أزرق', className: 'bg-blue-500' },
];

const StatementExcelRowComponent: React.FC<StatementExcelRowProps> = ({
  row,
  idx,
  partyName: _partyName,
  partyType = 'customer',
  showCurrencyBadge = false,
  density,
  gridBorder,
  isSelected,
  isExpanded,
  preloadedDetails,
  isBatchDetailsLoading = false,
  colorKey,
  isColorPickerOpen,
  activeCellCol,
  onSelectCell,
  onToggleSelection,
  onToggleExpand,
  onOpenColorPicker,
  onApplyColor,
  onPrintSingleTransaction,
  onOpenInvoiceModal,
  onOpenBondModal,
  onEditInvoice,
}) => {
  const colorStyle = colorKey ? COLOR_MAP.get(colorKey) : undefined;
  const semanticTone = getStatementRowSemanticTone(row, partyType);
  const currency = (row.currency || 'SAR').toUpperCase();
  const bal = Number(row.balance) || 0;
  const { refType, isInv, isEditableSalesInvoice, isBond } = classifyStatementMovement(row);

  const kind = getStatementKind(row, partyType);

  const rowBg = colorStyle
    ? cn(colorStyle.bg, colorStyle.border)
    : isSelected
      ? 'bg-blue-100 border-r-[4px] border-r-blue-600 dark:bg-blue-950/50'
      : kind.rowClass;

  const cellRing = (colIdx: number) =>
    activeCellCol === colIdx
      ? 'ring-2 ring-inset ring-blue-600 bg-blue-50/50 dark:bg-blue-950/30'
      : '';

  const cellPad = density.cellPad;
  const docTitle = buildDocumentHeaderTitle(row, partyType);
  const isPaymentLeg = isInvoicePaymentLeg(row, partyType);

  const handleOpenDocument = (e: React.MouseEvent): void => {
    e.stopPropagation();
    if (!row.reference_id) return;
    if (isInv) onOpenInvoiceModal(row.reference_id);
    else onOpenBondModal(row.reference_id, row);
  };

  return (
    <>
      <tr
        className={cn(
          'transition-colors hover:bg-amber-50/60 dark:hover:bg-slate-700/70',
          rowBg
        )}
      >
        {/* Col 0: Selection Checkbox */}
        <td
          className={cn('no-print w-9 text-center align-middle', cellPad, gridBorder)}
          onClick={e => {
            e.stopPropagation();
          }}
        >
          <button
            type="button"
            onClick={e => {
              onToggleSelection(row.id, e);
            }}
            className="inline-flex items-center justify-center text-slate-400 hover:text-blue-700 dark:hover:text-blue-400"
            title="تحديد الحركة"
          >
            {isSelected ? (
              <CheckSquare size={15} className="text-blue-600 dark:text-blue-400" />
            ) : (
              <Square size={15} />
            )}
          </button>
        </td>

        {/* Col A (0): التاريخ */}
        <td
          onClick={() => {
            onSelectCell(0);
          }}
          className={cn(
            'cursor-cell whitespace-nowrap text-center align-middle font-mono font-extrabold text-slate-900 dark:text-slate-100',
            density.monoText,
            cellPad,
            gridBorder,
            cellRing(0)
          )}
          dir="ltr"
          title={
            row.created_at && row.created_at.includes('T') && row.is_bf !== 1
              ? `${row.date} ${new Date(row.created_at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`
              : row.date
          }
        >
          {row.date ? row.date.replace(/-/g, '/') : '—'}
        </td>

        {/* Col B (1): مدين */}
        <td
          onClick={() => {
            onSelectCell(1);
          }}
          className={cn(
            'cursor-cell whitespace-nowrap text-left align-middle font-mono font-black tabular-nums',
            row.debit > 0
              ? 'text-rose-700 dark:text-rose-300'
              : 'text-center text-slate-300 dark:text-slate-600',
            density.monoText,
            cellPad,
            gridBorder,
            cellRing(1)
          )}
          dir="ltr"
        >
          {row.debit > 0 ? formatStatementNumber(row.debit) : ''}
        </td>

        {/* Col C (2): دائن */}
        <td
          onClick={() => {
            onSelectCell(2);
          }}
          className={cn(
            'cursor-cell whitespace-nowrap text-left align-middle font-mono font-black tabular-nums',
            row.credit > 0
              ? 'text-emerald-800 dark:text-emerald-300'
              : 'text-center text-slate-300 dark:text-slate-600',
            density.monoText,
            cellPad,
            gridBorder,
            cellRing(2)
          )}
          dir="ltr"
        >
          {row.credit > 0 ? formatStatementNumber(row.credit) : ''}
        </td>

        {/* Col D (3): الرصيد */}
        <td
          onClick={() => {
            onSelectCell(3);
          }}
          className={cn(
            'cursor-cell whitespace-nowrap text-left align-middle font-mono font-black tabular-nums',
            bal < 0
              ? 'text-emerald-900 dark:text-emerald-300'
              : bal > 0
                ? 'text-slate-950 dark:text-white'
                : 'text-slate-500 dark:text-slate-400',
            density.monoText,
            cellPad,
            gridBorder,
            cellRing(3)
          )}
          dir="ltr"
        >
          {formatClassicBalance(bal)}
        </td>

        {/* Col E (4): البيان (Document Header Title) */}
        <td
          onClick={() => {
            onSelectCell(4);
          }}
          className={cn('cursor-cell text-right align-middle', cellPad, gridBorder, cellRing(4))}
        >
          <div className="flex items-center gap-1.5">
            {row.reference_id && !isPaymentLeg && (
              <button
                type="button"
                onClick={e => {
                  onToggleExpand(row.id, e);
                }}
                className="shrink-0 rounded p-0.5 text-slate-500 hover:bg-slate-200/80 hover:text-slate-900 dark:hover:bg-slate-700 dark:hover:text-white"
                title={isExpanded ? 'إخفاء الأصناف والتفاصيل' : 'إظهار الأصناف والتفاصيل'}
              >
                {isExpanded ? <ChevronDown size={14} /> : <ChevronLeft size={14} />}
              </button>
            )}

            {row.reference_id ? (
              <button
                type="button"
                onClick={handleOpenDocument}
                className={cn(
                  'whitespace-nowrap text-right font-extrabold text-slate-950 hover:text-blue-700 hover:underline dark:text-white dark:hover:text-blue-300',
                  density.tableText,
                  colorStyle?.text
                )}
                title="فتح ومعاينة المستند الأصلي"
              >
                {docTitle}
              </button>
            ) : (
              <span
                className={cn(
                  'whitespace-nowrap font-extrabold text-slate-950 dark:text-white',
                  density.tableText,
                  colorStyle?.text
                )}
              >
                {docTitle}
              </span>
            )}

            <span
              className={cn(
                'shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-black leading-tight',
                kind.chipClass
              )}
            >
              {kind.label}
            </span>

            {showCurrencyBadge && (
              <span
                className={cn(
                  'shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] font-black',
                  currency === 'YER'
                    ? 'bg-amber-200/80 text-amber-950 dark:bg-amber-900/50 dark:text-amber-200'
                    : 'bg-slate-200/90 text-slate-800 dark:bg-slate-700 dark:text-slate-200'
                )}
              >
                {currency}
              </span>
            )}

            {row.branch_name && (
              <span className="shrink-0 rounded bg-slate-200/80 px-1.5 py-0.5 text-[10px] font-bold text-slate-700 dark:bg-slate-700 dark:text-slate-200">
                {row.branch_name}
              </span>
            )}

            {row.posting_status && row.posting_status !== 'posted' && (
              <span className="shrink-0 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
                {row.posting_status === 'draft' ? 'مسودة' : row.posting_status}
              </span>
            )}

            {row.reference_id && (isInv || isBond) && (
              <EntityInfoDot
                type={isInv ? 'invoice' : 'bond'}
                id={row.reference_id}
                label={row.ref}
                subType={refType}
                size="xs"
              />
            )}
          </div>
        </td>

        {/* Col F (5): بيان الحركة */}
        <td
          onClick={() => {
            onSelectCell(5);
          }}
          className={cn(
            'cursor-cell max-w-[180px] truncate text-right align-middle font-bold text-slate-700 dark:text-slate-300',
            density.badgeText,
            cellPad,
            gridBorder,
            cellRing(5)
          )}
          title={row.desc || undefined}
        >
          {row.desc && row.desc !== docTitle ? row.desc : ''}
        </td>

        {/* Col G (6): الكمية (blank on header row; populated on item sub-rows) */}
        <td
          onClick={() => {
            onSelectCell(6);
          }}
          className={cn('cursor-cell text-center align-middle', cellPad, gridBorder, cellRing(6))}
        />

        {/* Col H (7): سعر الإفرادي (blank on header row; populated on item sub-rows) */}
        <td
          onClick={() => {
            onSelectCell(7);
          }}
          className={cn('cursor-cell text-center align-middle', cellPad, gridBorder, cellRing(7))}
        />

        {/* Col I (8): الإجمالي (blank on header row; populated on item sub-rows) */}
        <td
          onClick={() => {
            onSelectCell(8);
          }}
          className={cn('cursor-cell text-center align-middle', cellPad, gridBorder, cellRing(8))}
        />

        {/* Col J (9): الإجراءات */}
        <td
          className={cn('no-print whitespace-nowrap text-center align-middle', cellPad, gridBorder)}
          onClick={e => {
            e.stopPropagation();
          }}
        >
          <div className="flex items-center justify-center gap-0.5">
            {row.reference_id && (
              <button
                type="button"
                onClick={handleOpenDocument}
                title="معاينة المستند"
                className="rounded-md p-1 text-blue-700 transition-colors hover:bg-blue-100 dark:text-blue-400 dark:hover:bg-blue-950/50"
              >
                <Eye size={14} />
              </button>
            )}

            {isEditableSalesInvoice && (
              <button
                type="button"
                onClick={() => {
                  if (row.reference_id) onEditInvoice(row.reference_id);
                }}
                title="تعديل الفاتورة أو تحويل عملتها"
                className="rounded-md p-1 text-amber-700 transition-colors hover:bg-amber-100 dark:text-amber-400 dark:hover:bg-amber-950/50"
              >
                <Edit size={14} />
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                onPrintSingleTransaction(row);
              }}
              title="طباعة المعاملة"
              className="rounded-md p-1 text-slate-700 transition-colors hover:bg-slate-200/80 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <Printer size={14} />
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={e => {
                  e.stopPropagation();
                  onOpenColorPicker(isColorPickerOpen ? null : row.id);
                }}
                title={colorKey ? 'تعديل أو مسح اللون' : 'تلوين الصف'}
                className={cn(
                  'rounded-md p-1 transition-colors',
                  colorKey === 'emerald'
                    ? 'bg-emerald-100 text-emerald-700'
                    : colorKey === 'rose'
                      ? 'bg-rose-100 text-rose-700'
                      : colorKey === 'amber'
                        ? 'bg-amber-100 text-amber-700'
                        : colorKey === 'blue'
                          ? 'bg-blue-100 text-blue-700'
                          : 'text-slate-500 hover:bg-slate-200/70 hover:text-slate-800 dark:hover:bg-slate-700'
                )}
              >
                <Palette size={14} />
              </button>

              {isColorPickerOpen && (
                <div
                  className="absolute bottom-full left-0 z-50 mb-1 flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 p-1.5 shadow-2xl"
                  onClick={e => {
                    e.stopPropagation();
                  }}
                >
                  {COLOR_OPTIONS.map(opt => (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => {
                        onApplyColor(row, opt.key);
                      }}
                      className={cn(
                        'h-4 w-4 rounded-full border border-white/40 hover:scale-125',
                        opt.className
                      )}
                      title={opt.title}
                    />
                  ))}
                  {colorKey && (
                    <button
                      type="button"
                      onClick={() => {
                        onApplyColor(row, null);
                      }}
                      className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-bold text-rose-300 hover:bg-rose-900/60"
                    >
                      مسح
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </td>
      </tr>

      {isExpanded && !isPaymentLeg && (
        <StatementExcelSubRows
          row={row}
          parentIdx={idx}
          details={preloadedDetails}
          isLoading={isBatchDetailsLoading}
          tone={semanticTone}
          gridBorder={gridBorder}
          density={density}
        />
      )}
    </>
  );
};

export const StatementExcelRow = React.memo(StatementExcelRowComponent);
