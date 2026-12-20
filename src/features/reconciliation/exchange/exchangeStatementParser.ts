/**
 * exchangeStatementParser.ts
 * Pure Excel/CSV parser for bank & exchange company statements (العمقي، البسيري، الكريمي...).
 * Uses `loadXLSX()` from `excelExporterBase` so initial bundle stays light.
 */
import { enableWorkbookRtl, loadXLSX } from '../../../core/utils/excelExporterBase';

export interface ExchangeStatementEntry {
  rowIndex: number;
  date: string; // YYYY-MM-DD
  description: string;
  reference: string;
  debit: number;
  credit: number;
  balance: number | null;
}

export interface ParsedExchangeStatement {
  entries: ExchangeStatementEntry[];
  endingBalance: number | null;
  totalDebit: number;
  totalCredit: number;
  detectedColumns: string[];
  skippedRows: number;
}

const ARABIC_INDIC_MAP: Record<string, string> = {
  '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4',
  '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
  '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4',
  '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9',
};

const normalizeDigits = (raw: string): string =>
  raw.replace(/[٠-٩۰-۹]/g, ch => ARABIC_INDIC_MAP[ch] ?? ch);

export const parseNumericCell = (value: unknown): number => {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : 0;
  }
  if (typeof value !== 'string') return 0;
  const trimmed = normalizeDigits(value).trim();
  const isParenNegative = /^\(.*\)$/.test(trimmed);
  const cleaned = trimmed
    .replace(/٬/g, ',')
    .replace(/٫/g, '.')
    .replace(/,/g, '')
    .replace(/[^\d.-]/g, '')
    .trim();
  if (cleaned === '' || cleaned === '-' || cleaned === '.') return 0;
  const parsed = Number(cleaned);
  if (!Number.isFinite(parsed)) return 0;
  return isParenNegative ? -Math.abs(parsed) : parsed;
};

const excelSerialToIso = (serial: number): string | null => {
  if (!Number.isFinite(serial) || serial < 20000 || serial > 90000) return null;
  const utcDays = Math.floor(serial - 25569);
  const dt = new Date(utcDays * 86400 * 1000);
  if (Number.isNaN(dt.getTime())) return null;
  return dt.toISOString().slice(0, 10);
};

export const normalizeStatementDate = (value: unknown): string | null => {
  if (typeof value === 'number') {
    return excelSerialToIso(value);
  }
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const y = value.getFullYear();
    const m = String(value.getMonth() + 1).padStart(2, '0');
    const d = String(value.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  if (typeof value !== 'string') return null;
  const text = normalizeDigits(value).trim();
  if (text === '') return null;

  const isoMatch = text.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (isoMatch) {
    const [, y, m, d] = isoMatch;
    if (y && m && d) {
      return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
    }
  }

  const dmyMatch = text.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
  if (dmyMatch) {
    const [, d, m, y] = dmyMatch;
    if (y && m && d) {
      return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
    }
  }

  return null;
};

interface ColumnIndexMap {
  date: number;
  description: number;
  reference: number;
  debit: number;
  credit: number;
  amount: number;
  balance: number;
}

const headerMatches = (cell: string, patterns: RegExp[]): boolean =>
  patterns.some(p => p.test(cell));

const DATE_PATTERNS = [/تاريخ/, /\bdate\b/i];
const DESC_PATTERNS = [/بيان/, /شرح/, /تفاصيل/, /وصف/, /desc/i, /narrat/i, /particular/i];
const REF_PATTERNS = [/مرجع/, /رقم\s*السند/, /رقم\s*العملية/, /سند/, /حوالة/, /\bref\b/i, /voucher/i, /\bno\b/i];
const DEBIT_EXCLUDE_PATTERNS = [/سعر\s*الصرف/, /المصرف/, /اسم\s*الصراف/, /شركة\s*الصراف/];
const CREDIT_EXCLUDE_PATTERNS = [/المحول\s*له/, /المرسل\s*له/, /المستلم/, /المستفيد/];
const DEBIT_PATTERNS = [/مدين/, /عليه/, /سحب/, /(^|\s)صرف(\s|$)/, /منصرف/, /\bdebit\b/i, /\bdr\b/i, /withdraw/i, /\bout\b/i];
const CREDIT_PATTERNS = [/دائن/, /(^|\s)له(\s|$)/, /إيداع/, /ايداع/, /قبض/, /\bcredit\b/i, /\bcr\b/i, /deposit/i, /\bin\b/i];
const AMOUNT_PATTERNS = [/مبلغ/, /قيمة/, /\bamount\b/i];
const BALANCE_PATTERNS = [/رصيد/, /\bbalance\b/i];

const findHeaderRow = (rows: unknown[][]): { rowIndex: number; map: ColumnIndexMap } | null => {
  const limit = Math.min(rows.length, 25);
  for (let r = 0; r < limit; r++) {
    const row = rows[r];
    if (!Array.isArray(row)) continue;
    const map: ColumnIndexMap = {
      date: -1,
      description: -1,
      reference: -1,
      debit: -1,
      credit: -1,
      amount: -1,
      balance: -1,
    };
    for (let c = 0; c < row.length; c++) {
      const label = normalizeDigits(String(row[c] ?? '')).trim();
      if (label === '') continue;
      if (map.date === -1 && headerMatches(label, DATE_PATTERNS)) map.date = c;
      else if (map.debit === -1 && !headerMatches(label, DEBIT_EXCLUDE_PATTERNS) && headerMatches(label, DEBIT_PATTERNS)) map.debit = c;
      else if (map.credit === -1 && !headerMatches(label, CREDIT_EXCLUDE_PATTERNS) && headerMatches(label, CREDIT_PATTERNS)) map.credit = c;
      else if (map.balance === -1 && headerMatches(label, BALANCE_PATTERNS)) map.balance = c;
      else if (map.reference === -1 && headerMatches(label, REF_PATTERNS)) map.reference = c;
      else if (map.description === -1 && headerMatches(label, DESC_PATTERNS)) map.description = c;
      else if (map.amount === -1 && headerMatches(label, AMOUNT_PATTERNS)) map.amount = c;
    }

    const hasAmountCol = map.debit !== -1 || map.credit !== -1 || map.amount !== -1;
    if (map.date !== -1 && hasAmountCol) {
      return { rowIndex: r, map };
    }
  }
  return null;
};

/** Pure parser for already-extracted spreadsheet matrix rows (easy to unit test). */
export function parseExchangeStatementRows(rawRows: unknown[][]): ParsedExchangeStatement {
  const header = findHeaderRow(rawRows);
  if (!header) {
    throw new Error(
      'تعذر التعرّف على أعمدة الكشف. تأكد من وجود أعمدة: التاريخ، البيان، مدين/دائن (أو المبلغ).'
    );
  }

  const { rowIndex: headerIdx, map } = header;
  const headerRow = rawRows[headerIdx] ?? [];
  const detectedColumns = headerRow
    .map(c => String(c ?? '').trim())
    .filter(Boolean);

  const entries: ExchangeStatementEntry[] = [];
  let totalDebit = 0;
  let totalCredit = 0;
  let endingBalance: number | null = null;
  let skippedRows = 0;

  for (let r = headerIdx + 1; r < rawRows.length; r++) {
    const row = rawRows[r];
    if (!Array.isArray(row) || row.every(c => String(c ?? '').trim() === '')) {
      continue;
    }

    const date = normalizeStatementDate(row[map.date]);
    if (!date) {
      skippedRows += 1;
      continue;
    }

    const description = map.description !== -1 ? String(row[map.description] ?? '').trim() : '';
    const reference = map.reference !== -1 ? String(row[map.reference] ?? '').trim() : '';

    let debit = map.debit !== -1 ? Math.abs(parseNumericCell(row[map.debit])) : 0;
    let credit = map.credit !== -1 ? Math.abs(parseNumericCell(row[map.credit])) : 0;

    if (map.debit === -1 && map.credit === -1 && map.amount !== -1) {
      const signed = parseNumericCell(row[map.amount]);
      // Exchange statement convention: positive amount = inflow (credit), negative = outflow (debit)
      if (signed >= 0) credit = signed;
      else debit = Math.abs(signed);
    }

    if (debit === 0 && credit === 0) {
      skippedRows += 1;
      continue;
    }

    const balanceCell = map.balance !== -1 ? row[map.balance] : null;
    const balance =
      balanceCell !== null && balanceCell !== undefined && String(balanceCell).trim() !== ''
        ? parseNumericCell(balanceCell)
        : null;

    if (balance !== null) endingBalance = balance;
    totalDebit += debit;
    totalCredit += credit;

    entries.push({
      rowIndex: r + 1,
      date,
      description,
      reference,
      debit: Math.round(debit * 100) / 100,
      credit: Math.round(credit * 100) / 100,
      balance,
    });
  }

  return {
    entries,
    endingBalance,
    totalDebit: Math.round(totalDebit * 100) / 100,
    totalCredit: Math.round(totalCredit * 100) / 100,
    detectedColumns,
    skippedRows,
  };
}

/** Lazy-loads `xlsx-js-style` and parses the first sheet of an uploaded Excel/CSV statement. */
export async function parseExchangeStatementFile(file: File): Promise<ParsedExchangeStatement> {
  const XLSX = await loadXLSX();
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array', cellDates: false });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    throw new Error('ملف الكشف فارغ ولا يحتوي على أي ورقة عمل.');
  }
  const sheet = workbook.Sheets[firstSheetName];
  if (!sheet) {
    throw new Error('تعذر قراءة ورقة العمل الأولى من الملف.');
  }
  const rawRows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: '',
    blankrows: false,
  });
  return parseExchangeStatementRows(rawRows);
}

/** Downloads a clean Arabic Excel template for exchange/bank statement imports. */
export async function downloadExchangeTemplateExcel(): Promise<void> {
  const XLSX = await loadXLSX();
  const rows = [
    ['التاريخ', 'المرجع', 'البيان', 'مدين', 'دائن', 'الرصيد'],
    ['2026-12-01', 'TX-1001', 'حوالة مبيعات - العميل محمد', 0, 1500, 1500],
    ['2026-12-02', 'TX-1002', 'تحويل إلى مورد قطع غيار', 750, 0, 750],
  ];
  const sheet = XLSX.utils.aoa_to_sheet(rows);
  sheet['!cols'] = [
    { wch: 14 },
    { wch: 14 },
    { wch: 36 },
    { wch: 14 },
    { wch: 14 },
    { wch: 16 },
  ];
  const wb = XLSX.utils.book_new();
  enableWorkbookRtl(wb);
  XLSX.utils.book_append_sheet(wb, sheet, 'كشف الصرافة');
  XLSX.writeFile(wb, 'نموذج_كشف_الصرافة.xlsx');
}
