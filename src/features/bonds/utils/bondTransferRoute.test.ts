import { describe, expect, it } from 'vitest';
import {
  computeCrossCurrencySettlement,
  formatBondTransferRoute,
  isExchangeOrBankAccount,
} from './bondTransferRoute';

describe('isExchangeOrBankAccount', () => {
  it('detects Yemeni exchange houses and banks by Arabic name', () => {
    expect(isExchangeOrBankAccount('صرافة العمقي - سعودي')).toBe(true);
    expect(isExchangeOrBankAccount('شركة البسيري للصرافة')).toBe(true);
    expect(isExchangeOrBankAccount('بنك الكريمي')).toBe(true);
    expect(isExchangeOrBankAccount('شركة المريسي للصرافة - سعودي')).toBe(true);
  });

  it('detects transfer/bank payment methods regardless of account name', () => {
    expect(isExchangeOrBankAccount('حساب رئيسي', 'transfer')).toBe(true);
    expect(isExchangeOrBankAccount('حساب رئيسي', 'bank')).toBe(true);
  });

  it('returns false for regular cashboxes', () => {
    expect(isExchangeOrBankAccount('صندوق الريال السعودي', 'cash')).toBe(false);
    expect(isExchangeOrBankAccount('الخزينة الرئيسية')).toBe(false);
  });
});

describe('formatBondTransferRoute', () => {
  it('formats exchange-to-exchange transfers clearly', () => {
    expect(
      formatBondTransferRoute({
        type: 'transfer',
        account_name: 'صرافة العمقي - سعودي',
        counterparty_account_name: 'صرافة البسيري - سعودي',
      })
    ).toBe('تحويل من صرافة العمقي - سعودي إلى صرافة البسيري - سعودي');
  });

  it('formats cashbox-to-cashbox transfers clearly', () => {
    expect(
      formatBondTransferRoute({
        type: 'transfer',
        account_name: 'صندوق الريال السعودي',
        counterparty_account_name: 'صندوق الفرع الثاني',
      })
    ).toBe('تحويل من صندوق الريال السعودي إلى صندوق الفرع الثاني');
  });

  it('formats exchange-to-supplier payments as explicit transfer routes', () => {
    expect(
      formatBondTransferRoute({
        type: 'payment',
        account_name: 'صرافة العمقي - سعودي',
        party_name: 'شركة النخبة لقطع الغيار',
        party_type: 'supplier',
        payment_method: 'transfer',
      })
    ).toBe('تحويل من صرافة العمقي - سعودي إلى المورد شركة النخبة لقطع الغيار');
  });

  it('formats customer receipts with payer and receiving account', () => {
    expect(
      formatBondTransferRoute({
        type: 'receipt',
        account_name: 'صندوق الريال السعودي',
        party_name: 'محمد سالم',
        party_type: 'customer',
      })
    ).toBe('قبض من محمد سالم إلى صندوق الريال السعودي');
  });
});

describe('computeCrossCurrencySettlement', () => {
  it('settles 430,000 YER at 430 YER/SAR to exact 1,000.00 SAR with zero rounding drift', () => {
    const res = computeCrossCurrencySettlement({
      paidAmount: 430000,
      paidCurrency: 'YER',
      settlementCurrency: 'SAR',
      exchangeRate: 430,
    });
    expect(res.isCrossCurrency).toBe(true);
    expect(res.settlementCurrency).toBe('SAR');
    expect(res.settlementAmount).toBe(1000);
    expect(res.baseAmountSar).toBe(1000);
    expect(res.displayRateText).toBe('1 SAR = 430 YER');
  });

  it('settles 1,000 SAR at 430 YER/SAR to exact 430,000.00 YER', () => {
    const res = computeCrossCurrencySettlement({
      paidAmount: 1000,
      paidCurrency: 'SAR',
      settlementCurrency: 'YER',
      exchangeRate: 430,
    });
    expect(res.isCrossCurrency).toBe(true);
    expect(res.settlementCurrency).toBe('YER');
    expect(res.settlementAmount).toBe(430000);
    expect(res.baseAmountSar).toBe(1000);
    expect(res.settlementExchangeRate).toBe(430);
    expect(res.displayRateText).toBe('1 SAR = 430 YER');
  });

  it('passes through same-currency payments unchanged', () => {
    const res = computeCrossCurrencySettlement({
      paidAmount: 750,
      paidCurrency: 'SAR',
      settlementCurrency: 'SAR',
      exchangeRate: 1,
    });
    expect(res.isCrossCurrency).toBe(false);
    expect(res.settlementAmount).toBe(750);
    expect(res.baseAmountSar).toBe(750);
  });

  it('converts USD payment to SAR settlement accurately', () => {
    const res = computeCrossCurrencySettlement({
      paidAmount: 200,
      paidCurrency: 'USD',
      settlementCurrency: 'SAR',
      exchangeRate: 3.75,
    });
    expect(res.isCrossCurrency).toBe(true);
    expect(res.settlementAmount).toBe(750);
    expect(res.baseAmountSar).toBe(750);
    expect(res.displayRateText).toBe('1 USD = 3.75 SAR');
  });
});
