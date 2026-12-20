import React, { useMemo, useRef, useState } from 'react';
import {
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Loader2,
  MessageSquare,
  Phone,
  Send,
  Share2,
  Smartphone,
  X,
} from 'lucide-react';
import type { CompanyInfo } from '../../utils/statementExcelExporter';
import {
  buildCurrencyStatementFileName,
  splitStatementEntriesByCurrency,
  type CurrencyStatementGroup,
} from '../../utils/statementCurrencySplit';
import { buildWarmStatementGreeting } from '@/core/utils/whatsappGreeting';
import type { StatementMovement } from '../../service';
import type { Party, PartyType } from '../../types';
import { useStatementWhatsApp } from './whatsapp/useStatementWhatsApp';
import { StatementExcelTab } from './whatsapp/StatementExcelTab';
import { StatementImageTab } from './whatsapp/StatementImageTab';
import { StatementTextTab } from './whatsapp/StatementTextTab';
import { StatementPrintSheet } from './StatementPrintSheet';
import { PdfCaptureHost } from '@/core/components/PdfCaptureHost';
import { generatePDFBlob } from '@/core/utils/pdfExporter';
import {
  blobToBase64,
  isMobileShareDevice,
  normalizeWhatsAppPhone,
  shareMultipleFilesViaWhatsApp,
  sharePdfViaWhatsApp,
} from '@/core/utils/shareUtils';
import { useFeedbackStore } from '@/features/feedback/store';
import { messagingApi } from '@/features/notifications/messagingApi';

interface StatementWhatsAppModalProps {
  isOpen: boolean;
  onClose: () => void;
  party: Party;
  partyType: PartyType;
  movements: StatementMovement[];
  startDate?: string;
  endDate?: string;
  company: CompanyInfo;
  companyNameAr: string;
}

export const StatementWhatsAppModal: React.FC<StatementWhatsAppModalProps> = ({
  isOpen,
  onClose,
  party,
  partyType,
  movements,
  startDate,
  endDate,
  company,
  companyNameAr,
}) => {
  const {
    activeTab,
    setActiveTab,
    phone,
    setPhone,
    isValidPhone,
    isExportingExcel,
    isCapturingImage,
    isSendingDirect,
    copiedType,
    gridImageRef,
    whatsappGatewayEnabled,
    sarMovements,
    yerMovements,
    sarSummary,
    yerSummary,
    dateRangeText,
    bankInfoText,
    whatsappMessage,
    handleShareExcel,
    handleDownloadExcel,
    handleCopyGridImage,
    handleDownloadGridImage,
    handleSendDirectUltraMsg,
    handleSendGridImageDirectUltraMsg,
    handleCopyText,
    handleOpenWhatsAppWeb,
    handleOpenWhatsAppApp,
  } = useStatementWhatsApp({
    party,
    partyType,
    movements,
    startDate,
    endDate,
    company,
    companyNameAr,
  });

  const { showToast } = useFeedbackStore();
  const pdfCaptureRef = useRef<HTMLDivElement>(null);
  const phoneInputRef = useRef<HTMLInputElement>(null);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [pdfRenderTarget, setPdfRenderTarget] = useState<{
    currency: string;
    movements: StatementMovement[];
  } | null>(null);

  const exportRole: 'customer' | 'supplier' = partyType === 'supplier' ? 'supplier' : 'customer';
  const currencySplit = useMemo(
    () => splitStatementEntriesByCurrency(movements, exportRole),
    [movements, exportRole]
  );

  if (!isOpen) return null;

  const waitForPdfHost = async () => {
    await new Promise<void>(resolve =>
      requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 140)))
    );
  };

  const captureGroupPdf = async (group: CurrencyStatementGroup | null): Promise<Blob> => {
    setPdfRenderTarget(
      group ? { currency: group.currency, movements: group.movements } : { currency: 'ALL', movements }
    );
    await waitForPdfHost();
    if (!pdfCaptureRef.current) throw new Error('Statement PDF element missing');
    return generatePDFBlob(pdfCaptureRef.current);
  };

  const handleSharePdf = async (preferNativeShare = false) => {
    const cleanPhone = normalizeWhatsAppPhone(phone, party.name);
    if (!isValidPhone || cleanPhone.length < 9) {
      phoneInputRef.current?.focus();
      showToast('يرجى إدخال رقم واتساب صالح للعميل أولاً لفتح محادثته مباشرة', 'error');
      return;
    }

    const willUseGateway = Boolean(!preferNativeShare && whatsappGatewayEnabled && party.company_id);
    // Open a blank tab synchronously inside the click handler on desktop browsers
    // so popup blockers do not block WhatsApp after async PDF generation.
    const preOpenedWindow =
      !willUseGateway && !preferNativeShare && !isMobileShareDevice()
        ? window.open('about:blank', '_blank')
        : null;

    setIsExportingPdf(true);
    try {
      const isDual = currencySplit.isDualOrMultiCurrency;
      const targets =
        currencySplit.groups.length > 0 ? currencySplit.groups : [null];
      const generatedPdfs: Array<{ blob: Blob; fileName: string; currency: string; labelAr: string }> =
        [];

      for (const grp of targets) {
        const blob = await captureGroupPdf(grp);
        const curCode = grp ? grp.currency : 'ALL';
        const fileName = buildCurrencyStatementFileName(
          party.name,
          curCode === 'ALL' ? 'SAR' : curCode,
          'pdf',
          isDual
        );
        generatedPdfs.push({
          blob,
          fileName,
          currency: curCode,
          labelAr: grp?.labelAr ?? '',
        });
      }

      const greetingText = buildWarmStatementGreeting({
        partyName: party.name,
        partyType: exportRole,
        companyName: company.name_ar || companyNameAr,
        dateRangeText,
        bankInfo: bankInfoText,
        attachmentFormat: isDual ? 'PDF — كشفين منفصلين' : 'PDF',
        isSeparateDualFiles: isDual,
        currencies: currencySplit.groups.map(g => ({
          currency: g.currency,
          totalDebit: g.totalDebit,
          totalCredit: g.totalCredit,
          finalBalance: g.finalBalance,
        })),
      });

      if (willUseGateway && party.company_id) {
        let allSent = true;
        for (let i = 0; i < generatedPdfs.length; i++) {
          const item = generatedPdfs[i];
          if (!item) continue;
          const documentBase64 = await blobToBase64(item.blob);
          const perFileCaption = isDual
            ? i === 0
              ? `${greetingText}\n\n📎 مرفق (1/${generatedPdfs.length}): كشف حساب ${item.labelAr || item.currency}`
              : `📎 مرفق (${i + 1}/${generatedPdfs.length}): كشف حساب مستقل لعملة ${item.labelAr || item.currency}`
            : greetingText;
          const sendRes = await messagingApi.sendDirectWhatsApp({
            companyId: party.company_id,
            toPhone: cleanPhone,
            message: perFileCaption,
            eventType: 'share',
            referenceId: party.id,
            documentBase64,
            documentName: item.fileName,
            mimeType: 'application/pdf',
          });
          if (!sendRes.ok) {
            allSent = false;
            break;
          }
        }
        if (allSent) {
          showToast(
            isDual
              ? 'تم إرسال كشفَي الحساب (PDF) المنفصلين لكل عملة مباشرة إلى واتساب العميل بنجاح!'
              : 'تم إرسال كشف الحساب (PDF) مباشرة إلى واتساب العميل بنجاح!',
            'success'
          );
          return;
        }
      }

      const result =
        generatedPdfs.length > 1
          ? await shareMultipleFilesViaWhatsApp({
              files: generatedPdfs.map(f => ({
                blob: f.blob,
                fileName: f.fileName,
                mimeType: 'application/pdf',
              })),
              shareText: greetingText,
              phone: cleanPhone,
              openWhatsAppOnDesktop: true,
              preferNativeShare,
              preOpenedWindow,
            })
          : await sharePdfViaWhatsApp({
              blob: generatedPdfs[0]!.blob,
              fileName: generatedPdfs[0]!.fileName,
              shareTitle: `كشف حساب ${party.name}`,
              shareText: greetingText,
              phone: cleanPhone,
              openWhatsAppOnDesktop: true,
              preferNativeShare,
              preOpenedWindow,
            });

      if (result === 'aborted') return;
      showToast(
        result === 'download_and_wa'
          ? isDual
            ? 'تم تنزيل الكشوف المنفصلة (PDF) لكل عملة وفتح محادثة العميل مباشرة في واتساب — أرفق الملفات في المحادثة'
            : 'تم تنزيل كشف الحساب (PDF) وفتح محادثة العميل مباشرة في واتساب — أرفق الملف في المحادثة'
          : isDual
            ? 'تمت مشاركة ملفات PDF المنفصلة بنجاح'
            : 'تم فتح مشاركة ملف الـ PDF بنجاح',
        'success'
      );
    } catch (err) {
      if (preOpenedWindow && !preOpenedWindow.closed) {
        preOpenedWindow.close();
      }
      console.error('Statement PDF export failed:', err);
      showToast('تعذر إنشاء ملف PDF لكشف الحساب', 'error');
    } finally {
      setIsExportingPdf(false);
      setPdfRenderTarget(null);
    }
  };

  const handleDownloadPdfOnly = async () => {
    setIsExportingPdf(true);
    try {
      const isDual = currencySplit.isDualOrMultiCurrency;
      const targets =
        currencySplit.groups.length > 0 ? currencySplit.groups : [null];
      for (let i = 0; i < targets.length; i++) {
        const grp = targets[i] ?? null;
        const blob = await captureGroupPdf(grp);
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = buildCurrencyStatementFileName(
          party.name,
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
      showToast(
        isDual
          ? 'تم تنزيل كشفين منفصلين PDF (لكل عملة كشف مستقل) بنجاح'
          : 'تم تنزيل ملف PDF لكشف الحساب بنجاح',
        'success'
      );
    } catch (err) {
      console.error('Statement PDF download failed:', err);
      showToast('تعذر إنشاء ملف PDF لكشف الحساب', 'error');
    } finally {
      setIsExportingPdf(false);
      setPdfRenderTarget(null);
    }
  };

  return (
    <div className="animate-in fade-in fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-0 backdrop-blur-sm duration-200 sm:items-center sm:p-4">
      <div className="flex max-h-[92dvh] w-full max-w-4xl flex-col overflow-hidden rounded-t-2xl border border-[var(--app-border)] bg-[var(--app-surface)] pb-[env(safe-area-inset-bottom)] shadow-2xl sm:rounded-2xl sm:pb-0">
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-[var(--app-border)] bg-gradient-to-r from-emerald-600 to-teal-700 px-3.5 py-2.5 text-white sm:px-6 sm:py-4">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <div className="shrink-0 rounded-xl bg-white/15 p-1.5 backdrop-blur-md sm:p-2">
              <Share2 size={17} className="text-white sm:h-5 sm:w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-sm font-bold text-white sm:text-base">
                إرسال كشف الحساب عبر واتساب (PDF / Excel)
              </h2>
              <p className="hidden text-xs text-emerald-100 sm:block">
                كشف حساب تفصيلي منظم وعصري مع تفريق كامل بين الريال السعودي والريال اليمني
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-white/80 transition-colors hover:bg-white/10 hover:text-white"
          >
            <X size={18} />
          </button>
        </div>

        {/* Client & Phone Control Bar */}
        <div className="grid grid-cols-1 gap-3 border-b border-[var(--app-border)] bg-slate-50/80 p-4 dark:bg-slate-900/60 md:grid-cols-3">
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              {partyType === 'supplier' ? 'المورد:' : 'العميل:'}
            </span>
            <div className="mt-0.5 truncate text-sm font-bold text-slate-800 dark:text-slate-100">
              {party.name}
            </div>
          </div>

          <div>
            <label
              htmlFor="statement-whatsapp-phone"
              className="text-[10px] font-bold uppercase tracking-wider text-slate-400"
            >
              رقم هاتف الواتساب:
            </label>
            <div className="relative mt-1">
              <input
                ref={phoneInputRef}
                id="statement-whatsapp-phone"
                type="text"
                value={phone}
                onChange={e => setPhone(e.target.value)}
                placeholder="مثال: 966500000000 أو 777000000"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 pl-8 text-xs font-mono font-bold text-slate-800 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                dir="ltr"
              />
              <Phone size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
            </div>
            {!isValidPhone && phone && (
              <span className="mt-0.5 block text-[10px] text-amber-600 dark:text-amber-400">
                ⚠️ رقم غير مكتمل (أدخل كود الدولة أو 9 أرقام على الأقل)
              </span>
            )}
          </div>

          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              فترة الكشف:
            </span>
            <div className="mt-1 inline-block rounded-lg bg-white px-3 py-1.5 text-xs font-medium text-slate-600 shadow-sm dark:bg-slate-800 dark:text-slate-300">
              📅 {dateRangeText}
            </div>
          </div>
        </div>

        {/* Currency Distinction Highlights (الفرق بين الريال السعودي والريال اليمني) */}
        <div className="grid grid-cols-1 gap-3 border-b border-[var(--app-border)] p-4 sm:grid-cols-2">
          {/* Saudi Riyal Card */}
          <div className="relative overflow-hidden rounded-xl border border-blue-200 bg-blue-50/50 p-3.5 shadow-sm dark:border-blue-900/50 dark:bg-blue-950/20">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-bold text-blue-700 dark:text-blue-400">
                <span className="text-base">🇸🇦</span>
                حساب الريال السعودي (SAR)
              </span>
              <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-bold text-blue-700 dark:bg-blue-900/60 dark:text-blue-300">
                {sarSummary?.count || sarMovements.length} حركة
              </span>
            </div>
            <div className="mt-2.5 grid grid-cols-3 gap-2 text-center text-xs">
              <div className="rounded-lg bg-white/80 p-1.5 dark:bg-slate-800/80">
                <span className="block text-[10px] text-slate-500">مدين (+)</span>
                <span className="font-mono font-bold text-emerald-600" dir="ltr">
                  {(sarSummary?.totalDebit || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                </span>
              </div>
              <div className="rounded-lg bg-white/80 p-1.5 dark:bg-slate-800/80">
                <span className="block text-[10px] text-slate-500">دائن (-)</span>
                <span className="font-mono font-bold text-rose-600" dir="ltr">
                  {(sarSummary?.totalCredit || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                </span>
              </div>
              <div className="rounded-lg bg-blue-600/10 p-1.5 dark:bg-blue-500/20">
                <span className="block text-[10px] font-bold text-blue-800 dark:text-blue-300">
                  الرصيد المستحق
                </span>
                <span className="font-mono font-bold text-blue-900 dark:text-blue-200" dir="ltr">
                  {(sarSummary?.finalBalance || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                </span>
              </div>
            </div>
          </div>

          {/* Yemeni Riyal Card */}
          <div className="relative overflow-hidden rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5 shadow-sm dark:border-emerald-900/50 dark:bg-emerald-950/20">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-400">
                <span className="text-base">🇾🇪</span>
                حساب الريال اليمني (YER)
              </span>
              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-900/60 dark:text-emerald-300">
                {yerSummary?.count || yerMovements.length} حركة
              </span>
            </div>
            <div className="mt-2.5 grid grid-cols-3 gap-2 text-center text-xs">
              <div className="rounded-lg bg-white/80 p-1.5 dark:bg-slate-800/80">
                <span className="block text-[10px] text-slate-500">مدين (+)</span>
                <span className="font-mono font-bold text-emerald-600" dir="ltr">
                  {(yerSummary?.totalDebit || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                </span>
              </div>
              <div className="rounded-lg bg-white/80 p-1.5 dark:bg-slate-800/80">
                <span className="block text-[10px] text-slate-500">دائن (-)</span>
                <span className="font-mono font-bold text-rose-600" dir="ltr">
                  {(yerSummary?.totalCredit || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                </span>
              </div>
              <div className="rounded-lg bg-emerald-600/10 p-1.5 dark:bg-emerald-500/20">
                <span className="block text-[10px] font-bold text-emerald-800 dark:text-emerald-300">
                  الرصيد المستحق
                </span>
                <span className="font-mono font-bold text-emerald-900 dark:text-emerald-200" dir="ltr">
                  {(yerSummary?.finalBalance || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Dual-Currency Auto-Split Notice */}
        {currencySplit.isDualOrMultiCurrency && (
          <div className="flex items-center justify-center gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs font-bold text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200">
            <span>
              ⚡ تم اكتشاف عملات متعددة ({currencySplit.groups.map(g => g.currency).join(' + ')}) — سيتم إنشاء وإرسال{' '}
              <strong>{currencySplit.groups.length} كشوف منفصلة تلقائياً</strong> (كشف مستقل لكل عملة).
            </span>
          </div>
        )}

        {/* Tab Navigation */}
        <div className="flex flex-wrap gap-1 border-b border-[var(--app-border)] bg-slate-100/70 p-2 dark:bg-slate-800/40">
          <button
            type="button"
            onClick={() => setActiveTab('pdf')}
            className={`flex flex-1 items-center justify-center gap-2 rounded-xl py-2 text-xs font-bold transition-all ${
              activeTab === 'pdf'
                ? 'bg-white text-blue-700 shadow-sm dark:bg-slate-800 dark:text-blue-400'
                : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            <FileText size={16} />
            ملف PDF ملون (مع الهيدر)
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('excel')}
            className={`flex flex-1 items-center justify-center gap-2 rounded-xl py-2 text-xs font-bold transition-all ${
              activeTab === 'excel'
                ? 'bg-white text-emerald-700 shadow-sm dark:bg-slate-800 dark:text-emerald-400'
                : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            <FileSpreadsheet size={16} />
            كشف Excel الملون (.xlsx)
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('image')}
            className={`flex flex-1 items-center justify-center gap-2 rounded-xl py-2 text-xs font-bold transition-all ${
              activeTab === 'image'
                ? 'bg-white text-blue-700 shadow-sm dark:bg-slate-800 dark:text-blue-400'
                : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            <ImageIcon size={16} />
            صورة الجريد الملون (PNG للواتساب)
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('text')}
            className={`flex flex-1 items-center justify-center gap-2 rounded-xl py-2 text-xs font-bold transition-all ${
              activeTab === 'text'
                ? 'bg-white text-emerald-700 shadow-sm dark:bg-slate-800 dark:text-emerald-400'
                : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            <MessageSquare size={16} />
            نص واتساب المنسق
          </button>
        </div>

        {/* Tab Contents */}
        <div className="flex-1 overflow-y-auto p-5">
          {activeTab === 'pdf' && (
            <div className="space-y-4">
              <div className="rounded-2xl border-2 border-blue-200 bg-blue-50/70 p-5 text-center dark:border-blue-900/50 dark:bg-blue-950/20">
                <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-600 text-white shadow-md">
                  <FileText size={24} />
                </div>
                <h3 className="text-base font-black text-blue-950 dark:text-blue-100">
                  إرسال كشف الحساب كملف PDF احترافي وملون
                </h3>
                <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-[var(--app-text-secondary)]">
                  يحتوي الملف على شعار وهيدر الشركة الرسمي، جدول الحركات الملون، وتلخيص الأرصدة جاهز للطباعة والحفظ.
                </p>
                <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      void handleSharePdf();
                    }}
                    disabled={isExportingPdf}
                    className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-6 py-2.5 text-xs font-black text-white shadow-lg shadow-blue-600/20 transition-all hover:bg-blue-500 active:scale-95 disabled:opacity-60"
                  >
                    {isExportingPdf ? (
                      <Loader2 size={16} className="animate-spin" />
                    ) : (
                      <Send size={16} />
                    )}
                    <span>
                      {isExportingPdf
                        ? 'جاري تجهيز ملف PDF...'
                        : 'تجهيز وإرسال ملف PDF عبر واتساب'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void handleDownloadPdfOnly();
                    }}
                    disabled={isExportingPdf}
                    className="inline-flex items-center gap-2 rounded-xl border border-blue-300 bg-white px-4 py-2.5 text-xs font-bold text-blue-700 shadow-sm transition-all hover:bg-blue-50 active:scale-95 disabled:opacity-60 dark:border-blue-800 dark:bg-slate-800 dark:text-blue-300"
                  >
                    <FileText size={15} />
                    <span>{currencySplit.isDualOrMultiCurrency ? 'تنزيل كشفَي PDF' : 'تنزيل PDF فقط'}</span>
                  </button>
                  {isMobileShareDevice() && (
                    <button
                      type="button"
                      onClick={() => {
                        void handleSharePdf(true);
                      }}
                      disabled={isExportingPdf}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2.5 text-xs font-bold text-emerald-800 shadow-sm transition-all hover:bg-emerald-100 active:scale-95 disabled:opacity-60 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
                    >
                      <Smartphone size={14} />
                      <span>مشاركة الملفات عبر تطبيقات الهاتف</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'excel' && (
            <StatementExcelTab
              isExportingExcel={isExportingExcel}
              onShareExcel={() => {
                void handleShareExcel();
              }}
              onShareExcelNative={() => {
                void handleShareExcel(true);
              }}
              onDownloadExcel={() => {
                void handleDownloadExcel();
              }}
            />
          )}

          {activeTab === 'image' && (
            <StatementImageTab
              gridImageRef={gridImageRef}
              party={party}
              company={company}
              companyNameAr={companyNameAr}
              dateRangeText={dateRangeText}
              bankInfoText={bankInfoText}
              sarMovements={sarMovements}
              yerMovements={yerMovements}
              sarSummary={sarSummary}
              yerSummary={yerSummary}
              isCapturingImage={isCapturingImage}
              isSendingDirect={isSendingDirect}
              isValidPhone={isValidPhone}
              copiedType={copiedType}
              onSendGridImageDirect={() => {
                void handleSendGridImageDirectUltraMsg();
              }}
              onCopyGridImage={() => {
                void handleCopyGridImage();
              }}
              onDownloadGridImage={() => {
                void handleDownloadGridImage();
              }}
            />
          )}

          {activeTab === 'text' && (
            <StatementTextTab
              whatsappMessage={whatsappMessage}
              isValidPhone={isValidPhone}
              isSendingDirect={isSendingDirect}
              copiedType={copiedType}
              onSendDirect={() => {
                void handleSendDirectUltraMsg();
              }}
              onCopyText={() => {
                void handleCopyText();
              }}
              onOpenWhatsAppWeb={handleOpenWhatsAppWeb}
              onOpenWhatsAppApp={handleOpenWhatsAppApp}
            />
          )}
        </div>

        {/* Modal Footer */}
        <div className="flex items-center justify-between border-t border-[var(--app-border)] bg-slate-50/80 px-6 py-3 dark:bg-slate-900/50">
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            {movements.length} حركة مسجلة في هذا الكشف
          </span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 shadow-sm hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            إغلاق
          </button>
        </div>
      </div>

      {isExportingPdf && (
        <PdfCaptureHost innerRef={pdfCaptureRef}>
          <StatementPrintSheet
            forPdf
            currency={pdfRenderTarget?.currency ?? 'ALL'}
            company={{
              nameAr: company.name_ar || companyNameAr,
              nameEn: '',
              address: company.address || '',
              phone: company.phone || '',
              taxNumber: company.tax_number || '',
              specialization: '',
              headerText: '',
              logoUrl: company.logo_url || undefined,
            }}
            partyType={exportRole}
            partyName={party.name}
            partyPhone={party.phone || undefined}
            movements={pdfRenderTarget?.movements ?? movements}
            printSubtitle={
              pdfRenderTarget && pdfRenderTarget.currency !== 'ALL'
                ? `كشف حساب ${pdfRenderTarget.currency === 'SAR' ? 'الريال السعودي (SAR)' : pdfRenderTarget.currency === 'YER' ? 'الريال اليمني (YER)' : pdfRenderTarget.currency} — ${dateRangeText}`
                : `الفترة: ${dateRangeText}`
            }
          />
        </PdfCaptureHost>
      )}
    </div>
  );
};
