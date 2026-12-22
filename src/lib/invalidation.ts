// ============================================
// Centralized Cache Invalidation Utility
// Ensures comprehensive data synchronization after mutations across all ERP domains
// ============================================

import type { QueryClient } from '@tanstack/react-query';

/**
 * Data dependency graph for the ERP system (Unified Organism).
 * When any domain is mutated, all dependent and cascading domains are invalidated.
 */

// All known query keys grouped by domain
const DOMAIN_KEYS = {
  // Sales related
  sales: [
    'invoices',
    'invoice_details',
    'sales_stats',
    'sales_analytics',
    'next_invoice_number',
    'sales-returns',
    'sales-returns-stats',
    'sales_quotations',
  ],
  // Purchases related
  // [FIX] المفاتيح الفعلية في usePurchaseReturns تستخدم شرطة سفلية
  // (purchase_returns / purchase_returns_stats) — كانت 'purchase-returns'
  // بشرطة علوية فلا يصل الإبطال لهدفه أبداً وتبقى قائمة المرتجعات قديمة.
  purchases: [
    'purchases',
    'purchase_stats',
    'purchase_details',
    'purchases_analytics',
    'purchase_returns',
    'purchase_returns_stats',
    'purchase_quotations',
  ],
  // Bonds related (Receipt & Payment)
  bonds: [
    'bonds',
    'receipt_bonds',
    'payment_bonds',
    'bonds_stats',
    'bond_stats',
    'bonds_details',
    'bonds_analytics',
    'unpaid_invoices',
    'treasury_balance',
  ],
  // Inventory related
  inventory: [
    'products',
    'product_search',
    'products_search',
    'products_paginated',
    'stocked_products',
    'warehouse_products',
    'product_details',
    'warehouses',
    'inventory_categories',
    'transfers',
    'stock_transfer_requests',
    'audit_sessions',
    'stock_movements',
    'inventory_movements_feed',
    'item_movement',
    'warehouse_distribution',
    'branch_inventory',
    'product_analytics',
    'inventory_analytics',
    'low_stock_products',
    'inventory_value_by_category',
  ],
  // Expenses related
  expenses: ['expenses', 'expense_categories', 'next_expense_number'],
  // Accounting related
  accounting: [
    'journals',
    'accounts',
    'account_balances',
    'financials',
    'journal_entries',
    'ledger',
    'general_ledger',
    'trial_balance',
    'balance_sheet',
    'income_statement',
    'monthly_performance',
    'audit_journals',
    'vat_return_report',
    'cashboxes',
    'exchange_companies',
    'fixed_assets',
  ],
  // Dashboard
  dashboard: [
    'dashboard_data',
    'dashboard',
    'dashboard_raw_data',
    'dashboard_summary',
    'sales_chart_data',
    'dashboard_monthly_performance',
    'sales_quotations_summary',
    'purchase_quotations_summary',
  ],
  // Parties (Customers & Suppliers)
  parties: [
    'parties',
    'party_categories',
    'customers',
    'suppliers',
    'party_statement',
    'party_statement_v3',
    'party_statement_v4',
    'party_details',
    'party_balances',
    'customer_credit_alert',
    'customer_credit_analytics_v1',
    'statement_batch_details_v2',
    'accompanying_info',
  ],
  // Reports
  reports: [
    'profit_loss',
    'debt_report',
    'cash_flow',
    'daily_sales',
    'daily_sales_report',
    'debt_aging',
    'operational_expenses',
    'financial_health',
    'currency_diffs',
    'owner_reconciliation',
    'entity_360_profile',
    'daily_reconciliation',
  ],
  // AI insights
  ai: ['ai_insights', 'pos_ai_suggestions'],
  // Debts & collection
  debts: [
    'debts',
    'debt_analytics',
    'debt_summary',
    'debt_aging',
    'debt_promises',
    'debt_followup',
    'debt_messages',
    'debt-stats',
    'debt-customers',
    'overdue_debts',
  ],
} as const;

/**
 * Invalidation presets for common mutation scenarios.
 * Each preset defines which query key prefixes should be invalidated to keep the whole system in sync.
 */
const INVALIDATION_PRESETS = {
  /** After creating/deleting/modifying a sale invoice */
  sale: [
    ...DOMAIN_KEYS.sales,
    ...DOMAIN_KEYS.inventory,
    ...DOMAIN_KEYS.accounting,
    ...DOMAIN_KEYS.dashboard,
    ...DOMAIN_KEYS.reports,
    ...DOMAIN_KEYS.parties,
    ...DOMAIN_KEYS.debts,
  ],

  /** After creating/deleting a sales return */
  saleReturn: [
    ...DOMAIN_KEYS.sales,
    ...DOMAIN_KEYS.inventory,
    ...DOMAIN_KEYS.accounting,
    ...DOMAIN_KEYS.dashboard,
    ...DOMAIN_KEYS.reports,
    ...DOMAIN_KEYS.parties,
    ...DOMAIN_KEYS.debts,
  ],

  /** After creating/deleting a purchase invoice or purchase return */
  purchase: [
    ...DOMAIN_KEYS.purchases,
    ...DOMAIN_KEYS.inventory,
    ...DOMAIN_KEYS.accounting,
    ...DOMAIN_KEYS.dashboard,
    ...DOMAIN_KEYS.reports,
    ...DOMAIN_KEYS.parties,
    ...DOMAIN_KEYS.debts,
  ],

  /** After creating/deleting a receipt or payment bond */
  bond: [
    ...DOMAIN_KEYS.bonds,
    ...DOMAIN_KEYS.sales,
    ...DOMAIN_KEYS.purchases,
    ...DOMAIN_KEYS.parties,
    ...DOMAIN_KEYS.debts,
    ...DOMAIN_KEYS.accounting,
    ...DOMAIN_KEYS.dashboard,
    ...DOMAIN_KEYS.reports,
  ],

  /** After creating/deleting an expense */
  expense: [
    ...DOMAIN_KEYS.expenses,
    ...DOMAIN_KEYS.parties,
    ...DOMAIN_KEYS.debts,
    ...DOMAIN_KEYS.accounting,
    ...DOMAIN_KEYS.dashboard,
    ...DOMAIN_KEYS.reports,
  ],

  /** After posting/voiding a journal entry */
  journal: [
    ...DOMAIN_KEYS.accounting,
    ...DOMAIN_KEYS.parties,
    ...DOMAIN_KEYS.debts,
    ...DOMAIN_KEYS.dashboard,
    ...DOMAIN_KEYS.reports,
  ],

  /** After modifying inventory (products, transfers, stock counts, adjustments) */
  inventory: [...DOMAIN_KEYS.inventory, ...DOMAIN_KEYS.dashboard, ...DOMAIN_KEYS.ai],

  /** After modifying parties (customers, suppliers) */
  party: [
    ...DOMAIN_KEYS.parties,
    ...DOMAIN_KEYS.debts,
    ...DOMAIN_KEYS.accounting,
    ...DOMAIN_KEYS.dashboard,
  ],

  /** After modifying account chart */
  account: [...DOMAIN_KEYS.accounting, ...DOMAIN_KEYS.dashboard, ...DOMAIN_KEYS.reports],

  /** After modifying settings (currency, fiscal year, company, branches) */
  settings: [
    'company',
    'company_profile',
    'fiscal_years',
    'exchange_rates',
    'supported_currencies',
    'warehouses',
    'settings_warehouses',
    'branches',
    ...DOMAIN_KEYS.dashboard,
  ],

  /** After modifying debt follow-ups, promises, templates, reminders */
  debts: [...DOMAIN_KEYS.debts, ...DOMAIN_KEYS.parties, ...DOMAIN_KEYS.dashboard],
} as const;

// Infer the type of preset names
export type InvalidationPreset = keyof typeof INVALIDATION_PRESETS;

export interface InvalidatePresetOptions {
  /**
   * When true (used by background Realtime sync), only refetch active queries
   * belonging to the preset's primary domain; secondary cascading domains are
   * marked stale (`refetchType: 'none'`) so they refresh lazily when visited.
   */
  primaryOnlyRefetch?: boolean;
}

const PRESET_PRIMARY_DOMAIN: Partial<Record<InvalidationPreset, keyof typeof DOMAIN_KEYS>> = {
  sale: 'sales',
  saleReturn: 'sales',
  purchase: 'purchases',
  bond: 'bonds',
  expense: 'expenses',
  journal: 'accounting',
  inventory: 'inventory',
  party: 'parties',
  account: 'accounting',
  debts: 'debts',
};

let partyCacheClearer: (() => void) | null = null;

/**
 * Registers an imperative RAM cache clearer (such as `partyCache.clearAll`)
 * without creating upward feature-layer imports inside `src/lib/`.
 */
export function registerPartyCacheClearer(fn: () => void): void {
  partyCacheClearer = fn;
}

/**
 * Invalidate all queries related to a mutation preset in a single cache traversal pass.
 */
export function invalidateByPreset(
  queryClient: QueryClient,
  preset: InvalidationPreset,
  options?: InvalidatePresetOptions
): void {
  const keys = INVALIDATION_PRESETS[preset];
  if (!keys) return;
  const uniqueKeys = new Set<string>(keys);

  if (uniqueKeys.has('parties') || uniqueKeys.has('party_balances')) {
    partyCacheClearer?.();
  }

  if (options?.primaryOnlyRefetch) {
    const primaryDomain = PRESET_PRIMARY_DOMAIN[preset];
    const primaryKeys = primaryDomain ? new Set<string>(DOMAIN_KEYS[primaryDomain]) : uniqueKeys;

    // cancelRefetch: false prevents background Realtime events from aborting
    // already in-flight user fetches (which previously caused AbortError storms).
    void queryClient.invalidateQueries(
      {
        predicate: query => {
          const firstKey = query.queryKey[0];
          return typeof firstKey === 'string' && primaryKeys.has(firstKey);
        },
        refetchType: 'active',
      },
      { cancelRefetch: false }
    );

    void queryClient.invalidateQueries({
      predicate: query => {
        const firstKey = query.queryKey[0];
        return (
          typeof firstKey === 'string' && uniqueKeys.has(firstKey) && !primaryKeys.has(firstKey)
        );
      },
      refetchType: 'none',
    });
    return;
  }

  // Single-pass predicate invalidation: traverses the cache once instead of sequential iterations.
  // cancelRefetch: false keeps already in-flight requests from being aborted mid-flight.
  void queryClient.invalidateQueries(
    {
      predicate: query => {
        const firstKey = query.queryKey[0];
        return typeof firstKey === 'string' && uniqueKeys.has(firstKey);
      },
      refetchType: 'active',
    },
    { cancelRefetch: false }
  );
}

/**
 * Invalidate specific query keys (for granular control).
 */
export function invalidateKeys(queryClient: QueryClient, keys: string[]): void {
  for (const key of keys) {
    void queryClient.invalidateQueries({ queryKey: [key] });
  }
}

export { DOMAIN_KEYS, INVALIDATION_PRESETS };
