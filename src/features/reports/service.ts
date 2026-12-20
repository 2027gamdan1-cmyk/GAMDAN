import { logger } from '../../core/utils/logger';
import { parseError } from '../../core/utils/errorUtils';
import { formatLocalDate, getLocalYearStart } from '../../core/utils/dateUtils';

import { reportsApi } from './api';
import type { PartyDebt, ReportsStats } from './types';
import { supabase } from '../../lib/supabaseClient';
import { reportService as accountingReportService } from '../accounting/services/reportService';
import {
  fetchAllQueryPages,
  fetchAllRpcPages,
  runOrderedRangeQuery,
} from '../../core/utils/dataFetching';

// Type definitions for report data

interface TrialBalanceItem {
  id: string;
  code: string;
  name: string;
  type: string;
  totalDebit: number;
  totalCredit: number;
  netBalance: number;
}

interface CurrencyAccount {
  id: string;
  name: string;
  currency_code: string;
  balance: number;
  unrealizedGain: number;
}

interface MonthlyCashFlow {
  month: string;
  in: number;
  out: number;
  net: number;
}

// Helper to get current year date range
const getYearDateRange = () => {
  return {
    from: getLocalYearStart(),
    to: formatLocalDate(),
  };
};

export const reportsService = {
  getTrialBalance: async (
    companyId: string,
    fromDate?: string,
    toDate?: string,
    branchId?: string | null
  ): Promise<TrialBalanceItem[]> => {
    const { from, to } = fromDate && toDate ? { from: fromDate, to: toDate } : getYearDateRange();
    const { data, error } = await reportsApi.getTrialBalanceRPC(companyId, from, to, branchId);
    if (error) throw error;

    return (data || []).map(
      (acc: {
        account_id: string;
        account_code: string;
        account_name: string;
        account_type: string;
        total_debit: number;
        total_credit: number;
        balance: number;
      }) => ({
        id: acc.account_id,
        code: acc.account_code,
        name: acc.account_name,
        type: acc.account_type,
        totalDebit: Number(acc.total_debit) || 0,
        totalCredit: Number(acc.total_credit) || 0,
        netBalance: Number(acc.balance) || 0,
      })
    );
  },

  /**
   * ⚡ Server-side P&L — مصدر حقيقة وحيد.
   *
   * [FIX] كان هنا استدعاء RPC مكرر بمنطق منفصل (`report_profit_loss`)
   * انحرف زمنياً عن نظيره في خدمة المحاسبة. الآن يُفوَّض إلى
   * accountingReportService.getFinancials الذي يستخدم التفصيل لكل حساب
   * (migration 20260826000012) مع رجوع آمن للتجميعي، ويُترجم الناتج إلى
   * نفس عقد الإخراج السابق حتى لا تتأثر مكونات الواجهة.
   */
  getProfitAndLoss: async (
    companyId: string,
    fromDate?: string,
    toDate?: string,
    branchId?: string | null
  ): Promise<{
    revenues: TrialBalanceItem[];
    expenses: TrialBalanceItem[];
    totalRevenues: number;
    totalExpenses: number;
    totalCogs?: number;
    grossProfit?: number;
    operatingExpenses?: number;
    netProfit: number;
  }> => {
    const financials = await accountingReportService.getFinancials(
      companyId,
      branchId,
      fromDate,
      toDate
    );
    const incomeStatement = financials.incomeStatement;

    const mapRow = (row: {
      account_id: string;
      code: string;
      name: string;
      type: string;
      total_debit: number;
      total_credit: number;
      net_balance: number;
      is_cogs?: boolean;
    }): TrialBalanceItem & { isCogs?: boolean } => ({
      id: row.account_id,
      code: row.code,
      name: row.name,
      type: row.type,
      totalDebit: Number(row.total_debit) || 0,
      totalCredit: Number(row.total_credit) || 0,
      netBalance: Number(row.net_balance) || 0,
      ...(typeof row.is_cogs === 'boolean' ? { isCogs: row.is_cogs } : {}),
    });

    return {
      revenues: incomeStatement.revenues.map(mapRow),
      expenses: incomeStatement.expenses.map(mapRow),
      totalRevenues: incomeStatement.totalRevenue,
      totalExpenses: incomeStatement.totalExpense,
      totalCogs: incomeStatement.totalCogs,
      grossProfit: incomeStatement.grossProfit,
      operatingExpenses: incomeStatement.operatingExpenses,
      netProfit: incomeStatement.netIncome,
    };
  },

  /**
   * ⚡ Server-side Balance Sheet via RPC
   * RPC returns TABLE rows: {category, amount, type}
   */
  getBalanceSheet: async (
    companyId: string,
    branchId?: string | null
  ): Promise<{
    assets: TrialBalanceItem[];
    liabilities: TrialBalanceItem[];
    equity: TrialBalanceItem[];
    totalAssets: number;
    totalLiabEquity: number;
  }> => {
    const today = formatLocalDate();

    const [
      { data: summaryData, error: summaryError },
      { data: detailedData, error: detailedError },
    ] = await Promise.all([
      supabase.rpc('report_balance_sheet', {
        p_company_id: companyId,
        p_as_of_date: today,
        ...(branchId ? { p_branch_id: branchId } : {}),
      }),
      fetchAllRpcPages(
        supabase,
        'report_balance_sheet_detailed',
        {
          p_company_id: companyId,
          p_as_of_date: today,
          ...(branchId ? { p_branch_id: branchId } : {}),
        },
        ['account_code']
      ),
    ]);

    if (summaryError) throw summaryError;

    // RPC returns rows: [{category, amount, type}]
    const rows = (summaryData || []) as Array<{ category: string; amount: number; type: string }>;
    const assetRow = rows.find(r => r.type === 'asset');
    const liabilityRow = rows.find(r => r.type === 'liability');
    const equityRow = rows.find(r => r.type === 'equity');
    const retainedRow = rows.find(r => r.type === 'retained_earnings');

    const totalAssets = Number(assetRow?.amount) || 0;
    const totalLiabilities = Number(liabilityRow?.amount) || 0;
    // 'equity' من الخادم تشمل صافي ربح الفترة غير المُقفلة (انظر migration
    // 20261105000001) — بدونها لا تتزن المعادلة المحاسبية.
    const totalEquity = Number(equityRow?.amount) || 0;
    const netProfitToDate = Number(retainedRow?.amount) || 0;

    let assets: TrialBalanceItem[] = [];
    let liabilities: TrialBalanceItem[] = [];
    let equity: TrialBalanceItem[] = [];

    if (!detailedError && Array.isArray(detailedData)) {
      const detailedRows = detailedData as unknown as Array<{
        account_id: string | null;
        account_code: string;
        account_name: string;
        account_type: string;
        total_debit: number | string;
        total_credit: number | string;
        balance: number | string;
      }>;

      // سطر صافي ربح الفترة (3999) حساب وهمي بلا معرّف — نبني له مفتاحاً ثابتاً.
      const mapAccount = (r: (typeof detailedRows)[number]): TrialBalanceItem => ({
        id: r.account_id ?? `synthetic-${r.account_code}`,
        code: r.account_code,
        name: r.account_name,
        type: r.account_type,
        totalDebit: Number(r.total_debit) || 0,
        totalCredit: Number(r.total_credit) || 0,
        netBalance: Number(r.balance) || 0,
      });

      const byType = (accountType: string) =>
        detailedRows.filter(r => r.account_type === accountType).map(mapAccount);

      assets = byType('asset');
      liabilities = byType('liability');
      equity = byType('equity');

      // سطر صافي ربح الفترة (3999) يأتي من RPC التفصيلي مباشرةً.
      // ⚠️ لا نطرح رصيد 3200 ولا نُلغيه: الأرباح المبقاة المُرحّلة تبقى كما هي،
      // وصافي ربح الفترة يُضاف كبند مستقل داخل حقوق الملكية.
      // احتياط: إن لم يُرجع الخادم سطر 3999 رغم وجود صافي ربح، نضيفه هنا حتى
      // لا تظهر الميزانية غير متزنة على قاعدة بيانات لم تُرحّل الإصلاح بعد.
      const hasNetProfitRow = equity.some(e => e.code === '3999');
      if (!hasNetProfitRow && Math.abs(netProfitToDate) > 0.001) {
        equity.push({
          id: 'unclosed-net-profit',
          code: '3999',
          name: 'صافي ربح/خسارة الفترة غير المُقفلة',
          type: 'equity',
          totalDebit: netProfitToDate < 0 ? -netProfitToDate : 0,
          totalCredit: netProfitToDate > 0 ? netProfitToDate : 0,
          netBalance: netProfitToDate,
        });
      }
    } else {
      assets = assetRow
        ? [
          {
            id: 'asset',
            code: '1',
            name: assetRow.category,
            type: 'asset',
            totalDebit: 0,
            totalCredit: 0,
            netBalance: totalAssets,
          },
        ]
        : [];
      liabilities = liabilityRow
        ? [
          {
            id: 'liability',
            code: '2',
            name: liabilityRow.category,
            type: 'liability',
            totalDebit: 0,
            totalCredit: 0,
            netBalance: totalLiabilities,
          },
        ]
        : [];
      equity = equityRow
        ? [
          {
            id: 'equity',
            code: '3',
            name: equityRow.category,
            type: 'equity',
            totalDebit: 0,
            totalCredit: 0,
            netBalance: totalEquity,
          },
        ]
        : [];
    }

    const sumNet = (items: TrialBalanceItem[]) =>
      items.reduce((sum, item) => sum + (item.netBalance || 0), 0);

    // عند توفر التفصيل نعتمد مجموع البنود المعروضة (يشمل سطر 3999 لصافي ربح
    // الفترة) حتى يتطابق "إجمالي القسم" مع المجاميع العليا، وإلا نعتمد مجاميع
    // الملخص من الخادم.
    const hasSections = assets.length + liabilities.length + equity.length > 0;

    return {
      assets,
      liabilities,
      equity,
      totalAssets: hasSections ? sumNet(assets) : totalAssets,
      totalLiabEquity: hasSections
        ? sumNet(liabilities) + sumNet(equity)
        : totalLiabilities + totalEquity,
    };
  },

  /**
   * ⚡ Server-side Debt Report via RPC
   * `report_debts` returns:
   *   { summary: { receivables, payables }, debts: [{id,name,type,remaining_amount}] }
   * type='both' rows are split by sign → customer (receivable) / supplier (payable).
   */
  getDebtReport: async (companyId: string, branchId?: string | null): Promise<ReportsStats> => {
    const fetchCurrenciesSafe = async () => {
      try {
        const res = await supabase.rpc('get_party_currencies_by_company_json', {
          p_company_id: companyId,
          p_branch_id: branchId ?? null,
        });
        return Array.isArray(res.data)
          ? (res.data as Array<{ party_id?: string; currency_code?: string; balance?: number }>)
          : [];
      } catch {
        return [];
      }
    };

    const [{ data: company }, { data, error }, currencyRows] = await Promise.all([
      supabase.from('companies').select('base_currency').eq('id', companyId).maybeSingle(),
      supabase.rpc('report_debts', {
        p_company_id: companyId,
        ...(branchId ? { p_branch_id: branchId } : {}),
      }),
      fetchCurrenciesSafe(),
    ]);
    if (error) throw error;
    const baseCurrency = company?.base_currency || 'SAR';

    const currencyMap = new Map<string, Array<{ currency: string; balance: number }>>();
    for (const row of currencyRows) {
      if (typeof row.party_id !== 'string' || typeof row.currency_code !== 'string') continue;
      const bal = Number(row.balance) || 0;
      if (Math.abs(bal) < 0.01) continue;
      const list = currencyMap.get(row.party_id) ?? [];
      list.push({ currency: row.currency_code.toUpperCase(), balance: Math.round(bal * 100) / 100 });
      currencyMap.set(row.party_id, list);
    }

    const raw = (data ?? {}) as {
      summary?: { receivables?: number; payables?: number };
      debts?: Array<{
        id: string;
        name: string;
        phone?: string | null;
        type: string;
        remaining_amount: number;
      }>;
    };

    const debts: PartyDebt[] = (raw.debts ?? []).map(r => {
      const remaining = Number(r.remaining_amount) || 0;
      // 'both' parties (customer + supplier) are split by the sign of the balance.
      const type: PartyDebt['type'] =
        r.type === 'supplier'
          ? 'supplier'
          : r.type === 'both'
            ? remaining >= 0
              ? 'customer'
              : 'supplier'
            : 'customer';
      return {
        id: r.id,
        name: r.name,
        phone: r.phone ?? null,
        type,
        currency: baseCurrency,
        total_sales: 0,
        paid_amount: 0,
        remaining_amount: remaining,
        balances_by_currency: currencyMap.get(r.id) ?? [],
      };
    });

    return {
      summary: {
        receivables: Number(raw.summary?.receivables) || 0,
        payables: Number(raw.summary?.payables) || 0,
        currency: baseCurrency,
      },
      debts,
    };
  },

  // ⚡ Actual currency gain/loss computed server-side via PostgreSQL RPC
  getCurrencyDiffs: async (
    companyId: string,
    branchId?: string | null
  ): Promise<CurrencyAccount[]> => {
    const { data, error } = await supabase.rpc('get_currency_diffs_report', {
      p_company_id: companyId,
      ...(branchId ? { p_branch_id: branchId } : {}),
    });

    if (error) {
      logger.warn('service', '[reports] get_currency_diffs_report error:', error.message);
      throw error;
    }

    const rows = (data || []) as Array<{
      id: string;
      name: string;
      currency_code: string;
      balance: number | string;
      unrealized_gain: number | string;
    }>;

    return rows.map(row => ({
      id: row.id,
      name: row.name,
      currency_code: row.currency_code,
      balance: Number(row.balance) || 0,
      unrealizedGain: Number(row.unrealized_gain) || 0,
    }));
  },

  revalueForeignCurrency: async (params: {
    companyId: string;
    accountId: string;
    closingRate: number;
    operator: 'multiply' | 'divide';
    periodDate: string;
    createdBy?: string | undefined;
  }): Promise<{
    success: boolean;
    message?: string;
    journal_entry_id?: string;
    difference: number;
    operator?: string;
    foreign_balance?: number;
    previous_base_balance?: number;
    new_base_balance?: number;
  }> => {
    const { data, error } = await supabase.rpc('fn_revalue_foreign_currency', {
      p_company_id: params.companyId,
      p_account_id: params.accountId,
      p_closing_rate: params.closingRate,
      p_operator: params.operator,
      p_period_date: params.periodDate,
      ...(params.createdBy ? { p_created_by: params.createdBy } : {}),
    });
    if (error) {
      logger.error('service', '[reports] fn_revalue_foreign_currency error:', error.message);
      throw parseError(error);
    }
    const obj = (data ?? {}) as Record<string, unknown>;
    return {
      success: Boolean(obj.success),
      ...(typeof obj.message === 'string' ? { message: obj.message } : {}),
      ...(typeof obj.journal_entry_id === 'string'
        ? { journal_entry_id: obj.journal_entry_id }
        : {}),
      difference: Number(obj.difference) || 0,
      ...(typeof obj.operator === 'string' ? { operator: obj.operator } : {}),
      ...(typeof obj.foreign_balance === 'number' || typeof obj.foreign_balance === 'string'
        ? { foreign_balance: Number(obj.foreign_balance) }
        : {}),
      ...(typeof obj.previous_base_balance === 'number' ||
      typeof obj.previous_base_balance === 'string'
        ? { previous_base_balance: Number(obj.previous_base_balance) }
        : {}),
      ...(typeof obj.new_base_balance === 'number' || typeof obj.new_base_balance === 'string'
        ? { new_base_balance: Number(obj.new_base_balance) }
        : {}),
    };
  },

  /**
   * ⚡ Cash Flow via RPC
   * RPC returns TABLE rows: {category, inflow, outflow}
   */
  getCashFlow: async (
    companyId: string,
    branchId?: string | null
  ): Promise<{
    currentLiquidity: number;
    monthlyTrend: MonthlyCashFlow[];
  }> => {
    const { from, to } = getYearDateRange();

    const [{ data: cashFlowData, error }, { data: liquidity, error: liqError }] = await Promise.all(
      [
        supabase.rpc('report_cash_flow', {
          p_company_id: companyId,
          p_from: from,
          p_to: to,
          ...(branchId ? { p_branch_id: branchId } : {}),
        }),
        supabase.rpc('get_cash_liquidity', {
          p_company_id: companyId,
          ...(branchId ? { p_branch_id: branchId } : {}),
        }),
      ]
    );

    if (error) {
      logger.error('service', '[reports] report_cash_flow error:', error?.message);
      throw parseError(error);
    }
    if (liqError) {
      logger.error('service', '[reports] get_cash_liquidity error:', liqError?.message);
      throw parseError(liqError);
    }

    // RPC returns rows: [{category, inflow, outflow}]
    const rows = (cashFlowData || []) as Array<{
      category: string;
      inflow: number;
      outflow: number;
    }>;
    const monthlyTrend: MonthlyCashFlow[] = rows.map(r => ({
      month: r.category,
      in: Math.max(0, Number(r.inflow) || 0),
      out: Math.max(0, Number(r.outflow) || 0),
      net: (Number(r.inflow) || 0) - (Number(r.outflow) || 0),
    }));

    return {
      currentLiquidity: Number(liquidity) || 0,
      monthlyTrend,
    };
  },

  /**
   * ⚡ Fetch detailed transactions for a specific account (Drill-down)
   */
  getAccountTransactions: async (
    companyId: string,
    accountId: string,
    fromDate?: string,
    toDate?: string
  ) => {
    const { data, error } = await fetchAllQueryPages<any>((from, to) => {
      let query = supabase
        .from('journal_entry_lines')
        .select(
          `
          id,
          debit_amount,
          credit_amount,
          journal_entries!inner(
            id,
            entry_date,
            description,
            reference_type,
            reference_id
          )
        `
        )
        .eq('account_id', accountId)
        .eq('journal_entries.company_id', companyId)
        .eq('journal_entries.status', 'posted')
        .is('journal_entries.deleted_at', null)
        .is('deleted_at', null)
        .order('journal_entries(entry_date)', { ascending: false });

      if (fromDate) {
        query = query.gte('journal_entries.entry_date', fromDate);
      }
      if (toDate) {
        query = query.lte('journal_entries.entry_date', toDate);
      }

      return runOrderedRangeQuery(query, from, to, 'id');
    });
    if (error) throw parseError(error);

    return data.map((line: any) => ({
      id: line.id,
      date: line.journal_entries?.entry_date,
      description: line.journal_entries?.description,
      referenceType: line.journal_entries?.reference_type,
      referenceId: line.journal_entries?.reference_id,
      debit: Number(line.debit_amount) || 0,
      credit: Number(line.credit_amount) || 0,
      journalId: line.journal_entries?.id,
    }));
  },
};
