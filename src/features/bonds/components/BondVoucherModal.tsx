import React, { useEffect, useRef, useState } from 'react';
import { PrintStampToggle } from '@/ui/print/PrintStampToggle';
import { useReactToPrint } from 'react-to-print';
import type { Bond } from '../types';
import { cn } from '../../../core/utils';
import { useCompany } from '../../settings/hooks';
import { useInvoiceSettings, useDocumentHeaderSettings } from '../../settings/settingsStore';
import { PdfCaptureHost } from '@/core/components/PdfCaptureHost';
import { buildWhatsappHeader } from '@/core/utils/whatsappHeader';
import { logger } from '../../../core/utils/logger';
import WhatsAppShareChoiceModal from '@/ui/common/WhatsAppShareChoiceModal';
import { useAuthStore } from '../../auth/store';
import { partiesService } from '../../parties/service';
import { bondsService } from '../service';
import { Printer, FileText, MessageCircle, Download } from 'lucide-react';
import {
  resolveVoucherBalanceFromStatement,
  type VoucherBalanceSnapshot,
} from '../utils/bondPartyBalance';
import {
  buildBondWhatsAppText,
  deriveBondVoucherMeta,
  type BondVoucherCompanyInfo,
} from './voucher/bondVoucherHelpers';
import { BondVoucherToolbar } from './voucher/BondVoucherToolbar';
import { BondVoucherSheet } from './voucher/BondVoucherSheet';

interface BondVoucherModalProps {
  isOpen: boolean;
  onClose: () => void;
  bond: Bond | null;
  autoPrint?: boolean;
  onAutoPrintConsumed?: () => void;
  autoWhatsApp?: boolean;
  onAutoWhatsAppConsumed?: () => void;
}

export const BondVoucherModal: React.FC<BondVoucherModalProps> = ({
  isOpen,
  onClose,
  bond,
  autoPrint = false,
  onAutoPrintConsumed,
  autoWhatsApp = false,
  onAutoWhatsAppConsumed,
}) => {
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [isWhatsAppModalOpen, setIsWhatsAppModalOpen] = useState(false);
  const [voucherBalance, setVoucherBalance] = useState<VoucherBalanceSnapshot | null>(null);
  const [isBalanceReady, setIsBalanceReady] = useState(true);
  const [resolvedPartyPhone, setResolvedPartyPhone] = useState<string>('');
  const autoPrintTriggeredRef = useRef(false);
  const autoWhatsAppTriggeredRef = useRef(false);
  const printRef = useRef<HTMLDivElement>(null);
  const pdfCaptureRef = useRef<HTMLDivElement>(null);
  const { data: settingsCompany } = useCompany();
  const invoiceSettings = useInvoiceSettings();
  const headerConfig = useDocumentHeaderSettings();
  const companyId = useAuthStore(s => s.user?.company_id);

  useEffect(() => {
    let cancelled = false;
    if (!isOpen || !bond || !bond.party_id || !companyId || bond.type === 'transfer') {
      setVoucherBalance(null);
      setIsBalanceReady(true);
      return;
    }

    setIsBalanceReady(false);
    const loadBalance = async () => {
      try {
        const balanceCurrency =
          (bond.settlement_currency_code && bond.settlement_currency_code.trim() !== '')
            ? bond.settlement_currency_code.trim()
            : bond.currency_code || 'SAR';
        const effectiveSettledAmt =
          balanceCurrency.toUpperCase() !== (bond.currency_code || 'SAR').toUpperCase() &&
          typeof bond.settlement_amount === 'number' &&
          bond.settlement_amount > 0
            ? bond.settlement_amount
            : bond.amount;
        const movements = await partiesService.getStatement(
          bond.party_id as string,
          'all',
          { currencyCode: balanceCurrency },
          companyId
        );
        if (cancelled) return;
        setVoucherBalance(
          resolveVoucherBalanceFromStatement({
            movements,
            bondId: bond.id,
            paymentNumber: bond.payment_number,
            bondCurrency: balanceCurrency,
            bondType: bond.type,
            bondAmount: effectiveSettledAmt,
            bondStatus: bond.status,
            partyType: bond.party_type,
          })
        );
      } catch (err) {
        logger.warn('BondVoucherModal', 'Failed to load party balance for voucher', err);
        if (!cancelled) setVoucherBalance(null);
      } finally {
        if (!cancelled) setIsBalanceReady(true);
      }
    };

    void loadBalance();
    return () => {
      cancelled = true;
    };
  }, [
    isOpen,
    bond?.id,
    bond?.party_id,
    bond?.payment_number,
    bond?.currency_code,
    bond?.settlement_currency_code,
    bond?.settlement_amount,
    bond?.party_type,
    bond?.type,
    bond?.amount,
    bond?.status,
    companyId,
  ]);

  // Resolve customer/supplier phone for direct WhatsApp chat routing
  useEffect(() => {
    let cancelled = false;
    if (!isOpen || bond === null) {
      setResolvedPartyPhone('');
      return;
    }
    const inlinePhone = (bond.party_phone ?? '').trim();
    if (inlinePhone !== '') {
      setResolvedPartyPhone(inlinePhone);
      return;
    }
    const targetPartyId = bond.party_id ?? '';
    const targetCompanyId = companyId ?? '';
    if (targetPartyId === '' || targetCompanyId === '') {
      setResolvedPartyPhone('');
      return;
    }
    void bondsService
      .getPartyPhone(targetCompanyId, targetPartyId)
      .then(phone => {
        if (!cancelled) setResolvedPartyPhone((phone ?? '').trim());
      })
      .catch(() => {
        if (!cancelled) setResolvedPartyPhone('');
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, bond, companyId]);

  const handlePrint = useReactToPrint({
    contentRef: printRef,
    documentTitle: `سند_${bond?.payment_number || 'مالي'}`,
  });

  useEffect(() => {
    if (!isOpen || !bond || !autoPrint) {
      autoPrintTriggeredRef.current = false;
      return;
    }
    if (!isBalanceReady || autoPrintTriggeredRef.current) return;

    autoPrintTriggeredRef.current = true;
    const timer = window.setTimeout(() => {
      handlePrint();
      onAutoPrintConsumed?.();
    }, 80);
    return () => {
      window.clearTimeout(timer);
    };
  }, [isOpen, bond, autoPrint, isBalanceReady, handlePrint, onAutoPrintConsumed]);

  useEffect(() => {
    if (!isOpen || !bond || !autoWhatsApp) {
      autoWhatsAppTriggeredRef.current = false;
      return;
    }
    if (!isBalanceReady || autoWhatsAppTriggeredRef.current) return;

    autoWhatsAppTriggeredRef.current = true;
    setIsWhatsAppModalOpen(true);
    onAutoWhatsAppConsumed?.();
  }, [isOpen, bond, autoWhatsApp, isBalanceReady, onAutoWhatsAppConsumed]);

  if (!isOpen || !bond) return null;

  const company: BondVoucherCompanyInfo = {
    name_ar: invoiceSettings?.company_name_ar || settingsCompany?.name_ar || 'اسم المنشأة التجارية',
    address: invoiceSettings?.company_address || settingsCompany?.address || '',
    phone: invoiceSettings?.company_phone || settingsCompany?.phone || '',
    tax_number: settingsCompany?.tax_number || '---',
    logo_url: settingsCompany?.logo_url || '',
  };

  const meta = deriveBondVoucherMeta(bond);

  const handleExportPdf = async () => {
    setIsExportingPdf(true);
    await new Promise(resolve => setTimeout(resolve, 60));
    try {
      const target = pdfCaptureRef.current || printRef.current;
      if (target) {
        const { exportToPDF } = await import('../../../core/utils/pdfExporter');
        await exportToPDF(
          target,
          `${meta.voucherTitle.replace(/\s+/g, '_')}_${bond.payment_number || 'مالي'}`
        );
      }
    } catch (err) {
      logger.error('BondVoucherModal', 'PDF export failed', err);
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handleExportExcel = async () => {
    try {
      const { exportSingleBondToExcel } = await import('../../../core/utils/bondExcelExporter');
      await exportSingleBondToExcel(company, bond);
    } catch (err) {
      logger.error('BondVoucherModal', 'Excel export failed', err);
    }
  };

  const generateBondPdfBlob = async (): Promise<Blob> => {
    const target = pdfCaptureRef.current || printRef.current;
    if (!target) throw new Error('Bond print target not ready');
    const { generatePDFBlob } = await import('../../../core/utils/pdfExporter');
    return await generatePDFBlob(target);
  };

  const generateBondExcelBlob = async (): Promise<Blob> => {
    const { generateSingleBondExcelBlob } = await import('../../../core/utils/bondExcelExporter');
    return await generateSingleBondExcelBlob(company, bond);
  };

  const waHeader = headerConfig?.whatsapp
    ? buildWhatsappHeader(headerConfig.whatsapp, {
        name: headerConfig.details.companyNameOverride || company.name_ar,
        phone: company.phone || undefined,
        taxNumber: company.tax_number || undefined,
        slogan: headerConfig.details.sloganText || undefined,
      })
    : '';

  const bondWhatsAppText = buildBondWhatsAppText({ bond, meta, waHeader, voucherBalance });

  return (
    <>
      <div
        className={cn(
          'no-print font-cairo fixed inset-0 z-50 flex items-end justify-center bg-slate-950/70 p-0 backdrop-blur-sm transition-all duration-300 sm:items-center sm:p-4',
          isFullscreen && 'p-0'
        )}
        onClick={onClose}
      >
        <div
          className={cn(
            'flex flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white shadow-2xl transition-all dark:border-slate-800 dark:bg-slate-900 sm:rounded-3xl',
            isFullscreen ? 'h-[100dvh] w-full rounded-none' : 'max-h-[92dvh] w-full max-w-4xl'
          )}
          onClick={e => {
            e.stopPropagation();
          }}
        >
          <BondVoucherToolbar
            paymentNumber={bond.payment_number}
            meta={meta}
            isExportingPdf={isExportingPdf}
            isFullscreen={isFullscreen}
            onPrint={() => {
              handlePrint();
            }}
            onExportPdf={() => {
              void handleExportPdf();
            }}
            onWhatsApp={() => {
              setIsWhatsAppModalOpen(true);
            }}
            onExportExcel={() => {
              void handleExportExcel();
            }}
            onToggleFullscreen={() => {
              setIsFullscreen(prev => !prev);
            }}
            onClose={onClose}
          />

          <div className="flex-1 overflow-y-auto bg-slate-100/70 p-2 dark:bg-slate-950 sm:p-6">
            <div className="mx-auto max-w-3xl overflow-hidden rounded-xl border border-slate-300 bg-white p-1.5 shadow-lg sm:p-2">
              <BondVoucherSheet
                bond={bond}
                company={company}
                meta={meta}
                voucherBalance={voucherBalance}
              />
            </div>
          </div>

          <div className="no-print flex justify-center border-t border-slate-200 bg-white px-2.5 pt-2 dark:border-slate-800 dark:bg-slate-900 sm:hidden">
            <PrintStampToggle />
          </div>

          {/* Mobile Thumb-Friendly Bottom Action Bar */}
          <div className="no-print grid grid-cols-4 gap-1.5 border-t border-slate-200 bg-white px-2.5 pb-[max(0.65rem,env(safe-area-inset-bottom))] pt-2 dark:border-slate-800 dark:bg-slate-900 sm:hidden">
            <button
              type="button"
              onClick={() => {
                setIsWhatsAppModalOpen(true);
              }}
              className="flex min-h-[42px] flex-col items-center justify-center gap-0.5 rounded-xl bg-emerald-600 px-1 py-1.5 text-[10px] font-bold text-white shadow-xs active:scale-[0.98]"
            >
              <MessageCircle size={16} />
              <span>واتساب</span>
            </button>
            <button
              type="button"
              onClick={() => {
                handlePrint();
              }}
              className="flex min-h-[42px] flex-col items-center justify-center gap-0.5 rounded-xl bg-indigo-600 px-1 py-1.5 text-[10px] font-bold text-white shadow-xs active:scale-[0.98]"
            >
              <Printer size={16} />
              <span>طباعة</span>
            </button>
            <button
              type="button"
              onClick={() => {
                void handleExportPdf();
              }}
              disabled={isExportingPdf}
              className="flex min-h-[42px] flex-col items-center justify-center gap-0.5 rounded-xl border border-rose-200 bg-rose-50 px-1 py-1.5 text-[10px] font-bold text-rose-700 active:scale-[0.98] disabled:opacity-50 dark:border-rose-900/40 dark:bg-rose-950/30 dark:text-rose-300"
            >
              <FileText size={16} />
              <span>{isExportingPdf ? 'جارٍ...' : 'PDF'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                void handleExportExcel();
              }}
              className="flex min-h-[42px] flex-col items-center justify-center gap-0.5 rounded-xl border border-slate-200 bg-slate-50 px-1 py-1.5 text-[10px] font-bold text-slate-700 active:scale-[0.98] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <Download size={16} />
              <span>إكسل</span>
            </button>
          </div>
        </div>
      </div>

      {/* Off-screen dedicated print target (never clipped by modal overflow) */}
      <div
        className="pointer-events-none fixed -left-[10000px] top-0 w-[210mm] opacity-0 print:pointer-events-auto print:static print:left-auto print:top-auto print:w-full print:opacity-100"
        aria-hidden="true"
      >
        <div ref={printRef} id="bond-printable-voucher-isolated">
          <BondVoucherSheet
            bond={bond}
            company={company}
            meta={meta}
            voucherBalance={voucherBalance}
          />
        </div>
      </div>

      {/* Dedicated host for high-resolution PDF capture */}
      <PdfCaptureHost innerRef={pdfCaptureRef}>
        <div style={{ width: '210mm', backgroundColor: '#ffffff' }}>
          <BondVoucherSheet
            bond={bond}
            company={company}
            meta={meta}
            voucherBalance={voucherBalance}
          />
        </div>
      </PdfCaptureHost>

      <WhatsAppShareChoiceModal
        isOpen={isWhatsAppModalOpen}
        onClose={() => {
          setIsWhatsAppModalOpen(false);
        }}
        title={`${meta.voucherTitle} #${bond.payment_number}`}
        partyName={bond.party_name || undefined}
        defaultPhone={resolvedPartyPhone}
        textMessage={bondWhatsAppText}
        pdfFileName={`${meta.voucherTitle.replace(/\s+/g, '_')}_${bond.payment_number}`}
        pdfCaption={`مرفق ${meta.voucherTitle} رقم ${bond.payment_number} بصيغة PDF`}
        excelFileName={`${meta.voucherTitle.replace(/\s+/g, '_')}_${bond.payment_number}.xlsx`}
        excelCaption={`مرفق ${meta.voucherTitle} رقم ${bond.payment_number} بصيغة Excel`}
        pdfReadyTrigger={isBalanceReady}
        referenceId={bond.id}
        onGeneratePdfBlob={generateBondPdfBlob}
        onGenerateExcelBlob={generateBondExcelBlob}
      />
    </>
  );
};

export default BondVoucherModal;
