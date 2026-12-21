/**
 * مساحة عمل جلسة الجرد: الإحصاءات + مرشّحات التصنيف والحالة + جدول الأصناف.
 */
import type { ComponentProps, ReactElement } from 'react';
import AuditStats from './AuditStats';
import AuditItemsTable, { type AuditItemTarget, type AuditStatusFilter } from './AuditItemsTable';
import { AuditCategoryFilterBar } from './AuditCategoryFilterBar';
import { AuditStatusFilterBar } from './AuditStatusFilterBar';

type StatsModel = ComponentProps<typeof AuditStats>['stats'];
type SessionModel = ComponentProps<typeof AuditStats>['session'];
type CategoriesModel = ComponentProps<typeof AuditCategoryFilterBar>['categories'];

export interface AuditSessionWorkspaceProps {
  stats: StatsModel;
  session: SessionModel;
  categories: CategoriesModel;
  selectedCategory: string | null;
  onSelectCategory: (category: string | null) => void;
  statusFilter: AuditStatusFilter;
  onSelectStatusFilter: (status: AuditStatusFilter) => void;
  items: ComponentProps<typeof AuditItemsTable>['items'];
  quantitiesByProductId?: ComponentProps<typeof AuditItemsTable>['quantitiesByProductId'];
  highlightedProductId?: ComponentProps<typeof AuditItemsTable>['highlightedProductId'];
  debouncedFilter: string;
  isCompleted: boolean;
  onRemoveItem: (target: AuditItemTarget) => void;
  onQuantityChange?: (productId: string, quantity: number | null) => void;
  onSave: () => void;
  onBackgroundClick: () => void;
}

export const AuditSessionWorkspace = ({
  stats,
  session,
  categories,
  selectedCategory,
  onSelectCategory,
  statusFilter,
  onSelectStatusFilter,
  items,
  quantitiesByProductId,
  highlightedProductId,
  debouncedFilter,
  isCompleted,
  onRemoveItem,
  onQuantityChange,
  onSave,
  onBackgroundClick,
}: AuditSessionWorkspaceProps): ReactElement => (
  <div
    className="custom-scrollbar flex-1 overflow-y-auto p-4 pb-16"
    onClick={onBackgroundClick}
    onKeyDown={event => {
      if (event.key === 'Escape') onBackgroundClick();
    }}
    role="presentation"
  >
    <div className="mx-auto max-w-[1600px] space-y-4">
      <AuditStats stats={stats} session={session} />
      <div className="space-y-2">
        <AuditCategoryFilterBar
          categories={categories}
          selectedCategory={selectedCategory}
          onSelectCategory={onSelectCategory}
        />
        <AuditStatusFilterBar
          statusFilter={statusFilter}
          onSelectStatusFilter={onSelectStatusFilter}
          stats={stats}
        />
      </div>
      <AuditItemsTable
        items={items}
        quantitiesByProductId={quantitiesByProductId}
        highlightedProductId={highlightedProductId}
        filter={debouncedFilter}
        category={selectedCategory}
        statusFilter={statusFilter}
        isCompleted={isCompleted}
        onRemoveItem={onRemoveItem}
        onQuantityChange={onQuantityChange}
        onSave={onSave}
      />
    </div>
  </div>
);

export default AuditSessionWorkspace;
