import { supabase } from '@/lib/supabaseClient';
import { parseError } from '@/core/utils/errorUtils';
import type { MatchingInventoryProduct } from '../types';
import {
  groupCrossBranchStockByProduct,
  type BranchStockAggregate,
} from '../utils/crossBranchStockUtils';

const MAX_CROSS_BRANCH_PRODUCT_IDS = 80;

export const crossBranchStockApi = {
  /**
   * Fetches warehouse-level stock across ALL company branches for the given product IDs
   * and returns branch-level aggregates sorted by descending availability.
   */
  async fetchCrossBranchStock(
    companyId: string,
    productIds: string[]
  ): Promise<Record<string, BranchStockAggregate[]>> {
    const uniqueIds = Array.from(new Set(productIds.filter(Boolean))).slice(
      0,
      MAX_CROSS_BRANCH_PRODUCT_IDS
    );
    if (!companyId || uniqueIds.length === 0) {
      return {};
    }

    const { data, error } = await supabase.rpc('get_cross_branch_product_stock', {
      p_company_id: companyId,
      p_product_ids: uniqueIds,
    });
    if (error) throw parseError(error);

    return groupCrossBranchStockByProduct(
      (data ?? []).map(row => ({
        productId: row.product_id,
        branchId: row.branch_id,
        branchName: row.branch_name,
        warehouseId: row.warehouse_id,
        warehouseName: row.warehouse_name,
        availableQuantity: Number(row.available_quantity ?? 0),
      }))
    );
  },

  /**
   * Cross-references an OEM or alternative part number against all inventory products
   * using the backend `search_by_oem` RPC.
   */
  async searchProductsByOem(
    companyId: string,
    searchTerm: string,
    limit = 25
  ): Promise<MatchingInventoryProduct[]> {
    const trimmed = searchTerm.trim();
    if (!companyId || trimmed.length < 2) {
      return [];
    }

    const { data, error } = await supabase.rpc('search_by_oem', {
      p_company_id: companyId,
      p_search_term: trimmed,
      p_limit: limit,
    });
    if (error) throw parseError(error);

    return (data ?? []).map(row => ({
      product_id: row.product_id,
      sku: row.product_sku ?? '—',
      part_number: row.target_number || row.source_number || null,
      name_ar: row.product_name_ar || row.product_name || '—',
      brand: row.brand || null,
      sale_price: Number(row.sale_price ?? 0),
      quantity: Number(row.stock_quantity ?? 0),
      status: 'active',
      compatibility_status: row.match_quality === 'exact' ? 'CONFIRMED' : 'POSSIBLE',
      match_source:
        row.source_number && row.target_number && row.source_number !== row.target_number
          ? 'alternative_match'
          : 'part_number_match',
    }));
  },
};
