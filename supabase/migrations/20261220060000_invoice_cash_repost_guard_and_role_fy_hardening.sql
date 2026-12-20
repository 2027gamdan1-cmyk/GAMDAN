-- ============================================================================
-- Migration: 20261220060000_invoice_cash_repost_guard_and_role_fy_hardening.sql
-- Purpose:
--   1. Guard fn_auto_post_invoice_journal against reposting partially-paid cash
--      invoices when payment_allocations update paid_amount via
--      fn_sync_invoice_paid_amount (prevents duplicate cash / negative AR).
--   2. Enforce non-viewer role checks in commit_purchase_return and
--      commit_sales_invoice_v2 (SQLSTATE 42501).
--   3. Propagate fiscal_year_id into invoices/journal_entries in
--      commit_purchase_return and commit_sales_invoice_v2.
-- Note: Zero signature changes (zero SQL overloads). Historical posted
--       purchase_return journal entries are intentionally untouched.
-- ============================================================================

-- 1. fn_sync_invoice_paid_amount
CREATE OR REPLACE FUNCTION public.fn_sync_invoice_paid_amount()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_invoice_id uuid;
  v_advance numeric := 0;
  v_allocations_sum numeric := 0;
  v_new_paid numeric := 0;
  v_total numeric := 0;
  v_status text;
BEGIN
  v_invoice_id := COALESCE(NEW.invoice_id, OLD.invoice_id);
  IF v_invoice_id IS NULL THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  SELECT COALESCE(advance_payment, 0), COALESCE(total_amount, 0), status
  INTO v_advance, v_total, v_status
  FROM public.invoices
  WHERE id = v_invoice_id;

  IF NOT FOUND THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  SELECT COALESCE(SUM(amount), 0)
  INTO v_allocations_sum
  FROM public.payment_allocations
  WHERE invoice_id = v_invoice_id AND deleted_at IS NULL;

  v_new_paid := v_advance + v_allocations_sum;

  PERFORM set_config('app.syncing_invoice_paid_amount', 'true', true);

  IF v_status IN ('posted', 'confirmed', 'partially_paid', 'paid') THEN
    UPDATE public.invoices
    SET paid_amount = v_new_paid,
        status = CASE
          WHEN v_total > 0 AND v_new_paid >= (v_total - 0.01) THEN 'paid'
          WHEN v_new_paid > 0.005 THEN 'partially_paid'
          ELSE 'posted'
        END,
        updated_at = now()
    WHERE id = v_invoice_id;
  ELSE
    UPDATE public.invoices
    SET paid_amount = v_new_paid,
        updated_at = now()
    WHERE id = v_invoice_id;
  END IF;

  PERFORM set_config('app.syncing_invoice_paid_amount', 'false', true);

  RETURN COALESCE(NEW, OLD);
END;
$function$;

-- 2. fn_auto_post_invoice_journal
CREATE OR REPLACE FUNCTION public.fn_auto_post_invoice_journal()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_je_id uuid;
  v_acc_ar uuid;
  v_acc_ap uuid;
  v_acc_revenue uuid;
  v_acc_vat uuid;
  v_acc_inventory uuid;
  v_acc_cogs uuid;
  v_acc_funding uuid;
  v_cashbox_branch_id uuid;
  v_base_net_amount numeric(18,4);
  v_base_net_receivable numeric(18,4);
  v_base_tax numeric(18,4);
  v_base_paid numeric(18,4);
  v_base_unpaid numeric(18,4);
  v_doc_total numeric(18,4);
  v_doc_net numeric(18,4);
  v_doc_tax numeric(18,4);
  v_doc_paid numeric(18,4);
  v_doc_unpaid numeric(18,4);
  v_raw_cogs numeric(18,4);
  v_total_cogs numeric(18,4);
  v_fiscal_year_id uuid;
  v_already_posted boolean;
  v_postable_statuses text[] := array['posted','confirmed','paid','partially_paid'];
  v_invoice_ref_types text[] := array[
    'invoice',
    'sale_invoice',
    'sales_invoice',
    'sales_invoice_edit',
    'purchase_invoice',
    'purchase_invoice_edit',
    'sale_return',
    'sales_return',
    'purchase_return'
  ];
  v_needs_repost boolean := false;
  v_allocations_total numeric(18,4) := 0;
BEGIN
  IF current_setting('app.updating_sales_invoice', true) = 'true'
     OR current_setting('app.updating_purchase_invoice', true) = 'true'
     OR current_setting('app.voiding_invoice', true) = 'true'
     OR current_setting('app.syncing_return_status', true) = 'true'
     OR current_setting('app.syncing_invoice_paid_amount', true) = 'true' THEN
    RETURN COALESCE(new, old);
  END IF;

  IF TG_OP = 'DELETE' THEN
    PERFORM public.fn_reverse_journal_entries(
      OLD.id,
      v_invoice_ref_types,
      'invoice_reversal',
      'قيد عكسي لحذف فاتورة ' || COALESCE(OLD.invoice_number, '') || ' - ',
      COALESCE(OLD.updated_by, auth.uid()),
      OLD.company_id
    );
    RETURN OLD;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF new.deleted_at IS NOT NULL OR NOT (new.status = ANY(v_postable_statuses)) THEN
      PERFORM public.fn_reverse_journal_entries(
        NEW.id,
        v_invoice_ref_types,
        'invoice_reversal',
        'قيد عكسي لإلغاء/حذف فاتورة ' || COALESCE(NEW.invoice_number, '') || ' - ',
        COALESCE(NEW.updated_by, auth.uid()),
        NEW.company_id
      );
      RETURN new;
    END IF;

    v_needs_repost := (
      new.total_amount IS DISTINCT FROM old.total_amount OR
      new.tax_amount IS DISTINCT FROM old.tax_amount OR
      new.discount_amount IS DISTINCT FROM old.discount_amount OR
      new.advance_payment IS DISTINCT FROM old.advance_payment OR
      (
        new.payment_method IN ('cash','network','card','bank','bank_transfer','pos')
        AND new.paid_amount IS DISTINCT FROM old.paid_amount
        AND NOT EXISTS (
          SELECT 1 FROM public.payment_allocations pa
          WHERE pa.invoice_id = new.id AND pa.deleted_at IS NULL
        )
      ) OR
      new.party_id IS DISTINCT FROM old.party_id OR
      new.issue_date IS DISTINCT FROM old.issue_date OR
      new.currency_code IS DISTINCT FROM old.currency_code OR
      new.exchange_rate IS DISTINCT FROM old.exchange_rate OR
      new.payment_method IS DISTINCT FROM old.payment_method OR
      new.payment_account_id IS DISTINCT FROM old.payment_account_id OR
      new.branch_id IS DISTINCT FROM old.branch_id
    );

    IF v_needs_repost THEN
      PERFORM public.fn_reverse_journal_entries(
        NEW.id,
        v_invoice_ref_types,
        'invoice_edit_reversal',
        'قيد عكسي لتعديل فاتورة ' || COALESCE(NEW.invoice_number, '') || ' - ',
        COALESCE(NEW.updated_by, auth.uid()),
        NEW.company_id
      );
    ELSIF old.deleted_at IS NULL AND (old.status = ANY(v_postable_statuses)) THEN
      RETURN new;
    END IF;
  END IF;

  IF NOT (new.status = ANY(v_postable_statuses)) OR new.deleted_at IS NOT NULL THEN RETURN new; END IF;

  SELECT exists(
    SELECT 1 FROM public.journal_entries je
    WHERE je.reference_id = new.id
      AND je.reference_type = ANY(v_invoice_ref_types)
      AND je.status = 'posted'
      AND je.deleted_at IS NULL
      AND je.reversed_by_je_id IS NULL
  ) INTO v_already_posted;
  IF v_already_posted THEN RETURN new; END IF;

  v_acc_ar        := fn_get_account_id(new.company_id, '1100');
  v_acc_ap        := fn_get_account_id(new.company_id, '2100');
  v_acc_revenue   := fn_get_account_id(new.company_id, '4100');
  v_acc_vat       := fn_get_account_id(new.company_id, '2200');
  v_acc_inventory := fn_get_account_id(new.company_id, '1200');
  v_acc_cogs      := fn_get_account_id(new.company_id, '5100');

  v_fiscal_year_id := new.fiscal_year_id;
  IF v_fiscal_year_id IS NULL THEN
    SELECT fy.id INTO v_fiscal_year_id
    FROM public.fiscal_years fy
    WHERE fy.company_id = new.company_id
      AND COALESCE(fy.is_closed, false) = false
      AND new.issue_date BETWEEN fy.start_date AND fy.end_date
    ORDER BY fy.start_date DESC
    LIMIT 1;
  END IF;

  SELECT COALESCE(SUM(quantity * COALESCE(cost_price, 0)), 0)
  INTO v_raw_cogs FROM public.invoice_items WHERE invoice_id = new.id;
  v_total_cogs := ROUND(v_raw_cogs, 4);

  v_base_net_receivable := round(COALESCE(new.total_amount, 0), 4);
  v_base_tax            := round(COALESCE(new.tax_amount, 0), 4);
  v_base_net_amount     := v_base_net_receivable - v_base_tax;

  SELECT COALESCE(SUM(pa.amount), 0) INTO v_allocations_total
  FROM public.payment_allocations pa
  WHERE pa.invoice_id = new.id AND pa.deleted_at IS NULL;

  IF new.payment_method = 'cash' AND (new.paid_amount IS NULL OR new.paid_amount = 0) THEN
    v_base_paid := v_base_net_receivable;
  ELSIF new.payment_method = 'credit' THEN
    v_base_paid := LEAST(GREATEST(COALESCE(new.advance_payment, 0), 0), v_base_net_receivable);
  ELSIF v_allocations_total > 0 THEN
    v_base_paid := LEAST(
      GREATEST(COALESCE(new.advance_payment, GREATEST(COALESCE(new.paid_amount, 0) - v_allocations_total, 0)), 0),
      v_base_net_receivable
    );
  ELSE
    v_base_paid := LEAST(COALESCE(new.paid_amount, 0), v_base_net_receivable);
  END IF;
  v_base_unpaid := v_base_net_receivable - v_base_paid;

  v_doc_total := COALESCE(NULLIF(new.total_document_amount, 0), v_base_net_receivable);
  IF v_base_net_receivable > 0 THEN
    v_doc_tax    := round(v_doc_total * (v_base_tax / v_base_net_receivable), 2);
    v_doc_net    := v_doc_total - v_doc_tax;
    v_doc_paid   := round(v_doc_total * (v_base_paid / v_base_net_receivable), 2);
    v_doc_unpaid := v_doc_total - v_doc_paid;
  ELSE
    v_doc_tax := 0; v_doc_net := 0; v_doc_paid := 0; v_doc_unpaid := 0;
  END IF;

  IF new.payment_account_id IS NOT NULL THEN
    IF new.branch_id IS NOT NULL THEN
      SELECT cb.branch_id INTO v_cashbox_branch_id
      FROM public.cashboxes cb
      WHERE cb.account_id = new.payment_account_id
        AND cb.company_id = new.company_id
        AND cb.branch_id IS NOT NULL
      LIMIT 1;
      IF v_cashbox_branch_id IS NOT NULL AND v_cashbox_branch_id <> new.branch_id THEN
        RAISE EXCEPTION 'branch_cashbox_violation: لا يمكن ترحيل الفاتورة % على صندوق ينتمي لفرع آخر. يرجى اختيار صندوق تابع لنفس الفرع.',
          COALESCE(new.invoice_number, '')
          USING ERRCODE = '23514';
      END IF;
    END IF;
    v_acc_funding := new.payment_account_id;
  ELSIF new.payment_method = 'cash' THEN
    v_acc_funding := COALESCE(
      public.fn_get_default_cash_account(new.company_id, new.currency_code, new.branch_id),
      fn_get_account_id(new.company_id, '1010-01'),
      fn_get_account_id(new.company_id, '101001')
    );
  ELSIF new.payment_method IN ('network','card','bank','bank_transfer','pos') THEN
    v_acc_funding := COALESCE(
      fn_get_account_id(new.company_id, '1020'),
      fn_get_account_id(new.company_id, '1120')
    );
  ELSE
    v_acc_funding := NULL;
  END IF;

  IF v_acc_funding IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.accounts
      WHERE id = v_acc_funding AND allow_posting = true AND is_active = true AND deleted_at IS NULL
    ) THEN
      v_acc_funding := public.fn_get_default_cash_account(new.company_id, new.currency_code, new.branch_id);
    END IF;
  END IF;

  IF v_acc_funding IS NULL AND v_base_paid > 0
     AND new.payment_method IN ('cash','network','card','bank','bank_transfer','pos') THEN
    v_acc_funding := public.fn_get_default_cash_account(new.company_id, new.currency_code, new.branch_id);
  END IF;

  IF v_acc_funding IS NULL AND v_base_paid > 0
     AND new.payment_method IN ('cash','network','card','bank','bank_transfer','pos') THEN
    v_acc_funding := v_acc_ar;
  END IF;

  IF new.type IN ('sale_return','return_sale','purchase_return','return_purchase') AND new.payment_method = 'credit' THEN
    v_acc_funding := NULL;
  END IF;

  IF v_acc_funding IS NULL AND v_base_paid > 0 THEN
    v_base_paid := 0; v_base_unpaid := v_base_net_receivable;
    v_doc_paid := 0; v_doc_unpaid := v_doc_total;
  END IF;

  PERFORM set_config('app.rpc_authorized', 'true', true);

  IF new.type = 'sale' THEN
    IF v_acc_revenue IS NULL THEN
      RAISE EXCEPTION 'auto_post_failed: revenue 4100 missing for company %', new.company_id;
    END IF;
    IF v_acc_funding IS NULL AND v_acc_ar IS NULL THEN
      RAISE EXCEPTION 'auto_post_failed: AR 1100 and cash both missing for company %', new.company_id;
    END IF;

    INSERT INTO public.journal_entries(company_id,branch_id,fiscal_year_id,entry_date,reference_type,reference_id,description,status,created_by)
    VALUES(new.company_id,new.branch_id,v_fiscal_year_id,new.issue_date,'sales_invoice',new.id,
           'ترحيل تلقائي - فاتورة مبيعات '||COALESCE(new.invoice_number,''),'draft',COALESCE(new.updated_by, new.created_by))
    RETURNING id INTO v_je_id;

    IF v_base_paid > 0 AND v_acc_funding IS NOT NULL THEN
      INSERT INTO public.journal_entry_lines(journal_entry_id,account_id,company_id,branch_id,debit_amount,credit_amount,foreign_amount,currency_code,exchange_rate,description,party_id)
      VALUES(v_je_id,v_acc_funding,new.company_id,new.branch_id,v_base_paid,0,v_doc_paid,new.currency_code,COALESCE(new.exchange_rate,1),
             CASE WHEN v_base_unpaid>0 THEN 'سداد جزئي نقدي/بنكي - ' ELSE 'مبيعات نقدية/بنكية - ' END||COALESCE(new.invoice_number,''),NULL);
    END IF;
    IF v_base_unpaid > 0 OR (v_base_paid = 0 AND v_acc_funding IS NULL) THEN
      INSERT INTO public.journal_entry_lines(journal_entry_id,account_id,company_id,branch_id,debit_amount,credit_amount,foreign_amount,currency_code,exchange_rate,description,party_id)
      VALUES(v_je_id,v_acc_ar,new.company_id,new.branch_id,v_base_unpaid,0,v_doc_unpaid,new.currency_code,COALESCE(new.exchange_rate,1),
             CASE WHEN v_base_paid>0 THEN 'متبقي ذمم عملاء - ' ELSE 'مبيعات آجل - ' END||COALESCE(new.invoice_number,''),new.party_id);
    END IF;
    INSERT INTO public.journal_entry_lines(journal_entry_id,account_id,company_id,branch_id,debit_amount,credit_amount,foreign_amount,currency_code,exchange_rate,description,party_id)
    VALUES(v_je_id,v_acc_revenue,new.company_id,new.branch_id,0,v_base_net_amount,v_doc_net,new.currency_code,COALESCE(new.exchange_rate,1),
           'إيراد مبيعات - '||COALESCE(new.invoice_number,''),NULL);
    IF COALESCE(v_base_tax,0) <> 0 THEN
      IF v_acc_vat IS NULL THEN RAISE EXCEPTION 'auto_post_failed: VAT 2200 missing for company %', new.company_id; END IF;
      INSERT INTO public.journal_entry_lines(journal_entry_id,account_id,company_id,branch_id,debit_amount,credit_amount,foreign_amount,currency_code,exchange_rate,description,party_id)
      VALUES(v_je_id,v_acc_vat,new.company_id,new.branch_id,0,v_base_tax,v_doc_tax,new.currency_code,COALESCE(new.exchange_rate,1),
             'ضريبة مخرجات مبيعات - '||COALESCE(new.invoice_number,''),NULL);
    END IF;
    IF v_total_cogs > 0 THEN
      IF v_acc_cogs IS NULL OR v_acc_inventory IS NULL THEN
        RAISE EXCEPTION 'auto_post_failed: COGS 5100 or inventory 1200 missing for company %', new.company_id;
      END IF;
      INSERT INTO public.journal_entry_lines(journal_entry_id,account_id,company_id,branch_id,debit_amount,credit_amount,foreign_amount,currency_code,exchange_rate,description,party_id)
      VALUES(v_je_id,v_acc_cogs,new.company_id,new.branch_id,v_total_cogs,0,NULL,NULL,NULL,'تكلفة مبيعات - '||COALESCE(new.invoice_number,''),NULL);
      INSERT INTO public.journal_entry_lines(journal_entry_id,account_id,company_id,branch_id,debit_amount,credit_amount,foreign_amount,currency_code,exchange_rate,description,party_id)
      VALUES(v_je_id,v_acc_inventory,new.company_id,new.branch_id,0,v_total_cogs,NULL,NULL,NULL,'إخراج بضاعة مباعة - '||COALESCE(new.invoice_number,''),NULL);
    END IF;

  ELSIF new.type = 'purchase' THEN
    IF v_acc_inventory IS NULL THEN RAISE EXCEPTION 'auto_post_failed: inventory 1200 missing for company %', new.company_id; END IF;
    IF v_acc_funding IS NULL AND v_acc_ap IS NULL THEN RAISE EXCEPTION 'auto_post_failed: AP 2100 and cash both missing for company %', new.company_id; END IF;

    INSERT INTO public.journal_entries(company_id,branch_id,fiscal_year_id,entry_date,reference_type,reference_id,description,status,created_by)
    VALUES(new.company_id,new.branch_id,v_fiscal_year_id,new.issue_date,'purchase_invoice',new.id,
           'ترحيل تلقائي - فاتورة مشتريات '||COALESCE(new.invoice_number,''),'draft',COALESCE(new.updated_by, new.created_by))
    RETURNING id INTO v_je_id;

    INSERT INTO public.journal_entry_lines(journal_entry_id,account_id,company_id,branch_id,debit_amount,credit_amount,foreign_amount,currency_code,exchange_rate,description,party_id)
    VALUES(v_je_id,v_acc_inventory,new.company_id,new.branch_id,v_base_net_amount,0,v_doc_net,new.currency_code,COALESCE(new.exchange_rate,1),
           'إدخال مخزون مشتريات - '||COALESCE(new.invoice_number,''),NULL);
    IF COALESCE(v_base_tax,0) <> 0 THEN
      IF v_acc_vat IS NULL THEN RAISE EXCEPTION 'auto_post_failed: VAT 2200 missing for company %', new.company_id; END IF;
      INSERT INTO public.journal_entry_lines(journal_entry_id,account_id,company_id,branch_id,debit_amount,credit_amount,foreign_amount,currency_code,exchange_rate,description,party_id)
      VALUES(v_je_id,v_acc_vat,new.company_id,new.branch_id,v_base_tax,0,v_doc_tax,new.currency_code,COALESCE(new.exchange_rate,1),
             'ضريبة مدخلات مشتريات - '||COALESCE(new.invoice_number,''),NULL);
    END IF;
    IF v_base_paid > 0 AND v_acc_funding IS NOT NULL THEN
      INSERT INTO public.journal_entry_lines(journal_entry_id,account_id,company_id,branch_id,debit_amount,credit_amount,foreign_amount,currency_code,exchange_rate,description,party_id)
      VALUES(v_je_id,v_acc_funding,new.company_id,new.branch_id,0,v_base_paid,v_doc_paid,new.currency_code,COALESCE(new.exchange_rate,1),
             CASE WHEN v_base_unpaid>0 THEN 'سداد جزئي نقدي/بنكي لمورد - ' ELSE 'مشتريات نقدية/بنكية - ' END||COALESCE(new.invoice_number,''),NULL);
    END IF;
    IF v_base_unpaid > 0 OR (v_base_paid = 0 AND v_acc_funding IS NULL) THEN
      INSERT INTO public.journal_entry_lines(journal_entry_id,account_id,company_id,branch_id,debit_amount,credit_amount,foreign_amount,currency_code,exchange_rate,description,party_id)
      VALUES(v_je_id,v_acc_ap,new.company_id,new.branch_id,0,v_base_unpaid,v_doc_unpaid,new.currency_code,COALESCE(new.exchange_rate,1),
             CASE WHEN v_base_paid>0 THEN 'متبقي ذمم موردين - ' ELSE 'مشتريات آجل - ' END||COALESCE(new.invoice_number,''),new.party_id);
    END IF;

  ELSIF new.type IN ('sale_return','return_sale') THEN
    IF v_acc_revenue IS NULL THEN RAISE EXCEPTION 'auto_post_failed: revenue 4100 missing for company %', new.company_id; END IF;
    IF v_acc_funding IS NULL AND v_acc_ar IS NULL THEN RAISE EXCEPTION 'auto_post_failed: AR 1100 and cash both missing for company %', new.company_id; END IF;

    INSERT INTO public.journal_entries(company_id,branch_id,fiscal_year_id,entry_date,reference_type,reference_id,description,status,created_by)
    VALUES(new.company_id,new.branch_id,v_fiscal_year_id,new.issue_date,'sales_return',new.id,
           'ترحيل تلقائي - مردود مبيعات '||COALESCE(new.invoice_number,''),'draft',COALESCE(new.updated_by, new.created_by))
    RETURNING id INTO v_je_id;

    INSERT INTO public.journal_entry_lines(journal_entry_id,account_id,company_id,branch_id,debit_amount,credit_amount,foreign_amount,currency_code,exchange_rate,description,party_id)
    VALUES(v_je_id,v_acc_revenue,new.company_id,new.branch_id,v_base_net_amount,0,v_doc_net,new.currency_code,COALESCE(new.exchange_rate,1),
           'مردود مبيعات - '||COALESCE(new.invoice_number,''),NULL);
    IF COALESCE(v_base_tax,0) <> 0 THEN
      IF v_acc_vat IS NULL THEN RAISE EXCEPTION 'auto_post_failed: VAT 2200 missing for company %', new.company_id; END IF;
      INSERT INTO public.journal_entry_lines(journal_entry_id,account_id,company_id,branch_id,debit_amount,credit_amount,foreign_amount,currency_code,exchange_rate,description,party_id)
      VALUES(v_je_id,v_acc_vat,new.company_id,new.branch_id,v_base_tax,0,v_doc_tax,new.currency_code,COALESCE(new.exchange_rate,1),
             'تخفيض ضريبة مردودات - '||COALESCE(new.invoice_number,''),NULL);
    END IF;
    INSERT INTO public.journal_entry_lines(journal_entry_id,account_id,company_id,branch_id,debit_amount,credit_amount,foreign_amount,currency_code,exchange_rate,description,party_id)
    VALUES(
      v_je_id, COALESCE(v_acc_funding, v_acc_ar),
      new.company_id, new.branch_id, 0, v_base_net_receivable, v_doc_total,
      new.currency_code, COALESCE(new.exchange_rate,1),
      CASE WHEN v_acc_funding IS NULL THEN 'مردودات تخفض ذمم عملاء - ' ELSE 'مستردات نقدية لعميل - ' END||COALESCE(new.invoice_number,''),
      CASE WHEN v_acc_funding IS NULL THEN new.party_id ELSE NULL END
    );
    IF v_total_cogs > 0 THEN
      IF v_acc_cogs IS NULL OR v_acc_inventory IS NULL THEN
        RAISE EXCEPTION 'auto_post_failed: COGS/inventory missing for company %', new.company_id;
      END IF;
      INSERT INTO public.journal_entry_lines(journal_entry_id,account_id,company_id,branch_id,debit_amount,credit_amount,foreign_amount,currency_code,exchange_rate,description,party_id)
      VALUES(v_je_id,v_acc_inventory,new.company_id,new.branch_id,v_total_cogs,0,NULL,NULL,NULL,'إرجاع مخزون مردودات مبيعات - '||COALESCE(new.invoice_number,''),NULL);
      INSERT INTO public.journal_entry_lines(journal_entry_id,account_id,company_id,branch_id,debit_amount,credit_amount,foreign_amount,currency_code,exchange_rate,description,party_id)
      VALUES(v_je_id,v_acc_cogs,new.company_id,new.branch_id,0,v_total_cogs,NULL,NULL,NULL,'تخفيض تكلفة مبيعات - '||COALESCE(new.invoice_number,''),NULL);
    END IF;

  ELSIF new.type IN ('purchase_return','return_purchase') THEN
    IF v_acc_inventory IS NULL THEN RAISE EXCEPTION 'auto_post_failed: inventory 1200 missing for company %', new.company_id; END IF;
    IF v_acc_funding IS NULL AND v_acc_ap IS NULL THEN RAISE EXCEPTION 'auto_post_failed: AP/cash missing for company %', new.company_id; END IF;

    INSERT INTO public.journal_entries(company_id,branch_id,fiscal_year_id,entry_date,reference_type,reference_id,description,status,created_by)
    VALUES(new.company_id,new.branch_id,v_fiscal_year_id,new.issue_date,'purchase_return',new.id,
           'ترحيل تلقائي - مردود مشتريات '||COALESCE(new.invoice_number,''),'draft',COALESCE(new.updated_by, new.created_by))
    RETURNING id INTO v_je_id;

    INSERT INTO public.journal_entry_lines(journal_entry_id,account_id,company_id,branch_id,debit_amount,credit_amount,foreign_amount,currency_code,exchange_rate,description,party_id)
    VALUES(v_je_id,COALESCE(v_acc_funding,v_acc_ap),new.company_id,new.branch_id,v_base_net_receivable,0,v_doc_total,new.currency_code,COALESCE(new.exchange_rate,1),
           CASE WHEN v_acc_funding IS NULL THEN 'مردودات ذمم موردين - ' ELSE 'مستردات نقدية من مورد - ' END||COALESCE(new.invoice_number,''),
           CASE WHEN v_acc_funding IS NULL THEN new.party_id ELSE NULL END);
    INSERT INTO public.journal_entry_lines(journal_entry_id,account_id,company_id,branch_id,debit_amount,credit_amount,foreign_amount,currency_code,exchange_rate,description,party_id)
    VALUES(v_je_id,v_acc_inventory,new.company_id,new.branch_id,0,v_base_net_amount,v_doc_net,new.currency_code,COALESCE(new.exchange_rate,1),
           'تخفيض مخزون مردودات - '||COALESCE(new.invoice_number,''),NULL);
    IF COALESCE(v_base_tax,0) <> 0 THEN
      IF v_acc_vat IS NULL THEN RAISE EXCEPTION 'auto_post_failed: VAT 2200 missing for company %', new.company_id; END IF;
      INSERT INTO public.journal_entry_lines(journal_entry_id,account_id,company_id,branch_id,debit_amount,credit_amount,foreign_amount,currency_code,exchange_rate,description,party_id)
      VALUES(v_je_id,v_acc_vat,new.company_id,new.branch_id,0,v_base_tax,v_doc_tax,new.currency_code,COALESCE(new.exchange_rate,1),
             'استرداد ضريبة مشتريات - '||COALESCE(new.invoice_number,''),NULL);
    END IF;
  END IF;

  IF v_je_id IS NOT NULL THEN
    UPDATE public.journal_entries SET status = 'posted' WHERE id = v_je_id;
  END IF;

  RETURN new;
END;
$function$;

-- 3. commit_purchase_return
CREATE OR REPLACE FUNCTION public.commit_purchase_return(p_company_id uuid, p_user_id uuid, p_supplier_id uuid, p_items jsonb, p_notes text, p_currency text, p_exchange_rate numeric, p_branch_id uuid DEFAULT NULL::uuid, p_return_reason text DEFAULT NULL::text, p_reference_invoice_id uuid DEFAULT NULL::uuid, p_idempotency_key text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid                  uuid := COALESCE(auth.uid(), p_user_id);
  v_user_role            text;
  v_fiscal_year_id       uuid;
  v_invoice_id           uuid;
  v_existing_inv         record;
  v_invoice_number       text;
  v_journal_id           uuid;
  v_currency             text;
  v_eff_rate             numeric;
  v_doc_subtotal         numeric(18,2) := 0;
  v_doc_total            numeric(18,2) := 0;
  v_base_subtotal        numeric(18,2) := 0;
  v_base_total           numeric(18,2) := 0;
  v_payable_account_id   uuid;
  v_inventory_account_id uuid;
  v_primary_wh_id        uuid;
  v_item_wh_id           uuid;
  v_item                 jsonb;
  v_product              RECORD;
  v_avail_qty            numeric;
BEGIN
  p_branch_id := public.fn_resolve_authorized_branch(p_company_id, p_branch_id);
  PERFORM public.fn_assert_company_access(p_company_id);

  IF auth.uid() IS NOT NULL AND NOT public.is_super_admin() THEN
    SELECT role INTO v_user_role
    FROM public.user_company_roles
    WHERE user_id = auth.uid() AND company_id = p_company_id
    LIMIT 1;
    IF v_user_role IS NULL THEN
      SELECT role INTO v_user_role FROM public.user_profiles WHERE id = auth.uid();
    END IF;
    IF COALESCE(v_user_role, 'viewer') NOT IN ('owner', 'admin', 'manager', 'accountant', 'cashier', 'warehouse') THEN
      RAISE EXCEPTION 'access_denied: عذراً، لا تمتلك صلاحية إنشاء مرتجع مشتريات' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF p_idempotency_key IS NOT NULL AND TRIM(p_idempotency_key) <> '' THEN
    SELECT id, invoice_number, total_amount, total_document_amount, currency_code, status
    INTO v_existing_inv
    FROM public.invoices
    WHERE company_id = p_company_id AND idempotency_key = p_idempotency_key
    LIMIT 1;
    IF FOUND THEN
      RETURN jsonb_build_object(
        'id',                    v_existing_inv.id,
        'invoice_number',        v_existing_inv.invoice_number,
        'total_base',            v_existing_inv.total_amount,
        'total_document_amount', v_existing_inv.total_document_amount,
        'currency',              v_existing_inv.currency_code,
        'status',                v_existing_inv.status,
        'idempotent',            true
      );
    END IF;
  END IF;

  IF p_items IS NULL OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'لا توجد أصناف في مرتجع المشتريات';
  END IF;

  SELECT id INTO v_fiscal_year_id
  FROM public.fiscal_years
  WHERE company_id = p_company_id
    AND CURRENT_DATE BETWEEN start_date AND end_date
    AND is_closed = false
  ORDER BY start_date DESC
  LIMIT 1;
  IF v_fiscal_year_id IS NULL THEN
    RAISE EXCEPTION 'التاريخ يقع خارج سنة مالية مفتوحة';
  END IF;

  v_currency := UPPER(TRIM(COALESCE(NULLIF(p_currency, ''), 'SAR')));
  IF v_currency = 'SAR' THEN
    v_eff_rate := 1;
  ELSIF v_currency = 'YER' THEN
    IF COALESCE(p_exchange_rate, 0) <= 0 OR p_exchange_rate = 1 THEN
      RAISE EXCEPTION 'سعر صرف الريال اليمني غير صالح (%)' , p_exchange_rate USING ERRCODE = '23514';
    END IF;
    v_eff_rate := CASE WHEN p_exchange_rate > 1 THEN ROUND(1.0 / p_exchange_rate, 6) ELSE p_exchange_rate END;
  ELSE
    IF COALESCE(p_exchange_rate, 0) <= 0 THEN
      RAISE EXCEPTION 'سعر الصرف يجب أن يكون أكبر من صفر';
    END IF;
    v_eff_rate := p_exchange_rate;
  END IF;

  SELECT id INTO v_payable_account_id FROM accounts
    WHERE company_id = p_company_id AND code = '2100' AND deleted_at IS NULL;
  IF v_payable_account_id IS NULL THEN
    RAISE EXCEPTION 'حساب ذمم الموردين (2100) غير موجود';
  END IF;

  SELECT id INTO v_inventory_account_id FROM accounts
    WHERE company_id = p_company_id AND code = '1200' AND deleted_at IS NULL;
  IF v_inventory_account_id IS NULL THEN
    RAISE EXCEPTION 'حساب المخزون (1200) غير موجود';
  END IF;

  IF p_branch_id IS NOT NULL THEN
    SELECT id INTO v_primary_wh_id FROM warehouses
      WHERE company_id = p_company_id AND branch_id = p_branch_id AND deleted_at IS NULL
      ORDER BY is_primary DESC, created_at ASC LIMIT 1;
  END IF;
  IF v_primary_wh_id IS NULL THEN
    SELECT id INTO v_primary_wh_id FROM warehouses
      WHERE company_id = p_company_id AND is_primary = true AND deleted_at IS NULL LIMIT 1;
  END IF;
  IF v_primary_wh_id IS NULL THEN
    SELECT id INTO v_primary_wh_id FROM warehouses
      WHERE company_id = p_company_id AND deleted_at IS NULL LIMIT 1;
  END IF;
  IF v_primary_wh_id IS NULL THEN
    RAISE EXCEPTION 'لا يوجد مستودع متاح لخصم مرتجع المشتريات';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('invoice_number:' || p_company_id::text || ':purchase_return'));

  v_invoice_number := public.generate_invoice_number(p_company_id, 'purchase_return', p_branch_id);

  INSERT INTO invoices(
    company_id, branch_id, fiscal_year_id, type, invoice_number, party_id,
    issue_date, notes, status, payment_method, currency_code, exchange_rate,
    subtotal_document_amount, total_document_amount,
    subtotal, tax_amount, total_amount, created_by, return_reason,
    reference_invoice_id, idempotency_key
  ) VALUES (
    p_company_id, p_branch_id, v_fiscal_year_id, 'purchase_return', v_invoice_number, p_supplier_id,
    CURRENT_DATE, p_notes, 'draft', 'credit', v_currency, v_eff_rate,
    0, 0,
    0, 0, 0, v_uid, p_return_reason,
    p_reference_invoice_id, NULLIF(TRIM(COALESCE(p_idempotency_key, '')), '')
  ) RETURNING id INTO v_invoice_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    SELECT * INTO v_product FROM products
      WHERE id = (v_item->>'product_id')::uuid
        AND company_id = p_company_id AND deleted_at IS NULL;
    IF v_product IS NULL THEN
      RAISE EXCEPTION 'المنتج غير موجود: %', v_item->>'product_id';
    END IF;

    v_item_wh_id := NULLIF(BTRIM(COALESCE(v_item->>'warehouse_id', '')), '')::uuid;
    IF v_item_wh_id IS NOT NULL THEN
      IF NOT EXISTS (SELECT 1 FROM warehouses WHERE id = v_item_wh_id AND company_id = p_company_id AND deleted_at IS NULL) THEN
        v_item_wh_id := v_primary_wh_id;
      END IF;
    ELSE
      v_item_wh_id := v_primary_wh_id;
    END IF;

    DECLARE
      v_qty            numeric := (v_item->>'quantity')::numeric;
      v_unit_cost      numeric := COALESCE((v_item->>'unit_cost')::numeric, v_product.purchase_price, 0);
      v_unit_cost_base numeric := ROUND(v_unit_cost * v_eff_rate, 4);
      v_discount       numeric := COALESCE((v_item->>'discount_amount')::numeric, (v_item->>'discount')::numeric, 0);
      v_line_sub       numeric := ROUND((v_qty * v_unit_cost) - v_discount, 2);
      v_is_service     boolean := COALESCE(v_product.item_type, 'product') = 'service';
    BEGIN
      IF v_qty <= 0 THEN RAISE EXCEPTION 'الكمية يجب أن تكون أكبر من صفر'; END IF;

      IF NOT v_is_service THEN
        SELECT COALESCE(ps.quantity, 0) INTO v_avail_qty
        FROM public.product_stock ps
        WHERE ps.product_id = v_product.id AND ps.warehouse_id = v_item_wh_id
        FOR UPDATE;

        IF COALESCE(v_avail_qty, 0) < v_qty THEN
          RAISE EXCEPTION 'الكمية المتوفرة في المستودع (%) غير كافية لإرجاع (%) من المنتج "%"',
            COALESCE(v_avail_qty, 0), v_qty, v_product.name_ar;
        END IF;
      END IF;

      IF p_reference_invoice_id IS NOT NULL THEN
        DECLARE
          v_orig_qty numeric := 0;
          v_prev_returned numeric := 0;
        BEGIN
          SELECT COALESCE(SUM(ii.quantity), 0) INTO v_orig_qty
          FROM public.invoice_items ii
          WHERE ii.invoice_id = p_reference_invoice_id AND ii.product_id = v_product.id;

          IF v_orig_qty > 0 THEN
            SELECT COALESCE(SUM(ret_ii.quantity), 0) INTO v_prev_returned
            FROM public.invoices ret_inv
            JOIN public.invoice_items ret_ii ON ret_ii.invoice_id = ret_inv.id
            WHERE ret_inv.reference_invoice_id = p_reference_invoice_id
              AND ret_inv.type = 'purchase_return'
              AND ret_inv.status <> 'void'
              AND ret_inv.deleted_at IS NULL
              AND ret_ii.product_id = v_product.id;

            IF (v_qty + v_prev_returned) > v_orig_qty THEN
              RAISE EXCEPTION 'كمية الإرجاع المطلوبة (%) تتجاوز الكمية المتبقية القابلة للإرجاع (%) للمنتج "%"',
                v_qty, GREATEST(0, v_orig_qty - v_prev_returned), v_product.name_ar;
            END IF;
          END IF;
        END;
      END IF;

      INSERT INTO invoice_items(
        invoice_id, product_id, description, quantity,
        unit_price, cost_price, discount_amount, tax_amount, total, company_id
      ) VALUES (
        v_invoice_id, v_product.id, v_product.name_ar, v_qty,
        v_unit_cost, v_unit_cost_base, v_discount, 0, v_line_sub, p_company_id
      );

      IF NOT v_is_service THEN
        INSERT INTO inventory_transactions(
          company_id, product_id, warehouse_id, quantity,
          transaction_type, reference_type, reference_id, created_by,
          unit_cost, total_cost
        ) VALUES (
          p_company_id, v_product.id, v_item_wh_id, -ABS(v_qty),
          'purchase_return', 'invoice', v_invoice_id, v_uid,
          v_unit_cost_base, ROUND(ABS(v_qty) * v_unit_cost_base, 4)
        );
      END IF;

      v_doc_subtotal := v_doc_subtotal + v_line_sub;
    END;
  END LOOP;

  v_doc_total     := v_doc_subtotal;
  v_base_total    := ROUND(v_doc_total * v_eff_rate, 2);
  v_base_subtotal := v_base_total;

  PERFORM set_config('app.rpc_authorized', 'true', true);
  PERFORM set_config('app.updating_purchase_invoice', 'true', true);

  INSERT INTO journal_entries(
    company_id, branch_id, fiscal_year_id, entry_date, description, reference_type, reference_id, status, created_by
  ) VALUES (
    p_company_id, p_branch_id, v_fiscal_year_id, CURRENT_DATE, 'مرتجع مشتريات ' || v_invoice_number,
    'purchase_return', v_invoice_id, 'draft', v_uid
  ) RETURNING id INTO v_journal_id;

  INSERT INTO journal_entry_lines(
    journal_entry_id, account_id, party_id, debit_amount, credit_amount,
    description, currency_code, exchange_rate, foreign_amount, company_id, branch_id
  ) VALUES
    (v_journal_id, v_payable_account_id, p_supplier_id, v_base_total, 0,
     'تخفيض ذمم المورد - ' || v_invoice_number, v_currency, v_eff_rate, v_doc_total, p_company_id, p_branch_id),
    (v_journal_id, v_inventory_account_id, NULL, 0, v_base_subtotal,
     'خصم مخزون مرتجع - ' || v_invoice_number, v_currency, v_eff_rate, v_doc_subtotal, p_company_id, p_branch_id);

  UPDATE journal_entries SET status = 'posted' WHERE id = v_journal_id;

  UPDATE invoices
  SET subtotal_document_amount = v_doc_subtotal,
      total_document_amount    = v_doc_total,
      subtotal                 = v_base_subtotal,
      tax_amount               = 0,
      total_amount             = v_base_total,
      payment_method           = 'credit',
      status                   = 'posted'
  WHERE id = v_invoice_id;

  PERFORM set_config('app.updating_purchase_invoice', 'false', true);

  RETURN jsonb_build_object(
    'id', v_invoice_id,
    'invoice_number', v_invoice_number,
    'total_base', v_base_total,
    'total_document_amount', v_doc_total,
    'currency', v_currency,
    'payment_method', 'credit',
    'status', 'posted'
  );
END;
$function$;

-- 4. commit_sales_invoice_v2
CREATE OR REPLACE FUNCTION public.commit_sales_invoice_v2(p_party_id uuid, p_invoice_date date, p_due_date date, p_items jsonb, p_payment_type text DEFAULT 'cash'::text, p_notes text DEFAULT NULL::text, p_currency_code text DEFAULT 'SAR'::text, p_exchange_rate numeric DEFAULT 1, p_idempotency_key text DEFAULT NULL::text, p_branch_id uuid DEFAULT NULL::uuid, p_payment_account_id uuid DEFAULT NULL::uuid, p_paid_amount numeric DEFAULT 0)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_user_id uuid;
  v_company_id uuid;
  v_user_role text;
  v_invoice_id uuid;
  v_invoice_item_id uuid;
  v_invoice_number text;
  v_item record;
  v_product_name text;
  v_product_sku text;
  v_item_type text;
  v_db_price numeric;
  v_db_cost numeric;
  v_sale_cost numeric;
  v_unit_base numeric;
  v_net_unit_base numeric;
  v_last_sale_price_base numeric;
  v_min_allowed_price numeric;
  v_currency text;
  v_eff_rate numeric;
  v_line_net numeric;
  v_line_tax numeric;
  v_line_total numeric;
  v_doc_subtotal numeric := 0;
  v_doc_tax numeric := 0;
  v_doc_discount numeric := 0;
  v_doc_total numeric := 0;
  v_base_subtotal numeric := 0;
  v_base_tax numeric := 0;
  v_base_discount numeric := 0;
  v_base_total numeric := 0;
  v_warehouse_id uuid;
  v_target_wh_id uuid;
  v_source_branch_id uuid;
  v_avail_qty numeric;
  v_line_cost_total numeric;
  v_acc_1200 uuid;
  v_acc_3300 uuid;
  v_fy_id uuid;
  v_ibf_je_id uuid;
  v_party_name text;
  v_is_cash boolean;
  v_actual_paid numeric;
  v_status text;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT company_id INTO v_company_id FROM public.user_profiles WHERE id = v_user_id;
  IF v_company_id IS NOT NULL THEN
    p_branch_id := public.fn_resolve_authorized_branch(v_company_id, p_branch_id);
  END IF;
  IF v_company_id IS NULL THEN
    RAISE EXCEPTION 'User not associated with any company' USING ERRCODE = '42501';
  END IF;

  SELECT role INTO v_user_role FROM public.user_company_roles
  WHERE user_id = v_user_id AND company_id = v_company_id LIMIT 1;
  IF v_user_role IS NULL THEN
    SELECT role INTO v_user_role FROM public.user_profiles WHERE id = v_user_id;
  END IF;

  IF NOT public.is_super_admin()
     AND COALESCE(v_user_role, 'viewer') NOT IN ('owner', 'admin', 'manager', 'accountant', 'cashier', 'sales') THEN
    RAISE EXCEPTION 'access_denied: عذراً، لا تمتلك صلاحية إنشاء فواتير مبيعات' USING ERRCODE = '42501';
  END IF;

  IF p_idempotency_key IS NOT NULL THEN
    SELECT id INTO v_invoice_id FROM public.invoices
    WHERE company_id = v_company_id AND idempotency_key = p_idempotency_key;
    IF FOUND THEN
      RETURN v_invoice_id;
    END IF;
  END IF;

  IF p_items IS NULL OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'يجب أن تحتوي الفاتورة على صنف واحد على الأقل';
  END IF;

  SELECT id INTO v_fy_id
  FROM public.fiscal_years
  WHERE company_id = v_company_id
    AND p_invoice_date BETWEEN start_date AND end_date
    AND is_closed = false
  ORDER BY start_date DESC LIMIT 1;

  IF v_fy_id IS NULL THEN
    RAISE EXCEPTION 'تاريخ الفاتورة يقع خارج سنة مالية مفتوحة';
  END IF;

  v_currency := UPPER(TRIM(COALESCE(NULLIF(p_currency_code, ''), 'SAR')));
  IF v_currency = 'SAR' THEN
    v_eff_rate := 1;
  ELSIF v_currency = 'YER' THEN
    IF COALESCE(p_exchange_rate, 0) <= 0 OR p_exchange_rate = 1 THEN
      RAISE EXCEPTION 'invalid_currency_rate: سعر صرف الريال اليمني غير صالح (%)', p_exchange_rate USING ERRCODE = '23514';
    END IF;
    v_eff_rate := CASE WHEN p_exchange_rate > 1 THEN ROUND(1.0 / p_exchange_rate, 6) ELSE p_exchange_rate END;
  ELSE
    IF COALESCE(p_exchange_rate, 0) <= 0 THEN
      RAISE EXCEPTION 'invalid_currency_rate: سعر الصرف يجب أن يكون أكبر من صفر' USING ERRCODE = '23514';
    END IF;
    v_eff_rate := p_exchange_rate;
  END IF;

  IF p_payment_account_id IS NOT NULL THEN
    PERFORM public.fn_assert_active_currency_treasury_account(p_payment_account_id, v_company_id, v_currency, 'p_payment_account_id');
  END IF;

  IF p_branch_id IS NOT NULL THEN
    SELECT id INTO v_warehouse_id FROM public.warehouses
    WHERE company_id = v_company_id AND branch_id = p_branch_id AND deleted_at IS NULL
    ORDER BY is_primary DESC, created_at ASC LIMIT 1;
  END IF;
  IF v_warehouse_id IS NULL THEN
    SELECT id INTO v_warehouse_id FROM public.warehouses
    WHERE company_id = v_company_id AND is_primary = true AND deleted_at IS NULL
    LIMIT 1;
  END IF;
  IF v_warehouse_id IS NULL THEN
    SELECT id INTO v_warehouse_id FROM public.warehouses
    WHERE company_id = v_company_id AND deleted_at IS NULL
    LIMIT 1;
  END IF;

  IF p_party_id IS NOT NULL THEN
    SELECT name INTO v_party_name FROM public.parties WHERE id = p_party_id AND company_id = v_company_id;
  END IF;

  SELECT id INTO v_acc_1200 FROM public.accounts WHERE company_id = v_company_id AND code = '1200' AND deleted_at IS NULL LIMIT 1;
  SELECT id INTO v_acc_3300 FROM public.accounts WHERE company_id = v_company_id AND code = '3300' AND deleted_at IS NULL LIMIT 1;

  FOR v_item IN SELECT * FROM jsonb_to_recordset(p_items) AS
    x(product_id uuid, quantity numeric, unit_price numeric, tax_rate numeric,
      warehouse_id uuid, source_warehouse_id uuid, cost_price numeric, discount_amount numeric)
  LOOP
    IF COALESCE(v_item.quantity, 0) <= 0 THEN
      RAISE EXCEPTION 'الكمية المدخلة غير صحيحة (%) للصنف', v_item.quantity;
    END IF;

    SELECT name_ar, sku, COALESCE(item_type, 'product'), sale_price, COALESCE(NULLIF(cost_price, 0), purchase_price, 0)
    INTO v_product_name, v_product_sku, v_item_type, v_db_price, v_db_cost
    FROM public.products
    WHERE id = v_item.product_id AND company_id = v_company_id AND deleted_at IS NULL;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'الصنف المحدد غير مسجل في بيانات المنشأة';
    END IF;

    v_unit_base := ROUND(v_item.unit_price * v_eff_rate, 4);

    IF v_item_type <> 'service' THEN
      IF v_currency = 'SAR' AND v_db_price > 0 AND v_item.unit_price >= 1500 AND (v_item.unit_price / v_db_price) >= 25 THEN
        RAISE EXCEPTION 'currency_inversion_detected: سعر الوحدة المدخل (% ر.س) للصنف "%" أعلى من سعر الكتالوج (% ر.س) بأكثر من 25 ضعفاً. يبدو أن السعر مدخل بالريال اليمني ولكن تم حفظ العملة كالريال السعودي.',
          ROUND(v_item.unit_price, 2), COALESCE(v_product_name, v_product_sku), ROUND(v_db_price, 2)
          USING ERRCODE = '23514';
      END IF;

      IF COALESCE(v_user_role, 'viewer') NOT IN ('owner', 'admin') AND NOT is_super_admin() THEN
        v_min_allowed_price := v_db_price * 0.7;
        IF v_unit_base < v_min_allowed_price THEN
          RAISE EXCEPTION 'سعر البيع (% ر.س) أقل من الحد الأدنى المسموح به (% ر.س) للصنف "%"',
            ROUND(v_unit_base, 2), ROUND(v_min_allowed_price, 2), COALESCE(v_product_name, v_product_sku);
        END IF;
      END IF;
    END IF;

    IF v_item.tax_rate IS NOT NULL AND (v_item.tax_rate < 0 OR v_item.tax_rate > 100) THEN
      RAISE EXCEPTION 'نسبة الضريبة غير صحيحة (%) للصنف "%"', v_item.tax_rate, COALESCE(v_product_name, v_product_sku);
    END IF;

    v_line_net   := GREATEST(0, v_item.quantity * v_item.unit_price - COALESCE(v_item.discount_amount, 0));
    v_line_tax   := COALESCE(round(v_line_net * COALESCE(v_item.tax_rate, 0) / 100, 4), 0);
    v_line_total := round(v_line_net + v_line_tax, 2);

    v_doc_subtotal := v_doc_subtotal + round(v_line_net, 2);
    v_doc_discount := v_doc_discount + COALESCE(v_item.discount_amount, 0);
    v_doc_tax      := v_doc_tax + round(v_line_tax, 2);
    v_doc_total    := v_doc_total + v_line_total;
  END LOOP;

  v_base_total    := ROUND(v_doc_total * v_eff_rate, 2);
  v_base_tax      := ROUND(v_doc_tax * v_eff_rate, 2);
  v_base_discount := ROUND(v_doc_discount * v_eff_rate, 2);
  v_base_subtotal := ROUND(v_base_total - v_base_tax, 2);

  v_invoice_number := public.generate_invoice_number(v_company_id, 'sale', p_branch_id);
  v_is_cash := coalesce(p_payment_type, 'cash') <> 'credit';

  IF v_is_cash THEN
    IF p_party_id IS NOT NULL
       AND COALESCE(p_paid_amount, 0) > 0
       AND ROUND(p_paid_amount * v_eff_rate, 2) < (v_base_total - 0.005) THEN
      v_actual_paid := ROUND(p_paid_amount * v_eff_rate, 2);
      v_status := 'partially_paid';
    ELSE
      v_actual_paid := v_base_total;
      v_status := 'paid';
    END IF;
  ELSE
    v_actual_paid := LEAST(v_base_total, ROUND(GREATEST(0, COALESCE(p_paid_amount, 0)) * v_eff_rate, 2));
    IF v_actual_paid >= v_base_total AND v_base_total > 0 THEN
      v_status := 'paid';
    ELSIF v_actual_paid > 0 THEN
      v_status := 'partially_paid';
    ELSE
      v_status := 'posted';
    END IF;
  END IF;

  INSERT INTO public.invoices (
    company_id, fiscal_year_id, invoice_number, party_id, issue_date, due_date,
    subtotal_document_amount, total_document_amount,
    subtotal, total_amount, tax_amount, discount_amount,
    payment_method, payment_account_id, status, notes, type,
    created_by, currency_code, exchange_rate, idempotency_key, branch_id, paid_amount
  ) VALUES (
    v_company_id, v_fy_id, v_invoice_number, p_party_id, p_invoice_date, p_due_date,
    0, 0,
    0, 0, 0, 0,
    p_payment_type, p_payment_account_id,
    'draft', p_notes, 'sale',
    v_user_id, v_currency, v_eff_rate, p_idempotency_key, p_branch_id,
    0
  ) RETURNING id INTO v_invoice_id;

  FOR v_item IN SELECT * FROM jsonb_to_recordset(p_items) AS
    x(product_id uuid, quantity numeric, unit_price numeric, tax_rate numeric,
      warehouse_id uuid, source_warehouse_id uuid, cost_price numeric, discount_amount numeric)
  LOOP
    v_target_wh_id := COALESCE(v_item.source_warehouse_id, v_item.warehouse_id, v_warehouse_id);
    v_source_branch_id := NULL;

    IF v_target_wh_id IS NOT NULL THEN
      SELECT w.branch_id INTO v_source_branch_id
      FROM public.warehouses w
      WHERE w.id = v_target_wh_id AND w.company_id = v_company_id AND w.deleted_at IS NULL
      LIMIT 1;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'المستودع المحدد غير موجود أو لا يتبع لهذه المنشأة';
      END IF;
    END IF;

    SELECT p.name_ar, COALESCE(p.item_type, 'product'),
           COALESCE(NULLIF(ps.weighted_avg_cost, 0), NULLIF(p.cost_price, 0), NULLIF(p.purchase_price, 0), 0)
    INTO v_product_name, v_item_type, v_sale_cost
    FROM public.products p
    LEFT JOIN public.product_stock ps
      ON ps.product_id = p.id
     AND ps.warehouse_id = v_target_wh_id
     AND ps.company_id = v_company_id
    WHERE p.id = v_item.product_id AND p.company_id = v_company_id;

    IF v_item_type <> 'service'
       AND v_source_branch_id IS NOT NULL
       AND p_branch_id IS NOT NULL
       AND v_source_branch_id <> p_branch_id THEN
      SELECT COALESCE(ps.quantity, 0) INTO v_avail_qty
      FROM public.product_stock ps
      WHERE ps.company_id = v_company_id
        AND ps.product_id = v_item.product_id
        AND ps.warehouse_id = v_target_wh_id
      FOR UPDATE;

      IF COALESCE(v_avail_qty, 0) < v_item.quantity THEN
        RAISE EXCEPTION 'الكمية المتوفرة (%) في مخزن الفرع الآخر غير كافية للصنف "%" (المطلوب: %)',
          COALESCE(v_avail_qty, 0), COALESCE(v_product_name, ''), v_item.quantity
          USING ERRCODE = '23514';
      END IF;
    END IF;

    v_line_net   := GREATEST(0, v_item.quantity * v_item.unit_price - COALESCE(v_item.discount_amount, 0));
    v_line_tax   := COALESCE(round(v_line_net * COALESCE(v_item.tax_rate, 0) / 100, 4), 0);
    v_line_total := round(v_line_net + v_line_tax, 2);

    IF v_item_type = 'service' THEN
      v_sale_cost := 0;
    ELSE
      v_net_unit_base := CASE
        WHEN v_item.quantity > 0 THEN ROUND((v_line_net / v_item.quantity) * v_eff_rate, 4)
        ELSE ROUND(COALESCE(v_item.unit_price, 0) * v_eff_rate, 4)
      END;
      v_sale_cost := COALESCE(v_sale_cost, 0);
      IF v_sale_cost <= 0 AND v_net_unit_base > 0 THEN
        v_sale_cost := ROUND(v_net_unit_base * 0.80, 4);
      END IF;
    END IF;

    INSERT INTO public.invoice_items (
      invoice_id, product_id, quantity, unit_price, cost_price,
      discount_amount, tax_amount, total, company_id,
      source_warehouse_id, source_branch_id
    ) VALUES (
      v_invoice_id, v_item.product_id, v_item.quantity, v_item.unit_price,
      v_sale_cost,
      COALESCE(v_item.discount_amount, 0),
      v_line_tax,
      v_line_total, v_company_id,
      CASE WHEN v_source_branch_id IS DISTINCT FROM p_branch_id THEN v_target_wh_id ELSE NULL END,
      CASE WHEN v_source_branch_id IS DISTINCT FROM p_branch_id THEN v_source_branch_id ELSE NULL END
    ) RETURNING id INTO v_invoice_item_id;

    IF v_item_type <> 'service' THEN
      INSERT INTO public.inventory_transactions (
        company_id, product_id, warehouse_id, quantity, transaction_type,
        reference_type, reference_id, unit_cost, total_cost, created_by
      ) VALUES (
        v_company_id, v_item.product_id, v_target_wh_id,
        -ABS(v_item.quantity), 'sales', 'sales_invoice', v_invoice_id,
        v_sale_cost,
        ROUND(ABS(v_item.quantity) * v_sale_cost, 4),
        v_user_id
      );

      IF v_source_branch_id IS NOT NULL
         AND p_branch_id IS NOT NULL
         AND v_source_branch_id <> p_branch_id THEN
        v_line_cost_total := ROUND(ABS(v_item.quantity) * v_sale_cost, 2);
        v_ibf_je_id := NULL;

        IF v_line_cost_total > 0 AND v_acc_1200 IS NOT NULL AND v_acc_3300 IS NOT NULL THEN
          PERFORM set_config('app.rpc_authorized', 'true', true);

          INSERT INTO public.journal_entries (
            company_id, branch_id, fiscal_year_id, entry_date,
            reference_type, reference_id, description, status, created_by
          ) VALUES (
            v_company_id, p_branch_id, v_fy_id, p_invoice_date,
            'interbranch_fulfillment', v_invoice_id,
            'تسوية تسليم بيني بالتكلفة — فاتورة ' || v_invoice_number || ' (' || COALESCE(v_product_name, '') || ')',
            'draft', v_user_id
          ) RETURNING id INTO v_ibf_je_id;

          INSERT INTO public.journal_entry_lines (
            journal_entry_id, account_id, company_id, branch_id,
            debit_amount, credit_amount, currency_code, exchange_rate, description
          ) VALUES
            (v_ibf_je_id, v_acc_3300, v_company_id, v_source_branch_id, v_line_cost_total, 0, 'SAR', 1, 'مطالبة بينية بالتكلفة مقابل تسليم بضاعة لفاتورة ' || v_invoice_number),
            (v_ibf_je_id, v_acc_1200, v_company_id, v_source_branch_id, 0, v_line_cost_total, 'SAR', 1, 'خروج مخزون بالتكلفة لتسليم بيني — فاتورة ' || v_invoice_number),
            (v_ibf_je_id, v_acc_1200, v_company_id, p_branch_id, v_line_cost_total, 0, 'SAR', 1, 'استلام مخزون بالتكلفة من فرع آخر — فاتورة ' || v_invoice_number),
            (v_ibf_je_id, v_acc_3300, v_company_id, p_branch_id, 0, v_line_cost_total, 'SAR', 1, 'التزام بيني بالتكلفة لفرع التسليم — فاتورة ' || v_invoice_number);

          UPDATE public.journal_entries SET status = 'posted' WHERE id = v_ibf_je_id;
        END IF;

        INSERT INTO public.interbranch_fulfillment_orders (
          company_id, invoice_id, invoice_item_id,
          selling_branch_id, fulfilling_branch_id, fulfilling_warehouse_id,
          product_id, quantity, unit_cost, total_cost, status, transfer_je_id, created_by
        ) VALUES (
          v_company_id, v_invoice_id, v_invoice_item_id,
          p_branch_id, v_source_branch_id, v_target_wh_id,
          v_item.product_id, v_item.quantity, v_sale_cost, COALESCE(v_line_cost_total, 0),
          'pending_pickup', v_ibf_je_id, v_user_id
        );
      END IF;

      v_last_sale_price_base := ROUND(COALESCE(v_item.unit_price, 0) * v_eff_rate, 2);
      IF v_last_sale_price_base > 0 THEN
        UPDATE public.products
        SET sale_price = v_last_sale_price_base,
            updated_at = now()
        WHERE id = v_item.product_id
          AND company_id = v_company_id
          AND deleted_at IS NULL
          AND COALESCE(sale_price, 0) <= 0;
      END IF;
    END IF;
  END LOOP;

  PERFORM set_config('app.rpc_authorized', 'true', true);

  UPDATE public.invoices
  SET subtotal_document_amount = v_doc_subtotal,
      total_document_amount    = v_doc_total,
      subtotal                 = v_base_subtotal,
      tax_amount               = v_base_tax,
      discount_amount          = v_base_discount,
      total_amount             = v_base_total,
      status                   = v_status,
      paid_amount              = v_actual_paid,
      advance_payment          = v_actual_paid
  WHERE id = v_invoice_id;

  RETURN v_invoice_id;
END;
$function$;

-- Explicit least-privilege grants
REVOKE ALL ON FUNCTION public.fn_sync_invoice_paid_amount() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.fn_auto_post_invoice_journal() FROM PUBLIC, anon;

REVOKE ALL ON FUNCTION public.commit_purchase_return(uuid, uuid, uuid, jsonb, text, text, numeric, uuid, text, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.commit_purchase_return(uuid, uuid, uuid, jsonb, text, text, numeric, uuid, text, uuid, text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.commit_sales_invoice_v2(uuid, date, date, jsonb, text, text, text, numeric, text, uuid, uuid, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.commit_sales_invoice_v2(uuid, date, date, jsonb, text, text, text, numeric, text, uuid, uuid, numeric) TO authenticated, service_role;
