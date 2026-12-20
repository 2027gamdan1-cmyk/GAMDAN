import { supabase } from '@/lib/supabaseClient';
import { parseError } from '@/core/utils/errorUtils';
import {
  computeSuggestedReorderQty,
  type DeadStockItem,
  type InventoryIntelligenceSummary,
  type InventoryIntelligenceTotals,
  type MarginAlertItem,
  type MarginAlertSeverity,
  type MarginAlertsResponse,
  type ReorderAlertItem,
} from './inventoryIntelligenceUtils';

interface RawAlertRow {
  product_id?: string;
  sku?: string;
  part_number?: string | null;
  name_ar?: string;
  avail_qty?: number;
  min_stock_level?: number;
  net_qty_lookback?: number;
  net_rev_lookback?: number;
}

interface RawTotals {
  base_currency?: string;
  total_products?: number;
  in_stock_count?: number;
  out_of_stock_count?: number;
  low_stock_count?: number;
  negative_stock_count?: number;
  reorder_alert_total_count?: number;
  total_stock_cost?: number;
  active_sold_products?: number;
  net_revenue_lookback?: number;
}

interface RawIntelPayload {
  totals?: RawTotals;
  top_alerts?: RawAlertRow[];
  generated_at?: string;
  lookback_days?: number;
  base_currency?: string;
}

interface RawMarginAlertRow {
  id?: string;
  sku?: string;
  part_number?: string | null;
  name_ar?: string;
  brand?: string | null;
  cost_price?: number;
  sale_price?: number;
  profit_per_unit?: number;
  margin_pct?: number;
  severity?: string;
}

interface RawMarginAlertsPayload {
  total_alerts?: number;
  loss_count?: number;
  breakeven_count?: number;
  low_margin_count?: number;
  items?: RawMarginAlertRow[];
}

const toNum = (value: number | undefined | null): number => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
  return value;
};

const VALID_SEVERITIES = new Set<MarginAlertSeverity>(['loss', 'breakeven', 'low_margin', 'healthy']);

const toSeverity = (value: string | undefined): MarginAlertSeverity => {
  if (value !== undefined && VALID_SEVERITIES.has(value as MarginAlertSeverity)) {
    return value as MarginAlertSeverity;
  }
  return 'low_margin';
};

const mapReorderAlert = (row: RawAlertRow, lookbackDays: number): ReorderAlertItem => {
  const availQty = toNum(row.avail_qty);
  const minStockLevel = toNum(row.min_stock_level);
  const netQtyLookback = toNum(row.net_qty_lookback);
  return {
    product_id: row.product_id ?? '',
    sku: row.sku ?? '—',
    part_number: row.part_number ?? null,
    name_ar: row.name_ar ?? '—',
    avail_qty: availQty,
    min_stock_level: minStockLevel,
    net_qty_lookback: netQtyLookback,
    net_rev_lookback: toNum(row.net_rev_lookback),
    suggested_order_qty: computeSuggestedReorderQty({
      netQtyLookback,
      lookbackDays,
      availQty,
      minStockLevel,
      targetCoverDays: 30,
    }),
  };
};

const mapTotals = (totals: RawTotals, fallbackCurrency: string, fallbackAlertsLen: number): InventoryIntelligenceTotals => ({
  base_currency: totals.base_currency ?? fallbackCurrency,
  total_products: toNum(totals.total_products),
  in_stock_count: toNum(totals.in_stock_count),
  out_of_stock_count: toNum(totals.out_of_stock_count),
  low_stock_count: toNum(totals.low_stock_count),
  negative_stock_count: toNum(totals.negative_stock_count),
  reorder_alert_total_count:
    totals.reorder_alert_total_count !== undefined
      ? toNum(totals.reorder_alert_total_count)
      : fallbackAlertsLen,
  total_stock_cost: toNum(totals.total_stock_cost),
  active_sold_products: toNum(totals.active_sold_products),
  net_revenue_lookback: toNum(totals.net_revenue_lookback),
});

const mapMarginAlertRow = (row: RawMarginAlertRow): MarginAlertItem => ({
  id: row.id ?? '',
  sku: row.sku ?? '—',
  part_number: row.part_number ?? null,
  name_ar: row.name_ar ?? '—',
  brand: row.brand ?? null,
  cost_price: toNum(row.cost_price),
  sale_price: toNum(row.sale_price),
  profit_per_unit: toNum(row.profit_per_unit),
  margin_pct: toNum(row.margin_pct),
  severity: toSeverity(row.severity),
});

const branchArg = (branchId: string | null): { p_branch_id?: string } =>
  branchId !== null && branchId !== '' ? { p_branch_id: branchId } : {};

export const inventoryIntelligenceApi = {
  async fetchIntelligenceSummary(
    companyId: string,
    lookbackDays: number,
    branchId: string | null
  ): Promise<InventoryIntelligenceSummary> {
    const { data, error } = await supabase.rpc('fn_get_inventory_intelligence_summary', {
      p_company_id: companyId,
      p_lookback_days: lookbackDays,
      ...branchArg(branchId),
    });
    if (error) throw parseError(error);

    const raw = (data ?? {}) as RawIntelPayload;
    const rawLookback = toNum(raw.lookback_days);
    const effectiveLookback = rawLookback > 0 ? rawLookback : lookbackDays;
    const baseCurrency = raw.base_currency ?? raw.totals?.base_currency ?? 'SAR';
    const topAlerts = (raw.top_alerts ?? []).map(a => mapReorderAlert(a, effectiveLookback));

    return {
      totals: mapTotals(raw.totals ?? {}, baseCurrency, topAlerts.length),
      top_alerts: topAlerts,
      generated_at: raw.generated_at ?? new Date().toISOString(),
      lookback_days: effectiveLookback,
      base_currency: baseCurrency,
    };
  },

  async fetchDeadStock(
    companyId: string,
    daysThreshold: number,
    limit = 60,
    offset = 0
  ): Promise<DeadStockItem[]> {
    const { data, error } = await supabase.rpc('get_dead_stock', {
      p_company_id: companyId,
      days_threshold: daysThreshold,
      p_limit: limit,
      p_offset: offset,
    });
    if (error) throw parseError(error);

    return data.map(row => ({
      id: row.id,
      sku: row.sku,
      part_number: row.part_number,
      name_ar: row.name_ar,
      stock_quantity: row.stock_quantity,
      cost_price: row.cost_price,
      total_value: row.total_value,
      last_sale_date: row.last_sale_date,
      days_since_last_sale: row.days_since_last_sale,
    }));
  },

  async fetchMarginAlerts(
    companyId: string,
    minMarginPct = 10,
    limit = 80,
    branchId: string | null = null
  ): Promise<MarginAlertsResponse> {
    const { data, error } = await supabase.rpc('get_inventory_margin_alerts', {
      p_company_id: companyId,
      p_min_margin_pct: minMarginPct,
      p_limit: limit,
      p_offset: 0,
      ...branchArg(branchId),
    });
    if (error) throw parseError(error);

    const raw = (data ?? {}) as RawMarginAlertsPayload;
    return {
      total_alerts: toNum(raw.total_alerts),
      loss_count: toNum(raw.loss_count),
      breakeven_count: toNum(raw.breakeven_count),
      low_margin_count: toNum(raw.low_margin_count),
      items: (raw.items ?? []).map(mapMarginAlertRow),
    };
  },
};
