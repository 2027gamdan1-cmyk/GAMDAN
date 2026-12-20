import { bondsApi } from './api';
import type { Bond, BondType, BondFormData } from './types';
import { messagingService } from '../notifications/messagingService';
import { notificationService } from '../notifications/service';
import { toBaseCurrency } from '../../core/utils/currencyUtils';
import { formatLocalDate } from '../../core/utils/dateUtils';
import { logger } from '../../core/utils/logger';
import { isIdempotentReplay } from '../../core/utils/idempotentReplay';
import { broadcastCrossBranchActivity } from '@/features/branches/api';

// Raw shape returned by the Supabase join query in bondsApi.getBonds
interface RawPaymentRow {
  id: string;
  payment_number: string | null;
  payment_date: string;
  created_at?: string | null;
  amount: number;
  currency_code: string;
  exchange_rate: number;
  settlement_currency_code?: string | null;
  settlement_amount?: number | null;
  settlement_exchange_rate?: number | null;
  payment_method: string;
  type: string;
  notes: string | null;
  status: string;
  party_id?: string | null;
  account_id?: string | null;
  counterparty_account_id?: string | null;
  foreign_amount?: number;
  party?: { name: string; phone?: string | null; type?: string | null } | null;
  account?: { name_ar: string; code: string } | null;
  counterparty_account?: { name_ar: string; code: string } | null;
}

export const bondsService = {
  fetchBondsPage: async (
    companyId: string,
    branchId?: string | null,
    type?: BondType,
    limit = 200,
    offset = 0
  ): Promise<{ items: Bond[]; totalCount: number }> => {
    const { data, count, error } = await bondsApi.getBonds(
      companyId,
      branchId,
      type,
      limit,
      offset
    );
    if (error) throw error;

    const items = ((data as unknown as RawPaymentRow[]) || []).map((p: RawPaymentRow) => {
      // payments.amount in DB stores the user-entered transaction amount in p.currency_code.
      const rawAmount = p.amount || 0;
      const safeRate = p.exchange_rate > 0 ? p.exchange_rate : 1;
      const baseAmount =
        p.settlement_currency_code === 'SAR' && typeof p.settlement_amount === 'number' && p.settlement_amount > 0
          ? p.settlement_amount
          : (() => {
              try {
                return toBaseCurrency({
                  amount: rawAmount,
                  currency_code: p.currency_code ?? 'SAR',
                  exchange_rate: safeRate,
                });
              } catch (err) {
                logger.warn(
                  'bondsService',
                  'Failed to convert to base currency, fallback to raw amount',
                  err
                );
                return rawAmount;
              }
            })();

      return {
        id: p.id,
        payment_number: p.payment_number ?? '-',
        date: p.payment_date,
        description: p.notes ?? '',
        amount: rawAmount,
        base_amount: baseAmount,
        currency_code: p.currency_code ?? 'SAR',
        exchange_rate: safeRate,
        settlement_currency_code: p.settlement_currency_code ?? null,
        settlement_amount: p.settlement_amount ?? null,
        settlement_exchange_rate: p.settlement_exchange_rate ?? null,
        type: (p.type === 'disbursement' ? 'payment' : p.type) as BondType,
        party_id: p.party_id ?? null,
        party_name: p.party?.name ?? '',
        party_phone: p.party?.phone ?? null,
        party_type: p.party?.type ?? null,
        account_id: p.account_id ?? null,
        account_name: p.account?.name_ar ?? p.account?.code ?? '',
        account_code: p.account?.code ?? null,
        counterparty_account_id: p.counterparty_account_id ?? null,
        counterparty_account_name: p.counterparty_account?.name_ar ?? p.counterparty_account?.code ?? null,
        counterparty_account_code: p.counterparty_account?.code ?? null,
        status: p.status as Bond['status'],
        payment_method: p.payment_method,
        created_at: p.created_at ?? null,
      };
    });

    return {
      items,
      totalCount: typeof count === 'number' ? count : items.length,
    };
  },

  fetchBonds: async (
    companyId: string,
    branchId?: string | null,
    type?: BondType
  ): Promise<Bond[]> => {
    const page = await bondsService.fetchBondsPage(companyId, branchId, type, 1000, 0);
    return page.items;
  },

  createBond: async (companyId: string, userId: string, data: BondFormData) => {
    const result = await bondsApi.createPaymentRPC(companyId, userId, data);

    // إعادة إرسال ناجحة: الخادم أعاد السند الأصلي — لا إشعارات ولا بث مكرر
    if (isIdempotentReplay(result)) {
      return result;
    }

    // 🔔 Fire-and-forget notification
    if (result) {
      const eventType = data.type === 'receipt' ? 'bond_receipt' : 'bond_payment';
      const resultObj = result as Record<string, unknown>;
      const notifAmount =
        (data.currency_code || 'SAR').toUpperCase() !== 'SAR' && (data.foreign_amount ?? 0) > 0
          ? (data.foreign_amount ?? 0)
          : data.amount || 0;
      const notifCurrency = data.currency_code || 'SAR';
      messagingService.notify(
        companyId,
        eventType,
        {
          entryNumber: (resultObj.payment_number as string) || '',
          amount: notifAmount,
          currency: notifCurrency,
          description: data.description || '',
          accountName: '',
          date: formatLocalDate(),
        },
        resultObj.id as string
      );

      // In-App Notification
      notificationService.notifyBond(
        companyId,
        (resultObj.payment_number as string) || '',
        data.type === 'receipt' ? 'receipt' : 'payment',
        notifAmount,
        notifCurrency,
        data.description || undefined
      );

      // Cross-Branch Live Broadcast
      const bondId = typeof resultObj.id === 'string' ? resultObj.id : Math.random().toString(36);
      const paymentNumber = typeof resultObj.payment_number === 'string' ? resultObj.payment_number : '';
      const bondLabel =
        data.type === 'receipt' ? 'سند قبض' : data.type === 'transfer' ? 'سند تحويل مالي' : 'سند صرف';
      void broadcastCrossBranchActivity(companyId, {
        id: bondId,
        company_id: companyId,
        branch_id: data.branchId ?? null,
        type: 'bond_created',
        title: `${bondLabel} جديد`,
        message: `تم إصدار ${bondLabel} ${paymentNumber ? `رقم ${paymentNumber}` : ''}${data.description ? ` — ${data.description}` : ''}`,
        amount: notifAmount,
        currency_code: notifCurrency,
        document_number: paymentNumber,
        link: '/bonds',
        created_by: userId,
      });
    }

    return result;
  },

  deleteBond: async (id: string) => {
    const { error } = await bondsApi.deleteBond(id);
    if (error) throw error;
  },

  getUnpaidPartyInvoices: async (
    companyId: string,
    partyId: string,
    partyType: 'customer' | 'supplier',
    branchId?: string | null
  ) => {
    const data = await bondsApi.getUnpaidPartyInvoices(companyId, partyId, partyType, branchId);
    return data;
  },

  getBondsStats: async (companyId: string, branchId?: string | null, period?: string) => {
    const { data, error } = await bondsApi.getBondsStats(companyId, branchId, period);
    if (error) throw error;
    return data;
  },

  getBondById: async (bondId: string): Promise<Bond | null> => {
    const { data, error } = await bondsApi.getBondById(bondId);
    if (error || !data) return null;
    const rawRow = data as unknown as RawPaymentRow;
    const rawAmount = Number(rawRow.amount) || 0;
    const safeRate = Number(rawRow.exchange_rate) > 0 ? Number(rawRow.exchange_rate) : 1;
    let baseAmount =
      rawRow.settlement_currency_code === 'SAR' &&
      typeof rawRow.settlement_amount === 'number' &&
      rawRow.settlement_amount > 0
        ? rawRow.settlement_amount
        : rawAmount;
    if (baseAmount === rawAmount && (rawRow.currency_code ?? 'SAR') !== 'SAR') {
      try {
        baseAmount = toBaseCurrency({
          amount: rawAmount,
          currency_code: rawRow.currency_code ?? 'SAR',
          exchange_rate: safeRate,
        });
      } catch {
        baseAmount = rawAmount;
      }
    }
    return {
      id: rawRow.id,
      payment_number: rawRow.payment_number ?? '-',
      date: rawRow.payment_date,
      description: rawRow.notes ?? '',
      amount: rawAmount,
      base_amount: baseAmount,
      currency_code: rawRow.currency_code ?? 'SAR',
      settlement_currency_code: rawRow.settlement_currency_code ?? null,
      settlement_amount: rawRow.settlement_amount ?? null,
      settlement_exchange_rate: rawRow.settlement_exchange_rate ?? null,
      type: (rawRow.type === 'disbursement' ? 'payment' : rawRow.type) as BondType,
      party_id: rawRow.party_id ?? null,
      party_name: rawRow.party?.name ?? '',
      party_phone: rawRow.party?.phone ?? null,
      party_type: rawRow.party?.type ?? null,
      account_id: rawRow.account_id ?? null,
      account_name: rawRow.account?.name_ar ?? rawRow.account?.code ?? '',
      account_code: rawRow.account?.code ?? null,
      counterparty_account_id: rawRow.counterparty_account_id ?? null,
      counterparty_account_name:
        rawRow.counterparty_account?.name_ar ?? rawRow.counterparty_account?.code ?? null,
      counterparty_account_code: rawRow.counterparty_account?.code ?? null,
      status: rawRow.status as Bond['status'],
      payment_method: rawRow.payment_method,
      exchange_rate: safeRate,
    };
  },

  getPartyPhone: async (companyId: string, partyId: string): Promise<string | null> => {
    return await bondsApi.getPartyPhone(companyId, partyId);
  },
};
