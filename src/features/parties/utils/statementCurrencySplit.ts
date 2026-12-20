import type { StatementMovement } from '../service';
import type { StatementEntry } from './statementExcelExporter';
import { sanitizeFileName } from '../../../core/utils/excelExporterBase';
import { formatLocalDate } from '../../../core/utils/dateUtils';

export interface CurrencyStatementGroup {
  currency: string;
  labelAr: string;
  shortSlug: string;
  /** Chronological movements strictly belonging to this currency (oldest -> newest). */
  movements: StatementMovement[];
  /** Ready-to-export StatementEntry array preserving server-authoritative running balances. */
  entries: StatementEntry[];
  /** Movement debit sum excluding opening/brought-forward rows. */
  totalDebit: number;
  /** Movement credit sum excluding opening/brought-forward rows. */
  totalCredit: number;
  /** Server-authoritative closing balance for this currency. */
  finalBalance: number;
  count: number;
}

export interface StatementCurrencySplitResult {
  groups: CurrencyStatementGroup[];
  isDualOrMultiCurrency: boolean;
}

const currencyMeta = (code: string): { labelAr: string; shortSlug: string; order: number } => {
  const c = code.trim().toUpperCase();
  if (c === 'SAR') return { labelAr: 'الريال السعودي (SAR)', shortSlug: 'ريال_سعودي_SAR', order: 0 };
  if (c === 'YER') return { labelAr: 'الريال اليمني (YER)', shortSlug: 'ريال_يمني_YER', order: 1 };
  if (c === 'USD') return { labelAr: 'الدولار الأمريكي (USD)', shortSlug: 'دولار_USD', order: 2 };
  if (c === 'OMR') return { labelAr: 'الريال العماني (OMR)', shortSlug: 'ريال_عماني_OMR', order: 3 };
  return { labelAr: c, shortSlug: c, order: 10 };
};

const toNum = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

const isOpeningOrBf = (m: StatementMovement): boolean =>
  m.is_bf === 1 || m.type === 'opening_balance' || m.type === 'brought_forward';

/**
 * Splits a full chronological list of movements into strictly isolated per-currency groups.
 * Ordered SAR first, YER second, then other currencies alphabetically.
 * Preserves server-authoritative `m.balance` for each currency's closing balance.
 */
export function splitStatementEntriesByCurrency(
  movements: readonly StatementMovement[],
  partyType: 'customer' | 'supplier' = 'customer'
): StatementCurrencySplitResult {
  const map = new Map<string, StatementMovement[]>();

  for (const m of movements) {
    const code = (m.currency || 'SAR').trim().toUpperCase() || 'SAR';
    const list = map.get(code) ?? [];
    list.push(m);
    map.set(code, list);
  }

  const orderedCodes = Array.from(map.keys()).sort((a, b) => {
    const ma = currencyMeta(a).order;
    const mb = currencyMeta(b).order;
    if (ma !== mb) return ma - mb;
    return a.localeCompare(b);
  });

  const isSupplier = partyType === 'supplier';

  const groups: CurrencyStatementGroup[] = orderedCodes
    .map(code => {
      const items = map.get(code) ?? [];
      let totalDebit = 0;
      let totalCredit = 0;
      let runningFallback = 0;

      const entries: StatementEntry[] = items.map(m => {
        const debit = toNum(m.debit);
        const credit = toNum(m.credit);
        if (!isOpeningOrBf(m)) {
          totalDebit += debit;
          totalCredit += credit;
        }
        runningFallback += isSupplier ? credit - debit : debit - credit;
        const authoritativeBal =
          typeof m.balance === 'number' && Number.isFinite(m.balance) ? m.balance : runningFallback;
        return {
          date: m.date,
          operation_type: m.operation_type ?? '',
          reference_no: m.ref,
          desc: m.desc,
          debit,
          credit,
          balance: authoritativeBal,
          payment_status: m.payment_status,
          currency: code,
          ...(isOpeningOrBf(m) ? { is_opening: true } : {}),
        };
      });

      const lastRow = items[items.length - 1];
      const finalBalance =
        lastRow && typeof lastRow.balance === 'number' && Number.isFinite(lastRow.balance)
          ? lastRow.balance
          : runningFallback;

      const meta = currencyMeta(code);
      return {
        currency: code,
        labelAr: meta.labelAr,
        shortSlug: meta.shortSlug,
        movements: items,
        entries,
        totalDebit: Math.round(totalDebit * 100) / 100,
        totalCredit: Math.round(totalCredit * 100) / 100,
        finalBalance: Math.round(finalBalance * 100) / 100,
        count: items.length,
      };
    })
    .filter(g => g.count > 0 || Math.abs(g.finalBalance) >= 0.01);

  // Only auto-split currencies that actually have a nonzero closing balance;
  // avoids sending an extra pointless "0.00 YER" statement for old settled history.
  const activeBalanceGroups = groups.filter(g => Math.abs(g.finalBalance) >= 0.01);
  const finalGroups = activeBalanceGroups.length > 0 ? activeBalanceGroups : groups;

  return {
    groups: finalGroups,
    isDualOrMultiCurrency: finalGroups.length > 1,
  };
}

/** Builds a clean, descriptive Arabic filename for single- or multi-currency statement exports. */
export function buildCurrencyStatementFileName(
  partyName: string,
  currency: string,
  ext: 'xlsx' | 'pdf',
  isMultiCurrency: boolean,
  dateStr: string = formatLocalDate()
): string {
  const safeName = sanitizeFileName(partyName);
  if (!isMultiCurrency) {
    return `كشف_حساب_${safeName}_${dateStr}.${ext}`;
  }
  const { shortSlug } = currencyMeta(currency);
  return `كشف_حساب_${safeName}_${shortSlug}_${dateStr}.${ext}`;
}
