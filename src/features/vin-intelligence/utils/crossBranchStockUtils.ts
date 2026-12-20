export interface CrossBranchWarehouseStock {
  productId: string;
  branchId: string;
  branchName: string;
  warehouseId: string;
  warehouseName: string;
  availableQuantity: number;
}

export interface BranchWarehouseEntry {
  warehouseId: string;
  warehouseName: string;
  quantity: number;
}

export interface BranchStockAggregate {
  branchId: string;
  branchName: string;
  totalQuantity: number;
  warehouses: BranchWarehouseEntry[];
}

const finiteOrZero = (value: number): number => (Number.isFinite(value) ? value : 0);

/**
 * Groups warehouse-level cross-branch stock rows by `productId` and aggregates
 * quantities per branch. Filters out branches whose total available quantity is <= 0
 * and sorts branches descending by availability.
 */
export function groupCrossBranchStockByProduct(
  rows: CrossBranchWarehouseStock[]
): Record<string, BranchStockAggregate[]> {
  const byProduct = new Map<string, Map<string, BranchStockAggregate>>();

  for (const row of rows) {
    const qty = finiteOrZero(row.availableQuantity);
    if (row.productId === '' || row.branchId === '' || qty <= 0) continue;

    let branchMap = byProduct.get(row.productId);
    if (!branchMap) {
      branchMap = new Map<string, BranchStockAggregate>();
      byProduct.set(row.productId, branchMap);
    }

    let branch = branchMap.get(row.branchId);
    if (!branch) {
      branch = {
        branchId: row.branchId,
        branchName: row.branchName,
        totalQuantity: 0,
        warehouses: [],
      };
      branchMap.set(row.branchId, branch);
    }

    branch.totalQuantity = Math.round((branch.totalQuantity + qty) * 100) / 100;
    branch.warehouses.push({
      warehouseId: row.warehouseId,
      warehouseName: row.warehouseName,
      quantity: qty,
    });
  }

  const entries: Array<[string, BranchStockAggregate[]]> = [];
  for (const [productId, branchMap] of byProduct.entries()) {
    const sorted = Array.from(branchMap.values())
      .filter(b => b.totalQuantity > 0)
      .sort((a, b) => b.totalQuantity - a.totalQuantity);
    if (sorted.length > 0) {
      entries.push([productId, sorted]);
    }
  }
  return Object.fromEntries(entries);
}

export function sumCrossBranchQuantity(branches: BranchStockAggregate[] | undefined): number {
  if (!branches || branches.length === 0) return 0;
  return Math.round(branches.reduce((sum, b) => sum + b.totalQuantity, 0) * 100) / 100;
}
