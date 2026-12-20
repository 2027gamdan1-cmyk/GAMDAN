/**
 * Warm, respectful Arabic WhatsApp greetings for customer/supplier communication.
 * Pure functions, zero runtime dependencies.
 */

import { formatLocalDate } from './dateUtils';
import { DEFAULT_COMPANY_NAME_AR } from '@/core/branding';

export interface GreetingCurrencyBalance {
  currency: string;
  totalDebit?: number | undefined;
  totalCredit?: number | undefined;
  finalBalance: number;
}

export interface WarmStatementGreetingParams {
  partyName: string;
  partyType?: 'customer' | 'supplier' | 'both' | 'all' | 'employee' | undefined;
  companyName?: string | undefined;
  dateRangeText?: string | undefined;
  bankInfo?: string | undefined;
  currencies: GreetingCurrencyBalance[];
  /** Explicit format label included in the closing attachment hint (e.g. 'PDF', 'Excel (.xlsx)', 'PDF / Excel'). */
  attachmentFormat?: string | undefined;
  /** Optional override when sending two or more separate files (SAR & YER). */
  isSeparateDualFiles?: boolean | undefined;
  /** When true (text-only balance reminder buttons), avoids claiming files are attached. */
  isBalanceSummaryOnly?: boolean | undefined;
}

const fmt = (val: number): string =>
  Number.isFinite(val)
    ? val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : '0.00';

const currencyLabel = (code: string): { flag: string; title: string } => {
  const upper = code.trim().toUpperCase();
  if (upper === 'SAR') return { flag: '🇸🇦', title: 'حساب الريال السعودي (SAR)' };
  if (upper === 'YER') return { flag: '🇾🇪', title: 'حساب الريال اليمني (YER)' };
  if (upper === 'USD') return { flag: '🇺🇸', title: 'حساب الدولار الأمريكي (USD)' };
  if (upper === 'OMR') return { flag: '🇴🇲', title: 'حساب الريال العماني (OMR)' };
  return { flag: '🌐', title: `حساب عملة (${upper})` };
};

export function buildWarmStatementGreeting(params: WarmStatementGreetingParams): string {
  const {
    partyName,
    partyType = 'customer',
    companyName = DEFAULT_COMPANY_NAME_AR,
    dateRangeText,
    bankInfo,
    currencies,
    attachmentFormat = 'PDF / Excel',
    isBalanceSummaryOnly = false,
    isSeparateDualFiles = !isBalanceSummaryOnly && currencies.length > 1,
  } = params;

  const isSupplier = partyType === 'supplier';
  const today = formatLocalDate();
  const safeName = (partyName || '').trim() || (isSupplier ? 'شركائنا الكرام' : 'عميلنا العزيز');
  const greetingTitle = isSupplier ? 'الأخ الكريم / السادة' : 'أخي الكريم / الأستاذ';
  const separatePhrase =
    currencies.length > 2 ? `*${currencies.length} كشوف حساب منفصلة*` : '*كشفَي حساب منفصلين*';

  const lines: string[] = [
    `السلام عليكم ورحمة الله وبركاته 🌿`,
    `حياكم الله ${greetingTitle} *${safeName}* المحترم،`,
    `نسأل الله أن تكونوا في تمام الصحة والعافية، وأن يبارك لكم في أعمالكم وأرزاقكم. ✨`,
    ``,
    isBalanceSummaryOnly
      ? `نود مشاركتكم ملخص أرصدة حسابكم الحالي لدينا، نرجو منكم التكرم بالاطلاع والمطابقة:`
      : isSeparateDualFiles
        ? `نرفق لحضراتكم ${separatePhrase} (${attachmentFormat}) لكل عملة على حدة، نرجو منكم التكرم بالاطلاع والمراجعة:`
        : `نرفق لحضراتكم كشف الحساب المالي (${attachmentFormat})، نرجو منكم التكرم بالاطلاع والمراجعة:`,
    `━━━━━━━━━━━━━━━━━━━━━━━━━━`,
    `🏢 *المنشأة:* ${companyName || DEFAULT_COMPANY_NAME_AR}`,
    `📅 *الفترة:* ${dateRangeText || `حتى تاريخ ${today}`}`,
    `━━━━━━━━━━━━━━━━━━━━━━━━━━`,
  ];

  currencies.forEach((item, idx) => {
    const cur = item.currency.trim().toUpperCase();
    const { flag, title } = currencyLabel(cur);
    const balText =
      Math.abs(item.finalBalance) < 0.01
        ? `الرصيد خالص ومتوازن: *0.00 ${cur}*`
        : isSupplier
          ? item.finalBalance > 0
            ? `الرصيد المستحق لكم (دائن): *${fmt(item.finalBalance)} ${cur}*`
            : `رصيد لصالح الشركة / دفعة مقدمة: *${fmt(Math.abs(item.finalBalance))} ${cur}*`
          : item.finalBalance > 0
            ? `المبلغ المستحق عليكم (مدين): *${fmt(item.finalBalance)} ${cur}*`
            : `رصيد دائن لصالحكم (له): *${fmt(Math.abs(item.finalBalance))} ${cur}*`;

    lines.push(`${flag} *${title}*`);
    if (typeof item.totalDebit === 'number' && Number.isFinite(item.totalDebit)) {
      lines.push(`▫️ إجمالي المدين (+): ${fmt(item.totalDebit)} ${cur}`);
    }
    if (typeof item.totalCredit === 'number' && Number.isFinite(item.totalCredit)) {
      lines.push(`▫️ إجمالي الدائن (-): ${fmt(item.totalCredit)} ${cur}`);
    }
    lines.push(`📌 ${balText}`);
    if (idx < currencies.length - 1) {
      lines.push(`──────────────────────────`);
    }
  });

  if (bankInfo && bankInfo.trim() !== '') {
    lines.push(`━━━━━━━━━━━━━━━━━━━━━━━━━━`);
    lines.push(`💳 *بيانات السداد البنكي:*\n${bankInfo.trim()}`);
  }

  lines.push(`━━━━━━━━━━━━━━━━━━━━━━━━━━`);
  lines.push(
    isBalanceSummaryOnly
      ? `📁 _في حال رغبتكم بكشف تفصيلي PDF أو Excel لكل عملة، يسعدنا إرساله فوراً._`
      : isSeparateDualFiles
        ? `📁 _تم تجهيز ${currencies.length > 2 ? `${currencies.length} كشوف منفصلة` : 'كشفين منفصلين ومفصلين'} لكل عملة لسهولة المراجعة والمطابقة._`
        : `📁 _نرجو إفادتنا بأي ملاحظة إن وجدت، شاكرين لكم سرعة التجاوب._`
  );
  lines.push(`شاكرين ومقدرين حسن تعاملكم وثقتكم الدائمة بنا، ودمتم بخير وعافية. 🌹`);

  return lines.join('\n');
}

export interface WarmDocumentGreetingParams {
  partyName?: string | null | undefined;
  documentLabel: string;
  bodyText?: string | undefined;
  companyName?: string | undefined;
}

export function buildWarmDocumentGreeting(params: WarmDocumentGreetingParams): string {
  const safeName = (params.partyName ?? '').trim();
  const header = safeName
    ? [
        `السلام عليكم ورحمة الله وبركاته 🌿`,
        `حياكم الله أخي الكريم / *${safeName}* المحترم،`,
        `نسأل الله أن تكونوا في تمام الصحة والعافية. ✨`,
        `نرجو منكم التكرم بالاطلاع على ${params.documentLabel} المرفق${params.companyName ? ` من *${params.companyName}*` : ''}:`,
      ].join('\n')
    : `السلام عليكم ورحمة الله وبركاته 🌿\nنرجو منكم التكرم بالاطلاع على ${params.documentLabel}:`;

  const footer = `شاكرين ومقدرين حسن تعاملكم الدائم، ودمتم بخير وعافية. 🌹`;
  return params.bodyText ? `${header}\n\n${params.bodyText}\n\n${footer}` : `${header}\n\n${footer}`;
}
