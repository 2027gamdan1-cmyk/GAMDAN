import React from 'react';
import { Search, Trash2 } from 'lucide-react';
import type { SalesCartItem } from '../../store';

import { EntityInfoDot } from '../../../entity-inspector';
import { CalculatorInput } from '@/ui/common/CalculatorInput';
import { useSalesStore } from '../../store';
import { assessRowMargin } from './marginGuard';

interface InvoiceRowProps {
  item: SalesCartItem;
  index: number;
  showDiscount: boolean;
  onUpdate: (index: number, field: keyof SalesCartItem, value: string | number) => void;
  onKeyDown: (
    e: React.KeyboardEvent<HTMLInputElement>,
    rowIndex: number,
    field: keyof SalesCartItem | 'total'
  ) => void;
  onRemove: (index: number) => void;
  onOpenSearch: (index: number, query: string) => void;
}

type NumberField = 'quantity' | 'price' | 'discount';

interface NumberInputProps {
  value: number;
  field: NumberField;
  index: number;
  onUpdate: InvoiceRowProps['onUpdate'];
  onKeyDown: InvoiceRowProps['onKeyDown'];
  className?: string;
  placeholder: string;
}

const NumberInput: React.FC<NumberInputProps> = ({
  value,
  field,
  index,
  onUpdate,
  onKeyDown,
  className = '',
  placeholder,
}) => (
  <CalculatorInput
    value={value}
    onValueChange={val => {
      onUpdate(index, field, val);
    }}
    onKeyDown={event => {
      onKeyDown(event, index, field);
    }}
    allowNegative={false}
    compact={true}
    data-row-index={index}
    data-col-field={field}
    wrapperClassName="h-full"
    className={`h-full w-full bg-transparent p-2 text-center font-mono text-sm font-bold outline-none max-md:p-1.5 md:text-base ${className}`}
    placeholder={placeholder}
  />
);

interface BranchStockChipsProps {
  warehouses: Array<{ warehouse_id: string; warehouse_name: string; quantity: number }>;
  selectedId: string;
  onSelect: (warehouseId: string) => void;
}

const BranchStockChips: React.FC<BranchStockChipsProps> = ({ warehouses, selectedId, onSelect }) => (
  <div className="flex flex-wrap items-center gap-1 px-3 pb-1.5 max-md:px-1.5">
    <button
      type="button"
      onClick={() => {
        onSelect('');
      }}
      className={`rounded-md border px-1.5 py-0.5 text-[10px] font-bold transition-colors ${
        selectedId === ''
          ? 'border-emerald-400 bg-emerald-50 text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-200'
          : 'border-gray-200 bg-gray-50 text-gray-500 hover:bg-gray-100 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-400'
      }`}
      title="التسليم من مخزن الفرع الحالي"
    >
      الفرع الحالي
    </button>
    {warehouses.map(w => {
      const active = selectedId === w.warehouse_id;
      const inStock = w.quantity > 0;
      const chipCls = active
        ? 'border-indigo-400 bg-indigo-600 text-white shadow-sm'
        : inStock
          ? 'border-indigo-200 bg-indigo-50/70 text-indigo-800 hover:bg-indigo-100 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-200'
          : 'border-slate-200 bg-slate-50 text-slate-400 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-500';
      return (
        <button
          key={w.warehouse_id}
          type="button"
          onClick={() => {
            onSelect(active ? '' : w.warehouse_id);
          }}
          className={`rounded-md border px-1.5 py-0.5 text-[10px] font-bold transition-colors ${chipCls}`}
          title={`تسليم مباشر من ${w.warehouse_name} (المتوفر: ${String(w.quantity)})`}
        >
          {w.warehouse_name}: <span className="font-mono">{String(w.quantity)}</span>
        </button>
      );
    })}
  </div>
);

interface ProductNameCellProps {
  item: SalesCartItem;
  index: number;
  showDiscount: boolean;
  onUpdate: InvoiceRowProps['onUpdate'];
  onKeyDown: InvoiceRowProps['onKeyDown'];
  onOpenSearch: InvoiceRowProps['onOpenSearch'];
}

const ProductNameCell: React.FC<ProductNameCellProps> = ({
  item,
  index,
  showDiscount,
  onUpdate,
  onKeyDown,
  onOpenSearch,
}) => {
  const currency = useSalesStore(s => s.currency);
  const exchangeRate = useSalesStore(s => s.exchangeRate);
  const exchangeOperator = useSalesStore(s => s.exchangeOperator);
  const allWarehouses = item.warehouse_distribution ?? [];
  const showSourceSelector = Boolean(item.productId) && allWarehouses.length > 0;
  const margin = assessRowMargin({
    productId: item.productId,
    quantity: item.quantity,
    price: item.price,
    discount: item.discount,
    costPrice: item.costPrice,
    currency,
    exchangeRate,
    exchangeOperator,
    showDiscount,
  });

  return (
    <td className="border-l p-0 dark:border-slate-800">
      <div className="flex flex-col">
        <div className="group/cell flex items-center gap-1.5 px-3 max-md:px-1.5">
          {item.productId && (
            <EntityInfoDot type="product" id={item.productId} label={item.name} size="xs" />
          )}
          <input
            type="text"
            value={item.name}
            data-row-index={index}
            data-col-field="name"
            onKeyDown={event => {
              onKeyDown(event, index, 'name');
            }}
            onClick={() => {
              onOpenSearch(index, item.name || '');
            }}
            readOnly
            className="flex-1 cursor-pointer bg-transparent py-2.5 text-right text-sm font-bold text-gray-800 outline-none placeholder:text-gray-300 dark:text-slate-100 dark:placeholder:text-slate-600 max-md:py-2"
            placeholder="اختر صنفاً..."
          />
          {margin.status !== 'none' && (
            <span
              title={margin.tooltip}
              className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-black ${margin.badgeClass}`}
            >
              {margin.badgeText}
            </span>
          )}
          <Search
            size={14}
            className="text-gray-400 opacity-0 transition-opacity group-hover/cell:opacity-100 max-md:opacity-100"
          />
        </div>
        {(showSourceSelector || item.sourceWarehouseId) && (
          <BranchStockChips
            warehouses={allWarehouses}
            selectedId={item.sourceWarehouseId || ''}
            onSelect={whId => {
              onUpdate(index, 'sourceWarehouseId', whId);
            }}
          />
        )}
      </div>
    </td>
  );
};

const InvoiceRow: React.FC<InvoiceRowProps> = ({
  item,
  index,
  showDiscount,
  onUpdate,
  onKeyDown,
  onRemove,
  onOpenSearch,
}) => {
  const total = item.quantity * item.price - (showDiscount ? item.discount || 0 : 0);

  const handleTotalChange = (newTotal: number) => {
    const currentQty = item.quantity || 1;
    const discount = showDiscount ? item.discount || 0 : 0;
    if (item.quantity === 0) {
      onUpdate(index, 'quantity', 1);
      onUpdate(index, 'price', newTotal + discount);
    } else {
      const newPrice = Math.max(0, (newTotal + discount) / currentQty);
      onUpdate(index, 'price', Number(newPrice.toFixed(4)));
    }
  };

  return (
    <tr
      data-inspect-type={item.productId ? 'product' : undefined}
      data-inspect-id={item.productId || undefined}
      className="group h-11 transition-colors hover:bg-blue-50/50 dark:hover:bg-blue-900/10 max-md:h-9"
    >
      <td className="border-l p-2 text-center font-mono text-xs font-bold text-gray-400 dark:border-slate-800 dark:text-slate-500 max-md:hidden max-md:p-1">
        {index + 1}
      </td>
      <ProductNameCell
        item={item}
        index={index}
        showDiscount={showDiscount}
        onUpdate={onUpdate}
        onKeyDown={onKeyDown}
        onOpenSearch={onOpenSearch}
      />
      <td className="border-l p-0 dark:border-slate-800">
        <NumberInput
          value={item.quantity}
          field="quantity"
          index={index}
          onUpdate={onUpdate}
          onKeyDown={onKeyDown}
          placeholder="0"
          className="text-gray-900 focus:bg-blue-50 dark:text-white dark:focus:bg-slate-800"
        />
      </td>
      <td className="border-l p-0 dark:border-slate-800">
        <NumberInput
          value={item.price}
          field="price"
          index={index}
          onUpdate={onUpdate}
          onKeyDown={onKeyDown}
          className="text-emerald-600 focus:bg-emerald-50 dark:text-emerald-400 dark:focus:bg-slate-800"
          placeholder="0.00"
        />
      </td>
      {showDiscount && (
        <td className="border-l p-0 dark:border-slate-800">
          <NumberInput
            value={item.discount}
            field="discount"
            index={index}
            onUpdate={onUpdate}
            onKeyDown={onKeyDown}
            className="text-rose-500 focus:bg-rose-50 dark:focus:bg-slate-800"
            placeholder="0"
          />
        </td>
      )}
      <td className="border-l bg-gray-50/50 p-0 dark:border-slate-800 dark:bg-slate-800/30">
        <CalculatorInput
          value={total !== 0 ? Number(total.toFixed(2)) : 0}
          onValueChange={val => {
            handleTotalChange(val);
          }}
          onKeyDown={event => {
            onKeyDown(event, index, 'total');
          }}
          allowNegative={false}
          compact={true}
          data-row-index={index}
          data-col-field="total"
          wrapperClassName="h-full"
          className="h-full w-full bg-transparent p-2 text-left font-mono text-sm font-bold text-gray-900 outline-none transition-colors focus:bg-blue-50 dark:text-white dark:focus:bg-slate-800 max-md:p-1.5 md:text-base"
          placeholder="0.00"
          title="يمكنك تعديل إجمالي الصنف مباشرة أو استخدام العمليات الحسابية (+ - × ÷) وسيتم تعديل سعر الوحدة تلقائياً"
        />
      </td>
      <td className="p-0">
        <button
          onClick={() => {
            onRemove(index);
          }}
          aria-label="حذف السطر"
          className="flex h-full w-full items-center justify-center text-gray-300 transition-all hover:bg-rose-50 hover:text-rose-600 dark:text-slate-600 dark:hover:bg-rose-950/30"
        >
          <Trash2 size={15} />
        </button>
      </td>
    </tr>
  );
};

export default React.memo(InvoiceRow);
