import type { BondFormData } from '../types';
import { bondsService } from '../service';
import { shareTextViaWhatsApp } from '../../../core/utils/shareUtils';
import { logger } from '../../../core/utils/logger';
import {
  buildQuickBondWhatsAppMessage,
  type BondPostSaveMeta,
} from './bondPostSaveWhatsApp';

export interface DispatchBondWhatsAppParams {
  formData: BondFormData;
  result: unknown;
  meta: BondPostSaveMeta;
  companyId?: string | undefined;
  waHeader: string;
  preOpenedWindow?: Window | null | undefined;
}

/**
 * Resolves the party phone (when missing on the form selection), formats the saved
 * bond voucher text, and opens WhatsApp directly on mobile or desktop.
 * Returns the generated text and resolved phone for optional caller-side logging.
 */
export async function dispatchBondWhatsApp({
  formData,
  result,
  meta,
  companyId,
  waHeader,
  preOpenedWindow,
}: DispatchBondWhatsAppParams): Promise<{ messageText: string; phone?: string }> {
  const resultObj = (result ?? {}) as Record<string, unknown>;
  const paymentNumber =
    typeof resultObj.payment_number === 'string' && resultObj.payment_number.trim() !== ''
      ? resultObj.payment_number.trim()
      : '—';
  const createdDescription =
    typeof resultObj.description === 'string' ? resultObj.description : undefined;
  const toOptionalNum = (val: unknown): number | undefined => {
    if (typeof val === 'number' && Number.isFinite(val)) return val;
    if (typeof val === 'string' && val.trim() !== '') {
      const parsed = Number(val);
      return Number.isFinite(parsed) ? parsed : undefined;
    }
    return undefined;
  };
  const settlementAmount = toOptionalNum(resultObj.settlement_amount);
  const settlementCurrencyCode =
    typeof resultObj.settlement_currency_code === 'string'
      ? resultObj.settlement_currency_code
      : undefined;
  const settlementExchangeRate = toOptionalNum(resultObj.settlement_exchange_rate);
  const serverForeignAmount = toOptionalNum(resultObj.foreign_amount);
  const effectiveFormData: BondFormData =
    serverForeignAmount !== undefined && serverForeignAmount > 0 && !(Number(formData.foreign_amount) > 0)
      ? { ...formData, foreign_amount: serverForeignAmount }
      : formData;

  let phone = (meta.partyPhone ?? '').trim();
  const partyId = formData.counterparty_type === 'party' ? formData.counterparty_id : '';
  if (phone === '' && partyId !== '' && companyId) {
    try {
      phone = ((await bondsService.getPartyPhone(companyId, partyId)) ?? '').trim();
    } catch (error) {
      logger.warn('dispatchBondWhatsApp', 'Failed to resolve party phone', error);
    }
  }

  const messageText = buildQuickBondWhatsAppMessage({
    formData: effectiveFormData,
    paymentNumber,
    partyName: meta.partyName,
    accountName: meta.accountName,
    counterpartyAccountName: meta.counterpartyAccountName,
    waHeader,
    createdDescription,
    settlementAmount,
    settlementCurrencyCode,
    settlementExchangeRate,
  });

  shareTextViaWhatsApp(messageText, phone !== '' ? phone : undefined, preOpenedWindow);
  return phone !== '' ? { messageText, phone } : { messageText };
}
