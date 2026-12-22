import { supabase } from '../../../lib/supabaseClient';
import { logger } from '../../../core/utils/logger';
import { normalizeArabic } from '../../../core/utils/search';
import { withAbortSignal } from '../../../core/lib/queryHelpers';

/** Shape returned by the product search RPC — minimal fields for dropdowns/rows. */
export interface SearchResultStockEntry {
  warehouse_id: string;
  quantity: number;
  warehouse_name?: string | undefined;
  location?: string | undefined;
  branch_id?: string | undefined;
  branch_name?: string | undefined;
  branch_code?: string | undefined;
}

export interface SearchResultProduct {
  id: string;
  name?: string;
  name_ar?: string;
  part_number?: string | null;
  sku?: string | null;
  brand?: string | null;
  size?: string | null;
  purchase_price?: number;
  cost_price?: number;
  sale_price?: number;
  warehouse_distribution?: SearchResultStockEntry[];
  stock_quantity?: number;
}

interface RawSearchStockItem {
  warehouse_id: string;
  quantity: number | string;
  warehouse_name?: string;
  location?: string | null;
  branch_id?: string;
  branch_name?: string;
  branch_code?: string;
  warehouses?: {
    branch_id?: string | null;
    name_ar?: string | null;
    location?: string | null;
    branches?: { name?: string | null; code?: string | null } | null;
  } | null;
}

interface SearchRow {
  id: string;
  name_ar?: string | null;
  sku?: string | null;
  part_number?: string | null;
  brand?: string | null;
  size?: string | null;
  purchase_price?: number | string | null;
  cost_price?: number | string | null;
  sale_price?: number | string | null;
  stock?: unknown;
}

function mapSearchRow(row: SearchRow, branchId?: string | null): SearchResultProduct {
  const rawStock = Array.isArray(row.stock) ? (row.stock as RawSearchStockItem[]) : [];

  const getStockBranchId = (s: RawSearchStockItem): string | undefined =>
    s.branch_id || s.warehouses?.branch_id || undefined;

  const distribution: SearchResultStockEntry[] = rawStock.map(s => ({
    warehouse_id: s.warehouse_id,
    warehouse_name: s.warehouse_name || s.warehouses?.name_ar || undefined,
    location: s.location || s.warehouses?.location || undefined,
    branch_id: getStockBranchId(s),
    branch_name: s.branch_name || s.warehouses?.branches?.name || undefined,
    branch_code: s.branch_code || s.warehouses?.branches?.code || undefined,
    quantity: Number(s.quantity) || 0,
  }));

  // عزل رصيد الفرع المحدد إن طُلب لتفادي تسريب كميات الفروع الأخرى
  const relevantStock = branchId
    ? rawStock.filter(s => getStockBranchId(s) === branchId)
    : rawStock;

  const totalStock = relevantStock.reduce((sum, s) => sum + (Number(s.quantity) || 0), 0);
  const rawCost = Number(row.cost_price);
  const rawPurchase = Number(row.purchase_price);
  const purchasePrice =
    Number.isFinite(rawCost) && rawCost > 0
      ? rawCost
      : Number.isFinite(rawPurchase)
        ? rawPurchase
        : 0;
  const rawSale = Number(row.sale_price);
  const salePrice = Number.isFinite(rawSale) ? rawSale : 0;

  return {
    id: row.id,
    name: row.name_ar ?? '',
    name_ar: row.name_ar ?? '',
    sku: row.sku ?? null,
    part_number: row.part_number ?? null,
    brand: row.brand ?? null,
    size: row.size ?? null,
    purchase_price: purchasePrice,
    cost_price: purchasePrice,
    sale_price: salePrice,
    warehouse_distribution: distribution,
    stock_quantity: totalStock,
  };
}

async function searchProductsFallback(
  companyId: string,
  term: string,
  limit = 50,
  branchId?: string | null,
  signal?: AbortSignal
): Promise<SearchResultProduct[]> {
  const { data, error } = await withAbortSignal(
    supabase
      .from('products')
      .select(
        'id, name_ar, sku, part_number, brand, size, cost_price, purchase_price, sale_price, stock:product_stock(warehouse_id, quantity, warehouses(branch_id, name_ar, location, branches(name, code)))'
      )
      .eq('company_id', companyId)
      .eq('status', 'active')
      .or(
        `normalized_search_text.ilike.%${term}%,` +
          `name_ar.ilike.%${term}%,sku.ilike.%${term}%,` +
          `part_number.ilike.%${term}%,alternative_numbers.ilike.%${term}%,` +
          `barcode.ilike.%${term}%`
      )
      .limit(limit),
    signal
  );

  if (error) return [];
  return (data as unknown as SearchRow[]).map(row => mapSearchRow(row, branchId));
}

let isSimilarProductsRpcAvailable = true;

export const productSearchService = {
  /**
   * Search products using advanced database search with ILIKE fallback.
   */
  searchProducts: async (
    companyId: string,
    term: string,
    branchId?: string | null,
    signal?: AbortSignal
  ): Promise<SearchResultProduct[]> => {
    const cleanTerm = normalizeArabic(term).trim();
    try {
      const { data, error } = await withAbortSignal(
        supabase.rpc('search_inventory_paginated', {
          p_company_id: companyId,
          p_term: cleanTerm,
          p_limit: 50,
          p_offset: 0,
          p_sort_key: 'updated_at',
          p_sort_dir: 'desc',
          ...(branchId ? { p_branch_id: branchId } : {}),
        }),
        signal
      );
      if (error) {
        if (signal?.aborted) return [];
        logger.warn('inventory', 'searchProducts RPC error, falling back to ILIKE:', error.message);
        return await searchProductsFallback(companyId, cleanTerm, 50, branchId, signal);
      }
      return (data as unknown as SearchRow[]).map(r => mapSearchRow(r, branchId));
    } catch (err: unknown) {
      if (signal?.aborted || (err instanceof Error && err.name === 'AbortError')) return [];
      const message = err instanceof Error ? err.message : String(err);
      logger.warn('inventory', 'searchProducts failed, using fallback:', message);
      return searchProductsFallback(companyId, cleanTerm, 50, branchId, signal);
    }
  },

  /**
   * Get products with similar names to detect potential duplicates.
   */
  getSimilarProducts: async (name: string, companyId: string) => {
    try {
      if (isSimilarProductsRpcAvailable) {
        const { data, error } = await supabase.rpc('get_similar_products', {
          p_name: name,
          p_company_id: companyId,
        });

        if (!error && data) {
          return data;
        }

        if (error) {
          const errCode = error.code ?? '';
          const errMsg = error.message ?? '';
          if (
            errCode === 'PGRST202' ||
            errCode === '404' ||
            errMsg.includes('not found') ||
            errMsg.includes('does not exist')
          ) {
            isSimilarProductsRpcAvailable = false;
          }
        }
      }

      const { data: fallbackData } = await supabase
        .from('products')
        .select('id, name_ar, sku')
        .eq('company_id', companyId)
        .ilike('name_ar', `%${name}%`)
        .limit(5);

      return (fallbackData || []).map(
        (product: { id: string; name_ar: string; sku: string | null }) => ({
          ...product,
          similarity: 0.5,
        })
      );
    } catch {
      return [];
    }
  },

  /**
   * Get all potential duplicate pairs in the company inventory.
   */
  getPotentialDuplicates: async (companyId: string) => {
    try {
      const { data, error } = await supabase.rpc('get_potential_duplicates', {
        p_company_id: companyId,
      });
      if (error) return [];
      return data || [];
    } catch {
      return [];
    }
  },
};
