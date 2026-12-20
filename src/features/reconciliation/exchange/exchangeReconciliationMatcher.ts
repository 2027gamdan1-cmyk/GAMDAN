/**
 * exchangeReconciliationMatcher.ts
 * Pure matching engine comparing ERP ledger movements against imported exchange statement rows.
 */

import type { ExchangeStatementEntry } from './exchangeStatementParser';

export interface SystemLedgerMovement {
  id: string;
  date: string; // YYYY-MM-DD
  reference: string;
  description: string;
  debit: number; // Positive inflow to our account (in account currency)
  credit: number; // Positive outflow from our account (in account currency)
  balance: number | null;
  referenceType?: string | null;
  partyName?: string | null;
}

export type ReconciliationMatchStatus =
  | 'matched_exact'
  | 'matched_fuzzy'
  | 'duplicate_suspect'
  | 'exchange_only'
  | 'system_only';

export interface ReconciliationComparisonRow {
  id: string;
  status: ReconciliationMatchStatus;
  date: string;
  amount: number;
  direction: 'debit' | 'credit';
  dateDiffDays: number | null;
  system: SystemLedgerMovement | null;
  exchange: ExchangeStatementEntry | null;
}

export interface ReconciliationSummary {
  systemTotalDebit: number;
  systemTotalCredit: number;
  systemNet: number;
  systemEndingBalance: number | null;
  exchangeTotalDebit: number;
  exchangeTotalCredit: number;
  exchangeNet: number;
  exchangeEndingBalance: number | null;
  variance: number;
  matchedCount: number;
  matchedAmount: number;
  exchangeOnlyCount: number;
  exchangeOnlyAmount: number;
  systemOnlyCount: number;
  systemOnlyAmount: number;
  duplicateSuspectCount: number;
}

export interface ReconciliationResult {
  rows: ReconciliationComparisonRow[];
  summary: ReconciliationSummary;
}

export interface ReconciliationOptions {
  dateToleranceDays?: number;
  amountTolerance?: number;
}

const daysBetween = (a: string, b: string): number => {
  const ta = Date.parse(`${a}T00:00:00Z`);
  const tb = Date.parse(`${b}T00:00:00Z`);
  if (!Number.isFinite(ta) || !Number.isFinite(tb)) return 9999;
  return Math.round(Math.abs(ta - tb) / 86400000);
};

const round2 = (n: number): number => Math.round(n * 100) / 100;

const directionOf = (debit: number, credit: number): { dir: 'debit' | 'credit'; amount: number } =>
  debit >= credit ? { dir: 'debit', amount: round2(debit) } : { dir: 'credit', amount: round2(credit) };

/**
 * Matches bank/exchange statement entries against ERP account ledger movements
 * using the proper mirror-image accounting convention:
 *   - Exchange `credit` (دائن / إيداع) = Inflow  ↔ ERP asset `debit`  (مدين / وارد)
 *   - Exchange `debit`  (مدين / سحب)   = Outflow ↔ ERP asset `credit` (دائن / صادر)
 */
const oppositeDirection = (dir: 'debit' | 'credit'): 'debit' | 'credit' =>
  dir === 'debit' ? 'credit' : 'debit';

export function reconcileExchangeStatement(
  systemEntries: SystemLedgerMovement[],
  exchangeEntries: ExchangeStatementEntry[],
  options: ReconciliationOptions = {}
): ReconciliationResult {
  const dateTolerance = options.dateToleranceDays ?? 2;
  const amountTolerance = options.amountTolerance ?? 0.5;

  const usedSystem = new Set<number>();
  const rows: ReconciliationComparisonRow[] = [];

  // Detect duplicate suspects inside the exchange statement (same date + direction + amount)
  const exSigCounts = new Map<string, number>();
  for (const ex of exchangeEntries) {
    const { dir, amount } = directionOf(ex.debit, ex.credit);
    const sig = `${ex.date}|${dir}|${amount.toFixed(2)}`;
    exSigCounts.set(sig, (exSigCounts.get(sig) ?? 0) + 1);
  }

  let matchedCount = 0;
  let matchedAmount = 0;
  let exchangeOnlyCount = 0;
  let exchangeOnlyAmount = 0;
  let duplicateSuspectCount = 0;

  for (let ei = 0; ei < exchangeEntries.length; ei++) {
    const ex = exchangeEntries[ei];
    if (!ex) continue;
    const { dir, amount } = directionOf(ex.debit, ex.credit);
    const sig = `${ex.date}|${dir}|${amount.toFixed(2)}`;
    const isDuplicate = (exSigCounts.get(sig) ?? 0) > 1;

    // 1. Try exact match (same direction, amount within tolerance, exact date)
    let bestIdx = -1;
    let bestDiff = 9999;

    for (let si = 0; si < systemEntries.length; si++) {
      if (usedSystem.has(si)) continue;
      const sys = systemEntries[si];
      if (!sys) continue;
      const sysSide = directionOf(sys.debit, sys.credit);
      // Mirror-image: exchange credit (inflow) matches ERP asset debit (inflow) and vice versa
      if (sysSide.dir !== oppositeDirection(dir)) continue;
      if (Math.abs(sysSide.amount - amount) > amountTolerance) continue;

      const diff = daysBetween(sys.date, ex.date);
      if (diff === 0) {
        bestIdx = si;
        bestDiff = 0;
        break;
      }
      if (diff <= dateTolerance && diff < bestDiff) {
        bestIdx = si;
        bestDiff = diff;
      }
    }

    if (bestIdx !== -1) {
      usedSystem.add(bestIdx);
      const matchedSys = systemEntries[bestIdx] ?? null;
      const status: ReconciliationMatchStatus = isDuplicate
        ? 'duplicate_suspect'
        : bestDiff === 0
          ? 'matched_exact'
          : 'matched_fuzzy';
      if (status === 'duplicate_suspect') {
        duplicateSuspectCount += 1;
      } else {
        matchedCount += 1;
        matchedAmount += amount;
      }
      rows.push({
        id: `match-${ei}-${bestIdx}`,
        status,
        date: ex.date,
        amount,
        direction: dir,
        dateDiffDays: bestDiff,
        system: matchedSys,
        exchange: ex,
      });
    } else {
      const status: ReconciliationMatchStatus = isDuplicate ? 'duplicate_suspect' : 'exchange_only';
      if (isDuplicate) {
        duplicateSuspectCount += 1;
      } else {
        exchangeOnlyCount += 1;
        exchangeOnlyAmount += amount;
      }
      rows.push({
        id: `ex-${ei}`,
        status,
        date: ex.date,
        amount,
        direction: dir,
        dateDiffDays: null,
        system: null,
        exchange: ex,
      });
    }
  }

  let systemOnlyCount = 0;
  let systemOnlyAmount = 0;
  for (let si = 0; si < systemEntries.length; si++) {
    if (usedSystem.has(si)) continue;
    const sys = systemEntries[si];
    if (!sys) continue;
    const { dir, amount } = directionOf(sys.debit, sys.credit);
    systemOnlyCount += 1;
    systemOnlyAmount += amount;
    rows.push({
      id: `sys-${si}`,
      status: 'system_only',
      date: sys.date,
      amount,
      direction: dir,
      dateDiffDays: null,
      system: sys,
      exchange: null,
    });
  }

  rows.sort((a, b) => a.date.localeCompare(b.date));

  const systemTotalDebit = round2(systemEntries.reduce((s, r) => s + r.debit, 0));
  const systemTotalCredit = round2(systemEntries.reduce((s, r) => s + r.credit, 0));
  const exchangeTotalDebit = round2(exchangeEntries.reduce((s, r) => s + r.debit, 0));
  const exchangeTotalCredit = round2(exchangeEntries.reduce((s, r) => s + r.credit, 0));
  const systemNet = round2(systemTotalDebit - systemTotalCredit);
  // Mirror-image: exchange credit (inflow) minus exchange debit (outflow)
  const exchangeNet = round2(exchangeTotalCredit - exchangeTotalDebit);

  const lastSysBal = systemEntries.length > 0 ? systemEntries[systemEntries.length - 1]?.balance ?? null : null;
  const lastExBal = [...exchangeEntries].reverse().find(e => e.balance !== null)?.balance ?? null;

  const variance =
    lastSysBal !== null && lastExBal !== null
      ? round2(lastExBal - lastSysBal)
      : round2(exchangeNet - systemNet);

  return {
    rows,
    summary: {
      systemTotalDebit,
      systemTotalCredit,
      systemNet,
      systemEndingBalance: lastSysBal !== null ? round2(lastSysBal) : null,
      exchangeTotalDebit,
      exchangeTotalCredit,
      exchangeNet,
      exchangeEndingBalance: lastExBal !== null ? round2(lastExBal) : null,
      variance,
      matchedCount,
      matchedAmount: round2(matchedAmount),
      exchangeOnlyCount,
      exchangeOnlyAmount: round2(exchangeOnlyAmount),
      systemOnlyCount,
      systemOnlyAmount: round2(systemOnlyAmount),
      duplicateSuspectCount,
    },
  };
}
