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
}

const round2 = (value: number): number => Math.round(value * 100) / 100;
const round1 = (value: number): number => Math.round(value * 10) / 10;

export function buildBranchComparisonRows(
  inputs: RawBranchSummaryInput[]
): BranchComparisonResult {
  const totals: BranchComparisonTotals = {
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
  };

  for (const item of inputs) {
    totals.sales = round2(totals.sales + (Number(item.sales) || 0));
    totals.cogs = round2(totals.cogs + (Number(item.cogs) || 0));
    totals.grossProfit = round2(totals.grossProfit + (Number(item.grossProfit) || 0));
    totals.expenses = round2(totals.expenses + (Number(item.expenses) || 0));
    totals.receiptBonds = round2(totals.receiptBonds + (Number(item.receiptBonds) || 0));
    totals.paymentBonds = round2(totals.paymentBonds + (Number(item.paymentBonds) || 0));
    totals.customerDebts = round2(totals.customerDebts + (Number(item.customerDebts) || 0));
    totals.supplierDebts = round2(totals.supplierDebts + (Number(item.supplierDebts) || 0));
    totals.invoiceCount += Number(item.invoiceCount) || 0;
    totals.lowStockCount += Number(item.lowStockCount) || 0;
    totals.outOfStockCount += Number(item.outOfStockCount) || 0;
  }

  totals.netOperatingProfit = round2(totals.grossProfit - totals.expenses);
  totals.grossMarginPct = totals.sales > 0 ? round1((totals.grossProfit / totals.sales) * 100) : 0;

  const rows: BranchSummaryRow[] = inputs
    .map(item => {
      const sales = Number(item.sales) || 0;
      const grossProfit = Number(item.grossProfit) || 0;
      const expenses = Number(item.expenses) || 0;
      return {
        ...item,
        sales,
        grossProfit,
        expenses,
        netOperatingProfit: round2(grossProfit - expenses),
        grossMarginPct: sales > 0 ? round1((grossProfit / sales) * 100) : 0,
        salesSharePct: totals.sales > 0 ? round1((sales / totals.sales) * 100) : 0,
      };
    })
    .sort((a, b) => b.sales - a.sales);

  const topSalesBranchId = rows.length > 0 && rows[0]!.sales > 0 ? rows[0]!.branchId : null;
  const marginCandidates = rows.filter(r => r.sales > 0);
  const topMarginBranchId =
    marginCandidates.length > 0
      ? marginCandidates.reduce((best, cur) =>
          cur.grossMarginPct > best.grossMarginPct ? cur : best
        ).branchId
      : null;

  return { rows, totals, topSalesBranchId, topMarginBranchId };
}
