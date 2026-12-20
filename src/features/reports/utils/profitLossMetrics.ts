export type ProfitLossPreset = 'month' | 'quarter' | 'year' | 'custom';

export interface ProfitLossLineItem {
  id: string;
  code: string;
  name: string;
  netBalance: number;
  isCogs?: boolean | undefined;
}

export interface ProfitLossWaterfall {
  totalRevenues: number;
  totalCogs: number;
  grossProfit: number;
  grossMarginPct: number;
  operatingExpenses: number;
  netProfit: number;
  netMarginPct: number;
  cogsItems: ProfitLossLineItem[];
  operatingItems: ProfitLossLineItem[];
}

/** Matches SQL `report_profit_loss_detailed` COGS classification rule verbatim. */
export function isCogsAccountCode(code: string): boolean {
  const c = (code || '').trim().toUpperCase();
  return (
    c === '5100' ||
    c.startsWith('51') ||
    c.startsWith('312') ||
    c.startsWith('MZ-5') ||
    c.startsWith('MZ-312')
  );
}

const pct = (numerator: number, denominator: number): number =>
  denominator > 0 ? Math.round((numerator / denominator) * 1000) / 10 : 0;

export function computeProfitLossWaterfall(params: {
  revenues: readonly ProfitLossLineItem[];
  expenses: readonly ProfitLossLineItem[];
  serverTotalRevenues?: number | undefined;
  serverTotalCogs?: number | undefined;
  serverGrossProfit?: number | undefined;
  serverOperatingExpenses?: number | undefined;
  serverNetProfit?: number | undefined;
}): ProfitLossWaterfall {
  const cogsItems: ProfitLossLineItem[] = [];
  const operatingItems: ProfitLossLineItem[] = [];

  for (const exp of params.expenses) {
    const isCogs = exp.isCogs ?? isCogsAccountCode(exp.code);
    if (isCogs) cogsItems.push(exp);
    else operatingItems.push(exp);
  }

  const totalRevenues =
    typeof params.serverTotalRevenues === 'number'
      ? params.serverTotalRevenues
      : params.revenues.reduce((s, r) => s + (Number(r.netBalance) || 0), 0);

  const computedCogs = cogsItems.reduce((s, r) => s + (Number(r.netBalance) || 0), 0);
  const computedOpEx = operatingItems.reduce((s, r) => s + (Number(r.netBalance) || 0), 0);

  const totalCogs =
    typeof params.serverTotalCogs === 'number' ? params.serverTotalCogs : computedCogs;
  const operatingExpenses =
    typeof params.serverOperatingExpenses === 'number'
      ? params.serverOperatingExpenses
      : computedOpEx;
  const grossProfit =
    typeof params.serverGrossProfit === 'number'
      ? params.serverGrossProfit
      : totalRevenues - totalCogs;
  const netProfit =
    typeof params.serverNetProfit === 'number'
      ? params.serverNetProfit
      : grossProfit - operatingExpenses;

  return {
    totalRevenues,
    totalCogs,
    grossProfit,
    grossMarginPct: pct(grossProfit, totalRevenues),
    operatingExpenses,
    netProfit,
    netMarginPct: pct(netProfit, totalRevenues),
    cogsItems,
    operatingItems,
  };
}

const pad2 = (n: number): string => String(n).padStart(2, '0');
const toIso = (d: Date): string => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

export function resolveProfitLossPresetRange(
  preset: Exclude<ProfitLossPreset, 'custom'>,
  now: Date = new Date()
): { fromDate: string; toDate: string } {
  const toDate = toIso(now);
  if (preset === 'month') {
    return { fromDate: `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-01`, toDate };
  }
  if (preset === 'quarter') {
    const qStartMonth = Math.floor(now.getMonth() / 3) * 3;
    return { fromDate: `${now.getFullYear()}-${pad2(qStartMonth + 1)}-01`, toDate };
  }
  return { fromDate: `${now.getFullYear()}-01-01`, toDate };
}
