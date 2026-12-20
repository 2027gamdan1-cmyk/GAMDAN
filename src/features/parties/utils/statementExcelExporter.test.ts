import { describe, it, expect } from 'vitest';
import {
  generateStatementExcelWorkbook,
  type StatementEntry,
  type CompanyInfo,
} from './statementExcelExporter';
import { debtAiService } from '../../debts/services/debtAiService';

const mockCompany: CompanyInfo = {
  name_ar: 'شركة الأمل التجاري',
  address: 'صنعاء - شارع الزبيري',
  phone: '777000111',
  tax_number: '123456789',
  bank_name: 'بنك الكريمي',
  bank_account_iban: 'YE123456789',
};

const mockMultiCurrencyEntries: StatementEntry[] = [
  {
    date: '2026-10-01',
    operation_type: 'فاتورة بيع',
    reference_no: 'INV-101',
    desc: 'مبيعات قطع غيار',
    debit: 1500,
    credit: 0,
    balance: 1500,
    currency: 'SAR',
    payment_status: 'unpaid',
  },
  {
    date: '2026-10-05',
    operation_type: 'سند قبض',
    reference_no: 'REC-201',
    desc: 'دفعة نقدية',
    debit: 0,
    credit: 500,
    balance: 1000,
    currency: 'SAR',
    payment_status: 'paid',
  },
  {
    date: '2026-10-10',
    operation_type: 'فاتورة بيع',
    reference_no: 'INV-102',
    desc: 'مبيعات زيوت',
    debit: 400000,
    credit: 0,
    balance: 400000,
    currency: 'YER',
    payment_status: 'unpaid',
  },
  {
    date: '2026-10-15',
    operation_type: 'سند قبض',
    reference_no: 'REC-202',
    desc: 'دفعة نقدية بالريال اليمني',
    debit: 0,
    credit: 150000,
    balance: 250000,
    currency: 'YER',
    payment_status: 'paid',
  },
];

describe('statementExcelExporter Multi-Currency', () => {
  it('creates multi-sheet workbook separating SAR and YER when both exist', async () => {
    const wb = await generateStatementExcelWorkbook(
      mockCompany,
      'مؤسسة النور',
      mockMultiCurrencyEntries,
      { partyType: 'customer' }
    );

    expect(wb.SheetNames).toContain('ملخص شامل للعملات');
    expect(wb.SheetNames).toContain('ريال سعودي (SAR)');
    expect(wb.SheetNames).toContain('ريال يمني (YER)');
  });

  it('creates single sheet workbook when entries are in single currency', async () => {
    const sarOnlyEntries = mockMultiCurrencyEntries.filter(e => e.currency === 'SAR');
    const wb = await generateStatementExcelWorkbook(
      mockCompany,
      'مؤسسة النور',
      sarOnlyEntries,
      { currencyCode: 'SAR', partyType: 'customer' }
    );

    expect(wb.SheetNames.length).toBe(1);
    expect(wb.SheetNames[0]).toBe('كشف حساب - ريال سعودي');
  });

  it('orders exported Excel statement rows newest-first while preserving exact chronological running balances for suppliers', async () => {
    const supplierEntries: StatementEntry[] = [
      {
        date: '2026-10-01',
        operation_type: 'فاتورة مشتريات',
        reference_no: 'PUR-101',
        desc: 'توريد قطع غيار',
        debit: 0,
        credit: 2000,
        balance: 2000,
        currency: 'SAR',
      },
      {
        date: '2026-10-12',
        operation_type: 'سند صرف',
        reference_no: 'PAY-301',
        desc: 'دفعة للمورد',
        debit: 750,
        credit: 0,
        balance: 1250,
        currency: 'SAR',
      },
    ];

    const wb = await generateStatementExcelWorkbook(
      mockCompany,
      'مورد قطع الغيار',
      supplierEntries,
      { currencyCode: 'SAR', partyType: 'supplier' }
    );

    const sheet = wb.Sheets[wb.SheetNames[0]];
    expect(sheet).toBeDefined();
    const cellVal = (cell: unknown): unknown =>
      typeof cell === 'object' && cell !== null && 'v' in cell
        ? (cell as Record<'v', unknown>).v
        : undefined;
    // Row 9 (header at row 8, first data row at row 9) should be latest (PAY-301) with balance 1250
    expect(cellVal(sheet.D9)).toBe('PAY-301');
    expect(cellVal(sheet.I9)).toBe(1250);
    // Row 10 should be earlier purchase (PUR-101) with its chronological running balance 2000
    expect(cellVal(sheet.D10)).toBe('PUR-101');
    expect(cellVal(sheet.I10)).toBe(2000);
  });
});

describe('debtAiService.generateWhatsAppStatementSummary', () => {
  it('formats multi-currency statement distinguishing SAR and YER', () => {
    const message = debtAiService.generateWhatsAppStatementSummary({
      partyName: 'مؤسسة النور',
      companyName: 'شركة الأمل التجاري',
      currencies: [
        { currency: 'SAR', totalDebit: 1500, totalCredit: 500, finalBalance: 1000 },
        { currency: 'YER', totalDebit: 400000, totalCredit: 150000, finalBalance: 250000 },
      ],
      movements: [
        {
          date: '2026-10-01',
          ref: 'INV-101',
          desc: 'مبيعات قطع غيار',
          debit: 1500,
          credit: 0,
          currency: 'SAR',
        },
        {
          date: '2026-10-10',
          ref: 'INV-102',
          desc: 'مبيعات زيوت',
          debit: 400000,
          credit: 0,
          currency: 'YER',
        },
      ],
    });

    expect(message).toContain('السلام عليكم ورحمة الله وبركاته');
    expect(message).toContain('تمام الصحة والعافية');
    expect(message).toContain('كشفَي حساب منفصلين');
    expect(message).toContain('🇸🇦 *حساب الريال السعودي (SAR)*');
    expect(message).toContain('🇾🇪 *حساب الريال اليمني (YER)*');
    expect(message).toContain('1,000.00 SAR');
    expect(message).toContain('250,000.00 YER');
    expect(message).toContain('مبيعات قطع غيار');
  });
});

