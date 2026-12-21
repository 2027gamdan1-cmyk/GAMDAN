import {
  appendSheetToWorkbook,
  applyFreezeRows,
  attachLiveSumFormula,
  buildStyledSheet,
  loadXLSX,
  saveWorkbookToFile,
  type XlsxLike,
  type XlsxSheet,
} from './excelExporterBase';

export interface AccountingExcelReportOptions {
  fileName: string;
  sheetName: string;
  title: string;
  subtitle?: string;
  currencyCode: string;
  headers: string[];
  rows: Array<Array<string | number>>;
  /** 0-based column indices that receive a live Excel =SUM(...) formula in the totals row. */
  sumColumnIndices: number[];
}

const sanitizeSheetName = (name: string): string =>
  name.replace(/[:\\/?*[\]]/g, ' ').trim().slice(0, 31) || 'Sheet1';

const wireSumFormulas = (
  XLSX: XlsxLike,
  sheet: XlsxSheet,
  rowCount: number,
  sumColumnIndices: number[]
): void => {
  const dataStartRow = 3;
  const dataEndRow = 2 + rowCount;
  const totalRowIndex = 3 + rowCount;
  for (const col of sumColumnIndices) {
    if (col <= 0) continue; // preserve 'الإجمالي' label in column 0
    attachLiveSumFormula({
      sheet,
      targetRef: XLSX.utils.encode_cell({ r: totalRowIndex, c: col }),
      startRef: XLSX.utils.encode_cell({ r: dataStartRow, c: col }),
      endRef: XLSX.utils.encode_cell({ r: dataEndRow, c: col }),
    });
  }
};

/**
 * Exports a crisp RTL accounting Excel workbook with:
 * - Auto-fitted columns & styled header/alternate rows
 * - Pinned frozen header rows
 * - Live Excel =SUM(...) formulas (never static hardcoded totals!)
 */
export const exportAccountingTableExcel = async (
  opts: AccountingExcelReportOptions
): Promise<void> => {
  const XLSX = await loadXLSX();
  const colCount = opts.headers.length;
  const hasSums = opts.rows.length > 0 && opts.sumColumnIndices.length > 0;
  const aoa: unknown[][] = [
    [opts.title],
    [opts.subtitle ?? `العملة: ${opts.currencyCode}`],
    opts.headers,
    ...opts.rows,
  ];
  if (hasSums) {
    aoa.push(opts.headers.map((_, idx) => (idx === 0 ? 'الإجمالي' : '')));
  }

  const sheet = buildStyledSheet(XLSX, aoa, {
    colWidths: Array.from({ length: colCount }, () => 16),
    merges: [
      { s: { r: 0, c: 0 }, e: { r: 0, c: Math.max(0, colCount - 1) } },
      { s: { r: 1, c: 0 }, e: { r: 1, c: Math.max(0, colCount - 1) } },
    ],
    styling: {
      companyRow: 0,
      subHeaderRows: [1, 1],
      tableHeaderRow: 2,
      alternate: { startRow: 2, endRow: aoa.length - 1, parity: 'odd' },
      numericColumns: opts.sumColumnIndices,
      columnCount: colCount,
    },
  });

  if (hasSums) wireSumFormulas(XLSX, sheet, opts.rows.length, opts.sumColumnIndices);
  applyFreezeRows(sheet, 3);
  const wb = XLSX.utils.book_new();
  appendSheetToWorkbook(XLSX, wb, sheet, sanitizeSheetName(opts.sheetName));
  await saveWorkbookToFile(wb, opts.fileName);
};
