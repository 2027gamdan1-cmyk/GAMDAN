import { loadXLSX, sanitizeExcelCellValue } from '../../../../core/utils/excelExporterBase';
import type { XlsxSheet } from '../../../../core/utils/excelExporterBase';
import { formatLocalDate } from '../../../../core/utils/dateUtils';
import {
  buildCompanyInfoLine,
  crispCellBorder,
  getCell,
  getCurrencyTheme,
  headerBorder,
  totalRowBorder,
  translatePaymentStatusAr,
  type CompanyInfo,
  type StatementEntry,
  type StatementExportOptions,
} from './statementExcelTheme';

import { DEFAULT_COMPANY_NAME_AR } from '@/core/branding';
/**
 * Builds a single, professionally styled statement sheet for a specific currency.
 */
export const buildCurrencyStatementSheet = async (
  company: CompanyInfo,
  partyName: string,
  entries: StatementEntry[],
  currency: string,
  options: StatementExportOptions
): Promise<XlsxSheet> => {
  const XLSX = await loadXLSX();
  const rows: unknown[][] = [];
  const theme = getCurrencyTheme(currency);
  const isSupplier = options.partyType === 'supplier';
  const todayFormatted = formatLocalDate();
  const dateRangeText =
    options.dateFrom && options.dateTo
      ? `الفترة من: ${options.dateFrom} إلى: ${options.dateTo}`
      : `حتى تاريخ: ${todayFormatted}`;

  rows.push([company.name_ar || DEFAULT_COMPANY_NAME_AR]);
  rows.push([`كشف حساب مالي تفصيلي - ${theme.labelAr} | STATEMENT OF ACCOUNT`]);
  rows.push([buildCompanyInfoLine(company)]);
  rows.push([]);

  rows.push([
    `${isSupplier ? 'المورد / الجهة' : 'العميل / الجهة'}: ${partyName}`,
    '',
    '',
    `عملة الكشف: ${theme.labelAr}`,
    '',
    '',
    `تاريخ التقرير: ${todayFormatted}`,
    '',
    '',
  ]);
  rows.push([
    options.partyPhone
      ? `رقم الهاتف: ${options.partyPhone}`
      : `التصنيف: ${options.partyCategory || (isSupplier ? 'مورد' : 'عميل')}`,
    '',
    '',
    dateRangeText,
    '',
    '',
    `عدد الحركات: ${entries.length}`,
    '',
    '',
  ]);
  rows.push([]);

  const tableHeaderIndex = rows.length;
  rows.push([
    'م',
    'التاريخ',
    'نوع الحركة / السند',
    'رقم المرجع',
    'البيان والتفاصيل',
    'حالة السداد',
    'مدين (+)',
    'دائن (-)',
    `الرصيد (${currency})`,
  ]);

  let totalDebit = 0;
  let totalCredit = 0;
  let runningBalance = 0;

  // Compute running balance strictly chronologically (oldest -> newest) first,
  // excluding opening/brought-forward rows from period movement totals while
  // preserving server-computed balance when present.
  const computedEntries = entries.map(entry => {
    const debit = Number(entry.debit) || 0;
    const credit = Number(entry.credit) || 0;
    const isOpening =
      entry.is_opening === true ||
      entry.operation_type === 'رصيد افتتاحي' ||
      entry.operation_type === 'رصيد مرحّل' ||
      entry.operation_type === 'رصيد ما قبل الفترة' ||
      entry.reference_no === 'OPENING' ||
      entry.reference_no === 'رصيد سابق';
    if (!isOpening) {
      totalDebit += debit;
      totalCredit += credit;
    }
    const computedStep = runningBalance + (isSupplier ? credit - debit : debit - credit);
    const hasServerBalance =
      typeof entry.balance === 'number' && Number.isFinite(entry.balance);
    runningBalance = hasServerBalance ? entry.balance : computedStep;
    return {
      entry,
      debit,
      credit,
      runningBalance,
      isOpening,
    };
  });

  const finalBalance = runningBalance;
  const newestFirstComputed = [...computedEntries].reverse();

  newestFirstComputed.forEach((item, idx) => {
    const { entry, debit, credit, runningBalance: rowBalance } = item;
    rows.push([
      idx + 1,
      sanitizeExcelCellValue(entry.date || ''),
      sanitizeExcelCellValue(entry.operation_type || 'قيد محاسبي'),
      sanitizeExcelCellValue(entry.reference_no || '—'),
      sanitizeExcelCellValue(entry.desc || '—'),
      translatePaymentStatusAr(entry.payment_status),
      debit,
      credit,
      rowBalance,
    ]);
  });
  const summaryStatusText =
    Math.abs(finalBalance) < 0.01
      ? 'متزن / خالص'
      : isSupplier
        ? finalBalance > 0
          ? 'مستحق للمورد (له)'
          : 'دفعة مقدمة للمورد (عليه)'
        : finalBalance > 0
          ? 'متبقي على العميل (مدين)'
          : 'متبقي للعميل (دائن)';

  const summaryRowIndex = rows.length;
  rows.push([
    `إجمالي الحركات (${currency})`,
    '',
    '',
    '',
    '',
    `صافي الرصيد المستحق: ${summaryStatusText}`,
    totalDebit,
    totalCredit,
    finalBalance,
  ]);

  rows.push([]);
  if (company.bank_name || company.bank_account_iban) {
    rows.push([
      `📌 تعليمات السداد البنكي: البنك: ${company.bank_name || '—'} | الآيبان (IBAN): ${company.bank_account_iban || '—'}`,
    ]);
  }
  rows.push([
    `تم استخراج هذا الكشف آلياً من ${company.name_ar || DEFAULT_COMPANY_NAME_AR}.`,
  ]);

  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [
    { wch: 6 },
    { wch: 14 },
    { wch: 18 },
    { wch: 16 },
    { wch: 38 },
    { wch: 14 },
    { wch: 18 },
    { wch: 18 },
    { wch: 20 },
  ];

  ws['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 8 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: 8 } },
    { s: { r: 2, c: 0 }, e: { r: 2, c: 8 } },
    { s: { r: 4, c: 0 }, e: { r: 4, c: 2 } },
    { s: { r: 4, c: 3 }, e: { r: 4, c: 5 } },
    { s: { r: 4, c: 6 }, e: { r: 4, c: 8 } },
    { s: { r: 5, c: 0 }, e: { r: 5, c: 2 } },
    { s: { r: 5, c: 3 }, e: { r: 5, c: 5 } },
    { s: { r: 5, c: 6 }, e: { r: 5, c: 8 } },
    { s: { r: summaryRowIndex, c: 0 }, e: { r: summaryRowIndex, c: 4 } },
  ];

  if (company.bank_name || company.bank_account_iban) {
    ws['!merges'].push({
      s: { r: summaryRowIndex + 2, c: 0 },
      e: { r: summaryRowIndex + 2, c: 8 },
    });
    ws['!merges'].push({
      s: { r: summaryRowIndex + 3, c: 0 },
      e: { r: summaryRowIndex + 3, c: 8 },
    });
  } else {
    ws['!merges'].push({
      s: { r: summaryRowIndex + 2, c: 0 },
      e: { r: summaryRowIndex + 2, c: 8 },
    });
  }

  ws['!views'] = [{ showGridLines: true }];
  ws['!rows'] = rows.map((_, rIdx) => {
    if (rIdx === 0) return { hpt: 30 };
    if (rIdx === 1) return { hpt: 22 };
    if (rIdx === 2) return { hpt: 18 };
    if (rIdx === 3 || rIdx === 6) return { hpt: 8 };
    if (rIdx === 4 || rIdx === 5) return { hpt: 20 };
    if (rIdx === tableHeaderIndex) return { hpt: 24 };
    if (rIdx === summaryRowIndex) return { hpt: 24 };
    return { hpt: 20 };
  });

  const range = XLSX.utils.decode_range(ws['!ref'] || 'A1:I1');
  for (let R = range.s.r; R <= range.e.r; ++R) {
    for (let C = range.s.c; C <= range.e.c; ++C) {
      const cell = getCell(ws, XLSX.utils.encode_cell({ r: R, c: C }));
      if (cell === undefined) continue;

      cell.s = {
        border: crispCellBorder,
        alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
        font: { name: 'Calibri', sz: 10, color: { rgb: '1E293B' } },
      };

      if (typeof cell.v === 'number') {
        if (C === 0) {
          cell.z = '0';
        } else {
          cell.z = '#,##0.00';
          cell.s.alignment = { horizontal: 'right', vertical: 'center' };
          cell.s.font = { name: 'Calibri', sz: 10.5, bold: false, color: { rgb: '0F172A' } };
        }
      }

      if (R === 0) {
        cell.s.font = { name: 'Calibri', sz: 16, bold: true, color: { rgb: 'FFFFFF' } };
        cell.s.fill = { fgColor: { rgb: theme.primaryBg } };
      } else if (R === 1) {
        cell.s.font = { name: 'Calibri', sz: 12, bold: true, color: { rgb: 'FFFFFF' } };
        cell.s.fill = { fgColor: { rgb: theme.subtitleBg } };
      } else if (R === 2) {
        cell.s.font = { name: 'Calibri', sz: 10, color: { rgb: '334155' } };
        cell.s.fill = { fgColor: { rgb: 'F1F5F9' } };
      } else if (R === 4 || R === 5) {
        cell.s.font = { name: 'Calibri', sz: 10, bold: true, color: { rgb: '1E293B' } };
        cell.s.fill = { fgColor: { rgb: 'F8FAFC' } };
        cell.s.alignment = { horizontal: C === 0 ? 'right' : 'center', vertical: 'center' };
      } else if (R === tableHeaderIndex) {
        cell.s.border = headerBorder;
        cell.s.fill = { fgColor: { rgb: theme.primaryBg } };
        cell.s.font = { name: 'Calibri', sz: 10.5, bold: true, color: { rgb: 'FFFFFF' } };
      } else if (R > tableHeaderIndex && R < summaryRowIndex) {
        const rowItem = newestFirstComputed[R - tableHeaderIndex - 1];
        const opType = rowItem?.entry.operation_type ?? '';
        const isRowOpening = rowItem?.isOpening === true;
        const isReceiptRow = /قبض|سداد|دفعة|صرف|تخفيض|خصم/.test(opType);
        const isReturnRow = /مرتجع|إرجاع/.test(opType);
        if (C === 4) {
          cell.s.alignment = { horizontal: 'right', vertical: 'center', wrapText: true };
        }
        if (C === 6 && typeof cell.v === 'number' && cell.v > 0) {
          cell.s.font = { name: 'Calibri', sz: 10.5, bold: true, color: { rgb: '059669' } };
        }
        if (C === 7 && typeof cell.v === 'number' && cell.v > 0) {
          cell.s.font = { name: 'Calibri', sz: 10.5, bold: true, color: { rgb: 'E11D48' } };
        }
        if (C === 8) {
          cell.s.font = { name: 'Calibri', sz: 10.5, bold: true, color: { rgb: theme.balanceText } };
          cell.s.fill = { fgColor: { rgb: theme.balanceBg } };
        } else if (isRowOpening) {
          cell.s.fill = { fgColor: { rgb: 'F1F5F9' } };
        } else if (isReceiptRow) {
          cell.s.fill = { fgColor: { rgb: 'ECFDF5' } };
        } else if (isReturnRow) {
          cell.s.fill = { fgColor: { rgb: 'FFFBEB' } };
        } else if (R % 2 === 0) {
          cell.s.fill = { fgColor: { rgb: 'F8FAFC' } };
        }
      } else if (R === summaryRowIndex) {
        cell.s.border = totalRowBorder;
        cell.s.fill = { fgColor: { rgb: 'E2E8F0' } };
        cell.s.font = { name: 'Calibri', sz: 11, bold: true, color: { rgb: '0F172A' } };
        if (C === 8) {
          cell.s.fill = { fgColor: { rgb: finalBalance >= 0 ? 'DCFCE7' : 'FEE2E2' } };
          cell.s.font = {
            name: 'Calibri',
            sz: 12,
            bold: true,
            color: { rgb: finalBalance >= 0 ? '166534' : '991B1B' },
          };
        }
      } else if (R > summaryRowIndex) {
        cell.s.font = { name: 'Calibri', sz: 10, italic: true, color: { rgb: '64748B' } };
        cell.s.fill = { fgColor: { rgb: 'F8FAFC' } };
      }
    }
  }

  return ws;
};
