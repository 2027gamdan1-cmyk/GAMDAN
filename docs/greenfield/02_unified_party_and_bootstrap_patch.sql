-- =============================================================================
-- الزهراء ERP — ترقية معمارية الأطراف الموحّدة للقاعدة الجديدة (NEW DB ONLY!)
-- ملف 02: يُنفّذ على مشروع Supabase الجديد النظيف فقط بعد استنساخ الـ Schema الأساسي
--         وقبل استيراد أي منتجات أو عملاء أو فواتير.
-- =============================================================================

BEGIN;

-- 1) جدول الأسماء والهواتف البديلة (للبحث الموحّد وتتبع الأسماء القديمة بعد الدمج)
CREATE TABLE IF NOT EXISTS public.party_aliases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  party_id uuid NOT NULL REFERENCES public.parties(id) ON DELETE CASCADE,
  alias_type text NOT NULL CHECK (alias_type IN ('name', 'phone', 'legacy_code')),
  alias_value text NOT NULL,
  normalized_value text NOT NULL,
  source_branch_id uuid NULL REFERENCES public.branches(id) ON DELETE SET NULL,
  legacy_party_id uuid NULL,
  created_by uuid NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_party_aliases_company_type_norm UNIQUE (company_id, alias_type, normalized_value)
);

CREATE INDEX IF NOT EXISTS idx_party_aliases_party_id ON public.party_aliases (party_id);
CREATE INDEX IF NOT EXISTS idx_party_aliases_norm_trgm ON public.party_aliases USING gin (normalized_value gin_trgm_ops);

ALTER TABLE public.party_aliases ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS party_aliases_select ON public.party_aliases;
CREATE POLICY party_aliases_select ON public.party_aliases
  FOR SELECT TO authenticated
  USING (
    (SELECT public.is_super_admin())
    OR company_id IN (SELECT public.get_auth_companies())
  );

DROP POLICY IF EXISTS party_aliases_write ON public.party_aliases;
CREATE POLICY party_aliases_write ON public.party_aliases
  FOR ALL TO authenticated
  USING (
    (SELECT public.is_super_admin())
    OR (
      company_id IN (SELECT public.get_auth_companies())
      AND public.user_is_admin_or_manager(company_id)
    )
  )
  WITH CHECK (
    (SELECT public.is_super_admin())
    OR (
      company_id IN (SELECT public.get_auth_companies())
      AND public.user_is_admin_or_manager(company_id)
    )
  );

-- 2) ترقية خريطة جسر يمن سوفت (sync_party_map) لدعم فرع مختلف لكل طرف موحّد
ALTER TABLE public.sync_party_map
  ADD COLUMN IF NOT EXISTS branch_id uuid NULL REFERENCES public.branches(id) ON DELETE SET NULL;

CREATE UNIQUE INDEX IF NOT EXISTS ux_sync_party_map_party_branch_kind
  ON public.sync_party_map (
    party_id,
    COALESCE(branch_id, '00000000-0000-0000-0000-000000000000'::uuid),
    COALESCE(kind, 'default')
  );

-- 3) جدول ربط الترحيل (old_id -> new_id) داخل internal_accounting للتدقيق الكامل والتراجع
CREATE SCHEMA IF NOT EXISTS internal_accounting;

CREATE TABLE IF NOT EXISTS internal_accounting.greenfield_id_map (
  entity_type text NOT NULL CHECK (entity_type IN ('product', 'party', 'category', 'invoice', 'payment', 'expense')),
  old_id uuid NOT NULL,
  new_id uuid NOT NULL,
  source_branch_code text NULL,
  action_note text NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (entity_type, old_id)
);

ALTER TABLE internal_accounting.greenfield_id_map ENABLE ROW LEVEL SECURITY;

-- 4) فتح الرؤية الموحّدة في public.parties (رؤية موحّدة لكل الشركة + تقييد التعديل/الحذف)
--    هكذا يظهر "عبدالكريم الجعفري" مرة واحدة لكل الفروع مع بقاء branch_id كفرع فتح الحساب.
DROP POLICY IF EXISTS parties_select ON public.parties;
CREATE POLICY parties_select ON public.parties
  FOR SELECT TO authenticated
  USING (
    (SELECT public.is_super_admin())
    OR company_id IN (SELECT public.get_auth_companies())
  );

-- الإبقاء على parties_update و parties_delete مقيدتين بالفرع المنشئ أو المدير/المالك (حماية إدارية).

-- 5) استبدال فهرس عدم التكرار الفرعي بفهرس موحّد على مستوى الشركة (بعد استبعاد الحسابات العامة walk_in)
--    ملاحظة: يُفعّل في النهاية بعد التأكد من 0 تكرار نشط في القاعدة الجديدة.
DROP INDEX IF EXISTS public.ux_parties_company_branch_type_norm_name;

CREATE UNIQUE INDEX IF NOT EXISTS ux_parties_company_type_norm_name_unified
  ON public.parties (
    company_id,
    type,
    regexp_replace(public.normalize_arabic(name), '\s+', '', 'g')
  )
  WHERE deleted_at IS NULL
    AND COALESCE(party_category, '') <> 'walk_in';

COMMIT;
