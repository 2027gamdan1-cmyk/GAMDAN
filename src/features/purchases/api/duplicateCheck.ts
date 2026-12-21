import { supabase } from '../../../lib/supabaseClient';

export interface DuplicatePurchaseInvoiceCandidate {
  id: string;
  invoice_number: string | null;
  issue_date: string;
  total_amount: number | null;
  total_document_amount: number | null;
  currency_code: string | null;
  party: { name: string | null } | null;
}

const DUPLICATE_PURCHASE_SELECT =
  'id, invoice_number, issue_date, total_amount, total_document_amount, currency_code, party:party_id(name)';

const hasText = (value: string | null | undefined): value is string =>
  value !== null && value !== undefined && value !== '';

export const findDuplicateByInvoiceNumber = async (
  companyId: string,
  trimmedInvNum: string,
  branchId?: string | null
): Promise<{ reason: 'number'; invoice: DuplicatePurchaseInvoiceCandidate } | null> => {
  let query = supabase
    .from('invoices')
    .select(DUPLICATE_PURCHASE_SELECT)
    .eq('company_id', companyId)
    .eq('type', 'purchase')
    .eq('invoice_number', trimmedInvNum)
    .neq('status', 'void')
    .neq('status', 'cancelled')
    .is('deleted_at', null);
  if (hasText(branchId)) {
    query = query.eq('branch_id', branchId);
  }
  const { data: numMatches } = await query.limit(1);
  if (numMatches !== null && numMatches.length > 0) {
    return {
      reason: 'number',
      invoice: numMatches[0] as unknown as DuplicatePurchaseInvoiceCandidate,
    };
  }
  return null;
};

export const findDuplicateBySupplierDateTotal = async (
  companyId: string,
  supplierId: string,
  issueDate: string,
  grandTotal: number,
  branchId?: string | null
): Promise<{ reason: 'supplier_date_total'; invoice: DuplicatePurchaseInvoiceCandidate } | null> => {
  let query = supabase
    .from('invoices')
    .select(DUPLICATE_PURCHASE_SELECT)
    .eq('company_id', companyId)
    .eq('type', 'purchase')
    .eq('party_id', supplierId)
    .eq('issue_date', issueDate)
    .neq('status', 'void')
    .neq('status', 'cancelled')
    .is('deleted_at', null);
  if (hasText(branchId)) {
    query = query.eq('branch_id', branchId);
  }
  const { data: sameDayMatches } = await query.limit(20);
  const candidates = (sameDayMatches ?? []) as unknown as DuplicatePurchaseInvoiceCandidate[];
  const matched = candidates.find(row => {
    const docAmt = row.total_document_amount ?? row.total_amount ?? 0;
    return Math.abs(docAmt - grandTotal) <= 0.05;
  });
  return matched !== undefined ? { reason: 'supplier_date_total', invoice: matched } : null;
};
