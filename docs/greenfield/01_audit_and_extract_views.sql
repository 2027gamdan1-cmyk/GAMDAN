-- =============================================================================
-- الزهراء ERP — حزمة استخراج وتدقيق التأسيس النظيف (Greenfield Cutover)
-- ملف 01: استعلامات قراءة فقط (READ-ONLY) لاستخراج قوائم المراجعة من القاعدة الحالية
-- لا تُنفّذ أي تعديل أو حذف على القاعدة الحالية (dagfjncoullstrhbjssr).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1) المرحلة الأولى (القاعدة المحدّثة): منتجات فرع وائل (B1) المرتبطة بقيود محاسبية مرحّلة فقط
--    تُخرج:
--      - b1_posted_je_all_years: 26,799 منتج (يشمل 2,508 بلا صف product_stock)
--      - b1_posted_je_2026:       9,104 منتج (2026 فقط)
--    مقارنةً بـ 2,191 منتج في مخزون B1 بلا أي قيد محاسبي (منها 631 ميتة تماماً برصيد 0).
-- -----------------------------------------------------------------------------
WITH b1_je_stats AS (
  SELECT
    ii.product_id,
    COUNT(DISTINCT je.id) AS posted_je_count,
    COUNT(DISTINCT CASE WHEN i.issue_date >= '2026-01-01' THEN je.id END) AS posted_je_2026_count,
    MIN(i.issue_date) AS first_invoice_date,
    MAX(i.issue_date) AS last_invoice_date
  FROM public.invoice_items ii
  JOIN public.invoices i ON i.id = ii.invoice_id
  JOIN public.branches b ON b.id = i.branch_id
  JOIN public.journal_entries je ON je.reference_id = i.id
    AND je.company_id = i.company_id
    AND je.status = 'posted'
    AND je.deleted_at IS NULL
  WHERE i.company_id = '7f3a9c21-5b4e-4d8a-9e12-6c0d3b8a5f47'
    AND i.deleted_at IS NULL
    AND b.code = 'B1'
    AND ii.product_id IS NOT NULL
  GROUP BY ii.product_id
)
SELECT
  p.id,
  p.sku,
  p.name_ar,
  p.part_number,
  p.brand,
  p.barcode,
  p.unit,
  p.cost_price,
  p.purchase_price,
  p.sale_price,
  p.category_id,
  p.is_kit,
  p.has_core_charge,
  p.core_charge_amount,
  p.is_core,
  p.item_type,
  p.origin_country,
  p.quality_grade,
  s.posted_je_count,
  s.posted_je_2026_count,
  s.first_invoice_date,
  s.last_invoice_date,
  CASE
    WHEN s.posted_je_2026_count > 0 THEN 'B1_JE_2026_PRIORITY_1'
    ELSE 'B1_JE_HISTORICAL_ONLY'
  END AS wave_bucket
FROM b1_je_stats s
JOIN public.products p ON p.id = s.product_id
WHERE p.company_id = '7f3a9c21-5b4e-4d8a-9e12-6c0d3b8a5f47'
  AND p.deleted_at IS NULL
ORDER BY wave_bucket, s.last_invoice_date DESC, p.sku;


-- -----------------------------------------------------------------------------
-- 1ب) القائمة الشاملة للمراجعة (B1 + GN الفريدة غير المسجّلة في B1)
--     القاعدة: تُنفّذ لاحقاً كمرحلة ثانية بعد اعتماد منتجات وائل المرتبطة بقيود.
-- -----------------------------------------------------------------------------
WITH prod_flags AS (
  SELECT
    p.id,
    p.sku,
    p.name_ar,
    p.part_number,
    p.brand,
    p.barcode,
    p.cost_price,
    p.purchase_price,
    p.sale_price,
    p.unit,
    p.category_id,
    p.is_kit,
    p.has_core_charge,
    p.core_charge_amount,
    p.is_core,
    p.item_type,
    p.origin_country,
    p.quality_grade,
    CASE
      WHEN p.part_number IS NULL OR btrim(p.part_number) = '' THEN NULL
      WHEN btrim(p.part_number) ~ '^[0-9]{2,4}(-[0-9]{2,4})?$' THEN NULL
      WHEN lower(btrim(p.part_number)) IN (
        'masuma','taiwan','korea','china','japan','original','genuine',
        'ممتاز','وكالة','موكل','اصلي','أصلي','تايلندي','كوري','صيني','ياباني'
      ) THEN NULL
      WHEN length(regexp_replace(p.part_number, '[^0-9A-Za-z]', '', 'g')) < 5 THEN NULL
      ELSE upper(regexp_replace(p.part_number, '[^0-9A-Za-z]', '', 'g'))
    END AS real_oem,
    lower(btrim(COALESCE(p.brand, ''))) AS norm_brand,
    NULLIF(regexp_replace(public.normalize_arabic(COALESCE(p.name_ar, '')), '\s+', '', 'g'), '') AS norm_name,
    BOOL_OR(b.code = 'B1') AS in_b1,
    BOOL_OR(b.code = 'GN') AS in_gn,
    BOOL_OR(b.code = 'B2') AS in_b2
  FROM public.products p
  LEFT JOIN public.product_stock ps ON ps.product_id = p.id
  LEFT JOIN public.warehouses w ON w.id = ps.warehouse_id AND w.deleted_at IS NULL
  LEFT JOIN public.branches b ON b.id = w.branch_id
  WHERE p.company_id = '7f3a9c21-5b4e-4d8a-9e12-6c0d3b8a5f47'
    AND p.deleted_at IS NULL
  GROUP BY
    p.id, p.sku, p.name_ar, p.part_number, p.brand, p.barcode,
    p.cost_price, p.purchase_price, p.sale_price, p.unit, p.category_id,
    p.is_kit, p.has_core_charge, p.core_charge_amount, p.is_core,
    p.item_type, p.origin_country, p.quality_grade
),
b1_oem AS (
  SELECT DISTINCT ON (real_oem, norm_brand) real_oem, norm_brand, id AS b1_id, sku AS b1_sku
  FROM prod_flags
  WHERE in_b1 AND real_oem IS NOT NULL
  ORDER BY real_oem, norm_brand, sku
),
b1_nm AS (
  SELECT DISTINCT ON (norm_name) norm_name, id AS b1_id, sku AS b1_sku
  FROM prod_flags
  WHERE in_b1 AND norm_name IS NOT NULL
  ORDER BY norm_name, sku
)
SELECT
  pf.id,
  pf.sku,
  pf.name_ar,
  pf.part_number,
  pf.brand,
  pf.barcode,
  CASE
    WHEN pf.in_b1 THEN 'IMPORT_B1_MASTER'
    WHEN pf.in_gn AND o.b1_id IS NOT NULL THEN 'MAP_TO_B1_BY_OEM_BRAND'
    WHEN pf.in_gn AND n.b1_id IS NOT NULL THEN 'MAP_TO_B1_BY_NORM_NAME'
    WHEN pf.in_gn THEN 'IMPORT_GN_UNIQUE'
    ELSE 'EXCLUDE_NO_STOCK_OR_B2_ONLY'
  END AS migration_action,
  COALESCE(o.b1_id, n.b1_id) AS map_to_b1_product_id,
  COALESCE(o.b1_sku, n.b1_sku) AS map_to_b1_sku,
  pf.in_b1,
  pf.in_gn,
  pf.in_b2
FROM prod_flags pf
LEFT JOIN b1_oem o ON NOT COALESCE(pf.in_b1, false) AND pf.in_gn AND o.real_oem = pf.real_oem AND o.norm_brand = pf.norm_brand
LEFT JOIN b1_nm n ON NOT COALESCE(pf.in_b1, false) AND pf.in_gn AND o.b1_id IS NULL AND n.norm_name = pf.norm_name
ORDER BY migration_action, pf.sku;


-- -----------------------------------------------------------------------------
-- 2) قائمة مراجعة توحيد العملاء والموردين عبر جميع الفروع
--    تُخرج كل الأطراف النشطة مع مفاتيح التطبيع (الاسم العربي + آخر 9 أرقام من الهاتف)
--    وعدد الفواتير والسندات قبل/بعد 2026 لتحديد السجل الرئيسي (Master) تلقائياً.
-- -----------------------------------------------------------------------------
WITH party_stats AS (
  SELECT
    p.id,
    p.name,
    p.type,
    p.branch_id,
    b.code AS origin_branch_code,
    b.name AS origin_branch_name,
    p.phone,
    p.phone_secondary,
    regexp_replace(public.normalize_arabic(p.name), '\s+', '', 'g') AS norm_name,
    right(regexp_replace(COALESCE(p.phone, ''), '[^0-9]', '', 'g'), 9) AS norm_phone_9,
    (SELECT COUNT(*) FROM public.invoices i WHERE i.party_id = p.id AND i.deleted_at IS NULL AND i.issue_date < '2026-01-01') AS inv_pre_2026,
    (SELECT COUNT(*) FROM public.invoices i WHERE i.party_id = p.id AND i.deleted_at IS NULL AND i.issue_date >= '2026-01-01') AS inv_2026,
    (SELECT COUNT(*) FROM public.payments pm WHERE pm.party_id = p.id AND pm.deleted_at IS NULL) AS total_payments
  FROM public.parties p
  LEFT JOIN public.branches b ON b.id = p.branch_id
  WHERE p.company_id = '7f3a9c21-5b4e-4d8a-9e12-6c0d3b8a5f47'
    AND p.deleted_at IS NULL
)
SELECT
  ps.*,
  CASE
    WHEN ps.norm_name IN ('الزبونالعام', 'الموردالعام') THEN 'KEEP_SEPARATE_WALK_IN'
    WHEN COUNT(*) OVER (PARTITION BY ps.type, ps.norm_name) > 1 THEN 'DUPLICATE_NAME_CROSS_BRANCH'
    WHEN length(ps.norm_phone_9) >= 7 AND COUNT(*) OVER (PARTITION BY ps.type, ps.norm_phone_9) > 1 THEN 'DUPLICATE_PHONE_REVIEW'
    ELSE 'UNIQUE_READY'
  END AS unification_status
FROM party_stats ps
ORDER BY unification_status, ps.norm_name, ps.norm_phone_9, (ps.inv_pre_2026 + ps.inv_2026) DESC;


-- -----------------------------------------------------------------------------
-- 3) قائمة الأصناف ذات "عدم وجود رصيد مخزني" لكنها مستخدمة في فواتير 2026
--    (يجب ضمها أو ربطها حتى لا تنكسر فواتير 2026 التفصيلية عند النقل)
-- -----------------------------------------------------------------------------
SELECT
  ii.product_id,
  p.sku,
  p.name_ar,
  p.deleted_at IS NOT NULL AS is_deleted,
  array_agg(DISTINCT b.code) AS used_in_2026_branches,
  COUNT(*) AS invoice_2026_line_count
FROM public.invoice_items ii
JOIN public.invoices i ON i.id = ii.invoice_id
LEFT JOIN public.branches b ON b.id = i.branch_id
LEFT JOIN public.products p ON p.id = ii.product_id
WHERE i.company_id = '7f3a9c21-5b4e-4d8a-9e12-6c0d3b8a5f47'
  AND i.deleted_at IS NULL
  AND i.issue_date >= '2026-01-01'
  AND ii.product_id IS NOT NULL
  AND (
    p.id IS NULL
    OR NOT EXISTS (
      SELECT 1
      FROM public.product_stock ps
      JOIN public.warehouses w ON w.id = ps.warehouse_id AND w.deleted_at IS NULL
      JOIN public.branches wb ON wb.id = w.branch_id
      WHERE ps.product_id = ii.product_id
        AND wb.code IN ('B1', 'GN')
    )
  )
GROUP BY ii.product_id, p.sku, p.name_ar, p.deleted_at
ORDER BY invoice_2026_line_count DESC;
