-- ============================================================================
-- Migration: 20261220030000_unmerge_products_restore_guards.sql
-- Purpose:
--   1. Tighten public.fn_guard_sale_below_cost_price() so metadata-only
--      product_id restores on historical invoice_items (when unit_price,
--      discount_amount, and quantity are unchanged) are not falsely blocked.
--   2. Create reversible snapshot tables inside internal_accounting (RLS ON)
--      before executing the full 4-wave product unmerge & stock redistribution.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.fn_guard_sale_below_cost_price()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_inv_type      text;
  v_inv_status    text;
  v_inv_currency  text;
  v_inv_rate      numeric;
  v_cost_price    numeric;
  v_product_name  text;
  v_net_unit_doc  numeric;
  v_net_unit_base numeric;
BEGIN
  IF TG_OP = 'UPDATE'
     AND NEW.unit_price IS NOT DISTINCT FROM OLD.unit_price
     AND COALESCE(NEW.discount_amount, 0) IS NOT DISTINCT FROM COALESCE(OLD.discount_amount, 0)
     AND NEW.quantity IS NOT DISTINCT FROM OLD.quantity THEN
    RETURN NEW;
  END IF;

  IF NEW.product_id IS NULL OR COALESCE(NEW.quantity, 0) <= 0 THEN
    RETURN NEW;
  END IF;

  SELECT i.type, i.status, COALESCE(i.currency_code, 'SAR'), COALESCE(i.exchange_rate, 1)
  INTO v_inv_type, v_inv_status, v_inv_currency, v_inv_rate
  FROM public.invoices i
  WHERE i.id = NEW.invoice_id;

  IF v_inv_type IS DISTINCT FROM 'sale' OR v_inv_status = 'void' THEN
    RETURN NEW;
  END IF;

  SELECT COALESCE(p.cost_price, 0), COALESCE(p.name_ar, 'صنف غير محدد')
  INTO v_cost_price, v_product_name
  FROM public.products p
  WHERE p.id = NEW.product_id;

  IF COALESCE(v_cost_price, 0) <= 0 THEN
    RETURN NEW;
  END IF;

  v_net_unit_doc := GREATEST(0, COALESCE(NEW.unit_price, 0) - (COALESCE(NEW.discount_amount, 0) / NEW.quantity));
  v_net_unit_base := CASE
    WHEN upper(v_inv_currency) = 'SAR' THEN v_net_unit_doc
    ELSE public.fn_to_base_amount(v_inv_currency, v_net_unit_doc, v_inv_rate, 'SAR')
  END;

  IF v_net_unit_base + 0.01 < v_cost_price THEN
    RAISE EXCEPTION 'يُمنع البيع بأقل من سعر الشراء للمنتج "%" — صافي سعر البيع (% ر.س) أقل من سعر الشراء (% ر.س)',
      v_product_name, ROUND(v_net_unit_base, 2), ROUND(v_cost_price, 2)
      USING ERRCODE = 'P0001';
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.fn_guard_sale_below_cost_price() FROM PUBLIC, anon;

CREATE TABLE IF NOT EXISTS internal_accounting.unmerge_20261220_products_snap (
  id uuid PRIMARY KEY,
  action text NOT NULL,
  before_deleted_at timestamptz,
  before_status text,
  before_description text,
  created_at timestamptz DEFAULT now()
);
ALTER TABLE internal_accounting.unmerge_20261220_products_snap ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS internal_accounting.unmerge_20261220_invoice_items_snap (
  invoice_item_id uuid PRIMARY KEY,
  before_product_id uuid NOT NULL,
  after_product_id uuid NOT NULL,
  restored_at timestamptz
);
ALTER TABLE internal_accounting.unmerge_20261220_invoice_items_snap ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS internal_accounting.unmerge_20261220_inv_tx_snap (
  inv_tx_id uuid PRIMARY KEY,
  before_product_id uuid NOT NULL,
  after_product_id uuid NOT NULL,
  restored_at timestamptz
);
ALTER TABLE internal_accounting.unmerge_20261220_inv_tx_snap ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS internal_accounting.unmerge_20261220_stock_snap (
  product_id uuid NOT NULL,
  warehouse_id uuid NOT NULL,
  quantity numeric NOT NULL,
  weighted_avg_cost numeric,
  PRIMARY KEY (product_id, warehouse_id)
);
ALTER TABLE internal_accounting.unmerge_20261220_stock_snap ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS internal_accounting.unmerge_20261220_stock_plan (
  id bigserial PRIMARY KEY,
  from_master uuid NOT NULL,
  to_product uuid NOT NULL,
  warehouse_id uuid NOT NULL,
  qty numeric NOT NULL,
  wac numeric,
  wave text,
  applied_at timestamptz
);
ALTER TABLE internal_accounting.unmerge_20261220_stock_plan ENABLE ROW LEVEL SECURITY;

INSERT INTO internal_accounting.unmerge_20261220_stock_snap (product_id, warehouse_id, quantity, weighted_avg_cost)
SELECT product_id, warehouse_id, quantity, weighted_avg_cost
FROM public.product_stock
ON CONFLICT (product_id, warehouse_id) DO NOTHING;
