import { describe, expect, it } from 'vitest';
import { buildQuickBondWhatsAppMessage } from './bondPostSaveWhatsApp';
import type { BondFormData } from '../types';

const baseForm: BondFormData = {
  type: 'receipt',
  amount: 500,
  currency_code: 'SAR',
  exchange_rate: 1,
  date: '2026-12-20',
  payment_method: 'cash',
  cash_account_id: 'acc-cash',
  counterparty_type: 'party',
  counterparty_id: 'party-1',
  description: 'دفعة من الحساب',
};

describe('buildQuickBondWhatsAppMessage', () => {
  it('reuses the official voucher wording with greeting for a party receipt bond', () => {
    const msg = buildQuickBondWhatsAppMessage({
      formData: baseForm,
      paymentNumber: 'RCV-0099',
      partyName: 'أحمد سالم',
      accountName: 'صندوق الريال السعودي',
      waHeader: 'النظاري لقطع الغيار',
    });

    expect(msg).toContain('النظاري لقطع الغيار');
    expect(msg).toContain('أحمد سالم');
    expect(msg).toContain('تمام الصحة والعافية');
    expect(msg).toContain('RCV-0099');
    expect(msg).toContain('صندوق الريال السعودي');
  });

  it('includes cross-currency settlement details when settling SAR from YER', () => {
    const msg = buildQuickBondWhatsAppMessage({
      formData: {
        ...baseForm,
        amount: 215000,
        currency_code: 'YER',
        exchange_rate: 430,
        settlement_currency_code: 'SAR',
        settlement_amount: 500,
        settlement_exchange_rate: 430,
      },
      paymentNumber: 'RCV-0100',
      partyName: 'سعيد عبده',
      accountName: 'صرافة العمقي - يمني',
      waHeader: 'النظاري',
    });

    expect(msg).toContain('RCV-0100');
    expect(msg).toContain('سعيد عبده');
    expect(msg).toContain('500');
    expect(msg).toContain('215,000');
  });
});
