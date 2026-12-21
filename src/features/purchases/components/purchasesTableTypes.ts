import type { MatchedInvoiceItem } from '@/core/types/invoiceSearch';

export interface PurchaseTableRow {
  id: string;
  type: string;
  party: { name: string | null } | null;
  invoice_number: string | null;
  issue_date: string;
  status: string;
  payment_method: string | null;
  total_amount: number;
  total_document_amount?: number | null;
  currency_code: string | null;
  exchange_rate: number | null;
  matched_items?: MatchedInvoiceItem[];
  party_phone?: string | null;
  total_matching_count?: number;
}
