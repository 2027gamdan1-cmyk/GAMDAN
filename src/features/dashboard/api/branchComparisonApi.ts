import { supabase } from '@/lib/supabaseClient';
import { parseError } from '@/core/utils/errorUtils';
import {
  buildBranchComparisonRows,
  type BranchComparisonResult,
  type RawBranchSummaryInput,
} from '../utils/branchComparisonUtils';

export interface BranchDescriptor {
  id: string;
  code?: string | null | undefined;
  name: string;
  is_main?: boolean | null | undefined;
}

const num = (value: unknown): number => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};

export const branchComparisonApi = {
  async fetchBranchesComparison(
    companyId: string,
    branches: BranchDescriptor[],
    opts: { dateFrom?: string | null | undefined; dateTo: string }
  ): Promise<BranchComparisonResult> {
    const settled = await Promise.allSettled(
      branches.map(async (branch): Promise<RawBranchSummaryInput> => {
        const { data, error } = await supabase.rpc('get_dashboard_summary', {
          p_company_id: companyId,
          p_branch_id: branch.id,
          ...(opts.dateFrom ? { p_date_from: opts.dateFrom } : {}),
          p_date_to: opts.dateTo,
        });
        if (error) throw error;
        const summary = (data ?? {}) as Record<string, unknown>;
        return {
          branchId: branch.id,
          branchCode: branch.code || 'BR',
          branchName: branch.name,
          isMain: Boolean(branch.is_main),
          sales: num(summary.total_sales),
          cogs: num(summary.total_cogs),
          grossProfit: num(summary.gross_profit),
          expenses: num(summary.total_expenses),
          receiptBonds: num(summary.receipt_bonds),
          paymentBonds: num(summary.payment_bonds),
          customerDebts: num(summary.total_debts),
          supplierDebts: num(summary.total_supplier_debts),
          invoiceCount: num(summary.invoice_count),
          lowStockCount: num(summary.low_stock_count),
          outOfStockCount: num(summary.out_of_stock_count),
        };
      })
    );

    const rows: RawBranchSummaryInput[] = [];
    const failedBranches: string[] = [];
    let firstReason: unknown = null;

    settled.forEach((outcome, index) => {
      if (outcome.status === 'fulfilled') {
        rows.push(outcome.value);
      } else {
        const branchName = branches[index]?.name ?? 'فرع';
        failedBranches.push(branchName);
        if (firstReason === null) firstReason = outcome.reason;
      }
    });

    if (rows.length === 0 && failedBranches.length > 0) {
      throw parseError(firstReason);
    }

    return {
      ...buildBranchComparisonRows(rows),
      failedBranches,
    };
  },
};
