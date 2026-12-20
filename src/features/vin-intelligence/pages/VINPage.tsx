import type React from 'react';
import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ScanLine, PackageSearch, PackagePlus, Bookmark, Car, RotateCcw } from 'lucide-react';
import MicroHeader from '../../../ui/base/MicroHeader';
import { useTranslation } from '../../../lib/hooks/useTranslation';
import { useAuthStore } from '../../auth/store';
import { useVinIntelligence } from '../hooks/useVinIntelligence';
import { VinDecodeTab } from '../components/VinDecodeTab';
import { safeParseVehicleInfo } from '../utils/vehicleGuard';
import { getArabicVehicleName, formatVehicleYears } from '../utils/smartPartNamer';
import { validateVin } from '../utils/vinValidator';
import type { VinDecodeMode } from '../types';

const InventoryMatchTab = lazy(() =>
  import('../components/InventoryMatchTab').then(m => ({ default: m.InventoryMatchTab }))
);
const PartsExtractTab = lazy(() =>
  import('../components/PartsExtractTab').then(m => ({ default: m.PartsExtractTab }))
);
const VinsTab = lazy(() => import('../components/VinsTab').then(m => ({ default: m.VinsTab })));

/* eslint-disable max-lines-per-function, complexity -- page composing four feature tabs; the ceilings are not applicable to a page boundary. */
const VINPage: React.FC = () => {
  const { t } = useTranslation();
  const { user } = useAuthStore();
  const [searchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState('decode');
  const handledQueryVinRef = useRef<string | null>(null);

  const vin = useVinIntelligence(user?.company_id, user?.id);
  const queryVin = searchParams.get('vin')?.trim() ?? '';

  const canAddToInventory =
    user?.role === 'admin' || user?.role === 'manager' || user?.role === 'owner';

  const tabs = [
    { id: 'decode', label: t('vin_tab_decode'), icon: ScanLine },
    { id: 'inventory', label: t('vin_tab_inventory'), icon: PackageSearch },
    { id: 'extract', label: t('vin_tab_extract'), icon: PackagePlus },
    { id: 'vin', label: t('vin_tab_saved'), icon: Bookmark },
  ];

  const handleDecode = useCallback(
    async (vinValue: string, mode: VinDecodeMode): Promise<void> => {
      try {
        await vin.decodeVin(vinValue, mode);
      } catch {
        /* error surfaced via vin.decodeError */
      }
    },
    [vin]
  );

  useEffect(() => {
    if (queryVin === '' || handledQueryVinRef.current === queryVin) return;
    handledQueryVinRef.current = queryVin;
    setActiveTab('decode');
    if (validateVin(queryVin).isValid) {
      void handleDecode(queryVin, 'hybrid');
    }
  }, [queryVin, handleDecode]);

  const handleSave = async (): Promise<void> => {
    try {
      await vin.saveCurrentResult();
      setActiveTab('vin');
    } catch {
      /* error surfaced via toast */
    }
  };

  const activeVehicleNames = vin.vehicle ? getArabicVehicleName(vin.vehicle) : null;
  const activeVehicleYears = vin.vehicle ? formatVehicleYears(vin.vehicle) : '';

  return (
    <div className="font-cairo flex h-full flex-col bg-[var(--app-bg)]">
      <MicroHeader
        title={t('vin_intelligence')}
        icon={ScanLine}
        iconColor="text-blue-600"
        tabs={tabs}
        activeTab={activeTab}
        onTabChange={id => {
          setActiveTab(id);
        }}
      />

      {/* Active Vehicle Context Ribbon */}
      {vin.vehicle && (
        <div className="border-b border-slate-200/90 bg-white/95 px-4 py-2 text-xs backdrop-blur-xs dark:border-slate-800 dark:bg-slate-900/95">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-blue-600 text-white">
                <Car size={14} />
              </div>
              <div className="flex flex-wrap items-center gap-1.5 font-bold">
                <span className="text-slate-900 dark:text-slate-100">
                  {activeVehicleNames?.makeAr} {activeVehicleNames?.modelAr}
                  {activeVehicleYears ? ` (${activeVehicleYears})` : ''}
                </span>
                {vin.vehicle.displacement != null && vin.vehicle.displacement !== '' && (
                  <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                    {vin.vehicle.displacement}L
                  </span>
                )}
                {vin.vehicle.market != null && vin.vehicle.market !== '' && (
                  <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    {vin.vehicle.market}
                  </span>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                vin.reset();
                setActiveTab('decode');
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              title="تفريغ السيارة الحالية واختيار أو فك سيارة جديدة"
            >
              <RotateCcw size={12} className="text-slate-500" />
              تغيير السيارة
            </button>
          </div>
        </div>
      )}

      <div className="relative z-20 flex flex-1 flex-col overflow-hidden">
        <div className="custom-scrollbar flex-1 overflow-y-auto px-3 pb-24 pt-4 md:px-6 md:pt-5">
          <div className="mx-auto max-w-7xl">
          <Suspense
            fallback={
              <div className="flex items-center justify-center py-16 text-xs font-bold text-slate-400">
                جاري تحميل القسم...
              </div>
            }
          >
            {activeTab === 'decode' && (
              <VinDecodeTab
                isDecoding={vin.isDecoding}
                error={vin.decodeError}
                result={vin.result}
                history={vin.savedVins}
                {...(queryVin !== '' ? { initialVin: queryVin } : {})}
                onDecode={handleDecode}
                onSetManualVehicle={vin.setManualVehicle}
                onUpdateVehicle={vin.updateVehicle}
                onSave={() => {
                  void handleSave();
                }}
                onNavigateToExtract={() => {
                  setActiveTab('extract');
                }}
                onNavigateToInventory={() => {
                  setActiveTab('inventory');
                }}
                isSaving={vin.isSaving}
              />
            )}

            {activeTab === 'inventory' && (
              <InventoryMatchTab
                hasVehicle={!!vin.vehicle}
                {...(user?.company_id !== undefined ? { companyId: user.company_id } : {})}
                matchingProducts={vin.matchingProducts}
                isMatching={vin.isMatching}
                linkedProducts={vin.linkedProducts}
                isLinkedLoading={vin.isLinkedLoading}
                isLinking={vin.isLinking}
                onLink={productId => {
                  void vin.linkProduct({ productId }).catch(() => undefined);
                }}
                onUnlink={id => {
                  void vin.unlinkProduct(id).catch(() => undefined);
                }}
                onNavigateToExtract={() => {
                  setActiveTab('extract');
                }}
                onNavigateToDecode={() => {
                  setActiveTab('decode');
                }}
              />
            )}

            {activeTab === 'extract' && (
              <PartsExtractTab
                hasVehicle={!!vin.vehicle}
                {...(user?.company_id !== undefined ? { companyId: user.company_id } : {})}
                vehicle={vin.vehicle}
                onSearchPart={vin.searchPartByNumber}
                isSearching={vin.isSearching}
                onAdd={parts =>
                  vin.vehicle
                    ? vin.addToInventory({ vehicle: vin.vehicle, parts })
                    : Promise.resolve(0)
                }
                onNavigateToInventory={() => {
                  setActiveTab('inventory');
                }}
                onNavigateToDecode={() => {
                  setActiveTab('decode');
                }}
                isAdding={vin.isAdding}
                canAdd={canAddToInventory}
              />
            )}

            {activeTab === 'vin' && (
              <VinsTab
                savedVins={vin.savedVins}
                isLoading={vin.isSavedVinsLoading}
                onLoadParts={vin.loadLinkedProducts}
                onSearchPart={vin.searchPartByNumber}
                isSearching={vin.isSearching}
                onAddParts={(vehicle, parts) => vin.addToInventory({ vehicle, parts })}
                onOpenInExtract={v => {
                  const info = safeParseVehicleInfo(v.decoded);
                  if (info != null) {
                    void vin.setManualVehicle(info, v.vin).then(() => {
                      setActiveTab('extract');
                    });
                  }
                }}
                onSaveManualVehicle={vin.saveManualVehicle}
                onDeleteSavedVin={vin.deleteSavedVin}
                isAdding={vin.isAdding}
                canAdd={canAddToInventory}
              />
            )}
          </Suspense>
          </div>
        </div>
      </div>
    </div>
  );
};

export default VINPage;
/* eslint-enable max-lines-per-function, complexity */
