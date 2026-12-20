import { supabase } from '@/lib/supabaseClient';
import { parseError } from '@/core/utils/errorUtils';
import {
  classifyMarginAlert,
  computeSuggestedReorderQty,
  type DeadStockItem,
  type InventoryIntelligenceSummary,
  type MarginAlertItem,
  type ReorderAlertItem,
} from './inventoryIntelligenceUtils';

interface RawIntelPayload {
  totals?: {
    base_currency?: string;
    total_products?: number;
    in_stock_count?: number;
    out_of_stock_count?: number;
    low_stock_count?: number;
    negative_stock_count?: number;
    total_stock_cost?: number;
    active_sold_products?: number;
    net_revenue_lookback?: number;
  };
  top_alerts?: Array<{
    product_id?: string;
    sku?: string;
    part_number?: string | null;
    name_ar?: string;
    avail_qty?: number;
    min_stock_level?: number;
    net_qty_lookback?: number;
    net_rev_lookback?: number;
  }>;
  generated_at?: string;
  lookback_days?: number;
  base_currency?: string;
}

export const inventoryIntelligenceApi = {
  async fetchIntelligenceSummary(
    companyId: string,
    lookbackDays: number,
    branchId: string | null
  ): Promise<InventoryIntelligenceSummary> {
    const { data, error } = await supabase.rpc('fn_get_inventory_intelligence_summary', {
      p_company_id: companyId,
      p_lookback_days: lookbackDays,
      ...(branchId ? { p_branch_id: branchId } : {}),
    });
    if (error) throw parseError(error);

    const raw = (data ?? {}) as RawIntelPayload;
    const totals = raw.totals ?? {};
    const effectiveLookback = Number(raw.lookback_days ?? lookbackDays) || 90;

    const topAlerts: ReorderAlertItem[] = (raw.top_alerts ?? []).map(a => {
      const availQty = Number(a.avail_qty ?? 0);
      const minStock = Number(a.min_stock_level ?? 0);
      const netQty = Number(a.net_qty_lookback ?? 0);
      return {
        product_id: a.product_id ?? '',
        sku: a.sku ?? '—',
        part_number: a.part_number ?? null,
        name_ar: a.name_ar ?? '—',
        avail_qty: availQty,
        min_stock_level: minStock,
        net_qty_lookback: netQty,
        net_rev_lookback: Number(a.net_rev_lookback ?? 0),
        suggested_order_qty: computeSuggestedReorderQty(netQty, effectiveLookback, availQty, minStock, 30),
      };
    });

    return {
      totals: {
        base_currency: totals.base_currency ?? raw.base_currency ?? 'SAR',
        total_products: Number(totals.total_products ?? 0),
        in_stock_count: Number(totals.in_stock_count ?? 0),
        out_of_stock_count: Number(totals.out_of_stock_count ?? 0),
        low_stock_count: Number(totals.low_stock_count ?? 0),
        negative_stock_count: Number(totals.negative_stock_count ?? 0),
        total_stock_cost: Number(totals.total_stock_cost ?? 0),
        active_sold_products: Number(totals.active_sold_products ?? 0),
        net_revenue_lookback: Number(totals.net_revenue_lookback ?? 0),
      },
      top_alerts: topAlerts,
      generated_at: raw.generated_at ?? new Date().toISOString(),
      lookback_days: effectiveLookback,
      base_currency: raw.base_currency ?? totals.base_currency ?? 'SAR',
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

    return (data ?? []).map(row => ({
      id: row.id,
      sku: row.sku ?? '—',
      part_number: row.part_number ?? null,
      name_ar: row.name_ar ?? '—',
      stock_quantity: Number(row.stock_quantity ?? 0),
      cost_price: Number(row.cost_price ?? 0),
      total_value: Number(row.total_value ?? 0),
      last_sale_date: row.last_sale_date ?? null,
      days_since_last_sale:
        row.days_since_last_sale !== null && row.days_since_last_sale !== undefined
          ? Number(row.days_since_last_sale)
          : null,
    }));
  },

  async fetchMarginAlerts(
    companyId: string,
    minMarginPct = 10,
    limit = 80
  ): Promise<MarginAlertItem[]> {
    const { data, error } = await supabase
      .from('products')
      .select('id, sku, part_number, name_ar, brand, cost_price, sale_price')
      .eq('company_id', companyId)
      .eq('status', 'active')
      .is('deleted_at', null)
      .gt('cost_price', 0)
      .gt('sale_price', 0)
      .order('updated_at', { ascending: false })
      .limit(500);
    if (error) throw parseError(error);

    const alerts: MarginAlertItem[] = [];
    for (const row of data ?? []) {
      const costPrice = Number(row.cost_price ?? 0);
      const salePrice = Number(row.sale_price ?? 0);
      const classified = classifyMarginAlert(costPrice, salePrice, minMarginPct);
      if (classified.severity === 'healthy') continue;
      alerts.push({
        id: row.id,
        sku: row.sku ?? '—',
        part_number: row.part_number ?? null,
        name_ar: row.name_ar ?? '—',
        brand: row.brand ?? null,
        cost_price: costPrice,
        sale_price: salePrice,
        profit_per_unit: classified.profitPerUnit,
        margin_pct: classified.marginPct,
        severity: classified.severity,
      });
    }

    return alerts.sort((a, b) => a.margin_pct - b.margin_pct).slice(0, limit);
  },
};
