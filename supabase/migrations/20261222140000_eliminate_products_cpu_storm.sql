-- Eliminate 100% CPU saturation caused by bulk product imports/updates on Supabase Micro:
--   1. Remove public.products from supabase_realtime publication (keep product_stock, invoices,
--      chat_messages, branch_notifications, etc. live). Realtime WAL decoding on products alone
--      consumed 1.16 hours of DB CPU across 54,682 calls.
--   2. Drop the 6 unused GIN trigram indexes on public.products (idx_scan = 0, ~21.6 MB total).
--      Keep idx_products_normalized_trgm (13 MB, actively used by search_inventory_paginated).
--   3. Replace dynamic-SQL loop trigger guard_text_control_chars on public.products with a
--      static compiled check of all 19 text columns (100% identical validation, zero dynamic SQL).
--   4. Drop trg_guard_text_lengths on public.products (_text_length_limits has 0 rules for products).
-- Note: Live execution dropped the 6 indexes using DROP INDEX CONCURRENTLY (zero table blocking).

ALTER PUBLICATION supabase_realtime DROP TABLE public.products;

DROP INDEX IF EXISTS public.idx_products_alternative_numbers_trgm;
DROP INDEX IF EXISTS public.idx_products_brand_trgm;
DROP INDEX IF EXISTS public.idx_products_name_ar_trgm;
DROP INDEX IF EXISTS public.idx_products_part_number_trgm;
DROP INDEX IF EXISTS public.idx_products_size_trgm;
DROP INDEX IF EXISTS public.idx_products_sku_trgm;

DROP TRIGGER IF EXISTS trg_guard_text_lengths ON public.products;

CREATE OR REPLACE FUNCTION public.fn_guard_products_text_control_chars()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_re constant text := '[\x00-\x08\x0B\x0C\x0E-\x1F]';
  v_bad text := '';
BEGIN
  IF NEW.alternative_numbers IS NOT NULL AND NEW.alternative_numbers ~ v_re THEN v_bad := v_bad || 'alternative_numbers, '; END IF;
  IF NEW.barcode IS NOT NULL AND NEW.barcode ~ v_re THEN v_bad := v_bad || 'barcode, '; END IF;
  IF NEW.brand IS NOT NULL AND NEW.brand ~ v_re THEN v_bad := v_bad || 'brand, '; END IF;
  IF NEW.classification_status IS NOT NULL AND NEW.classification_status ~ v_re THEN v_bad := v_bad || 'classification_status, '; END IF;
  IF NEW.description IS NOT NULL AND NEW.description ~ v_re THEN v_bad := v_bad || 'description, '; END IF;
  IF NEW.global_search_text IS NOT NULL AND NEW.global_search_text ~ v_re THEN v_bad := v_bad || 'global_search_text, '; END IF;
  IF NEW.image_url IS NOT NULL AND NEW.image_url ~ v_re THEN v_bad := v_bad || 'image_url, '; END IF;
  IF NEW.item_type IS NOT NULL AND NEW.item_type ~ v_re THEN v_bad := v_bad || 'item_type, '; END IF;
  IF NEW.location IS NOT NULL AND NEW.location ~ v_re THEN v_bad := v_bad || 'location, '; END IF;
  IF NEW.name_ar IS NOT NULL AND NEW.name_ar ~ v_re THEN v_bad := v_bad || 'name_ar, '; END IF;
  IF NEW.normalized_search_text IS NOT NULL AND NEW.normalized_search_text ~ v_re THEN v_bad := v_bad || 'normalized_search_text, '; END IF;
  IF NEW.origin_country IS NOT NULL AND NEW.origin_country ~ v_re THEN v_bad := v_bad || 'origin_country, '; END IF;
  IF NEW.part_number IS NOT NULL AND NEW.part_number ~ v_re THEN v_bad := v_bad || 'part_number, '; END IF;
  IF NEW.quality_grade IS NOT NULL AND NEW.quality_grade ~ v_re THEN v_bad := v_bad || 'quality_grade, '; END IF;
  IF NEW.size IS NOT NULL AND NEW.size ~ v_re THEN v_bad := v_bad || 'size, '; END IF;
  IF NEW.sku IS NOT NULL AND NEW.sku ~ v_re THEN v_bad := v_bad || 'sku, '; END IF;
  IF NEW.specifications IS NOT NULL AND NEW.specifications ~ v_re THEN v_bad := v_bad || 'specifications, '; END IF;
  IF NEW.status IS NOT NULL AND NEW.status ~ v_re THEN v_bad := v_bad || 'status, '; END IF;
  IF NEW.unit IS NOT NULL AND NEW.unit ~ v_re THEN v_bad := v_bad || 'unit, '; END IF;

  IF v_bad <> '' THEN
    RAISE EXCEPTION 'control_chars_rejected: % contain illegal control characters', rtrim(v_bad, ', ')
      USING ERRCODE = '22023';
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.fn_guard_products_text_control_chars() FROM PUBLIC, anon;

DROP TRIGGER IF EXISTS trg_guard_text_control_chars ON public.products;
CREATE TRIGGER trg_guard_text_control_chars
  BEFORE INSERT OR UPDATE ON public.products
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_guard_products_text_control_chars();
