import { memo, type FC } from 'react';
import { Edit, Eye, Package, Trash2 } from 'lucide-react';
import type { Product } from '../../types';
import { cn, formatCurrency } from '../../../../core/utils';

interface InventoryProductsCardsGridProps {
  products: Product[];
  onViewDetails?: ((product: Product) => void) | undefined;
  onEdit?: ((product: Product) => void) | undefined;
  onDeleteRequest?: ((product: Product) => void) | undefined;
  onRowClick?: ((product: Product) => void) | undefined;
}

interface StockStyle {
  bar: string;
  border: string;
  pill: string;
  text: string;
}

const getStockStyle = (qty: number): StockStyle => {
  if (qty > 5) {
    return {
      bar: 'from-emerald-500 via-teal-500 to-cyan-500',
      border: 'border-emerald-200/80 hover:border-emerald-400 dark:border-emerald-900/50',
      pill: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
      text: String(qty),
    };
  }
  if (qty > 0) {
    return {
      bar: 'from-amber-500 via-orange-500 to-yellow-500',
      border: 'border-amber-200/80 hover:border-amber-400 dark:border-amber-900/50',
      pill: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
      text: String(qty),
    };
  }
  return {
    bar: 'from-rose-500 via-red-500 to-pink-500',
    border: 'border-rose-200/80 hover:border-rose-400 dark:border-rose-900/50',
    pill: 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300',
    text: 'نفذ',
  };
};

const ProductCardBody: FC<{ product: Product; stock: StockStyle }> = ({ product, stock }) => {
  const partNumber = (product as { part_number?: string | null }).part_number ?? '';
  const brand = product.brand ?? '';
  const size = product.size ?? '';
  return (
    <div className="flex flex-1 flex-col gap-1.5 p-2 sm:p-3">
      <div className="flex items-center justify-between gap-1">
        <span className={cn('inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 font-mono text-[10px] font-black sm:text-[11px]', stock.pill)}>
          <Package size={10} className="hidden sm:inline" />
          {stock.text}
        </span>
        {brand !== '' && (
          <span className="max-w-[55%] truncate rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
            {brand}
          </span>
        )}
      </div>
      <h4 className="line-clamp-2 text-[11px] font-extrabold leading-snug text-slate-900 dark:text-white sm:text-[13px]">
        {product.name_ar !== '' ? product.name_ar : product.name}
      </h4>
      <div className="flex flex-wrap items-center gap-1">
        {partNumber !== '' && (
          <span className="truncate rounded bg-blue-50 px-1.5 py-0.5 font-mono text-[10px] font-bold text-blue-700 dark:bg-blue-950/50 dark:text-blue-300" dir="ltr">
            {partNumber}
          </span>
        )}
        {size !== '' && (
          <span className="truncate rounded bg-violet-50 px-1.5 py-0.5 font-mono text-[10px] font-bold text-violet-700 dark:bg-violet-950/50 dark:text-violet-300">
            {size}
          </span>
        )}
      </div>
    </div>
  );
};

const ProductCardFooter: FC<{
  product: Product;
  onViewDetails?: ((product: Product) => void) | undefined;
  onEdit?: ((product: Product) => void) | undefined;
  onDeleteRequest?: ((product: Product) => void) | undefined;
}> = ({ product, onViewDetails, onEdit, onDeleteRequest }) => (
  <div
    className="flex items-center justify-between gap-1 border-t border-[var(--app-border)]/70 bg-slate-50/70 px-2 py-1.5 dark:bg-slate-900/50 sm:px-3"
    onClick={e => { e.stopPropagation(); }}
  >
    <div className="min-w-0">
      <span dir="ltr" className="block truncate font-mono text-[11px] font-black text-emerald-700 dark:text-emerald-400 sm:text-sm">
        {formatCurrency(product.selling_price ?? 0, 'SAR')}
      </span>
      <span dir="ltr" className="hidden font-mono text-[10px] font-bold text-slate-500 dark:text-slate-400 sm:block">
        تكلفة: {formatCurrency(product.cost_price, 'SAR')}
      </span>
    </div>
    <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
      {onViewDetails && (
        <button
          type="button"
          onClick={() => { onViewDetails(product); }}
          title="معاينة الصنف"
          className="rounded-md bg-blue-50 p-1 text-blue-600 hover:bg-blue-600 hover:text-white dark:bg-blue-950/40 dark:text-blue-400"
        >
          <Eye size={12} />
        </button>
      )}
      {onEdit && (
        <button
          type="button"
          onClick={() => { onEdit(product); }}
          title="تعديل الصنف"
          className="rounded-md bg-amber-50 p-1 text-amber-600 hover:bg-amber-600 hover:text-white dark:bg-amber-950/40 dark:text-amber-400"
        >
          <Edit size={12} />
        </button>
      )}
      {onDeleteRequest && (
        <button
          type="button"
          onClick={() => { onDeleteRequest(product); }}
          title="حذف الصنف"
          className="rounded-md bg-rose-50 p-1 text-rose-600 hover:bg-rose-600 hover:text-white dark:bg-rose-950/40 dark:text-rose-400"
        >
          <Trash2 size={12} />
        </button>
      )}
    </div>
  </div>
);

const InventoryProductCard: FC<{
  product: Product;
  onViewDetails?: ((product: Product) => void) | undefined;
  onEdit?: ((product: Product) => void) | undefined;
  onDeleteRequest?: ((product: Product) => void) | undefined;
  onRowClick?: ((product: Product) => void) | undefined;
}> = memo(({ product, onViewDetails, onEdit, onDeleteRequest, onRowClick }) => {
  const stock = getStockStyle(product.stock_quantity);
  const activate = (): void => {
    if (onRowClick) onRowClick(product);
    else if (onViewDetails) onViewDetails(product);
  };

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={activate}
      onKeyDown={e => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          activate();
        }
      }}
      className={cn(
        'group flex cursor-pointer flex-col justify-between overflow-hidden rounded-xl border bg-[var(--app-surface)] shadow-xs transition-all hover:-translate-y-0.5 hover:shadow-md',
        stock.border
      )}
    >
      <div className={`h-1.5 w-full bg-gradient-to-l ${stock.bar}`} />
      <ProductCardBody product={product} stock={stock} />
      <ProductCardFooter
        product={product}
        onViewDetails={onViewDetails}
        onEdit={onEdit}
        onDeleteRequest={onDeleteRequest}
      />
    </div>
  );
});
InventoryProductCard.displayName = 'InventoryProductCard';

export const InventoryProductsCardsGrid: FC<InventoryProductsCardsGridProps> = ({
  products,
  onViewDetails,
  onEdit,
  onDeleteRequest,
  onRowClick,
}) => (
  <div className="custom-scrollbar flex-1 overflow-y-auto p-1.5 sm:p-2">
    <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 sm:gap-3">
      {products.map(product => (
        <InventoryProductCard
          key={product.id}
          product={product}
          onViewDetails={onViewDetails}
          onEdit={onEdit}
          onDeleteRequest={onDeleteRequest}
          onRowClick={onRowClick}
        />
      ))}
    </div>
  </div>
);

export default InventoryProductsCardsGrid;
