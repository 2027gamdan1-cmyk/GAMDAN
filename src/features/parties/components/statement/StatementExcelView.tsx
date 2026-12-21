import React, { Suspense, lazy, useMemo, useState } from 'react';
import { StatementKindLegend } from './StatementKindLegend';
import {
  ArrowDownUp,
  Check,
  CheckSquare,
  Copy,
  FileSpreadsheet,
  ListTree,
  Square,
  Type,
} from 'lucide-react';
import type { StatementMovement, StatementTransactionDetails } from '../../service';
import type { PartyType } from '../../types';
import { cn, formatCurrency } from '@/core/utils';
const EditInvoiceModal = lazy(() => import('@/features/sales/components/edit/EditInvoiceModal'));
import {
  EXCEL_COL_LETTERS,
  EXCEL_COL_TITLES,
  EXCEL_DENSITY_MAP,
  computeFooterTotalsByCurrency,
  computeOpeningBalance,
  formatClassicBalance,
  getCurrencyArabicLabel,
  getExcelCellDisplayValue,
  type ExcelDensityMode,
} from './excel/statementExcelHelpers';
import { StatementExcelRow } from './excel/StatementExcelRow';
import { StatementExcelFooter } from './excel/StatementExcelFooter';

const DENSITY_STORAGE_KEY = 'erp_statement_excel_density';

const readSavedDensity = (): ExcelDensityMode => {
  try {
    const saved = localStorage.getItem(DENSITY_STORAGE_KEY);
    if (saved === 'compact' || saved === 'comfortable' || saved === 'large') return saved;
  } catch {
    // ignore storage errors
  }
  return 'comfortable';
};

interface StatementExcelViewProps {
  filteredMovements: StatementMovement[];
  /** Full chronological movements for the selected period (used so footer closing balance & tafqeet stay exact even when settlement filters hide rows). */
  allMovements?: StatementMovement[] | undefined;
  selectedRowIds: Set<string>;
  expandedRowIds?: Set<string>;
  rowColors: Map<string, string>;
  activeColorPickerRowId: string | null;
  partyName: string;
  partyPhone?: string | undefined;
  partyCode?: string | undefined;
  partyType?: PartyType;
  startDate?: string | undefined;
  endDate?: string | undefined;
  selectedCurrency?: string | undefined;
  isAllSelected?: boolean;
  /** When true, filteredMovements are ordered newest-first. */
  isNewestFirst?: boolean;
  /** Expands spreadsheet viewport height when statement fullscreen mode is active. */
  isFullscreen?: boolean;
  /** Automatically display transaction details directly underneath each movement row. */
  showInlineDetails?: boolean;
  onToggleShowInlineDetails?: () => void;
  batchDetailsMap?: Map<string, StatementTransactionDetails>;
  isBatchDetailsLoading?: boolean;
  onToggleSelectAll: () => void;
  onToggleRowSelection: (id: string, e?: React.MouseEvent) => void;
  onToggleRowExpand?: (id: string, e?: React.MouseEvent) => void;
  onOpenColorPicker: (id: string | null) => void;
  onApplyColorToSingleRow: (row: StatementMovement, color: string | null) => void;
  onPrintSingleTransaction: (row: StatementMovement) => void;
  onOpenInvoiceModal: (id: string) => void;
  onEditInvoice?: (id: string) => void;
  onOpenBondModal: (bondId: string, movement: StatementMovement) => void;
}

export const StatementExcelView: React.FC<StatementExcelViewProps> = ({
  filteredMovements,
  allMovements,
  selectedRowIds,
  expandedRowIds,
  rowColors,
  activeColorPickerRowId,
  partyName,
  partyPhone,
  partyCode,
  partyType = 'customer',
  startDate,
  endDate,
  selectedCurrency = 'SAR',
  isAllSelected,
  isNewestFirst = false,
  isFullscreen: _isFullscreen = false,
  showInlineDetails = true,
  onToggleShowInlineDetails,
  batchDetailsMap,
  isBatchDetailsLoading = false,
  onToggleSelectAll,
  onToggleRowSelection,
  onToggleRowExpand,
  onOpenColorPicker,
  onApplyColorToSingleRow,
  onPrintSingleTransaction,
  onOpenInvoiceModal,
  onEditInvoice,
  onOpenBondModal,
}) => {
  const [editingInvoiceId, setEditingInvoiceId] = useState<string | null>(null);
  const [localExpandedIds, setLocalExpandedIds] = useState<Set<string>>(new Set());
  const [collapsedRowIds, setCollapsedRowIds] = useState<Set<string>>(new Set());
  const [densityMode, setDensityModeState] = useState<ExcelDensityMode>(readSavedDensity);
  const [chronologicalOrder, setChronologicalOrder] = useState<boolean>(true);
  const [activeCell, setActiveCell] = useState<{ row: number; col: number } | null>(null);
  const [copiedFormula, setCopiedFormula] = useState(false);
  const [pickedCurrency, setPickedCurrency] = useState<string | null>(null);

  const setDensityMode = (mode: ExcelDensityMode) => {
    setDensityModeState(mode);
    try {
      localStorage.setItem(DENSITY_STORAGE_KEY, mode);
    } catch {
      // ignore storage errors
    }
  };

  const density = EXCEL_DENSITY_MAP.get(densityMode) ?? EXCEL_DENSITY_MAP.get('comfortable')!;

  // Display chronological (oldest -> newest) by default like classic Al-Mizan statements,
  // with a 1-click toggle to flip to newest-first.
  // A classic statement is always single-currency: when several currencies exist,
  // the user picks one (SAR first) instead of mixing them with duplicated footers.
  const availableCurrencies = useMemo(() => {
    const set = new Set<string>();
    for (const m of filteredMovements) set.add((m.currency ?? 'SAR').toUpperCase());
    return Array.from(set).sort((a, b) => (a === 'SAR' ? -1 : b === 'SAR' ? 1 : a.localeCompare(b)));
  }, [filteredMovements]);

  const viewCurrency =
    pickedCurrency !== null && availableCurrencies.includes(pickedCurrency)
      ? pickedCurrency
      : (availableCurrencies[0] ?? 'SAR');

  const scopedMovements = useMemo(
    () =>
      availableCurrencies.length > 1
        ? filteredMovements.filter(m => (m.currency ?? 'SAR').toUpperCase() === viewCurrency)
        : filteredMovements,
    [filteredMovements, availableCurrencies, viewCurrency]
  );

  const displayMovements = useMemo(() => {
    if (chronologicalOrder === isNewestFirst) {
      return [...scopedMovements].reverse();
    }
    return scopedMovements;
  }, [scopedMovements, chronologicalOrder, isNewestFirst]);

  const effectiveIsNewestFirst = !chronologicalOrder;

  const effectiveExpandedIds = expandedRowIds ?? localExpandedIds;
  const handleToggleExpand = (id: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (showInlineDetails) {
      setCollapsedRowIds(prev => {
        const next = new Set(prev);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      });
      return;
    }
    if (onToggleRowExpand) {
      onToggleRowExpand(id, e);
      return;
    }
    setLocalExpandedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const allSelected =
    isAllSelected ??
    (displayMovements.length > 0 && selectedRowIds.size === displayMovements.length);

  const footerTotalsByCurrency = useMemo(
    () =>
      computeFooterTotalsByCurrency(
        displayMovements,
        effectiveIsNewestFirst,
        batchDetailsMap,
        partyType,
        allMovements
      ),
    [displayMovements, effectiveIsNewestFirst, batchDetailsMap, partyType, allMovements]
  );

  const openingBalance = useMemo(
    () => computeOpeningBalance(displayMovements, effectiveIsNewestFirst, partyType),
    [displayMovements, effectiveIsNewestFirst, partyType]
  );

  const activeCellInfo = useMemo(() => {
    if (!activeCell) return null;
    const row = displayMovements[activeCell.row];
    if (!row) return null;
    const refLabel = `${EXCEL_COL_LETTERS[activeCell.col] ?? ''}${activeCell.row + 1}`;
    const colTitle = EXCEL_COL_TITLES[activeCell.col] ?? '';
    const value = getExcelCellDisplayValue(row, activeCell.col, formatCurrency);
    return { refLabel, colTitle, value };
  }, [activeCell, displayMovements]);

  const handleCopyActiveCell = () => {
    if (!activeCellInfo?.value || typeof navigator === 'undefined' || !navigator.clipboard) return;
    void navigator.clipboard.writeText(activeCellInfo.value).then(() => {
      setCopiedFormula(true);
      setTimeout(() => {
        setCopiedFormula(false);
      }, 1400);
    });
  };

  const dateRangeStart =
    startDate
      ? startDate.replace(/-/g, '/')
      : displayMovements.length > 0
        ? ((chronologicalOrder
            ? displayMovements[0]?.date
            : displayMovements[displayMovements.length - 1]?.date) ?? '—'
          ).replace(/-/g, '/')
        : '—';
  const dateRangeEnd =
    endDate
      ? endDate.replace(/-/g, '/')
      : displayMovements.length > 0
        ? ((chronologicalOrder
            ? displayMovements[displayMovements.length - 1]?.date
            : displayMovements[0]?.date) ?? '—'
          ).replace(/-/g, '/')
        : '—';

  const reportTitle = partyType === 'supplier' ? 'تقرير كشف حساب مورد' : 'تقرير كشف حساب عميل';
  const partyLabel = partyType === 'supplier' ? 'حساب المورد' : 'حساب العميل';
  const partyBannerLabel = partyType === 'supplier' ? 'اسم المورد' : 'اسم العميل';
  const activeCurrencyLabel = getCurrencyArabicLabel(
    availableCurrencies.length > 0 ? viewCurrency : selectedCurrency
  );

  const gridBorder = 'border border-slate-300/90 dark:border-slate-700';

  return (
    <div className="flex min-h-0 w-full flex-1 flex-col overflow-hidden rounded-xl border border-slate-300 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-950">
      {/* Slim Professional Control Bar */}
      <div className="no-print shrink-0 flex flex-wrap items-center justify-between gap-2 border-b border-slate-300 bg-slate-800 px-3 py-1.5 text-white dark:border-slate-700 dark:bg-slate-900">
        <div className="flex items-center gap-2">
          <div className="flex h-6 w-6 items-center justify-center rounded-md bg-white/10 text-amber-300">
            <FileSpreadsheet size={14} />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-xs font-black tracking-tight">{reportTitle}</h3>
            <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-bold text-slate-200">
              {displayMovements.length} حركة
              {selectedRowIds.size > 0 ? ` • محدد: ${selectedRowIds.size}` : ''}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {/* Currency switcher (only when the statement has several currencies) */}
          {availableCurrencies.length > 1 && (
            <div className="flex items-center gap-0.5 rounded-md bg-black/25 p-0.5">
              {availableCurrencies.map(code => (
                <button
                  key={code}
                  type="button"
                  onClick={() => {
                    setPickedCurrency(code);
                  }}
                  className={cn(
                    'rounded px-2 py-0.5 text-[11px] font-bold transition-colors',
                    viewCurrency === code
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-200 hover:bg-white/15'
                  )}
                >
                  {getCurrencyArabicLabel(code)}
                </button>
              ))}
            </div>
          )}

          {/* Chronological / Newest First Toggle */}
          <button
            type="button"
            onClick={() => {
              setChronologicalOrder(prev => !prev);
            }}
            className="inline-flex items-center gap-1 rounded-md bg-white/10 px-2 py-1 text-[11px] font-bold text-slate-100 transition-colors hover:bg-white/20"
            title="تبديل ترتيب الحركات (الأقدم أولاً / الأحدث أولاً)"
          >
            <ArrowDownUp size={12} />
            <span>{chronologicalOrder ? 'الأقدم أولاً' : 'الأحدث أولاً'}</span>
          </button>

          {/* Toggle Automatic Inline Details */}
          {onToggleShowInlineDetails && (
            <button
              type="button"
              onClick={() => {
                setCollapsedRowIds(new Set());
                onToggleShowInlineDetails();
              }}
              className={cn(
                'inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-black transition-colors',
                showInlineDetails
                  ? 'bg-amber-400 text-slate-950 shadow-xs'
                  : 'bg-white/10 text-white hover:bg-white/20'
              )}
              title="إظهار أو إخفاء تفاصيل الأصناف والسندات داخل الجدول"
            >
              <ListTree size={13} />
              <span>{showInlineDetails ? 'الأصناف ظاهرة' : 'إظهار الأصناف'}</span>
            </button>
          )}

          {/* Density Selector */}
          <div className="flex items-center gap-0.5 rounded-md bg-black/25 p-0.5">
            <span className="inline-flex items-center gap-1 px-1 text-[10px] font-bold text-slate-300">
              <Type size={11} />
              الخط:
            </span>
            {(
              [
                { id: 'compact', label: 'مضغوط' },
                { id: 'comfortable', label: 'واضح' },
                { id: 'large', label: 'كبير' },
              ] as const
            ).map(opt => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setDensityMode(opt.id);
                }}
                className={cn(
                  'rounded px-2 py-0.5 text-[11px] font-bold transition-colors',
                  densityMode === opt.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-200 hover:bg-white/15'
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Classic ERP Report Header Sheet Metadata */}
      <div className="shrink-0 border-b border-slate-300 bg-[#f6f5f1] px-4 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900/90 dark:text-slate-100">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-0.5">
            <span className="font-extrabold">
              <span className="text-slate-500 dark:text-slate-400">{partyLabel}: </span>
              {partyCode ? <span className="font-mono">{partyCode} - </span> : null}
              <span>{partyName}</span>
              {partyPhone ? (
                <span dir="ltr" className="mr-1.5 font-mono text-slate-600 dark:text-slate-300">
                  {partyPhone}
                </span>
              ) : null}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-0.5 font-bold text-slate-700 dark:text-slate-300">
            <span>
              من تاريخ:{' '}
              <span dir="ltr" className="font-mono font-extrabold text-slate-950 dark:text-white">
                {dateRangeStart}
              </span>
            </span>
            <span>
              إلى تاريخ:{' '}
              <span dir="ltr" className="font-mono font-extrabold text-slate-950 dark:text-white">
                {dateRangeEnd}
              </span>
            </span>
            <span>
              العملة:{' '}
              <span className="font-extrabold text-slate-950 dark:text-white">
                {activeCurrencyLabel}
              </span>
            </span>
          </div>
        </div>
      </div>

      {/* Active Cell Formula / Copy Bar (Shown only when a cell is clicked) */}
      {activeCellInfo && (
        <div className="no-print shrink-0 flex items-center gap-2 border-b border-slate-300 bg-slate-50 px-3 py-1 text-xs dark:border-slate-700 dark:bg-slate-900">
          <div
            dir="ltr"
            className="flex min-w-[44px] items-center justify-center rounded border border-slate-300 bg-white px-1.5 py-0.5 font-mono text-[11px] font-black text-blue-800 dark:border-slate-700 dark:bg-slate-800 dark:text-blue-300"
          >
            {activeCellInfo.refLabel}
          </div>
          <span className="select-none font-serif text-xs font-bold italic text-slate-400">fx</span>
          <div className="min-w-0 flex-1 truncate rounded border border-slate-200 bg-white px-2 py-0.5 text-xs font-semibold text-black dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100">
            <span className="ml-2 text-[11px] font-bold text-slate-500">
              [{activeCellInfo.colTitle}]
            </span>
            <span>{activeCellInfo.value}</span>
          </div>
          {activeCellInfo.value && (
            <button
              type="button"
              onClick={handleCopyActiveCell}
              className="inline-flex shrink-0 items-center gap-1 rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-bold text-black transition-colors hover:bg-blue-50 hover:text-blue-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              title="نسخ قيمة الخلية النشطة"
            >
              {copiedFormula ? (
                <Check size={12} className="text-emerald-600" />
              ) : (
                <Copy size={12} />
              )}
              <span>{copiedFormula ? 'تم النسخ' : 'نسخ'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setActiveCell(null);
            }}
            className="rounded px-1.5 py-0.5 text-xs font-black text-slate-500 hover:bg-slate-200 hover:text-black dark:hover:bg-slate-800"
            title="إغلاق شريط الخلية"
          >
            ×
          </button>
        </div>
      )}

      <StatementKindLegend partyType={partyType} className="mb-1" />

      {/* Detailed Classic ERP Grid Viewport — Smooth touch scroll on mobile + sticky header/footer */}
      <div
        data-table-scroll="true"
        className="custom-scrollbar min-h-0 flex-1 overflow-auto overscroll-x-contain overscroll-y-auto touch-pan-x touch-pan-y touch-pinch-zoom bg-white dark:bg-slate-950"
        style={{
          WebkitOverflowScrolling: 'touch',
          touchAction: 'pan-x pan-y pinch-zoom',
        }}
      >
        <table
          role="grid"
          aria-label={`${reportTitle}: ${partyName}`}
          className={cn('w-full min-w-[1080px] border-collapse text-right', density.tableText)}
        >
          <thead className="sticky top-0 z-20 select-none shadow-xs">
            {/* Row 0: Classic Customer Banner Header */}
            <tr className="bg-[#e8e6df] text-xs font-extrabold text-slate-900 dark:bg-slate-800 dark:text-slate-100">
              <th colSpan={7} className={cn('px-3 py-1.5 text-center', gridBorder)}>
                <span className="text-slate-500 dark:text-slate-400">{partyBannerLabel}: </span>
                <span>{partyName}</span>
                {partyPhone ? (
                  <span dir="ltr" className="mr-2 font-mono text-[11px] font-bold text-slate-600 dark:text-slate-300">
                    {partyPhone}
                  </span>
                ) : null}
              </th>
              <th colSpan={4} className={cn('px-3 py-1.5 text-center', gridBorder)}>
                <span className="text-slate-500 dark:text-slate-400">تفاصيل الأصناف والأسعار</span>
                <span className="mx-1.5 text-slate-400">•</span>
                <span>{activeCurrencyLabel}</span>
              </th>
            </tr>

            {/* Row 1: Column Headers (Exact Classic Order + Actions) */}
            <tr
              className={cn(
                'border-b-2 border-slate-400 bg-[#ddd9ce] font-black text-slate-950 dark:border-slate-600 dark:bg-slate-800/95 dark:text-slate-100',
                density.headerText
              )}
            >
              <th className={cn('no-print w-9 p-1.5 text-center', gridBorder)}>
                <button
                  type="button"
                  onClick={onToggleSelectAll}
                  className="inline-flex items-center justify-center text-slate-700 hover:text-blue-700 dark:text-slate-300 dark:hover:text-blue-400"
                  title="تحديد / إلغاء تحديد الكل"
                >
                  {allSelected ? <CheckSquare size={15} /> : <Square size={15} />}
                </button>
              </th>
              <th className={cn('w-28 p-1.5 text-center', gridBorder)}>التاريخ</th>
              <th className={cn('w-28 p-1.5 text-center text-rose-900 dark:text-rose-200', gridBorder)}>
                مدين
              </th>
              <th className={cn('w-28 p-1.5 text-center text-emerald-900 dark:text-emerald-200', gridBorder)}>
                دائن
              </th>
              <th className={cn('w-32 p-1.5 text-center', gridBorder)}>الرصيد</th>
              <th className={cn('min-w-[300px] p-1.5 text-center', gridBorder)}>البيان</th>
              <th className={cn('w-36 p-1.5 text-center', gridBorder)}>بيان الحركة</th>
              <th className={cn('w-24 p-1.5 text-center', gridBorder)}>الكمية</th>
              <th className={cn('w-28 p-1.5 text-center', gridBorder)}>سعر الإفرادي</th>
              <th className={cn('w-28 p-1.5 text-center', gridBorder)}>الإجمالي</th>
              <th className={cn('no-print w-28 p-1.5 text-center', gridBorder)}>الإجراءات</th>
            </tr>
          </thead>

          <tbody className="font-sans">
            {displayMovements.length === 0 ? (
              <tr>
                <td
                  colSpan={11}
                  className={cn('py-14 text-center text-sm font-bold text-slate-500', gridBorder)}
                >
                  لا توجد حركات مسجلة في كشف الحساب وفق المعايير المحددة.
                </td>
              </tr>
            ) : (
              <>
                {/* Opening Balance Row (الرصيد السابق) */}
                {chronologicalOrder && (
                  <tr className="bg-[#f9f8f5] font-bold text-slate-800 dark:bg-slate-900/70 dark:text-slate-200">
                    <td className={cn('no-print', density.subCellPad, gridBorder)} />
                    <td className={cn(density.subCellPad, gridBorder)} />
                    <td className={cn(density.subCellPad, gridBorder)} />
                    <td className={cn(density.subCellPad, gridBorder)} />
                    <td
                      dir="ltr"
                      className={cn(
                        'whitespace-nowrap text-left font-mono font-black tabular-nums',
                        density.monoText,
                        density.subCellPad,
                        gridBorder
                      )}
                    >
                      {formatClassicBalance(openingBalance)}
                    </td>
                    <td
                      className={cn(
                        'text-right font-extrabold text-slate-900 dark:text-white',
                        density.subCellPad,
                        gridBorder
                      )}
                    >
                      الرصيد السابق
                    </td>
                    <td className={cn(density.subCellPad, gridBorder)} />
                    <td className={cn(density.subCellPad, gridBorder)} />
                    <td className={cn(density.subCellPad, gridBorder)} />
                    <td className={cn(density.subCellPad, gridBorder)} />
                    <td className={cn('no-print', density.subCellPad, gridBorder)} />
                  </tr>
                )}

                {displayMovements.map((row, idx) => {
                  const colorKey =
                    rowColors.get(row.id) ||
                    (row.reference_id ? rowColors.get(row.reference_id) : undefined) ||
                    (row.ref ? rowColors.get(row.ref) : undefined);

                  const isRowExpanded = showInlineDetails
                    ? Boolean(row.reference_id) && !collapsedRowIds.has(row.id)
                    : effectiveExpandedIds.has(row.id);

                  return (
                    <StatementExcelRow
                      key={row.id}
                      row={row}
                      idx={idx}
                      partyName={partyName}
                      partyType={partyType}
                      density={density}
                      gridBorder={gridBorder}
                      isSelected={selectedRowIds.has(row.id)}
                      isExpanded={isRowExpanded}
                      preloadedDetails={
                        row.reference_id && batchDetailsMap instanceof Map
                          ? (batchDetailsMap.get(row.reference_id) ?? null)
                          : null
                      }
                      isBatchDetailsLoading={isBatchDetailsLoading}
                      colorKey={colorKey}
                      isColorPickerOpen={activeColorPickerRowId === row.id}
                      activeCellCol={activeCell?.row === idx ? activeCell.col : null}
                      onSelectCell={col => {
                        setActiveCell({ row: idx, col });
                      }}
                      onToggleSelection={onToggleRowSelection}
                      onToggleExpand={handleToggleExpand}
                      onOpenColorPicker={onOpenColorPicker}
                      onApplyColor={onApplyColorToSingleRow}
                      onPrintSingleTransaction={onPrintSingleTransaction}
                      onOpenInvoiceModal={onOpenInvoiceModal}
                      onOpenBondModal={onOpenBondModal}
                      onEditInvoice={id => {
                        if (onEditInvoice) onEditInvoice(id);
                        else setEditingInvoiceId(id);
                      }}
                    />
                  );
                })}
              </>
            )}
          </tbody>

          <StatementExcelFooter
            totals={footerTotalsByCurrency}
            density={density}
            gridBorder={gridBorder}
          />
        </table>
      </div>

      {!onEditInvoice && editingInvoiceId && (
        <Suspense fallback={null}>
          <EditInvoiceModal
            invoiceId={editingInvoiceId}
            isOpen={true}
            onClose={() => {
              setEditingInvoiceId(null);
            }}
            onSuccess={() => {
              setEditingInvoiceId(null);
            }}
          />
        </Suspense>
      )}
    </div>
  );
};

export default StatementExcelView;
