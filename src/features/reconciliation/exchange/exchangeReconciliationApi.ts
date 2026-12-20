import { supabase } from '../../../lib/supabaseClient';
import { parseError } from '../../../core/utils/errorUtils';
import type { SystemLedgerMovement } from './exchangeReconciliationMatcher';

interface RawLedgerEntry {
  line_id?: string;
  entry_date?: string;
  entry_number?: number | string;
  description?: string | null;
  debit_amount?: number | string;
  credit_amount?: number | string;
  foreign_amount?: number | string | null;
  foreign_balance?: number | string | null;
  balance?: number | string | null;
  currency_code?: string | null;
  reference_type?: string | null;
  party_name?: string | null;
}

interface RawLedgerResponse {
  entries?: RawLedgerEntry[];
  currencyCode?: string | null;
  openingBalance?: number | string;
  openingForeignBalance?: number | string;
  foreignBalance?: number | string;
}

export interface ExchangeLedgerResult {
  currencyCode: string;
  openingBalance: number;
  endingBalance: number;
  movements: SystemLedgerMovement[];
}

export const exchangeReconciliationApi = {
  getAccountMovements: async (params: {
    companyId: string;
    accountId: string;
    from: string;
    to: string;
    branchId?: string | null | undefined;
    baseCurrency?: string | undefined;
  }): Promise<ExchangeLedgerResult> => {
    const { data, error } = await supabase.rpc('get_account_ledger', {
      p_company_id: params.companyId,
      p_account_id: params.accountId,
      p_from: params.from,
      p_to: params.to,
      ...(params.branchId ? { p_branch_id: params.branchId } : {}),
    });

    if (error) {
      throw parseError(error);
    }

    const payload = (data ?? {}) as RawLedgerResponse;
    const baseCurrency = (params.baseCurrency ?? 'SAR').toUpperCase().trim();
    const accountCurrency = (payload.currencyCode ?? baseCurrency).toUpperCase().trim();
    const useForeign = accountCurrency !== baseCurrency;

    const rawEntries = Array.isArray(payload.entries) ? payload.entries : [];
    // Exclude base-currency FX revaluation entries when reconciling a foreign-currency account
    // so SAR book adjustments never masquerade as phantom YER/USD movements.
    const eligibleEntries = useForeign
      ? rawEntries.filter(row => (row.reference_type ?? '') !== 'fx_revaluation')
      : rawEntries;
    const movements: SystemLedgerMovement[] = eligibleEntries.map((row, idx) => {
      const baseDr = Number(row.debit_amount) || 0;
      const baseCr = Number(row.credit_amount) || 0;
      const foreignAmt = Math.abs(Number(row.foreign_amount) || 0);
      const isDebit = baseDr >= baseCr;

      const debit = useForeign
        ? isDebit
          ? foreignAmt > 0
            ? foreignAmt
            : baseDr
          : 0
        : baseDr;
      const credit = useForeign
        ? !isDebit
          ? foreignAmt > 0
            ? foreignAmt
            : baseCr
          : 0
        : baseCr;

      const balRaw = useForeign ? row.foreign_balance : row.balance;
      const balance = balRaw !== null && balRaw !== undefined ? Number(balRaw) : null;

      return {
        id: row.line_id || `ledger-${idx}`,
        date: row.entry_date || params.from,
        reference: row.entry_number !== undefined ? String(row.entry_number) : '',
        description: row.description ?? '',
        debit: Math.round(debit * 100) / 100,
        credit: Math.round(credit * 100) / 100,
        balance: balance !== null && Number.isFinite(balance) ? Math.round(balance * 100) / 100 : null,
        referenceType: row.reference_type ?? null,
        partyName: row.party_name ?? null,
      };
    });

    const openingBalance = Number(
      useForeign ? payload.openingForeignBalance : payload.openingBalance
    ) || 0;
    const lastMovementBal =
      movements.length > 0 ? movements[movements.length - 1]?.balance ?? null : null;
    const endingBalance =
      lastMovementBal !== null
        ? lastMovementBal
        : Number(useForeign ? payload.foreignBalance : payload.openingBalance) || openingBalance;

    return {
      currencyCode: accountCurrency,
      openingBalance,
      endingBalance,
      movements,
    };
  },
};
