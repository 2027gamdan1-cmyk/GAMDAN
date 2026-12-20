import type { Bond, BondFormData } from '../types';
import {
  buildBondWhatsAppText,
  deriveBondVoucherMeta,
} from '../components/voucher/bondVoucherHelpers';

export interface BondPostSaveMeta {
  partyName?: string | undefined;
  partyPhone?: string | undefined;
  accountName?: string | undefined;
  counterpartyAccountName?: string | undefined;
}

export interface QuickBondWhatsAppParams {
  formData: BondFormData;
  paymentNumber: string;
  partyName?: string | undefined;
  accountName?: string | undefined;
  counterpartyAccountName?: string | undefined;
  waHeader: string;
  createdDescription?: string | undefined;
  settlementAmount?: number | null | undefined;
  settlementCurrencyCode?: string | null | undefined;
  settlementExchangeRate?: number | null | undefined;
}

/**
 * Adapts a newly created bond payload to the existing voucher WhatsApp formatter so
 * wording and cross-currency details stay strictly single-sourced.
 */
export function buildQuickBondWhatsAppMessage(params: QuickBondWhatsAppParams): string {
  const {
    formData,
    paymentNumber,
    partyName,
    accountName,
    counterpartyAccountName,
    waHeader,
    createdDescription,
    settlementAmount,
    settlementCurrencyCode,
    settlementExchangeRate,
  } = params;

  const bondLike: Bond = {
    id: 'post-save-preview',
    payment_number: paymentNumber,
    type: formData.type,
    amount: formData.amount,
    date: formData.date,
    status: 'posted',
    payment_method: formData.payment_method,
    account_id: formData.cash_account_id,
    account_name: accountName ?? '',
    counterparty_account_id:
      formData.counterparty_type === 'account' ? formData.counterparty_id : null,
    counterparty_account_name: counterpartyAccountName ?? null,
    party_id: formData.counterparty_type === 'party' ? formData.counterparty_id : null,
    ...(partyName !== undefined ? { party_name: partyName } : {}),
    description: createdDescription?.trim() || formData.description || '',
    currency_code: formData.currency_code || 'SAR',
    exchange_rate: formData.exchange_rate || 1,
    settlement_currency_code: settlementCurrencyCode ?? formData.settlement_currency_code ?? null,
    settlement_amount: settlementAmount ?? formData.settlement_amount ?? null,
    settlement_exchange_rate:
      settlementExchangeRate ?? formData.settlement_exchange_rate ?? null,
  };

  const meta = deriveBondVoucherMeta(bondLike);
  return buildBondWhatsAppText({
    bond: bondLike,
    meta,
    waHeader,
    voucherBalance: null,
  });
}
