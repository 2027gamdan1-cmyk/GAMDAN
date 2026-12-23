import { supabase } from '@/lib/supabaseClient';
import type { Database, Json } from '@/core/database.types';

export type WatchdogRunRow = Database['public']['Tables']['accounting_watchdog_runs']['Row'];
export type CashierShiftRow = Database['public']['Tables']['cashier_shifts']['Row'];
export type CashierShiftCountRow = Database['public']['Tables']['cashier_shift_counts']['Row'];
export type ApprovalRuleRow = Database['public']['Tables']['approval_rules']['Row'];
export type ApprovalRequestRow = Database['public']['Tables']['approval_requests']['Row'];

export interface WatchdogFinding {
  code: string;
  severity: 'critical' | 'high' | 'warning';
  count?: number;
  amount?: number;
  title: string;
  detail: string;
}

export interface WatchdogSummaryMetrics {
  unbalanced_journals?: number;
  net_3300?: number;
  unpaid_cash_invoices?: number;
  negative_stock?: number;
  zero_wac_positive_stock?: number;
  duplicate_expense_vouchers?: number;
  stale_fulfillments?: number;
  stale_transfer_requests?: number;
  sync_dead_letter?: number;
}

export interface ShiftCurrencySummary {
  currency_code: string;
  opening_float: number;
  cash_sales: number;
  cash_returns: number;
  cash_receipts: number;
  cash_payments: number;
  cash_expenses: number;
  expected_cash: number;
  counted_cash: number | null;
  variance: number;
}

export interface ShiftLiveSummary {
  shift: CashierShiftRow;
  counts: ShiftCurrencySummary[];
  sales_count: number;
  receipts_count: number;
  expenses_count: number;
}

export interface ConsistencyAuditResult {
  is_consistent: boolean;
  receivables?: { max_variance?: number; [key: string]: unknown };
  payables?: { max_variance?: number; [key: string]: unknown };
  checks?: Record<string, unknown>;
}

export const fetchWatchdogRuns = async (companyId: string): Promise<WatchdogRunRow[]> => {
  const { data, error } = await supabase
    .from('accounting_watchdog_runs')
    .select('*')
    .eq('company_id', companyId)
    .order('created_at', { ascending: false })
    .limit(15);
  if (error !== null) throw error;
  return data;
};

export const runWatchdogNow = async (companyId: string): Promise<WatchdogRunRow> => {
  const { data, error } = await supabase.rpc('fn_run_accounting_watchdog', {
    p_company_id: companyId,
    p_trigger_source: 'manual',
  });
  if (error !== null) throw error;
  return data;
};

export const runDeepConsistencyAudit = async (
  companyId: string
): Promise<ConsistencyAuditResult> => {
  const { data, error } = await supabase.rpc('audit_accounting_consistency', {
    p_company_id: companyId,
  });
  if (error !== null) throw error;
  return data as unknown as ConsistencyAuditResult;
};

export const fetchCashierShifts = async (
  companyId: string,
  branchId?: string | null
): Promise<CashierShiftRow[]> => {
  let query = supabase
    .from('cashier_shifts')
    .select('*')
    .eq('company_id', companyId)
    .order('opened_at', { ascending: false })
    .limit(20);
  if (branchId !== undefined && branchId !== null && branchId !== '') {
    query = query.eq('branch_id', branchId);
  }
  const { data, error } = await query;
  if (error !== null) throw error;
  return data;
};

export const fetchShiftLiveSummary = async (shiftId: string): Promise<ShiftLiveSummary> => {
  const { data, error } = await supabase.rpc('get_shift_live_summary', { p_shift_id: shiftId });
  if (error !== null) throw error;
  return data as unknown as ShiftLiveSummary;
};

export const openCashierShift = async (params: {
  companyId: string;
  branchId: string;
  openingFloats: Record<string, number>;
  notes?: string;
}): Promise<CashierShiftRow> => {
  const { data, error } = await supabase.rpc('open_cashier_shift', {
    p_company_id: params.companyId,
    p_branch_id: params.branchId,
    p_opening_floats: params.openingFloats as unknown as Json,
    p_notes: params.notes ?? null,
  });
  if (error !== null) throw error;
  return data;
};

export const closeCashierShift = async (params: {
  shiftId: string;
  countedCash: Record<string, number>;
  notes?: string;
}): Promise<ShiftLiveSummary> => {
  const { data, error } = await supabase.rpc('close_cashier_shift', {
    p_shift_id: params.shiftId,
    p_counted_cash: params.countedCash as unknown as Json,
    p_notes: params.notes ?? null,
  });
  if (error !== null) throw error;
  return data as unknown as ShiftLiveSummary;
};

export const fetchApprovalRules = async (companyId: string): Promise<ApprovalRuleRow[]> => {
  const { data, error } = await supabase
    .from('approval_rules')
    .select('*')
    .eq('company_id', companyId)
    .order('rule_code', { ascending: true });
  if (error !== null) throw error;
  return data;
};

export const updateApprovalRule = async (params: {
  ruleId: string;
  isEnabled: boolean;
  thresholdAmount: number | null;
  thresholdPercent: number | null;
}): Promise<ApprovalRuleRow> => {
  const { data, error } = await supabase.rpc('update_approval_rule', {
    p_rule_id: params.ruleId,
    p_is_enabled: params.isEnabled,
    p_threshold_amount: params.thresholdAmount,
    p_threshold_percent: params.thresholdPercent,
  });
  if (error !== null) throw error;
  return data;
};

export const fetchApprovalRequests = async (
  companyId: string
): Promise<ApprovalRequestRow[]> => {
  const { data, error } = await supabase
    .from('approval_requests')
    .select('*')
    .eq('company_id', companyId)
    .order('created_at', { ascending: false })
    .limit(50);
  if (error !== null) throw error;
  return data;
};

export const submitApprovalRequest = async (params: {
  companyId: string;
  branchId?: string | null;
  ruleCode: string;
  entityType: string;
  entityId?: string | null;
  title: string;
  reason?: string;
  amount?: number | null;
  currencyCode?: string;
}): Promise<ApprovalRequestRow> => {
  const { data, error } = await supabase.rpc('submit_approval_request', {
    p_company_id: params.companyId,
    p_branch_id: params.branchId ?? null,
    p_rule_code: params.ruleCode,
    p_entity_type: params.entityType,
    p_entity_id: params.entityId ?? null,
    p_title: params.title,
    p_reason: params.reason ?? null,
    p_amount: params.amount ?? null,
    p_currency_code: params.currencyCode ?? 'SAR',
  });
  if (error !== null) throw error;
  return data;
};

export const decideApprovalRequest = async (params: {
  requestId: string;
  decision: 'approved' | 'rejected' | 'cancelled';
  notes?: string;
}): Promise<ApprovalRequestRow> => {
  const { data, error } = await supabase.rpc('decide_approval_request', {
    p_request_id: params.requestId,
    p_decision: params.decision,
    p_decision_notes: params.notes ?? null,
  });
  if (error !== null) throw error;
  return data;
};

export const getSyncDeadLetterQueue = async (params: {
  companyId: string;
  includeResolved: boolean;
  limit?: number;
}) => {
  const { data, error } = await supabase.rpc('get_sync_dead_letter_queue', {
    p_company_id: params.companyId,
    p_include_resolved: params.includeResolved,
    p_limit: params.limit ?? 80,
  });
  if (error !== null) throw error;
  return data;
};

export const resolveSyncDeadLetter = async (params: {
  companyId: string;
  deadLetterId: number;
}) => {
  const { error } = await supabase.rpc('resolve_sync_dead_letter', {
    p_company_id: params.companyId,
    p_dead_letter_id: params.deadLetterId,
  });
  if (error !== null) throw error;
};
