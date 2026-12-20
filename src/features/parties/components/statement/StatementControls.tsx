import type React from 'react';
import { Suspense, lazy, useMemo, useRef, useState } from 'react';
import type { Party, PartyType } from '../../types';
import { type StatementMovement, partiesService } from '../../service';
import type { StatementPartyScope } from '../../hooks/useStatementController';
import Button from '../../../../ui/base/Button';
import {
  Share2,
  FileDown,
  FileText,
  Printer,
  Maximize2,
  Minimize2,
  Users,
  Truck,
  Layers,
  Calendar,
  X,
} from 'lucide-react';
import { cn } from '../../../../core/utils';
import { getDateRangeForPreset } from '../../../../core/utils/dateUtils';
import { logger } from '../../../../core/utils/logger';
import {
  isMobileShareDevice,
  normalizeWhatsAppPhone,
  shareExcelViaWhatsApp,
  shareMultipleFilesViaWhatsApp,
} from '../../../../core/utils/shareUtils';
import { buildWarmStatementGreeting } from '../../../../core/utils/whatsappGreeting';
import {
  buildCurrencyStatementFileName,
  splitStatementEntriesByCurrency,
} from '../../utils/statementCurrencySplit';
import { PdfCaptureHost } from '../../../../core/components/PdfCaptureHost';
import { generatePDFBlob } from '../../../../core/utils/pdfExporter';
import { StatementPrintSheet } from './StatementPrintSheet';
import { useAuthStore } from '../../../auth/store';
import { useCompany } from '../../../settings/hooks';
import { useFeedbackStore } from '../../../feedback/store';
import { SmartPartySelect } from '../SmartPartySelect';
const StatementWhatsAppModal = lazy(() =>
  import('./StatementWhatsAppModal').then(m => ({ default: m.StatementWhatsAppModal }))
);

interface StatementControlsProps {
  partyType: PartyType;
  partyScope?: StatementPartyScope;
  onPartyScopeChange?: (scope: StatementPartyScope) => void;
  effectivePartyType?: 'customer' | 'supplier';
  parties?: Party[];
  selectedPartyId: string;
  onSelectPartyId: (id: string) => void;
  selectedCurrency?: string;
  startDate: string;
  onStartDateChange: (val: string) => void;
  endDate: string;
  onEndDateChange: (val: string) => void;
  /** Chronological (oldest -> newest) movements for accurate running-balance calculation in Excel/PDF/WhatsApp. */
  statement?: StatementMovement[];
  companyNameAr: string;
  isFullscreen?: boolean;
  onToggleFullscreen?: () => void;
}

const SCOPE_OPTIONS: ReadonlyArray<{
  id: StatementPartyScope;
  label: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
  activeClass: string;
}> = [
  {
    id: 'all',
    label: 'الكل',
    icon: Layers,
    activeClass: 'bg-slate-900 text-white shadow-sm dark:bg-blue-600',
  },
  {
    id: 'customer',
    label: 'العملاء',
    icon: Users,
    activeClass: 'bg-emerald-600 text-white shadow-sm',
  },
  {
    id: 'supplier',
    label: 'الموردون',
    icon: Truck,
    activeClass: 'bg-blue-600 text-white shadow-sm',
  },
];

export const StatementControls: React.FC<StatementControlsProps> = ({
  partyType,
  partyScope = partyType === 'supplier' ? 'supplier' : partyType === 'customer' ? 'customer' : 'all',
  onPartyScopeChange,
  effectivePartyType,
  parties,
  selectedPartyId,
  onSelectPartyId,
  selectedCurrency = 'ALL',
  startDate,
  onStartDateChange,
  endDate,
  onEndDateChange,
  statement,
  companyNameAr,
  isFullscreen = false,
  onToggleFullscreen,
}) => {
  const [isExporting, setIsExporting] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [pdfRenderTarget, setPdfRenderTarget] = useState<{
    currency: string;
    movements: StatementMovement[];
  } | null>(null);
  const pdfCaptureRef = useRef<HTMLDivElement>(null);
  const [isWhatsAppModalOpen, setIsWhatsAppModalOpen] = useState(false);
  const user = useAuthStore(state => state.user);
  const { showToast } = useFeedbackStore();
  const { data: settingsCompany } = useCompany();

  const selectedParty = parties?.find(p => p.id === selectedPartyId);
  const chronologicalStatement = useMemo(() => {
    const raw = statement ?? [];
    if (!selectedCurrency || selectedCurrency === 'ALL') return raw;
    const target = selectedCurrency.toUpperCase().trim();
    return raw.filter(m => (m.currency || 'SAR').toUpperCase().trim() === target);
  }, [statement, selectedCurrency]);
  const exportPartyType: 'customer' | 'supplier' =
    effectivePartyType ??
    (selectedParty?.type === 'supplier' || partyType === 'supplier' ? 'supplier' : 'customer');
  const selectPartyType: PartyType = partyType === 'employee' ? 'employee' : partyScope;

  const currencySplit = useMemo(
    () => splitStatementEntriesByCurrency(chronologicalStatement, exportPartyType),
    [chronologicalStatement, exportPartyType]
  );

  // تحويل StatementMovement[] → StatementEntry[] (يضمن balance إلزامياً و currency و is_opening) لتمريره للمصدِّرات.
  const statementEntries = chronologicalStatement.map(r => ({
    date: r.date,
    operation_type: r.operation_type ?? '',
    reference_no: r.ref,
    desc: r.desc,
    debit: r.debit || 0,
    credit: r.credit || 0,
    balance: r.balance ?? 0,
    payment_status: r.payment_status,
    currency: r.currency || 'SAR',
    ...(r.is_bf === 1 || r.type === 'opening_balance' || r.type === 'brought_forward'
      ? { is_opening: true }
      : {}),
  }));

  const applyQuickRange = (preset: 'today' | 'this_month' | 'this_year' | 'all'): void => {
    if (preset === 'all') {
      onStartDateChange('');
      onEndDateChange('');
      return;
    }
    const range = getDateRangeForPreset(preset);
    onStartDateChange(range.from ?? '');
    onEndDateChange(range.to ?? '');
  };

  const handleWhatsAppShare = (): void => {
    if (selectedPartyId === '' || !statement || !selectedParty) return;
    setIsWhatsAppModalOpen(true);
  };

  const handleShareExcel = async () => {
    if (!selectedPartyId || !statement || !user?.company_id || !selectedParty) return;
    const targetPhone = normalizeWhatsAppPhone(selectedParty.phone, selectedParty.name);
    if (targetPhone.length < 9) {
      setIsWhatsAppModalOpen(true);
      return;
    }

    const preOpenedWindow = !isMobileShareDevice() ? window.open('about:blank', '_blank') : null;
    setIsExporting(true);
    try {
      const companyDetails = await partiesService.getCompanyDetails(user.company_id);
      const companyObj = {
        ...companyDetails,
        address: companyDetails.address || '',
        phone: companyDetails.phone || '',
        tax_number: companyDetails.tax_number || '',
        logo_url: companyDetails.logo_url || '',
      };

      const { generateStatementExcelBlob } = await import('../../utils/statementExcelExporter');
      const isDual = currencySplit.isDualOrMultiCurrency;
      const groups = currencySplit.groups;
      const greetingText = buildWarmStatementGreeting({
        partyName: selectedParty.name,
        partyType: exportPartyType,
        companyName: companyNameAr,
        dateRangeText: startDate && endDate ? `من ${startDate} إلى ${endDate}` : undefined,
        attachmentFormat: isDual ? 'Excel — كشفين منفصلين' : 'Excel (.xlsx)',
        isSeparateDualFiles: isDual,
        currencies: groups.map(g => ({
          currency: g.currency,
          totalDebit: g.totalDebit,
          totalCredit: g.totalCredit,
          finalBalance: g.finalBalance,
        })),
      });

      if (isDual) {
        const files: Array<{ blob: Blob; fileName: string; mimeType: string }> = [];
        for (const grp of groups) {
          const blob = await generateStatementExcelBlob(
            companyObj,
            selectedParty.name,
            grp.entries,
            {
              partyType: exportPartyType,
              partyPhone: targetPhone,
              currencyCode: grp.currency,
              dateFrom: startDate,
              dateTo: endDate,
            }
          );
          files.push({
            blob,
            fileName: buildCurrencyStatementFileName(selectedParty.name, grp.currency, 'xlsx', true),
            mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          });
        }
        await shareMultipleFilesViaWhatsApp({
          files,
          shareText: greetingText,
          phone: targetPhone,
          openWhatsAppOnDesktop: true,
          preOpenedWindow,
        });
      } else {
        const blob = await generateStatementExcelBlob(
          companyObj,
          selectedParty.name,
          groups[0]?.entries ?? statementEntries,
          {
            partyType: exportPartyType,
            partyPhone: targetPhone,
            dateFrom: startDate,
            dateTo: endDate,
          }
        );

        await shareExcelViaWhatsApp({
          blob,
          fileName: buildCurrencyStatementFileName(
            selectedParty.name,
            groups[0]?.currency || 'SAR',
            'xlsx',
            false
          ),
          shareTitle: `كشف حساب ${selectedParty.name}`,
          shareText: greetingText,
          phone: targetPhone,
          openWhatsAppOnDesktop: true,
          preOpenedWindow,
        });
      }
    } catch (err) {
      if (preOpenedWindow && !preOpenedWindow.closed) {
        preOpenedWindow.close();
      }
      logger.error('StatementView', 'Share failed', err);
      showToast('تعذر مشاركة كشف الحساب عبر واتساب', 'error');
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportExcel = async () => {
    if (!selectedPartyId || !statement || !user?.company_id || !selectedParty) return;
    setIsExporting(true);
    try {
      const companyDetails = await partiesService.getCompanyDetails(user.company_id);
      const companyObj = {
        ...companyDetails,
        address: companyDetails.address || '',
        phone: companyDetails.phone || '',
        tax_number: companyDetails.tax_number || '',
        logo_url: companyDetails.logo_url || '',
      };
      const { exportStatementToExcel, generateStatementExcelBlob } = await import(
        '../../utils/statementExcelExporter'
      );
      if (currencySplit.isDualOrMultiCurrency) {
        for (let i = 0; i < currencySplit.groups.length; i++) {
          const grp = currencySplit.groups[i];
          if (!grp) continue;
          const blob = await generateStatementExcelBlob(
            companyObj,
            selectedParty.name,
            grp.entries,
            {
              partyType: exportPartyType,
              ...(selectedParty.phone ? { partyPhone: selectedParty.phone } : {}),
              currencyCode: grp.currency,
              dateFrom: startDate,
              dateTo: endDate,
            }
          );
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = buildCurrencyStatementFileName(
            selectedParty.name,
            grp.currency,
            'xlsx',
            true
          );
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          setTimeout(() => URL.revokeObjectURL(url), 4000);
          if (i < currencySplit.groups.length - 1) {
            await new Promise<void>(resolve => setTimeout(resolve, 300));
          }
        }
      } else {
        await exportStatementToExcel(companyObj, selectedParty.name, statementEntries, {
          partyType: exportPartyType,
          ...(selectedParty.phone ? { partyPhone: selectedParty.phone } : {}),
          dateFrom: startDate,
          dateTo: endDate,
        });
      }
    } catch (err) {
      logger.error('StatementView', 'Export failed', err);
      showToast('تعذر تصدير كشف الحساب Excel', 'error');
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportPdf = async () => {
    if (!selectedPartyId || !statement || !selectedParty) return;
    setIsExportingPdf(true);
    try {
      const isDual = currencySplit.isDualOrMultiCurrency;
      const targets =
        currencySplit.groups.length > 0 ? currencySplit.groups : [null];
      for (let i = 0; i < targets.length; i++) {
        const grp = targets[i] ?? null;
        setPdfRenderTarget(
          grp
            ? { currency: grp.currency, movements: grp.movements }
            : { currency: 'ALL', movements: chronologicalStatement }
        );
        await new Promise<void>(resolve =>
          requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 140)))
        );
        if (!pdfCaptureRef.current) throw new Error('Statement PDF element missing');
        const blob = await generatePDFBlob(pdfCaptureRef.current);
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = buildCurrencyStatementFileName(
          selectedParty.name,
          grp ? grp.currency : 'SAR',
          'pdf',
          isDual
        );
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 4000);
        if (i < targets.length - 1) {
          await new Promise<void>(resolve => setTimeout(resolve, 300));
        }
      }
    } catch (err) {
      logger.error('StatementView', 'PDF export failed', err);
      showToast('تعذر إنشاء ملف PDF لكشف الحساب', 'error');
    } finally {
      setIsExportingPdf(false);
      setPdfRenderTarget(null);
    }
  };

  const hasDateFilter = Boolean(startDate || endDate);

  return (
    <div className="no-print shrink-0 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] px-2 py-1.5 shadow-2xs">
      <div className="flex flex-wrap items-center gap-1.5">
        {/* 1. Unified Party Scope Switcher (All / Customers / Suppliers) */}
        {partyType !== 'employee' && onPartyScopeChange && (
          <div className="inline-flex shrink-0 items-center gap-0.5 rounded-lg border border-slate-200/80 bg-slate-100/80 p-0.5 dark:border-slate-700/80 dark:bg-slate-900/70">
            {SCOPE_OPTIONS.map(opt => {
              const Icon = opt.icon;
              const active = partyScope === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onPartyScopeChange(opt.id)}
                  className={cn(
                    'inline-flex items-center gap-1 whitespace-nowrap rounded-md px-2 py-1 text-[11px] font-bold transition-all',
                    active
                      ? opt.activeClass
                      : 'text-slate-700 hover:bg-white/70 hover:text-black dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
                  )}
                >
                  <Icon size={12} />
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* 2. Unified Smart Search Box for Customers & Suppliers */}
        <div className="min-w-[200px] flex-1 max-md:w-full">
          <SmartPartySelect
            partyType={selectPartyType}
            selectedPartyId={selectedPartyId}
            onSelectPartyId={onSelectPartyId}
            placeholder={
              selectPartyType === 'all'
                ? 'ابحث عن عميل أو مورد بالاسم أو الهاتف...'
                : selectPartyType === 'supplier'
                  ? 'ابحث عن مورد بالاسم أو الهاتف...'
                  : 'ابحث عن عميل بالاسم أو الهاتف...'
            }
            {...(parties ? { parties } : {})}
          />
        </div>

        {/* 3. Ultra-Compact Date Range Group */}
        <div className="flex flex-wrap items-center gap-1 rounded-lg border border-slate-200/80 bg-slate-50/80 px-1.5 py-0.5 dark:border-slate-700/80 dark:bg-slate-900/60 max-md:w-full">
          <Calendar size={12} className="hidden text-slate-500 sm:block" />
          <div className="flex items-center gap-1">
            <span className="text-[10px] font-bold text-slate-600">من</span>
            <input
              type="date"
              aria-label="من تاريخ"
              value={startDate}
              onChange={e => onStartDateChange(e.target.value)}
              className="w-[114px] rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] font-bold text-black outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>
          <div className="flex items-center gap-1">
            <span className="text-[10px] font-bold text-slate-600">إلى</span>
            <input
              type="date"
              aria-label="إلى تاريخ"
              value={endDate}
              onChange={e => onEndDateChange(e.target.value)}
              className="w-[114px] rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] font-bold text-black outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>
          <div className="flex items-center gap-0.5 border-r border-slate-200 pr-1 dark:border-slate-700">
            {(() => {
              const todayRange = getDateRangeForPreset('today');
              const monthRange = getDateRangeForPreset('this_month');
              const yearRange = getDateRangeForPreset('this_year');
              const isToday = startDate === todayRange.from && endDate === todayRange.to;
              const isMonth = startDate === monthRange.from && endDate === monthRange.to;
              const isYear = startDate === yearRange.from && endDate === yearRange.to;
              return (
                <>
                  <button
                    type="button"
                    onClick={() => applyQuickRange('today')}
                    className={cn(
                      'rounded px-1.5 py-0.5 text-[10px] font-bold transition-colors',
                      isToday
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-700 hover:bg-white hover:text-blue-700 dark:text-slate-300 dark:hover:bg-slate-800'
                    )}
                  >
                    اليوم
                  </button>
                  <button
                    type="button"
                    onClick={() => applyQuickRange('this_month')}
                    className={cn(
                      'rounded px-1.5 py-0.5 text-[10px] font-bold transition-colors',
                      isMonth && !isToday
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-700 hover:bg-white hover:text-blue-700 dark:text-slate-300 dark:hover:bg-slate-800'
                    )}
                  >
                    الشهر
                  </button>
                  <button
                    type="button"
                    onClick={() => applyQuickRange('this_year')}
                    className={cn(
                      'rounded px-1.5 py-0.5 text-[10px] font-bold transition-colors',
                      isYear && !isMonth && !isToday
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-700 hover:bg-white hover:text-blue-700 dark:text-slate-300 dark:hover:bg-slate-800'
                    )}
                  >
                    السنة
                  </button>
                </>
              );
            })()}
            {hasDateFilter && (
              <button
                type="button"
                onClick={() => applyQuickRange('all')}
                className="inline-flex items-center gap-0.5 rounded bg-rose-50 px-1 py-0.5 text-[10px] font-bold text-rose-700 hover:bg-rose-100 dark:bg-rose-950/40 dark:text-rose-400"
                title="مسح فلتر التاريخ"
              >
                <X size={10} />
                الكل
              </button>
            )}
          </div>
        </div>

        {/* 4. Compact Action Buttons */}
        <div className="flex flex-wrap items-center gap-1 max-md:w-full max-md:justify-end">
          {selectedPartyId && selectedParty && (
            <>
              <Button
                size="sm"
                variant="outline"
                onClick={handleWhatsAppShare}
                className="gap-1.5 rounded-xl border-emerald-200 bg-emerald-50/50 px-2.5 text-[11px] font-bold text-emerald-700 hover:bg-emerald-100/80 dark:border-emerald-800/60 dark:bg-emerald-950/30 dark:text-emerald-300 sm:text-xs"
                title="إرسال كشف الحساب عبر واتساب (مع الهيدر الرسمي)"
              >
                <Share2 size={13} />
                واتساب
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={handleShareExcel}
                className="gap-1.5 rounded-xl border-blue-200 bg-blue-50/40 px-2.5 text-[11px] font-bold text-blue-700 hover:bg-blue-100/70 dark:border-blue-800/60 dark:bg-blue-950/30 dark:text-blue-300 sm:text-xs"
                disabled={isExporting}
              >
                <FileDown size={13} />
                مشاركة
              </Button>
              <Button
                size="sm"
                onClick={() => {
                  void handleExportPdf();
                }}
                isLoading={isExportingPdf}
                className="rounded-xl bg-blue-600 px-2.5 text-[11px] font-bold text-white shadow-sm hover:bg-blue-700 sm:text-xs"
                leftIcon={<FileText size={13} />}
                title="تنزيل كشف حساب PDF ملون (يفصل SAR و YER في ملفين منفصلين تلقائياً)"
              >
                PDF
              </Button>
              <Button
                size="sm"
                onClick={handleExportExcel}
                isLoading={isExporting}
                className="rounded-xl bg-emerald-600 px-2.5 text-[11px] font-bold text-white shadow-sm hover:bg-emerald-700 sm:text-xs"
                leftIcon={<FileDown size={13} />}
              >
                Excel
              </Button>
              <Button
                size="sm"
                onClick={() => {
                  window.print();
                }}
                leftIcon={<Printer size={13} />}
                className="rounded-xl px-2.5 text-[11px] font-bold shadow-sm sm:text-xs"
              >
                طباعة
              </Button>
            </>
          )}

          {onToggleFullscreen && (
            <button
              type="button"
              onClick={onToggleFullscreen}
              className={cn(
                'inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-bold transition-all sm:text-xs',
                isFullscreen
                  ? 'border-blue-600 bg-blue-600 text-white shadow-sm'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
              )}
              title={isFullscreen ? 'إنهاء وضع ملء الشاشة (Esc)' : 'تكبير كشف الحساب لملء الشاشة'}
            >
              {isFullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
              <span className="hidden sm:inline">{isFullscreen ? 'تصغير' : 'ملء الشاشة'}</span>
            </button>
          )}
        </div>
      </div>

      {selectedParty && isWhatsAppModalOpen && (
        <Suspense fallback={null}>
          <StatementWhatsAppModal
            isOpen={isWhatsAppModalOpen}
            onClose={() => setIsWhatsAppModalOpen(false)}
            party={selectedParty}
            partyType={exportPartyType}
            movements={chronologicalStatement}
            startDate={startDate}
            endDate={endDate}
            company={{
              name_ar: companyNameAr,
              address: settingsCompany?.address || '',
              phone: settingsCompany?.phone || '',
              tax_number: settingsCompany?.tax_number || '',
              logo_url: settingsCompany?.logo_url || '',
              bank_name:
                (settingsCompany as { bank_name?: string } | null | undefined)?.bank_name || '',
              bank_account_iban:
                (settingsCompany as { bank_account_iban?: string } | null | undefined)
                  ?.bank_account_iban || '',
            }}
            companyNameAr={companyNameAr}
          />
        </Suspense>
      )}

      {selectedParty && isExportingPdf && (
        <PdfCaptureHost innerRef={pdfCaptureRef}>
          <StatementPrintSheet
            forPdf
            currency={pdfRenderTarget?.currency ?? 'ALL'}
            company={{
              nameAr: companyNameAr,
              nameEn: '',
              address: settingsCompany?.address || '',
              phone: settingsCompany?.phone || '',
              taxNumber: settingsCompany?.tax_number || '',
              specialization: '',
              headerText: '',
              logoUrl: settingsCompany?.logo_url || undefined,
            }}
            partyType={exportPartyType}
            partyName={selectedParty.name}
            partyPhone={selectedParty.phone || undefined}
            movements={pdfRenderTarget?.movements ?? chronologicalStatement}
            printSubtitle={
              pdfRenderTarget && pdfRenderTarget.currency !== 'ALL'
                ? `كشف حساب ${pdfRenderTarget.currency === 'SAR' ? 'الريال السعودي (SAR)' : pdfRenderTarget.currency === 'YER' ? 'الريال اليمني (YER)' : pdfRenderTarget.currency}`
                : undefined
            }
          />
        </PdfCaptureHost>
      )}
    </div>
  );
};
