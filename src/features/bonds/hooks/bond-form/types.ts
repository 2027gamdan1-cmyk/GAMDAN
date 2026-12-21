import type { InvoiceDocumentAmountsInput } from '../../invoiceAllocationGuard';

export interface InvoiceSelectOption extends InvoiceDocumentAmountsInput {
  id: string;
  invoice_number?: string;
  issue_date?: string;
}

export interface SelectedInvoiceSnapshot {
  id: string;
  invoiceNumber: string;
  issueDate?: string;
  currency: string;
  isForeign: boolean;
  docTotal: number;
  docPaid: number;
  docRemaining: number;
  baseTotal: number;
  basePaid: number;
  baseRemaining: number;
  displayRate: number;
}

export type InvoicePaymentPreset = 'full' | 'half' | 'quarter' | 'custom';
