import type { BondType } from '../types';

export interface BondRouteLike {
  type: BondType | string;
  account_name?: string | null | undefined;
  counterparty_account_name?: string | null | undefined;
  party_name?: string | null | undefined;
  party_type?: string | null | undefined;
  payment_method?: string | null | undefined;
}

/** Returns true when an account name or payment method indicates an exchange company / bank transfer. */
export function isExchangeOrBankAccount(
  accountName?: string | null,
  paymentMethod?: string | null
): boolean {
  const method = (paymentMethod ?? '').toLowerCase().trim();
  if (method === 'bank' || method === 'transfer') return true;
  const name = (accountName ?? '').trim();
  return /صراف|بنك|كريمي|عمقي|بسيري|النجم|الشرق|المريسي|المشقاص/.test(name);
}

/**
 * Formats a clear, natural Arabic transfer/payment route label for vouchers, tables, cards & WhatsApp.
 * Examples:
 * - Transfer: "تحويل من صرافة العمقي - سعودي إلى صرافة البسيري - سعودي"
 * - Exchange -> Supplier: "تحويل من صرافة العمقي - سعودي إلى المورد شركة ..."
 * - Cashbox -> Cashbox: "تحويل من صندوق الريال السعودي إلى صندوق ..."
 */
export function formatBondTransferRoute(bond: BondRouteLike): string {
  const src = (bond.account_name ?? '').trim();
  const dstAcc = (bond.counterparty_account_name ?? '').trim();
  const party = (bond.party_name ?? '').trim();
  const isSupplier = (bond.party_type ?? '').toLowerCase() === 'supplier';
  const partyLabel = party ? `${isSupplier ? 'المورد ' : ''}${party}` : '';

  if (bond.type === 'transfer') {
    if (src && dstAcc) return `تحويل من ${src} إلى ${dstAcc}`;
    if (src) return `تحويل من ${src}`;
    if (dstAcc) return `تحويل إلى ${dstAcc}`;
    return 'تحويل مالي داخلي';
  }

  if (bond.type === 'payment' || bond.type === 'disbursement') {
    const target = partyLabel || dstAcc;
    const verb = isExchangeOrBankAccount(src, bond.payment_method) ? 'تحويل' : 'صرف';
    if (src && target) return `${verb} من ${src} إلى ${target}`;
    if (target) return `${verb} إلى ${target}`;
    return src ? `${verb} من ${src}` : 'سند صرف';
  }

  const payer = partyLabel || dstAcc;
  if (payer && src) return `قبض من ${payer} إلى ${src}`;
  if (payer) return `قبض من ${payer}`;
  return src ? `قبض إلى ${src}` : 'سند قبض';
}

export interface CrossCurrencySettlementInput {
  /** Amount actually paid/received into the cashbox/exchange in `paidCurrency`. */
  paidAmount: number;
  /** Currency actually received/paid (`currency_code`, e.g. 'YER' or 'SAR'). */
  paidCurrency: string;
  /** Currency of the customer/supplier obligation being settled (`settlement_currency_code`, e.g. 'SAR' or 'YER'). */
  settlementCurrency: string;
  /** Live exchange rate between the non-SAR currency and SAR (e.g. 430 YER/SAR, or 0.002326, or 3.75 USD/SAR). */
  exchangeRate: number;
  /** Optional explicit rate for the second foreign currency when neither is SAR. */
  settlementCurrencyRateToBase?: number | undefined;
}

export interface CrossCurrencySettlementResult {
  isCrossCurrency: boolean;
  paidCurrency: string;
  settlementCurrency: string;
  paidAmount: number;
  /** Exact settled amount credited/debited in the party's `settlementCurrency` ledger. */
  settlementAmount: number;
  /** Equivalent base amount in SAR (for balanced GL posting). */
  baseAmountSar: number;
  /** Normalized rate to pass to server (`p_settlement_exchange_rate`). */
  settlementExchangeRate: number;
  /** Human-readable rate label (e.g. "1 SAR = 430 YER"). */
  displayRateText: string;
}

const round2 = (v: number): number => Math.round(v * 100) / 100;
const round6 = (v: number): number => Math.round(v * 1_000_000) / 1_000_000;

/**
 * Pure, exact cross-currency settlement calculator matching server `create_financial_bond`:
 * - 430,000 YER at 430 YER/SAR -> 1,000.00 SAR (exact division, zero 0.18 SAR drift)
 * - 1,000 SAR at 430 YER/SAR   -> 430,000.00 YER
 */
export function computeCrossCurrencySettlement(
  input: CrossCurrencySettlementInput
): CrossCurrencySettlementResult {
  const paidCur = (input.paidCurrency || 'SAR').toUpperCase().trim();
  const settleCur = (input.settlementCurrency || paidCur).toUpperCase().trim();
  const paidAmt = Number.isFinite(input.paidAmount) && input.paidAmount > 0 ? input.paidAmount : 0;
  const rawRate = Number.isFinite(input.exchangeRate) && input.exchangeRate > 0 ? input.exchangeRate : 1;

  if (paidCur === settleCur) {
    const baseSar =
      paidCur === 'SAR'
        ? round2(paidAmt)
        : paidCur === 'YER'
          ? rawRate > 1
            ? round2(paidAmt / rawRate)
            : round2(paidAmt * rawRate)
          : round2(paidAmt * rawRate);
    return {
      isCrossCurrency: false,
      paidCurrency: paidCur,
      settlementCurrency: settleCur,
      paidAmount: paidAmt,
      settlementAmount: paidAmt,
      baseAmountSar: baseSar,
      settlementExchangeRate: rawRate,
      displayRateText:
        paidCur === 'SAR'
          ? '1'
          : paidCur === 'YER'
            ? `1 SAR = ${rawRate} YER`
            : `1 ${paidCur} = ${rawRate} SAR`,
    };
  }

  // Case A: Paid Foreign (e.g. YER) -> Settling Base (SAR)
  if (settleCur === 'SAR') {
    let baseSar = 0;
    let displayRateText = '';
    if (paidCur === 'YER') {
      if (rawRate > 1) {
        baseSar = round2(paidAmt / rawRate);
        displayRateText = `1 SAR = ${rawRate} YER`;
      } else {
        baseSar = round2(paidAmt * rawRate);
        displayRateText = `1 SAR ≈ ${Math.round(1 / rawRate)} YER`;
      }
    } else {
      baseSar = round2(paidAmt * rawRate);
      displayRateText = `1 ${paidCur} = ${rawRate} SAR`;
    }
    return {
      isCrossCurrency: true,
      paidCurrency: paidCur,
      settlementCurrency: 'SAR',
      paidAmount: paidAmt,
      settlementAmount: baseSar,
      baseAmountSar: baseSar,
      settlementExchangeRate: 1,
      displayRateText,
    };
  }

  // Case B: Paid Base (SAR) -> Settling Foreign (e.g. YER, USD, OMR)
  if (paidCur === 'SAR') {
    const baseSar = round2(paidAmt);
    let settleAmt = 0;
    let serverSettleRate = rawRate;
    let displayRateText = '';

    if (settleCur === 'YER') {
      if (rawRate > 1) {
        settleAmt = round2(baseSar * rawRate);
        serverSettleRate = rawRate;
        displayRateText = `1 SAR = ${rawRate} YER`;
      } else {
        settleAmt = round2(baseSar / rawRate);
        serverSettleRate = round6(rawRate);
        displayRateText = `1 SAR ≈ ${Math.round(1 / rawRate)} YER`;
      }
    } else {
      settleAmt = round2(baseSar / rawRate);
      serverSettleRate = rawRate;
      displayRateText = `1 ${settleCur} = ${rawRate} SAR`;
    }

    return {
      isCrossCurrency: true,
      paidCurrency: 'SAR',
      settlementCurrency: settleCur,
      paidAmount: paidAmt,
      settlementAmount: settleAmt,
      baseAmountSar: baseSar,
      settlementExchangeRate: serverSettleRate,
      displayRateText,
    };
  }

  // Case C: Paid Foreign A -> Settling Foreign B (via SAR base)
  const baseSar =
    paidCur === 'YER'
      ? rawRate > 1
        ? round2(paidAmt / rawRate)
        : round2(paidAmt * rawRate)
      : round2(paidAmt * rawRate);

  const targetRate =
    input.settlementCurrencyRateToBase && input.settlementCurrencyRateToBase > 0
      ? input.settlementCurrencyRateToBase
      : settleCur === 'YER'
        ? 430
        : 1;

  const settleAmt =
    settleCur === 'YER'
      ? targetRate > 1
        ? round2(baseSar * targetRate)
        : round2(baseSar / targetRate)
      : round2(baseSar / targetRate);

  return {
    isCrossCurrency: true,
    paidCurrency: paidCur,
    settlementCurrency: settleCur,
    paidAmount: paidAmt,
    settlementAmount: settleAmt,
    baseAmountSar: baseSar,
    settlementExchangeRate: targetRate,
    displayRateText: `${paidCur} → SAR → ${settleCur}`,
  };
}
