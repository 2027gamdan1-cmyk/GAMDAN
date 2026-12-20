import { describe, expect, it } from 'vitest';
import { buildWarmDocumentGreeting, buildWarmStatementGreeting } from './whatsappGreeting';

describe('buildWarmStatementGreeting', () => {
  it('includes warm Arabic greeting, health inquiry, and review request for single currency', () => {
    const msg = buildWarmStatementGreeting({
      partyName: 'محمد عبدالله',
      partyType: 'customer',
      companyName: 'النظاري لقطع الغيار',
      attachmentFormat: 'PDF',
      currencies: [{ currency: 'SAR', totalDebit: 2000, totalCredit: 500, finalBalance: 1500 }],
    });

    expect(msg).toContain('السلام عليكم ورحمة الله وبركاته');
    expect(msg).toContain('تمام الصحة والعافية');
    expect(msg).toContain('محمد عبدالله');
    expect(msg).toContain('الاطلاع والمراجعة');
    expect(msg).toContain('1,500.00 SAR');
    expect(msg).not.toContain('كشفَي حساب منفصلين');
  });

  it('explicitly notifies customer when sending two separate currency statements (SAR + YER)', () => {
    const msg = buildWarmStatementGreeting({
      partyName: 'ورشة الأمل',
      partyType: 'customer',
      companyName: 'النظاري لقطع الغيار',
      attachmentFormat: 'Excel — كشفين منفصلين',
      currencies: [
        { currency: 'SAR', totalDebit: 3000, totalCredit: 1000, finalBalance: 2000 },
        { currency: 'YER', totalDebit: 430000, totalCredit: 0, finalBalance: 430000 },
      ],
    });

    expect(msg).toContain('كشفَي حساب منفصلين');
    expect(msg).toContain('2,000.00 SAR');
    expect(msg).toContain('430,000.00 YER');
    expect(msg).toContain('كشفين منفصلين ومفصلين');
  });

  it('uses supplier-appropriate phrasing for suppliers', () => {
    const msg = buildWarmStatementGreeting({
      partyName: 'شركة النخبة للتوريد',
      partyType: 'supplier',
      currencies: [{ currency: 'SAR', totalDebit: 0, totalCredit: 5000, finalBalance: 5000 }],
    });

    expect(msg).toContain('الأخ الكريم / السادة');
    expect(msg).toContain('الرصيد المستحق لكم (دائن)');
  });

  it('omits 0.00 debit/credit lines and attachment claims when isBalanceSummaryOnly is true', () => {
    const msg = buildWarmStatementGreeting({
      partyName: 'مورد القطع الحديثة',
      partyType: 'supplier',
      isBalanceSummaryOnly: true,
      isSeparateDualFiles: false,
      currencies: [
        { currency: 'SAR', finalBalance: 50000 },
        { currency: 'YER', finalBalance: 200000 },
      ],
    });

    expect(msg).toContain('الرصيد المستحق لكم (دائن): *50,000.00 SAR*');
    expect(msg).toContain('الرصيد المستحق لكم (دائن): *200,000.00 YER*');
    expect(msg).not.toContain('إجمالي المدين (+)');
    expect(msg).not.toContain('إجمالي الدائن (-)');
    expect(msg).not.toContain('كشفَي حساب منفصلين');
    expect(msg).toContain('ملخص أرصدة حسابكم');
  });
});

describe('buildWarmDocumentGreeting', () => {
  it('wraps document details with warm greeting and closing', () => {
    const msg = buildWarmDocumentGreeting({
      partyName: 'علي ناصر',
      documentLabel: 'سند قبض رقم REC-10',
      companyName: 'النظاري لقطع الغيار',
      bodyText: 'المبلغ: 1,000 SAR',
    });

    expect(msg).toContain('السلام عليكم ورحمة الله وبركاته');
    expect(msg).toContain('تمام الصحة والعافية');
    expect(msg).toContain('سند قبض رقم REC-10');
    expect(msg).toContain('المبلغ: 1,000 SAR');
    expect(msg).toContain('ودمتم بخير وعافية');
  });
});
