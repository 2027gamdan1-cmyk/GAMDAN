export type InvoiceStatus = 'draft' | 'posted' | 'paid' | 'void' | 'offline_queued';
export type InvoiceType = 'sale' | 'sale_return';

export interface CartItem {
  productId: string;
  name: string;
  sku: string;
  quantity: number;
  unitPrice: number;
  costPrice: number; // Hidden from UI, needed for profit calc
  warehouseId?: string;

  maxStock: number; // To prevent overselling
  estimatedPrice?: number;
  isCoreReturn?: boolean; // Added for core charge processing
}

export interface InvoiceSummary {
  subtotal: number;

  discountAmount: number;
  totalAmount: number;
}

export interface CreateInvoicePayload {
  partyId: string | null;
  items: Array<{
    productId: string;
    quantity: number;
    unitPrice: number;
    taxRate?: number;
    warehouseId?: string;
  }>;
  paymentMethod: 'cash' | 'credit';
  issueDate?: string;
  dueDate?: string;
  notes?: string;
  treasuryAccountId?: string;
  discount?: number;
  currency?: string;
  exchangeRate?: number;
  paidAmount?: number;
  // Return-specific fields
  referenceInvoiceId?: string | null;
  returnReason?: string | null;
  branchId?: string | null;
  isCrossBranch?: boolean;
  /** مفتاح منع التكرار — يُولَّد مرة واحدة لكل نية مستخدم (انظر core/utils/idempotency.ts) */
  idempotencyKey?: string;
}

export interface UpdateInvoicePayload {
  invoiceId: string;
  partyId: string | null;
  items: Array<{
    productId: string;
    quantity: number;
    unitPrice: number;
    discount?: number | undefined;
    taxRate?: number | undefined;
    warehouseId?: string | undefined;
  }>;
  paymentMethod: 'cash' | 'credit';
  issueDate?: string | undefined;
  dueDate?: string | undefined;
  notes?: string | undefined;
  treasuryAccountId?: string | undefined;
  discount?: number | undefined;
  currency?: string | undefined;
  exchangeRate?: number | undefined;
  paidAmount?: number | undefined;
  branchId?: string | null | undefined;
}

export interface CreateInvoiceDTO {
  partyId: string | null; // Null for cash customer
  type: InvoiceType;
  items: CartItem[];
  discount: number;
  notes?: string;
  issueDate?: string;
  dueDate?: string;
  status: InvoiceStatus;
  paymentMethod: 'cash' | 'credit';
  treasuryAccountId?: string;
  currency?: string;
  exchangeRate?: number;
  paidAmount?: number;
  referenceInvoiceId?: string | null;
  returnReason?: string | null;
  branchId?: string | null;
  isCrossBranch?: boolean;
  customerName?: string;
  /** مفتاح منع التكرار — يُولَّد مرة واحدة لكل نية مستخدم (انظر core/utils/idempotency.ts) */
  idempotencyKey?: string;
}

export interface InvoiceResponse {
  id: string;
  invoice_number: string;
  total_amount: number;
  status: string;
  /** يُعلَّم عندما تبيّن أن الخادم أعاد فاتورة سابقة بنفس مفتاح منع التكرار (انظر core/utils/idempotentReplay). */
  idempotent_replay?: boolean;
}

import type { MatchedInvoiceItem } from '@/core/types/invoiceSearch';
export type { MatchedInvoiceItem };

export interface InvoiceListItem {
  id: string;
  invoiceNumber: string;
  customerName: string;
  partyId?: string | null;
  date: string;
  createdAt?: string;
  total: number;
  status: InvoiceStatus;
  type: InvoiceType;
  paymentMethod: string;
  itemCount: number;
  currencyCode: string;
  exchangeRate: number;
  baseTotal: number;
  matchedItems?: MatchedInvoiceItem[];
  partyPhone?: string | null;
  notes?: string | null;
  totalMatchingCount?: number | undefined;
}
