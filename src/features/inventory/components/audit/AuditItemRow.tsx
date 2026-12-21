import React from 'react';
import { Trash2, CheckCircle2, Clock } from 'lucide-react';
import { formatNumberDisplay, cn } from '../../../../core/utils';
import { parseCountedInput } from '../../utils/auditQuantity';

export interface AuditItemTarget {
  id?: string;
  productId: string;
  name?: string;
}

export interface AuditItemRowProduct {
  id?: string | null;
  name?: string | null;
  name_ar?: string | null;
  sku?: string | null;
  part_number?: string | null;
  brand?: string | null;
  size?: string | null;
  category?: string | null;
}

export interface AuditItemRowProps {
  rowIndex: number;
  productId: string;
  rowItemId?: string | undefined;
  product: AuditItemRowProduct;
  expectedQty: number;
  countedQty: number | null;
  isCompleted: boolean;
  isHighlighted: boolean;
  showActions: boolean;
  onRemoveItem?: ((target: AuditItemTarget) => void) | undefined;
  onQuantityChange?: ((productId: string, quantity: number | null) => void) | undefined;
  onFocusChange?: ((productId: string | null) => void) | undefined;
  onSave?: (() => void) | undefined;
}

/**
 * صف جرد متحكَّم به بالكامل بمفتاح `product_id` (صفر اعتماد على الفهارس أو `defaultValue`).
 * - يحمي القيمة أثناء التركيز (`isFocusedRef`) لمنع القفز أو فقدان الأرقام.
 * - يحرس `validity.badInput` لمنع تفريغ الكمية عند كتابة نص رقمي غير مكتمل (P2-2).
 * - يبلغ الجدول بتركيز الصف لحمايته من الاختفاء تحت فلاتر الحالة أثناء الكتابة (P2-1).
 */
export const AuditItemRow = React.memo<AuditItemRowProps>(
  ({
    rowIndex,
    productId,
    rowItemId,
    product,
    expectedQty,
    countedQty,
    isCompleted,
    isHighlighted,
    showActions,
    onRemoveItem,
    onQuantityChange,
    onFocusChange,
    onSave,
  }) => {
    const inputRef = React.useRef<HTMLInputElement | null>(null);
    const rowRef = React.useRef<HTMLTableRowElement | null>(null);
    const isFocusedRef = React.useRef(false);
    const [draftText, setDraftText] = React.useState<string>(
      countedQty === null ? '' : String(countedQty)
    );

    React.useEffect(() => {
      if (isFocusedRef.current) return;
      const nextText = countedQty === null ? '' : String(countedQty);
      setDraftText(prev => (prev === nextText ? prev : nextText));
    }, [countedQty]);

    React.useEffect(() => {
      if (!isHighlighted) return;
      rowRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      if (!isCompleted && inputRef.current) {
        inputRef.current.focus();
        inputRef.current.select();
      }
    }, [isHighlighted, isCompleted]);

    const displayName = product.name_ar || product.name || 'بدون اسم';
    const isCounted = countedQty !== null;
    const diff = countedQty === null ? null : countedQty - expectedQty;

    return (
      <tr
        ref={rowRef}
        className={cn(
          'transition-colors duration-200',
          isHighlighted && 'bg-blue-50/70 ring-2 ring-inset ring-blue-500 dark:bg-blue-950/40',
          !isHighlighted && !isCounted && 'bg-amber-50/30 dark:bg-amber-900/5',
          !isHighlighted && diff !== null && diff !== 0
            ? diff > 0
              ? 'bg-emerald-50/40 dark:bg-emerald-900/10'
              : 'bg-rose-50/40 dark:bg-rose-900/10'
            : !isHighlighted && isCounted
              ? 'hover:bg-gray-50/50 dark:hover:bg-slate-800/30'
              : ''
        )}
      >
        <td className="border-l p-2 text-center font-mono text-[10px] text-gray-400 dark:border-slate-800 dark:text-slate-500 sm:p-3">
          {rowIndex + 1}
        </td>
        <td className="max-w-[140px] border-l p-2 dark:border-slate-800 sm:max-w-none sm:p-3">
          <div className="flex items-center gap-1.5 sm:gap-2">
            {isCounted ? (
              <CheckCircle2 size={12} className="shrink-0 text-emerald-500" />
            ) : (
              <Clock size={12} className="shrink-0 animate-pulse text-amber-400" />
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-black leading-tight text-gray-900 dark:text-slate-100 sm:text-sm">
                {displayName}
              </p>
              <div className="mt-0.5 flex flex-wrap items-center gap-1">
                {product.part_number && (
                  <span className="rounded bg-blue-50 px-1 font-mono text-[10px] font-black uppercase tracking-tighter text-blue-600 dark:bg-blue-900/30 dark:text-blue-300 sm:hidden">
                    #{product.part_number}
                  </span>
                )}
                {product.brand && (
                  <span className="text-[10px] font-bold uppercase text-blue-500 dark:text-blue-400">
                    {product.brand}
                  </span>
                )}
              </div>
            </div>
          </div>
        </td>
        <td className="hidden border-l p-3 text-center font-mono font-bold text-gray-600 dark:border-slate-800 dark:text-slate-400 md:table-cell">
          <span
            className={cn(
              !product.part_number &&
                'text-[10px] font-normal italic text-gray-400 dark:text-slate-600'
            )}
          >
            {product.part_number || 'غير متوفر'}
          </span>
        </td>
        <td className="hidden border-l p-3 text-center font-mono font-bold text-gray-500 dark:border-slate-800 dark:text-slate-400 lg:table-cell">
          {product.size || '—'}
        </td>
        <td className="hidden border-l p-3 text-center dark:border-slate-800 lg:table-cell">
          <span className="rounded-full bg-teal-50 px-2 py-0.5 text-[10px] font-bold text-teal-600 dark:bg-teal-900/20 dark:text-teal-400">
            {product.category || 'عام'}
          </span>
        </td>
        <td className="border-l bg-blue-50/30 p-2 text-center font-mono text-sm font-black text-blue-600 dark:border-slate-800 dark:bg-blue-900/5 dark:text-blue-400 sm:p-3 sm:text-lg">
          {formatNumberDisplay(expectedQty)}
        </td>
        <td className="border-l bg-emerald-50/20 p-1 text-center dark:border-slate-800 dark:bg-emerald-900/5 sm:p-2">
          {isCompleted ? (
            <div className="py-1 text-center sm:py-2">
              <span className="font-mono text-base font-black text-emerald-600 dark:text-emerald-400 sm:text-2xl">
                {countedQty === null ? '—' : formatNumberDisplay(countedQty)}
              </span>
            </div>
          ) : (
            <input
              ref={inputRef}
              type="number"
              min={0}
              inputMode="numeric"
              data-audit-product-id={productId}
              aria-label={`الكمية الفعلية للصنف ${displayName}`}
              value={draftText}
              onFocus={() => {
                isFocusedRef.current = true;
                onFocusChange?.(productId);
              }}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
                if (e.currentTarget.validity.badInput) return;
                const raw = e.target.value;
                if (raw.trim().startsWith('-')) return;
                setDraftText(raw);
                const parsed = parseCountedInput(raw);
                if (onQuantityChange && productId) {
                  onQuantityChange(productId, parsed);
                }
              }}
              onBlur={() => {
                isFocusedRef.current = false;
                onFocusChange?.(null);
                const rawParsed = parseCountedInput(draftText);
                const parsed = rawParsed !== null && rawParsed < 0 ? 0 : rawParsed;
                setDraftText(parsed === null ? '' : String(parsed));
                if (onQuantityChange && productId && parsed !== countedQty) {
                  onQuantityChange(productId, parsed);
                }
                if (onSave) onSave();
              }}
              onKeyDown={e => {
                if (e.key === '-') {
                  e.preventDefault();
                  return;
                }
                if (e.key === 'Enter') {
                  (e.target as HTMLInputElement).blur();
                }
              }}
              className="h-10 w-full rounded-lg border border-emerald-200 bg-white text-center font-mono text-base font-black text-gray-900 shadow-sm outline-none transition-all focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 dark:border-emerald-900/50 dark:bg-slate-950 dark:text-white sm:h-14 sm:rounded-xl sm:text-2xl"
              placeholder="—"
            />
          )}
        </td>
        <td
          className={cn(
            'border-l p-2 text-center font-mono text-sm font-black dark:border-slate-800 sm:p-3 sm:text-lg',
            diff === null
              ? 'text-gray-400 dark:text-slate-600'
              : diff > 0
                ? 'text-emerald-600 dark:text-emerald-400'
                : diff < 0
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-gray-500 dark:text-slate-400'
          )}
        >
          {diff !== null ? (diff > 0 ? `+${diff}` : diff) : '—'}
        </td>
        {showActions && onRemoveItem && (
          <td className="p-3 text-center">
            <button
              type="button"
              onClick={() => {
                onRemoveItem({
                  ...(rowItemId ? { id: rowItemId } : {}),
                  productId,
                  name: displayName,
                });
              }}
              className="rounded-lg border border-transparent p-1.5 text-rose-500 transition-all hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 active:scale-95 dark:hover:border-rose-900/40 dark:hover:bg-rose-900/20"
              title="إزالة من الجلسة"
              aria-label={`إزالة ${displayName} من الجلسة`}
            >
              <Trash2 size={14} />
            </button>
          </td>
        )}
      </tr>
    );
  }
);

AuditItemRow.displayName = 'AuditItemRow';
