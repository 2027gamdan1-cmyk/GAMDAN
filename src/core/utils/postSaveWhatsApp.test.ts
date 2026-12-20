import { describe, expect, it } from 'vitest';
import { buildQuickInvoiceWhatsAppMessage } from './postSaveWhatsApp';

describe('buildQuickInvoiceWhatsAppMessage', () => {
  it('builds a warm Arabic message for a cash sale invoice without remaining debt', () => {
    const msg = buildQuickInvoiceWhatsAppMessage({
      companyHeader: 'النظاري لقطع الغيار',
      partyName: 'محمد علي',
      invoiceNumber: 'INV-1001',
      issueDate: '2026-12-20',
      paymentMethod: 'cash',
      currency: 'SAR',
      totalAmount: 450,
    });

    expect(msg).toContain('النظاري لقطع الغيار');
    expect(msg).toContain('محمد علي');
    expect(msg).toContain('تمام الصحة والعافية');
    expect(msg).toContain('INV-1001');
    expect(msg).toContain('نقداً');
    expect(msg).not.toContain('المتبقي');
  });

  it('includes paid and remaining amounts for a partially paid credit invoice in YER', () => {
    const msg = buildQuickInvoiceWhatsAppMessage({
      partyName: 'مؤسسة الأمل',
      invoiceNumber: 'INV-2044',
      issueDate: '2026-12-20',
      paymentMethod: 'credit',
      currency: 'YER',
      totalAmount: 100000,
      paidAmount: 40000,
      notes: 'تسليم الفرع الأول',
    });

    expect(msg).toContain('آجل');
    expect(msg).toContain('المدفوع / الدفعة');
    expect(msg).toContain('المتبقي');
    expect(msg).toContain('60,000');
    expect(msg).toContain('تسليم الفرع الأول');
  });
});
