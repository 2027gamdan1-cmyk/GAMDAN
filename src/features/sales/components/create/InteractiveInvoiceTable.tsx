import React, { useEffect, useRef, useState, useCallback, lazy, Suspense } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useSalesStore, type SalesCartItem } from '../../store';
import { useDiscountStore } from '../../../settings/taxDiscountStore';
import type { Product } from '../../../inventory/types';
import { Plus } from 'lucide-react';
import {
  TableSettingsButton,
  useTableCustomization,
} from '@/ui/table-settings/TableSettingsButton';
import { cn } from '../../../../core/utils';
import { logger } from '../../../../core/utils/logger';
import { STORAGE_KEYS } from '../../../../core/constants';
import {
  focusGridCell,
  focusGridCellAfterRender,
  shouldNavigateHorizontally,
} from '../../../../core/utils/gridKeyboardNav';
import InvoiceRow from './InvoiceRow';

const ProductSelectionModal = lazy(() => import('./ProductSelectionModal'));

const DEFAULT_INVOICE_ROWS = 5;

const InteractiveInvoiceTable: React.FC = () => {
  const {
    items,
    warehouseId,
    currency,
    initializeItems,
    setProductForRow,
    addItem,
    updateItem,
    removeItem,
    showDiscount,
    toggleColumn,
  } = useSalesStore();

  // ضمان وجود 5 صفوف افتراضية جاهزة للإدخال عند فتح فاتورة جديدة أو بعد تصفير السلة
  useEffect(() => {
    if (items.length === 0) {
      initializeItems(DEFAULT_INVOICE_ROWS);
    }
  }, [items.length, initializeItems]);

  const tableRef = useRef<HTMLTableElement>(null);
  const [searchParams, setSearchParams] = useSearchParams();
  const [modalState, setModalState] = useState<{
    isOpen: boolean;
    rowIndex: number;
    query: string;
  }>({
    isOpen: false,
    rowIndex: 0,
    query: '',
  });

  // Column Resizing Logic
  const initialWidths = (() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.INVOICE_COL_WIDTHS);
      return saved
        ? JSON.parse(saved)
        : {
            index: 40,
            description: 350,
            quantity: 100,
            price: 120,
            discount: 100,
            total: 140,
          };
    } catch {
      return { index: 40, description: 350, quantity: 100, price: 120, discount: 100, total: 140 };
    }
  })();

  const [colWidths, setColWidths] = useState<Record<string, number>>(initialWidths);
  const colWidthsRef = useRef(colWidths);
  colWidthsRef.current = colWidths;

  const resizingRef = useRef<{ field: string; startX: number; startWidth: number } | null>(null);

  const onMouseDown = (e: React.MouseEvent, field: string) => {
    resizingRef.current = {
      field,
      startX: e.pageX,
      startWidth: colWidthsRef.current[field],
    };
    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('mouseup', onMouseUp);
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
  };

  const onMouseMove = useCallback((e: MouseEvent) => {
    if (!resizingRef.current) return;
    const { field, startX, startWidth } = resizingRef.current;
    const delta = e.pageX - startX;
    setColWidths(prev => ({
      ...prev,
      [field]: Math.max(50, startWidth + delta),
    }));
  }, []);

  const onMouseUp = useCallback(() => {
    resizingRef.current = null;
    document.removeEventListener('mousemove', onMouseMove);
    document.removeEventListener('mouseup', onMouseUp);
    document.body.style.cursor = '';
    document.body.style.userSelect = '';
    try {
      localStorage.setItem(STORAGE_KEYS.INVOICE_COL_WIDTHS, JSON.stringify(colWidthsRef.current));
    } catch (err) {
      logger.warn('InteractiveInvoiceTable', 'Failed to persist column widths', err);
    }
  }, [onMouseMove]);

  const handleOpenSearch = useCallback((index: number, query = '') => {
    setModalState({ isOpen: true, rowIndex: index, query });
  }, []);

  // Listen to global shortcut trigger or URL action to open Product Selection Explorer
  useEffect(() => {
    const handleTriggerExplorer = () => {
      setModalState(prev => {
        if (prev.isOpen) {
          return { ...prev, isOpen: false };
        }
        // استهداف أول صف فارغ (الصف الأول عند فتح فاتورة جديدة) بدلاً من آخر صف (الصف الخامس)
        const currentItems = useSalesStore.getState().items;
        const firstEmptyIdx = currentItems.findIndex(
          item => !item.productId && item.name.trim().length === 0
        );
        const targetRow = firstEmptyIdx !== -1 ? firstEmptyIdx : currentItems.length;
        return { isOpen: true, rowIndex: targetRow, query: '' };
      });
    };

    if (searchParams.get('action') === 'explore-products') {
      handleTriggerExplorer();
      setSearchParams(
        prev => {
          const next = new URLSearchParams(prev);
          next.delete('action');
          return next;
        },
        { replace: true }
      );
    }

    window.addEventListener('alzhra-open-product-selection', handleTriggerExplorer);
    return () => {
      window.removeEventListener('alzhra-open-product-selection', handleTriggerExplorer);
    };
  }, [searchParams, setSearchParams]);

  const handleProductSelect = (product: Product) => {
    setProductForRow(modalState.rowIndex, product);
    setModalState(prev => ({ ...prev, isOpen: false }));

    // Auto-focus quantity after selection
    setTimeout(() => {
      const nextCell =
        tableRef.current?.querySelector<HTMLInputElement>(
          `[data-row-index="${modalState.rowIndex}"][data-col-field="quantity"]`
        ) ?? null;
      nextCell?.focus();
      nextCell?.select();
    }, 50);
  };

  const handleKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement>,
    rowIndex: number,
    field: keyof SalesCartItem | 'total'
  ) => {
    if (!tableRef.current) return;

    if (
      field === 'name' &&
      (e.key === 'Enter' || (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey))
    ) {
      e.preventDefault();
      handleOpenSearch(rowIndex, e.key.length === 1 ? e.key : '');
      return;
    }

    const navigationFields: Array<keyof SalesCartItem | 'total'> = ['name', 'quantity', 'price'];
    if (showDiscount) navigationFields.push('discount');
    navigationFields.push('total');

    const colIndex = navigationFields.indexOf(field);

    const moveFocus = (row: number, colField: keyof SalesCartItem | 'total') => {
      focusGridCell(tableRef.current, row, colField);
    };

    const moveFocusNewRow = (row: number, colField: keyof SalesCartItem | 'total') => {
      focusGridCellAfterRender(() => tableRef.current, row, colField);
    };

    const target = e.target as HTMLInputElement;

    switch (e.key) {
      case 'ArrowUp':
        e.preventDefault();
        moveFocus(Math.max(0, rowIndex - 1), field);
        break;

      case 'ArrowDown':
        e.preventDefault();
        if (rowIndex === items.length - 1) {
          addItem();
          moveFocusNewRow(rowIndex + 1, 'name');
        } else {
          moveFocus(rowIndex + 1, field);
        }
        break;

      case 'ArrowLeft':
        // In RTL: Left arrow navigates forward (name -> quantity -> price -> discount -> total)
        if (shouldNavigateHorizontally(target, 'ArrowLeft', e)) {
          e.preventDefault();
          if (colIndex < navigationFields.length - 1) {
            moveFocus(rowIndex, navigationFields[colIndex + 1]);
          } else if (rowIndex === items.length - 1) {
            addItem();
            moveFocusNewRow(rowIndex + 1, 'name');
          } else {
            moveFocus(rowIndex + 1, navigationFields[0]);
          }
        }
        break;

      case 'ArrowRight':
        // In RTL: Right arrow navigates backward (total -> discount -> price -> quantity -> name)
        if (shouldNavigateHorizontally(target, 'ArrowRight', e)) {
          e.preventDefault();
          if (colIndex > 0) {
            moveFocus(rowIndex, navigationFields[colIndex - 1]);
          } else if (rowIndex > 0) {
            moveFocus(rowIndex - 1, navigationFields[navigationFields.length - 1]);
          }
        }
        break;

      case 'Enter':
        e.preventDefault();
        if (colIndex < navigationFields.length - 1) {
          moveFocus(rowIndex, navigationFields[colIndex + 1]);
        } else if (rowIndex === items.length - 1) {
          addItem();
          moveFocusNewRow(rowIndex + 1, 'name');
        } else {
          moveFocus(rowIndex + 1, navigationFields[0]);
        }
        break;

      case 'Tab':
        e.preventDefault();
        const nextColIndex = e.shiftKey ? colIndex - 1 : colIndex + 1;
        if (nextColIndex >= 0 && nextColIndex < navigationFields.length) {
          moveFocus(rowIndex, navigationFields[nextColIndex]);
        } else if (!e.shiftKey && rowIndex === items.length - 1) {
          addItem();
          moveFocusNewRow(rowIndex + 1, 'name');
        } else if (!e.shiftKey) {
          moveFocus(rowIndex + 1, navigationFields[0]);
        } else if (e.shiftKey && rowIndex > 0) {
          moveFocus(rowIndex - 1, navigationFields[navigationFields.length - 1]);
        }
        break;

      default:
        return;
    }
  };

  const { containerProps: invoiceTableCustomProps } = useTableCustomization('sales.create_invoice');

  return (
    <div
      className="flex flex-col overflow-hidden bg-[var(--app-surface)]"
      {...invoiceTableCustomProps}
    >
      {/* Table Toolbar */}
      <div className="flex items-center justify-between border-y bg-gray-50 p-1.5 dark:border-slate-800 dark:bg-slate-950">
        <div className="flex items-center gap-2 px-2">
          <div className="h-2 w-2 animate-pulse rounded-full bg-emerald-400"></div>
          <span className="text-xs font-bold uppercase tracking-wider text-gray-700 dark:text-slate-300">
            محتويات الفاتورة
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <TableSettingsButton
            tableId="sales.create_invoice"
            tableTitle="جدول فاتورة المبيعات"
            compact
          />
          <div className="flex rounded-lg border bg-gray-100 p-0.5 dark:border-slate-800 dark:bg-slate-800">
            {useDiscountStore.getState().discountEnabled && (
              <button
                onClick={() => {
                  toggleColumn('showDiscount');
                }}
                className={cn(
                  'rounded-md px-3 py-1 text-xs font-bold uppercase transition-all',
                  showDiscount
                    ? 'bg-white text-blue-600 shadow-sm dark:bg-slate-700'
                    : 'text-gray-400'
                )}
              >
                خصم
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Main Grid */}
      <div className="custom-scrollbar scroll-x-hint overflow-x-auto max-md:-mx-1">
        <table
          ref={tableRef}
          className="w-full min-w-[680px] table-fixed border-collapse max-md:min-w-[540px]"
        >
          <thead>
            <tr className="bg-gray-50/80 text-right text-xs font-bold uppercase tracking-wider text-gray-700 dark:bg-slate-800/40 dark:text-slate-200">
              <th
                style={{ width: colWidths.index }}
                className="relative border-b border-l p-2.5 text-center dark:border-slate-800 max-md:hidden max-md:p-1"
              >
                #
              </th>
              <th
                style={{ width: colWidths.description }}
                className="group relative border-b border-l p-2.5 dark:border-slate-800 max-md:!w-[42%] max-md:p-1.5"
              >
                وصف الصنف
                <div
                  onMouseDown={e => {
                    onMouseDown(e, 'description');
                  }}
                  className="absolute left-0 top-0 z-20 h-full w-1 cursor-col-resize transition-colors hover:w-1.5 hover:bg-blue-500/50 active:bg-blue-600"
                ></div>
              </th>
              <th
                style={{ width: colWidths.quantity }}
                className="group relative border-b border-l p-2.5 text-center dark:border-slate-800 max-md:!w-[15%] max-md:p-1"
              >
                الكمية
                <div
                  onMouseDown={e => {
                    onMouseDown(e, 'quantity');
                  }}
                  className="absolute left-0 top-0 z-20 h-full w-1 cursor-col-resize transition-colors hover:w-1.5 hover:bg-blue-500/50 active:bg-blue-600"
                ></div>
              </th>
              <th
                style={{ width: colWidths.price }}
                className="group relative border-b border-l p-2.5 text-center dark:border-slate-800 max-md:!w-[18%] max-md:p-1"
              >
                <div className="flex items-center justify-center gap-1">
                  <span>سعر الوحدة</span>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-black ${
                      currency === 'YER'
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300'
                        : 'bg-blue-100 text-blue-800 dark:bg-blue-950/80 dark:text-blue-300'
                    }`}
                  >
                    ({currency === 'YER' ? 'ر.ي' : 'ر.س'})
                  </span>
                </div>
                <div
                  onMouseDown={e => {
                    onMouseDown(e, 'price');
                  }}
                  className="absolute left-0 top-0 z-20 h-full w-1 cursor-col-resize transition-colors hover:w-1.5 hover:bg-blue-500/50 active:bg-blue-600"
                ></div>
              </th>
              {showDiscount && (
                <th
                  style={{ width: colWidths.discount }}
                  className="group relative border-b border-l p-2.5 text-center dark:border-slate-800 max-md:!w-[15%] max-md:p-1"
                >
                  الخصم
                  <div
                    onMouseDown={e => {
                      onMouseDown(e, 'discount');
                    }}
                    className="absolute left-0 top-0 z-20 h-full w-1 cursor-col-resize transition-colors hover:w-1.5 hover:bg-blue-500/50 active:bg-blue-600"
                  ></div>
                </th>
              )}

              <th
                style={{ width: colWidths.total }}
                className="group relative border-b p-2.5 text-left dark:border-slate-800 max-md:!w-[18%] max-md:p-1"
              >
                الإجمالي
                <div
                  onMouseDown={e => {
                    onMouseDown(e, 'total');
                  }}
                  className="absolute left-0 top-0 z-20 h-full w-1 cursor-col-resize transition-colors hover:w-1.5 hover:bg-blue-500/50 active:bg-blue-600"
                ></div>
              </th>
              <th className="w-10 border-b p-2.5 text-center dark:border-slate-800 max-md:w-8 max-md:p-1"></th>
            </tr>
          </thead>
          <tbody className="divide-y dark:divide-slate-800">
            {items.map((item: SalesCartItem, index: number) => (
              <InvoiceRow
                key={item.id}
                item={item}
                index={index}
                showDiscount={showDiscount}
                onUpdate={updateItem}
                onRemove={removeItem}
                onKeyDown={handleKeyDown}
                onOpenSearch={handleOpenSearch}
              />
            ))}
          </tbody>
        </table>
      </div>

      <button
        onClick={addItem}
        className="flex w-full items-center justify-center gap-2 border-t bg-gray-50 py-2 text-[10px] font-bold uppercase tracking-widest text-gray-500 transition-all hover:bg-gray-100 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-400 dark:hover:bg-slate-800 max-md:py-1.5"
      >
        <Plus size={14} strokeWidth={3} /> إضافة سطر
      </button>

      {modalState.isOpen && (
        <Suspense fallback={null}>
          <ProductSelectionModal
            isOpen={modalState.isOpen}
            onClose={() => {
              setModalState(prev => ({ ...prev, isOpen: false }));
            }}
            onSelect={handleProductSelect}
            initialQuery={modalState.query}
            warehouseId={warehouseId}
          />
        </Suspense>
      )}
    </div>
  );
};

export default InteractiveInvoiceTable;
