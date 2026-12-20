import type React from 'react';
import { Suspense, lazy, useState } from 'react';
import { getArabicVehicleName, formatVehicleYears } from '../utils/smartPartNamer';
import { usePartInspection } from '../hooks/usePartInspection';
import { usePartsExtractDraft } from '../hooks/usePartsExtractDraft';
import { usePartsGridActions } from '../hooks/usePartsGridActions';
import { useGridInventoryCheck } from '../hooks/grid/useGridInventoryCheck';
import { usePartsExportImport } from '../hooks/usePartsExportImport';
import { NoVehicleSelectedState } from './extract/NoVehicleSelectedState';
import { PartsAddedSuccessAlert } from './extract/PartsAddedSuccessAlert';
const PartIntelligenceModal = lazy(() =>
  import('./PartIntelligenceModal').then(m => ({ default: m.PartIntelligenceModal }))
);
const CreateQuotationModal = lazy(
  () => import('../../sales/components/quotations/CreateQuotationModal')
);
import { PartsGridTable } from './PartsGridTable';
import { QUICK_PARTS_TEMPLATES } from './QuickPartsToolbar';
import { BulkPartsPasteDropzone } from './extract/BulkPartsPasteDropzone';
import { ExtractCommandBar } from './extract/ExtractCommandBar';
import { useFeedbackStore } from '../../feedback/store';
import type { ItemRow } from '../../sales/hooks/useQuotationForm';
import type { ExtractedPart, VehicleInfo } from '../types';

interface PartsExtractTabProps {
  hasVehicle: boolean;
  companyId?: string | undefined;
  vehicle: VehicleInfo | null;
  onSearchPart: (partNumber: string) => Promise<ExtractedPart[]>;
  isSearching: boolean;
  onAdd: (parts: ExtractedPart[]) => Promise<number>;
  onNavigateToInventory?: () => void;
  onNavigateToDecode?: () => void;
  isAdding: boolean;
  canAdd?: boolean;
}

// eslint-disable-next-line max-lines-per-function -- React component composing presentational units + modals; boundary container.
export const PartsExtractTab: React.FC<PartsExtractTabProps> = ({
  hasVehicle,
  companyId,
  vehicle,
  onSearchPart,
  isSearching,
  onAdd,
  onNavigateToInventory,
  onNavigateToDecode,
  isAdding,
  canAdd,
}) => {
  const { showToast } = useFeedbackStore();
  const {
    isIntelligenceOpen,
    setIsIntelligenceOpen,
    isIntelligenceLoading,
    activeIntelligence,
    handleDeepInspectPart,
  } = usePartInspection();

  const { rows, setRows, customVehicleTemplate, setCustomVehicleTemplate, clearAllDraft } =
    usePartsExtractDraft(companyId, vehicle);

  const selectedRows = rows.filter(r => r.selected === true);
  const { matchesByRowId, existingSelectedCount, newSelectedCount } = useGridInventoryCheck(
    companyId,
    rows
  );
  const [lastAddedCount, setLastAddedCount] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCatalogId, setSelectedCatalogId] = useState('megazip');
  const [isQuotationModalOpen, setIsQuotationModalOpen] = useState(false);
  const [rawBulkPartsText, setRawBulkPartsText] = useState('');
  const [isBulkPasteOpen, setIsBulkPasteOpen] = useState(false);

  const {
    updateRow,
    addRow,
    deleteRow,
    duplicateRow,
    toggleSelectAll,
    applyGeneralizationToAllRows,
    resetTemplateToSmartDefault,
    handleApplyBulkParts,
    handleAddAlternativeToGrid,
    handleAddAllAlternativesToGrid,
    handleSearchMegazip,
    handleSaveToInventory,
  } = usePartsGridActions({
    vehicle,
    rows,
    setRows,
    customVehicleTemplate,
    setCustomVehicleTemplate,
    activeIntelligence,
    companyId,
    onSearchPart,
    onAdd,
    handleDeepInspectPart,
    clearAllDraft,
    setLastAddedCount,
  });

  const {
    fileInputRef,
    isExporting,
    isImporting,
    handleExportExcel,
    handleFileImport,
    handleCopyWhatsAppMemo,
    handleClearAllRows,
  } = usePartsExportImport({
    vehicle,
    rows,
    selectedRows,
    setRows,
    clearAllDraft,
  });

  if (!hasVehicle || !vehicle) {
    return <NoVehicleSelectedState onNavigateToDecode={onNavigateToDecode} />;
  }

  const { makeAr, modelAr } = getArabicVehicleName(vehicle);
  const years = formatVehicleYears(vehicle);
  const allSelected = rows.length > 0 && rows.every(r => r.selected === true);

  const quotationInitialItems: ItemRow[] = selectedRows.map(r => {
    let desc =
      (r.description ?? '').trim() !== ''
        ? (r.description ?? '').trim()
        : r.baseName.trim() !== ''
          ? r.baseName.trim()
          : 'قطعة غيار';
    const partNo = r.partNumber.trim();
    if (partNo.length > 0) desc = `${desc} (${partNo})`;
    const sizeSpec = r.sizeSpec?.trim() ?? '';
    if (sizeSpec.length > 0) desc = `${desc} - ${sizeSpec}`;
    return {
      productId: '',
      description: desc,
      quantity: 1,
      unitPrice: r.salePrice ?? 0,
      discountPercent: 0,
    };
  });

  return (
    <div className="font-cairo space-y-4">
      <input
        ref={fileInputRef}
        type="file"
        accept=".xlsx, .xls, .csv"
        className="hidden"
        onChange={e => {
          void handleFileImport(e);
        }}
      />

      {lastAddedCount !== null && (
        <PartsAddedSuccessAlert
          lastAddedCount={lastAddedCount}
          onNavigateToInventory={onNavigateToInventory}
          onDismiss={() => {
            setLastAddedCount(null);
          }}
        />
      )}

      <ExtractCommandBar
        searchQuery={searchQuery}
        onSearchQueryChange={setSearchQuery}
        selectedCatalogId={selectedCatalogId}
        onCatalogChange={setSelectedCatalogId}
        isSearching={isSearching}
        onSearch={() => {
          void handleSearchMegazip(searchQuery, selectedCatalogId);
        }}
        vehicle={vehicle}
        onAddRow={() => {
          addRow();
        }}
        isBulkPasteOpen={isBulkPasteOpen}
        onToggleBulkPaste={() => {
          setIsBulkPasteOpen(prev => !prev);
        }}
        selectedCount={selectedRows.length}
        rowsCount={rows.length}
        onOpenQuotation={() => {
          if (selectedRows.length === 0) {
            showToast('يرجى تحديد قطعة واحدة على الأقل لإنشاء عرض السعر', 'warning');
            return;
          }
          setIsQuotationModalOpen(true);
        }}
        onImportClick={() => {
          fileInputRef.current?.click();
        }}
        onExport={() => {
          void handleExportExcel();
        }}
        onCopyWhatsApp={() => {
          void handleCopyWhatsAppMemo();
        }}
        isImporting={isImporting}
        isExporting={isExporting}
        templates={QUICK_PARTS_TEMPLATES}
        onAddFromTemplate={tmpl => {
          addRow(tmpl);
        }}
        customVehicleTemplate={customVehicleTemplate}
        onTemplateChange={setCustomVehicleTemplate}
        onApplyGeneralization={() => {
          applyGeneralizationToAllRows();
        }}
        onResetTemplate={resetTemplateToSmartDefault}
        onClearDraft={handleClearAllRows}
      />

      {isBulkPasteOpen && (
        <BulkPartsPasteDropzone
          isOpen={isBulkPasteOpen}
          onToggle={() => {
            setIsBulkPasteOpen(prev => !prev);
          }}
          rawText={rawBulkPartsText}
          onTextChange={setRawBulkPartsText}
          onApply={() => {
            handleApplyBulkParts(rawBulkPartsText, () => {
              setRawBulkPartsText('');
              setIsBulkPasteOpen(false);
            });
          }}
        />
      )}

      <PartsGridTable
        rows={rows}
        allSelected={allSelected}
        onToggleSelectAll={toggleSelectAll}
        onUpdateRow={updateRow}
        onDuplicateRow={duplicateRow}
        onDeleteRow={deleteRow}
        onInspectPart={q => {
          void handleDeepInspectPart(q, vehicle, selectedCatalogId);
        }}
        selectedRows={selectedRows}
        onAddRow={() => {
          addRow();
        }}
        onSaveToInventory={() => {
          void handleSaveToInventory(selectedRows);
        }}
        canAdd={canAdd}
        isAdding={isAdding}
        vehicle={vehicle}
        customVehicleTemplate={customVehicleTemplate}
        matchesByRowId={matchesByRowId}
        existingSelectedCount={existingSelectedCount}
        newSelectedCount={newSelectedCount}
      />

      {isIntelligenceOpen && (
        <Suspense fallback={null}>
          <PartIntelligenceModal
            isOpen={isIntelligenceOpen}
            onClose={() => {
              setIsIntelligenceOpen(false);
            }}
            intelligence={activeIntelligence}
            isLoading={isIntelligenceLoading}
            onAddAlternativeToGrid={handleAddAlternativeToGrid}
            onAddAllAlternativesToGrid={handleAddAllAlternativesToGrid}
          />
        </Suspense>
      )}

      {isQuotationModalOpen && (
        <Suspense fallback={null}>
          <CreateQuotationModal
            onClose={() => {
              setIsQuotationModalOpen(false);
            }}
            onSuccess={() => {
              showToast('تم إنشاء وحفظ عرض السعر بنجاح! 📄', 'success');
              setIsQuotationModalOpen(false);
            }}
            initialItems={quotationInitialItems}
            initialNotes={`عرض سعر قطع غيار سيارة: ${makeAr} ${modelAr} ${years}`}
          />
        </Suspense>
      )}
    </div>
  );
};
