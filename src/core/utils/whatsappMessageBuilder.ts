import { buildWhatsAppLink, buildWhatsAppWebLink, resolveWhatsAppPhone } from './whatsapp';

export type WhatsAppDocumentKind =
  | 'invoice'
  | 'bond'
  | 'statement'
  | 'transfer_slip'
  | 'fulfillment_pickup';

export interface UnifiedWhatsAppPayload {
  kind: WhatsAppDocumentKind;
  recipientName?: string | null;
  companyName?: string | null;
  documentNumber?: string | null;
  amount?: number | null;
  currencyCode?: string | null;
  branchName?: string | null;
  extraNote?: string | null;
}

const DOC_TITLES = new Map<WhatsAppDocumentKind, string>([
  ['invoice', 'فاتورة مبيعات'],
  ['bond', 'سند مالي'],
  ['statement', 'كشف حساب'],
  ['transfer_slip', 'بوليصة مناقلة مخزنية'],
  ['fulfillment_pickup', 'إذن استلام بضاعة بين الفروع'],
]);

const cleanText = (value: string | null | undefined): string => (value ?? '').trim();

const formatAmount = (amount: number, currency: string): string =>
  `${amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency}`;

const buildDetailLines = (payload: UnifiedWhatsAppPayload): string[] => {
  const details: string[] = [];
  const docNum = cleanText(payload.documentNumber);
  const branch = cleanText(payload.branchName);
  const note = cleanText(payload.extraNote);

  if (docNum !== '') details.push(`• رقم المستند: ${docNum}`);
  if (typeof payload.amount === 'number' && Number.isFinite(payload.amount)) {
    details.push(`• المبلغ: *${formatAmount(payload.amount, payload.currencyCode ?? 'SAR')}*`);
  }
  if (branch !== '') details.push(`• الفرع: ${branch}`);
  if (note !== '') details.push(`• ملاحظة: ${note}`);
  return details;
};

/**
 * Builds a consistent, polite, high-clarity Arabic WhatsApp message for every ERP document.
 */
export const buildUnifiedWhatsAppMessage = (payload: UnifiedWhatsAppPayload): string => {
  const title = DOC_TITLES.get(payload.kind) ?? 'مستند مالي';
  const greetingName = cleanText(payload.recipientName) || 'عميلنا العزيز';
  const company = cleanText(payload.companyName);
  const companySuffix = company !== '' ? ` من ${company}` : '';

  return [
    `السلام عليكم ورحمة الله وبركاته، ${greetingName} 🌹`,
    'نتمنى لكم دوام الصحة والعافية والتوفيق.',
    '',
    `مرفق لكم *${title}*${companySuffix}:`,
    ...buildDetailLines(payload),
    '',
    'يسعدنا تواصلكم لأي استفسار أو مراجعة.',
  ].join('\n');
};

const isMobileViewport = (): boolean => {
  if (typeof navigator === 'undefined') return false;
  return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
};

/**
 * Opens the right WhatsApp target automatically: mobile app on phones, web.whatsapp.com on desktop.
 */
export const resolveSmartWhatsAppUrl = (
  phone: string | null | undefined,
  message: string,
  fallbackText?: string | null
): string => {
  const cleanPhone = resolveWhatsAppPhone(phone, fallbackText);
  return isMobileViewport()
    ? buildWhatsAppLink(cleanPhone, message)
    : buildWhatsAppWebLink(cleanPhone, message);
};
