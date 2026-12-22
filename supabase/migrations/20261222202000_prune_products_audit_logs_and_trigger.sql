-- Reclaim ~210 MB from public.audit_logs (99.9% bloated by bulk products imports/updates)
-- to bring the Supabase Free Plan database safely back below the 500 MB Read-Only limit.
-- Keeps ALL financial/accounting audit logs (invoices, payments, journal_entries, expenses,
-- parties, invoice_items, inventory_transactions) and their triggers 100% intact.

DROP TRIGGER IF EXISTS trg_audit_products ON public.products;

DELETE FROM public.audit_logs
WHERE entity = 'products';
