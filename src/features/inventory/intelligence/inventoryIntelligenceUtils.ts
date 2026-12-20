export interface ReorderAlertItem {
  product_id: string;
  sku: string;
  part_number: string | null;
  name_ar: string;
  avail_qty: number;
  min_stock_level: number;
  net_qty_lookback: number;
  net_rev_lookback: number;
  suggested_order_qty: number;
}

export interface DeadStockItem {
  id: string;
  sku: string;
  part_number: string | null;
  name_ar: string;
  stock_quantity: number;
  cost_price: number;
  total_value: number;
  last_sale_date: string | null;
  days_since_last_sale: number | null;
}

export type MarginAlertSeverity = 'loss' | 'breakeven' | 'low_margin' | 'healthy';

export interface MarginAlertItem {
  id: string;
  sku: string;
  part_number: string | null;
  name_ar: string;
  brand: string | null;
  cost_price: number;
  sale_price: number;
  profit_per_unit: number;
  margin_pct: number;
  severity: MarginAlertSeverity;
}

export interface MarginAlertsResponse {
  total_alerts: number;
  loss_count: number;
  breakeven_count: number;
  low_margin_count: number;
  items: MarginAlertItem[];
}

export interface InventoryIntelligenceTotals {
  base_currency: string;
  total_products: number;
  in_stock_count: number;
  out_of_stock_count: number;
  low_stock_count: number;
  negative_stock_count: number;
  reorder_alert_total_count: number;
  total_stock_cost: number;
  active_sold_products: number;
  net_revenue_lookback: number;
}

export interface InventoryIntelligenceSummary {
  totals: InventoryIntelligenceTotals;
  top_alerts: ReorderAlertItem[];
  generated_at: string;
  lookback_days: number;
  base_currency: string;
}

export interface ReorderQtyInput {
  netQtyLookback: number;
  lookbackDays: number;
  availQty: number;
  minStockLevel: number;
  targetCoverDays?: number;
}

const finiteOrZero = (value: number): number => (Number.isFinite(value) ? value : 0);

/**
 * Computes a suggested reorder quantity to cover `targetCoverDays` of recent demand
 * (or reach `minStockLevel`, whichever is higher) minus current available stock.
 * Negative stock is NOT clamped so any backorder deficit is added to the reorder quantity.
 */
export function computeSuggestedReorderQty(input: ReorderQtyInput): number {
  const targetCoverDays = input.targetCoverDays ?? 30;
  const safeLookback = Math.max(1, finiteOrZero(input.lookbackDays));
  const safeVelocity = Math.max(0, finiteOrZero(input.netQtyLookback)) / safeLookback;
  const minLevel = Math.max(0, finiteOrZero(input.minStockLevel));
  const targetStock = Math.max(minLevel, Math.ceil(safeVelocity * targetCoverDays));
  const availQty = finiteOrZero(input.availQty);
  const deficit = targetStock - availQty;
  if (deficit > 0) return deficit;
  if (safeVelocity > 0 && availQty <= minLevel) return 1;
  return 0;
}

/**
 * Classifies gross margin health based on unit cost and unit sale price.
 * Margin % is computed relative to sale price: `(sale - cost) / sale * 100`.
 */
export function classifyMarginAlert(
  costPrice: number,
  salePrice: number,
  minMarginPct = 10
): { marginPct: number; profitPerUnit: number; severity: MarginAlertSeverity } {
  const cost = finiteOrZero(costPrice);
  const sale = finiteOrZero(salePrice);
  const profitPerUnit = Math.round((sale - cost) * 100) / 100;
  if (sale <= 0) {
    return { marginPct: 0, profitPerUnit, severity: 'loss' };
  }
  const marginPct = Math.round((profitPerUnit / sale) * 1000) / 10;
  if (profitPerUnit < 0) {
    return { marginPct, profitPerUnit, severity: 'loss' };
  }
  if (profitPerUnit === 0) {
    return { marginPct: 0, profitPerUnit: 0, severity: 'breakeven' };
  }
  if (marginPct < minMarginPct) {
    return { marginPct, profitPerUnit, severity: 'low_margin' };
  }
  return { marginPct, profitPerUnit, severity: 'healthy' };
}

export function summarizeDeadStock(items: DeadStockItem[]): {
  itemCount: number;
  totalUnits: number;
  totalCapitalValue: number;
} {
  let totalUnits = 0;
  let totalCapitalValue = 0;
  for (const item of items) {
    totalUnits += Math.max(0, finiteOrZero(item.stock_quantity));
    totalCapitalValue += Math.max(0, finiteOrZero(item.total_value));
  }
  return {
    itemCount: items.length,
    totalUnits: Math.round(totalUnits * 100) / 100,
    totalCapitalValue: Math.round(totalCapitalValue * 100) / 100,
  };
}
