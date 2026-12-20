import { formatLocalDate } from '../../../../../core/utils/dateUtils';
import { resolveWhatsAppPhone } from '../../../../../core/utils/whatsapp';
import type { CompanyInfo } from '../../../utils/statementExcelExporter';
import type { StatementMovement } from '../../../service';

export interface CurrencySummary {
  currency: string;
  totalDebit: number;
  totalCredit: number;
  finalBalance: number;
  count: number;
}

export const toAmount = (value: unknown): number => {
  const parsed = Number(value);
  return Number.isNaN(parsed) ? 0 : parsed;
};

export const summarizeByCurrency = (
  movements: StatementMovement[],
  isNewestFirst = false
): CurrencySummary[] => {
  const summaries = new Map<string, CurrencySummary>();
  movements.forEach(m => {
    const curr = (m.currency || 'SAR').trim().toUpperCase();
    const isOpening =
      m.is_bf === 1 || m.type === 'opening_balance' || m.type === 'brought_forward';
    const d = isOpening ? 0 : toAmount(m.debit);
    const c = isOpening ? 0 : toAmount(m.credit);
    const existing = summaries.get(curr);
    if (!existing) {
      summaries.set(curr, {
        currency: curr,
        totalDebit: d,
        totalCredit: c,
        finalBalance: toAmount(m.balance),
        count: 1,
      });
    } else {
      existing.totalDebit += d;
      existing.totalCredit += c;
      if (!isNewestFirst) {
        existing.finalBalance = toAmount(m.balance);
      }
      existing.count += 1;
    }
  });
  return Array.from(summaries.values());
};

export const formatToPhone = (rawPhone: string): string => resolveWhatsAppPhone(rawPhone);

export const hasTextValue = (val: string | null | undefined): val is string =>
  val !== null && val !== undefined && val.length > 0;

export const buildDateRangeLabel = (
  startDate: string | undefined,
  endDate: string | undefined
): string => {
  const hasStart = hasTextValue(startDate);
  const hasEnd = hasTextValue(endDate);
  if (hasStart && hasEnd) return `من ${startDate} إلى ${endDate}`;
  if (hasStart) return `من ${startDate}`;
  if (hasEnd) return `حتى ${endDate}`;
  return `حتى تاريخ ${formatLocalDate()}`;
};

export const buildBankInfoLabel = (company: CompanyInfo): string | undefined => {
  const bankName = hasTextValue(company.bank_name) ? company.bank_name : '';
  const bankIban = hasTextValue(company.bank_account_iban) ? company.bank_account_iban : '';
  if (bankName === '' && bankIban === '') return undefined;
  return `البنك: ${bankName !== '' ? bankName : '—'} | الآيبان: ${bankIban !== '' ? bankIban : '—'}`;
};

export const triggerBlobDownload = (blob: Blob, fileName: string): void => {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
};

export const notifyDirectSendFailure = (
  error: string | undefined,
  fallback: string,
  showToast: (msg: string, type: 'success' | 'error' | 'info' | 'warning') => void
): void => {
  const errMsg = hasTextValue(error) ? error : fallback;
  if (errMsg.includes('not connected') || errMsg.includes('qr')) {
    showToast(
      'جلسة واتساب غير مقترنة (بحاجة لمسح QR). يرجى ربط واتساب من لوحة الوكيل الذكي',
      'warning'
    );
  } else {
    showToast(errMsg, 'error');
  }
};
