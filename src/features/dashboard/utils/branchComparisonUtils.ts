export interface RawBranchSummaryInput {
  branchId: string;
  branchCode: string;
  branchName: string;
  isMain: boolean;
  sales: number;
  cogs: number;
  grossProfit: number;
  expenses: number;
  receiptBonds: number;
  paymentBonds: number;
  customerDebts: number;
  supplierDebts: number;
  invoiceCount: number;
  lowStockCount: number;
  outOfStockCount: number;
}

export interface BranchSummaryRow extends RawBranchSummaryInput {
  netOperatingProfit: number;
  grossMarginPct: number;
  salesSharePct: number;
}

export interface BranchComparisonTotals {
  sales: number;
  cogs: number;
  grossProfit: number;
  expenses: number;
  netOperatingProfit: number;
  grossMarginPct: number;
  receiptBonds: number;
  paymentBonds: number;
  customerDebts: number;
  supplierDebts: number;
  invoiceCount: number;
  lowStockCount: number;
  outOfStockCount: number;
}

export interface BranchComparisonResult {
  rows: BranchSummaryRow[];
  totals: BranchComparisonTotals;
  topSalesBranchId: string | null;
  topMarginBranchId: string | null;
  failedBranches?: string[];
}

const safeNum = (value: number): number => (Number.isFinite(value) ? value : 0);
const round2 = (value: number): number => Math.round(value * 100) / 100;
const round1 = (value: number): number => Math.round(value * 10) / 10;

const emptyTotals = (): BranchComparisonTotals => ({
  sales: 0,
  cogs: 0,
  grossProfit: 0,
  expenses: 0,
  netOperatingProfit: 0,
  grossMarginPct: 0,
  receiptBonds: 0,
  paymentBonds: 0,
  customerDebts: 0,
  supplierDebts: 0,
  invoiceCount: 0,
  lowStockCount: 0,
  outOfStockCount: 0,
});

const accumulateBranchTotals = (inputs: RawBranchSummaryInput[]): BranchComparisonTotals => {
  const totals = emptyTotals();
  for (const item of inputs) {
    totals.sales = round2(totals.sales + safeNum(item.sales));
    totals.cogs = round2(totals.cogs + safeNum(item.cogs));
    totals.grossProfit = round2(totals.grossProfit + safeNum(item.grossProfit));
    totals.expenses = round2(totals.expenses + safeNum(item.expenses));
    totals.receiptBonds = round2(totals.receiptBonds + safeNum(item.receiptBonds));
    totals.paymentBonds = round2(totals.paymentBonds + safeNum(item.paymentBonds));
    totals.customerDebts = round2(totals.customerDebts + safeNum(item.customerDebts));
    totals.supplierDebts = round2(totals.supplierDebts + safeNum(item.supplierDebts));
    totals.invoiceCount += safeNum(item.invoiceCount);
    totals.lowStockCount += safeNum(item.lowStockCount);
    totals.outOfStockCount += safeNum(item.outOfStockCount);
  }
  totals.netOperatingProfit = round2(totals.grossProfit - totals.expenses);
  totals.grossMarginPct = totals.sales > 0 ? round1((totals.grossProfit / totals.sales) * 100) : 0;
  return totals;
};

const mapBranchRow = (item: RawBranchSummaryInput, totalSales: number): BranchSummaryRow => {
  const sales = safeNum(item.sales);
  const grossProfit = safeNum(item.grossProfit);
  const expenses = safeNum(item.expenses);
  return {
    ...item,
    sales,
    grossProfit,
    expenses,
    netOperatingProfit: round2(grossProfit - expenses),
    grossMarginPct: sales > 0 ? round1((grossProfit / sales) * 100) : 0,
    salesSharePct: totalSales > 0 ? round1((sales / totalSales) * 100) : 0,
  };
};

const selectBranchLeaders = (
  rows: BranchSummaryRow[]
): { topSalesBranchId: string | null; topMarginBranchId: string | null } => {
  const first = rows.at(0);
  const topSalesBranchId = first !== undefined && first.sales > 0 ? first.branchId : null;
  const marginCandidates = rows.filter(r => r.sales > 0 && r.grossMarginPct > 0);
  const topMarginBranchId =
    marginCandidates.length > 0
      ? marginCandidates.reduce((best, cur) =>
          cur.grossMarginPct > best.grossMarginPct ? cur : best
        ).branchId
      : null;
  return { topSalesBranchId, topMarginBranchId };
};

export function buildBranchComparisonRows(inputs: RawBranchSummaryInput[]): BranchComparisonResult {
  const totals = accumulateBranchTotals(inputs);
  const rows = inputs.map(item => mapBranchRow(item, totals.sales)).sort((a, b) => b.sales - a.sales);
  const { topSalesBranchId, topMarginBranchId } = selectBranchLeaders(rows);
  return { rows, totals, topSalesBranchId, topMarginBranchId };
}
