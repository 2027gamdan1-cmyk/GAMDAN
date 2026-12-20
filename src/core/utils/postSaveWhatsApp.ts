import { formatCurrency } from './currencyUtils';

export interface QuickInvoiceWhatsAppParams {
  companyHeader?: string | undefined;
  partyName: string;
  invoiceNumber: string;
  issueDate: string;
  paymentMethod: 'cash' | 'credit';
  currency: string;
  totalAmount: number;
  paidAmount?: number | undefined;
  remainingAmount?: number | undefined;
  notes?: string | undefined;
}

/**
 * Builds a warm, structured Arabic WhatsApp message for a newly saved sales invoice.
 * Pure helper inside `src/core/utils` with zero feature-layer imports.
 */
export function buildQuickInvoiceWhatsAppMessage(params: QuickInvoiceWhatsAppParams): string {
  const {
    companyHeader,
    partyName,
    invoiceNumber,
    issueDate,
    paymentMethod,
    currency,
    totalAmount,
    paidAmount = 0,
    remainingAmount,
    notes,
  } = params;

  const safeCurrency = (currency || 'SAR').toUpperCase().trim();
  const safeName = partyName.trim() || 'العميل الكريم';
  const methodLabel = paymentMethod === 'cash' ? 'نقداً' : 'آجل';
  const effectiveRemaining =
    remainingAmount !== undefined
      ? Math.max(0, remainingAmount)
      : paymentMethod === 'credit'
        ? Math.max(0, totalAmount - paidAmount)
        : 0;

  const lines = [
    companyHeader?.trim() ? `*${companyHeader.trim()}*` : '',
    `السلام عليكم ورحمة الله وبركاته 🌿`,
    `حياكم الله الأخ الكريم / *${safeName}* المحترم، نسأل الله أن تكونوا في تمام الصحة والعافية.`,
    `نرفق لكم ملخص فاتورة المبيعات الصادرة لحسابكم:`,
    `📄 *رقم الفاتورة:* ${invoiceNumber || '—'}`,
    `📅 *التاريخ:* ${issueDate || '—'}`,
    `💳 *طريقة الدفع:* ${methodLabel}`,
    `💰 *الإجمالي:* ${formatCurrency(totalAmount, safeCurrency)}`,
  ];

  if (paymentMethod === 'credit' && paidAmount > 0) {
    lines.push(`✅ *المدفوع / الدفعة:* ${formatCurrency(paidAmount, safeCurrency)}`);
  }
  if (paymentMethod === 'credit') {
    lines.push(`📌 *المتبقي:* ${formatCurrency(effectiveRemaining, safeCurrency)}`);
  }
  if (notes?.trim()) {
    lines.push(`📝 *ملاحظات:* ${notes.trim()}`);
  }

  lines.push(`نشكر لكم حسن تعاملكم وثقتكم بنا، ويسعدنا تواصلكم في أي وقت. 🤍`);
  return lines.filter(Boolean).join('\n');
}
