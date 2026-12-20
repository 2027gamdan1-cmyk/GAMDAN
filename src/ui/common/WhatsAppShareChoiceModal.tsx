import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  FileText,
  FileSpreadsheet,
  MessageSquare,
  Phone,
  Copy,
  Check,
  Loader2,
  Send,
  Sparkles,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import {
  sharePdfViaWhatsApp,
  shareExcelViaWhatsApp,
  shareTextViaWhatsApp,
  createPdfFile,
  createExcelFile,
  normalizeWhatsAppPhone,
  sanitizePdfFileName,
  sanitizeExcelFileName,
  isMobileShareDevice,
  blobToBase64,
} from '@/core/utils/shareUtils';
import { buildWarmDocumentGreeting } from '@/core/utils/whatsappGreeting';
import { useFeedbackStore } from '@/features/feedback/store';
import { useAuthStore } from '@/features/auth/store';
import { messagingApi } from '@/features/notifications/messagingApi';

export interface WhatsAppShareChoiceModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  partyName?: string | undefined;
  defaultPhone?: string | undefined;
  textMessage: string;
  pdfFileName: string;
  pdfCaption?: string | undefined;
  onGeneratePdfBlob: () => Promise<Blob>;
  excelFileName?: string | undefined;
  excelCaption?: string | undefined;
  onGenerateExcelBlob?: (() => Promise<Blob>) | undefined;
  /** Pauses background pre-generation while parent async dependencies (e.g. balance) load. */
  pdfReadyTrigger?: boolean | undefined;
  /** Entity ID used when logging direct WhatsApp gateway sends. */
  referenceId?: string | undefined;
}

interface PreparedFileState {
  blob: Blob;
  file: File;
  fileName: string;
  sizeKb: number;
}

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export const WhatsAppShareChoiceModal: React.FC<WhatsAppShareChoiceModalProps> = ({
  isOpen,
  onClose,
  title,
  partyName,
  defaultPhone = '',
  textMessage,
  pdfFileName,
  pdfCaption,
  onGeneratePdfBlob,
  excelFileName,
  excelCaption,
  onGenerateExcelBlob,
  pdfReadyTrigger = true,
  referenceId,
}) => {
  const { showToast } = useFeedbackStore();
  const companyId = useAuthStore(s => s.user?.company_id);
  const resolvedDefaultPhone = normalizeWhatsAppPhone(defaultPhone, partyName);
  const [phone, setPhone] = useState(resolvedDefaultPhone);
  const [pdfStatus, setPdfStatus] = useState<'idle' | 'preparing' | 'ready' | 'error'>('idle');
  const [preparedPdf, setPreparedPdf] = useState<PreparedFileState | null>(null);
  const [excelStatus, setExcelStatus] = useState<'idle' | 'preparing' | 'ready' | 'error'>('idle');
  const [preparedExcel, setPreparedExcel] = useState<PreparedFileState | null>(null);
  const [isSendingDirect, setIsSendingDirect] = useState(false);
  const [whatsappGatewayEnabled, setWhatsappGatewayEnabled] = useState(false);
  const [copied, setCopied] = useState(false);
  const [showTextPreview, setShowTextPreview] = useState(false);

  const phoneInputRef = useRef<HTMLInputElement>(null);
  const generatePdfRef = useRef(onGeneratePdfBlob);
  generatePdfRef.current = onGeneratePdfBlob;
  const generateExcelRef = useRef(onGenerateExcelBlob);
  generateExcelRef.current = onGenerateExcelBlob;

  useEffect(() => {
    if (isOpen) {
      setPhone(normalizeWhatsAppPhone(defaultPhone, partyName));
      setShowTextPreview(false);
      setCopied(false);
    } else {
      setPdfStatus('idle');
      setPreparedPdf(null);
      setExcelStatus('idle');
      setPreparedExcel(null);
    }
  }, [isOpen, defaultPhone, partyName]);

  // Safely check whether automated WhatsApp gateway is active without requiring QueryClientProvider
  useEffect(() => {
    let cancelled = false;
    if (!isOpen || !companyId) {
      setWhatsappGatewayEnabled(false);
      return;
    }
    void messagingApi
      .getConfig(companyId)
      .then(cfg => {
        if (!cancelled) {
          setWhatsappGatewayEnabled(Boolean(cfg?.whatsapp_enabled && cfg?.whatsapp_api_url));
        }
      })
      .catch(() => {
        if (!cancelled) setWhatsappGatewayEnabled(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, companyId]);

  // Pre-generate PDF in the background on modal open
  useEffect(() => {
    if (!isOpen || !pdfReadyTrigger) return;
    let cancelled = false;

    const prepare = async () => {
      setPdfStatus('preparing');
      setPreparedPdf(null);
      await new Promise<void>(resolve => {
        requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 120)));
      });
      if (cancelled) return;
      try {
        const blob = await generatePdfRef.current();
        if (cancelled) return;
        const safeName = sanitizePdfFileName(pdfFileName);
        const file = createPdfFile(blob, safeName);
        const sizeKb = Math.max(1, Math.round(blob.size / 1024));
        setPreparedPdf({ blob, file, fileName: safeName, sizeKb });
        setPdfStatus('ready');
      } catch {
        if (!cancelled) {
          setPdfStatus('error');
        }
      }
    };

    void prepare();
    return () => {
      cancelled = true;
    };
  }, [isOpen, pdfReadyTrigger, pdfFileName]);

  // Pre-generate Excel in the background when Excel generator is provided
  useEffect(() => {
    if (!isOpen || !pdfReadyTrigger || !generateExcelRef.current) return;
    let cancelled = false;

    const prepareExcel = async () => {
      setExcelStatus('preparing');
      setPreparedExcel(null);
      try {
        const generator = generateExcelRef.current;
        if (!generator) return;
        const blob = await generator();
        if (cancelled) return;
        const safeName = sanitizeExcelFileName(excelFileName || `${pdfFileName}.xlsx`);
        const file = createExcelFile(blob, safeName);
        const sizeKb = Math.max(1, Math.round(blob.size / 1024));
        setPreparedExcel({ blob, file, fileName: safeName, sizeKb });
        setExcelStatus('ready');
      } catch {
        if (!cancelled) {
          setExcelStatus('error');
        }
      }
    };

    void prepareExcel();
    return () => {
      cancelled = true;
    };
  }, [isOpen, pdfReadyTrigger, excelFileName, pdfFileName]);

  if (!isOpen) return null;

  const hasExcelOption = Boolean(onGenerateExcelBlob);
  const resolvedCaptionPdf =
    pdfCaption ||
    buildWarmDocumentGreeting({
      partyName,
      documentLabel: `${title} (PDF)`,
    });
  const resolvedCaptionExcel =
    excelCaption ||
    buildWarmDocumentGreeting({
      partyName,
      documentLabel: `${title} (Excel)`,
    });
  const normalizedTargetPhone = normalizeWhatsAppPhone(phone);

  const requireRecipientPhoneIfNeeded = (): string | null => {
    const cleanPhone = normalizeWhatsAppPhone(phone);
    if (cleanPhone.length >= 9) return cleanPhone;
    // Only require a recipient phone when the document actually belongs to a party
    if (Boolean(partyName || defaultPhone)) {
      phoneInputRef.current?.focus();
      showToast('يرجى إدخال رقم هاتف العميل لفتح محادثته مباشرة في واتساب', 'error');
      return null;
    }
    return '';
  };

  const trySendGatewayDocument = async (
    targetPhone: string,
    fileState: PreparedFileState,
    mimeType: string,
    captionText: string
  ): Promise<boolean> => {
    if (!whatsappGatewayEnabled || !companyId || targetPhone.length < 9) return false;
    setIsSendingDirect(true);
    try {
      const documentBase64 = await blobToBase64(fileState.blob);
      const res = await messagingApi.sendDirectWhatsApp({
        companyId,
        toPhone: targetPhone,
        message: captionText,
        eventType: 'share',
        ...(referenceId ? { referenceId } : {}),
        documentBase64,
        documentName: fileState.fileName,
        mimeType,
      });
      if (res.ok) {
        showToast('تم إرسال الملف مباشرة إلى واتساب العميل بنجاح!', 'success');
        onClose();
        return true;
      }
    } catch {
      // Fall back cleanly to direct WhatsApp chat + file download
    } finally {
      setIsSendingDirect(false);
    }
    return false;
  };

  const handleShareOutcome = (
    result: 'native' | 'aborted' | 'downloaded' | 'download_and_wa',
    kindLabel: string
  ) => {
    if (result === 'native') {
      showToast(`تم فتح نافذة مشاركة ملف الـ ${kindLabel} بنجاح`, 'success');
      onClose();
      return;
    }
    if (result === 'aborted') {
      return;
    }
    if (result === 'downloaded') {
      showToast(`تم تنزيل ملف الـ ${kindLabel} — يمكنك إرفاقه في المحادثة`, 'info');
      return;
    }
    showToast(
      `تم تنزيل ملف الـ ${kindLabel} وفتح محادثة العميل مباشرة في واتساب — أرفق الملف داخل المحادثة`,
      'success'
    );
    onClose();
  };

  const handleSendPdf = async () => {
    const targetPhone = requireRecipientPhoneIfNeeded();
    if (targetPhone === null) return;

    if (preparedPdf) {
      const preOpened =
        whatsappGatewayEnabled && targetPhone.length >= 9 && !isMobileShareDevice()
          ? window.open('about:blank', '_blank')
          : null;
      if (whatsappGatewayEnabled && targetPhone.length >= 9) {
        const sent = await trySendGatewayDocument(
          targetPhone,
          preparedPdf,
          'application/pdf',
          resolvedCaptionPdf
        );
        if (sent) {
          if (preOpened && !preOpened.closed) preOpened.close();
          return;
        }
      }
      const result = await sharePdfViaWhatsApp({
        blob: preparedPdf.blob,
        file: preparedPdf.file,
        fileName: preparedPdf.fileName,
        shareTitle: title,
        shareText: resolvedCaptionPdf,
        phone: targetPhone,
        openWhatsAppOnDesktop: true,
        preOpenedWindow: preOpened,
      });
      handleShareOutcome(result, 'PDF');
      return;
    }

    // Open WhatsApp tab synchronously BEFORE awaiting PDF generation so desktop browsers never block it
    const preOpenedWindow = !isMobileShareDevice() ? window.open('about:blank', '_blank') : null;
    setPdfStatus('preparing');
    try {
      const blob = await generatePdfRef.current();
      const safeName = sanitizePdfFileName(pdfFileName);
      const file = createPdfFile(blob, safeName);
      const sizeKb = Math.max(1, Math.round(blob.size / 1024));
      const state: PreparedFileState = { blob, file, fileName: safeName, sizeKb };
      setPreparedPdf(state);
      setPdfStatus('ready');

      const result = await sharePdfViaWhatsApp({
        blob,
        file,
        fileName: safeName,
        shareTitle: title,
        shareText: resolvedCaptionPdf,
        phone: targetPhone,
        openWhatsAppOnDesktop: true,
        preOpenedWindow,
      });
      handleShareOutcome(result, 'PDF');
    } catch {
      if (preOpenedWindow && !preOpenedWindow.closed) {
        preOpenedWindow.close();
      }
      setPdfStatus('error');
      showToast('تعذر تجهيز ملف الـ PDF للمشاركة', 'error');
    }
  };

  const handleSendExcel = async () => {
    const generator = generateExcelRef.current;
    if (!generator) return;

    const targetPhone = requireRecipientPhoneIfNeeded();
    if (targetPhone === null) return;

    if (preparedExcel) {
      const preOpened =
        whatsappGatewayEnabled && targetPhone.length >= 9 && !isMobileShareDevice()
          ? window.open('about:blank', '_blank')
          : null;
      if (whatsappGatewayEnabled && targetPhone.length >= 9) {
        const sent = await trySendGatewayDocument(
          targetPhone,
          preparedExcel,
          XLSX_MIME,
          resolvedCaptionExcel
        );
        if (sent) {
          if (preOpened && !preOpened.closed) preOpened.close();
          return;
        }
      }
      const result = await shareExcelViaWhatsApp({
        blob: preparedExcel.blob,
        file: preparedExcel.file,
        fileName: preparedExcel.fileName,
        shareTitle: title,
        shareText: resolvedCaptionExcel,
        phone: targetPhone,
        openWhatsAppOnDesktop: true,
        preOpenedWindow: preOpened,
      });
      handleShareOutcome(result, 'Excel');
      return;
    }

    const preOpenedWindow = !isMobileShareDevice() ? window.open('about:blank', '_blank') : null;
    setExcelStatus('preparing');
    try {
      const blob = await generator();
      const safeName = sanitizeExcelFileName(excelFileName || `${pdfFileName}.xlsx`);
      const file = createExcelFile(blob, safeName);
      const sizeKb = Math.max(1, Math.round(blob.size / 1024));
      setPreparedExcel({ blob, file, fileName: safeName, sizeKb });
      setExcelStatus('ready');

      const result = await shareExcelViaWhatsApp({
        blob,
        file,
        fileName: safeName,
        shareTitle: title,
        shareText: resolvedCaptionExcel,
        phone: targetPhone,
        openWhatsAppOnDesktop: true,
        preOpenedWindow,
      });
      handleShareOutcome(result, 'Excel');
    } catch {
      if (preOpenedWindow && !preOpenedWindow.closed) {
        preOpenedWindow.close();
      }
      setExcelStatus('error');
      showToast('تعذر تجهيز ملف الـ Excel للمشاركة', 'error');
    }
  };

  const handleSendDirectGatewayPdf = async () => {
    const cleanPhone = requireRecipientPhoneIfNeeded();
    if (!cleanPhone || !preparedPdf) return;
    const sent = await trySendGatewayDocument(
      cleanPhone,
      preparedPdf,
      'application/pdf',
      resolvedCaptionPdf
    );
    if (!sent) {
      showToast('تعذر الإرسال عبر بوابة واتساب، جرب الإرسال المباشر للمحادثة', 'error');
    }
  };

  const handleSendText = () => {
    const targetPhone = requireRecipientPhoneIfNeeded();
    if (targetPhone === null) return;
    shareTextViaWhatsApp(textMessage, targetPhone);
    showToast('تم فتح محادثة العميل في واتساب بالرسالة المنسقة', 'success');
    onClose();
  };

  const handleCopyText = async () => {
    try {
      await navigator.clipboard.writeText(textMessage);
      setCopied(true);
      showToast('تم نسخ النص إلى الحافظة', 'success');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      showToast('تعذر نسخ النص', 'error');
    }
  };

  const isBusy = pdfStatus === 'preparing' || excelStatus === 'preparing' || isSendingDirect;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end justify-center bg-slate-950/70 p-0 backdrop-blur-xs animate-in fade-in duration-150 sm:items-center sm:p-3"
      onClick={onClose}
    >
      <div
        className="max-h-[92dvh] w-full max-w-xl overflow-y-auto rounded-t-2xl border border-[var(--app-border)] bg-[var(--app-surface)] pb-[env(safe-area-inset-bottom)] text-[var(--app-text)] shadow-2xl sm:rounded-2xl sm:pb-0"
        onClick={e => e.stopPropagation()}
        dir="rtl"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--app-border)] bg-emerald-600 px-3.5 py-2.5 text-white sm:px-5 sm:py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/15">
              <Send size={18} />
            </div>
            <div>
              <h3 className="text-sm font-black">إرسال مباشر عبر واتساب — {title}</h3>
              <p className="text-[11px] text-emerald-100">
                {partyName ? `المستلم: ${partyName} — ` : ''}
                يفتح مباشرة صفحة العميل على واتساب مع تنزيل الملف المحدد
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-white/80 hover:bg-white/15 hover:text-white"
          >
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="space-y-4 p-5">
          {/* Recipient Phone Input */}
          <div>
            <label className="mb-1.5 flex items-center justify-between gap-1.5 text-xs font-bold text-[var(--app-text-secondary)]">
              <span className="flex items-center gap-1.5">
                <Phone size={13} className="text-emerald-600" />
                <span>رقم واتساب العميل المستلم</span>
              </span>
              {normalizedTargetPhone.length >= 9 ? (
                <span dir="ltr" className="font-mono text-[11px] font-black text-emerald-700 dark:text-emerald-400">
                  wa.me/{normalizedTargetPhone}
                </span>
              ) : (
                <span className="text-[10px] font-bold text-amber-600 dark:text-amber-400">
                  أدخل رقم الهاتف للتوجيه المباشر لصفحة العميل
                </span>
              )}
            </label>
            <input
              ref={phoneInputRef}
              type="tel"
              dir="ltr"
              value={phone}
              onChange={e => setPhone(e.target.value)}
              placeholder="مثال: 77xxxxxxx أو 96777xxxxxxx أو 9665xxxxxxxx"
              className="w-full rounded-xl border border-[var(--app-border)] bg-[var(--app-bg)] px-3.5 py-2.5 font-mono text-sm font-bold text-[var(--app-text)] focus:border-emerald-500 focus:outline-none"
            />
          </div>

          {/* Choice Grid: PDF + Optional Excel + Text */}
          <div className={`grid grid-cols-1 gap-3 ${hasExcelOption ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}>
            {/* Option 1: Professional Colored PDF */}
            <button
              type="button"
              onClick={() => void handleSendPdf()}
              disabled={isSendingDirect}
              className="group relative flex flex-col items-start gap-2 rounded-2xl border-2 border-blue-600/80 bg-blue-50/70 p-3.5 text-right transition-all hover:bg-blue-100/80 hover:shadow-md active:scale-[0.99] disabled:opacity-60 dark:bg-blue-950/30 dark:hover:bg-blue-950/50"
            >
              <div className="flex w-full items-center justify-between gap-1">
                <span className="inline-flex items-center gap-1 rounded-full bg-blue-600 px-2 py-0.5 text-[10px] font-black text-white">
                  <Sparkles size={10} />
                  PDF ملون
                </span>
                {pdfStatus === 'preparing' && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold text-blue-700 dark:text-blue-300">
                    <Loader2 size={11} className="animate-spin" />
                    تجهيز...
                  </span>
                )}
                {pdfStatus === 'ready' && preparedPdf && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                    <CheckCircle2 size={10} />
                    {preparedPdf.sizeKb} KB
                  </span>
                )}
                {pdfStatus === 'error' && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold text-rose-600">
                    <AlertCircle size={10} />
                    إعادة
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 text-blue-900 dark:text-blue-200">
                {pdfStatus === 'preparing' ? (
                  <Loader2 size={18} className="animate-spin text-blue-600" />
                ) : (
                  <FileText size={18} className="text-blue-600" />
                )}
                <span className="text-xs font-black">إرسال PDF للعميل</span>
              </div>
              <p className="text-[10.5px] leading-relaxed text-[var(--app-text-secondary)]">
                تنزيل الـ PDF وفتح محادثة العميل في واتساب مباشرة.
              </p>
            </button>

            {/* Option 2: Excel (.xlsx) when supported */}
            {hasExcelOption && (
              <button
                type="button"
                onClick={() => void handleSendExcel()}
                disabled={isSendingDirect}
                className="group relative flex flex-col items-start gap-2 rounded-2xl border-2 border-teal-600/80 bg-teal-50/70 p-3.5 text-right transition-all hover:bg-teal-100/80 hover:shadow-md active:scale-[0.99] disabled:opacity-60 dark:bg-teal-950/30 dark:hover:bg-teal-950/50"
              >
                <div className="flex w-full items-center justify-between gap-1">
                  <span className="inline-flex items-center gap-1 rounded-full bg-teal-600 px-2 py-0.5 text-[10px] font-black text-white">
                    Excel (.xlsx)
                  </span>
                  {excelStatus === 'preparing' && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-teal-700 dark:text-teal-300">
                      <Loader2 size={11} className="animate-spin" />
                      تجهيز...
                    </span>
                  )}
                  {excelStatus === 'ready' && preparedExcel && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                      <CheckCircle2 size={10} />
                      {preparedExcel.sizeKb} KB
                    </span>
                  )}
                  {excelStatus === 'error' && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-rose-600">
                      <AlertCircle size={10} />
                      إعادة
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2 text-teal-900 dark:text-teal-200">
                  {excelStatus === 'preparing' ? (
                    <Loader2 size={18} className="animate-spin text-teal-600" />
                  ) : (
                    <FileSpreadsheet size={18} className="text-teal-600" />
                  )}
                  <span className="text-xs font-black">إرسال Excel للعميل</span>
                </div>
                <p className="text-[10.5px] leading-relaxed text-[var(--app-text-secondary)]">
                  تنزيل ملف Excel وفتح محادثة العميل في واتساب مباشرة.
                </p>
              </button>
            )}

            {/* Option 3: Formatted Text Message */}
            <button
              type="button"
              onClick={handleSendText}
              disabled={isBusy}
              className="group flex flex-col items-start gap-2 rounded-2xl border-2 border-emerald-600/70 bg-emerald-50/70 p-3.5 text-right transition-all hover:bg-emerald-100/80 hover:shadow-md active:scale-[0.99] disabled:opacity-60 dark:bg-emerald-950/30 dark:hover:bg-emerald-950/50"
            >
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-black text-white">
                سريع ومباشر
              </span>
              <div className="flex items-center gap-2 text-emerald-900 dark:text-emerald-200">
                <MessageSquare size={18} className="text-emerald-600" />
                <span className="text-xs font-black">رسالة نصية منسقة</span>
              </div>
              <p className="text-[10.5px] leading-relaxed text-[var(--app-text-secondary)]">
                إرسال ملخص التفاصيل والمبالغ كنص مباشرة داخل محادثة العميل.
              </p>
            </button>
          </div>

          {/* Optional Direct Gateway PDF Send (only when WhatsApp gateway is configured) */}
          {whatsappGatewayEnabled && preparedPdf && (
            <button
              type="button"
              onClick={() => void handleSendDirectGatewayPdf()}
              disabled={isBusy}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-600 px-4 py-2.5 text-xs font-black text-white shadow-xs transition-colors hover:bg-emerald-700 disabled:opacity-50"
            >
              {isSendingDirect ? (
                <Loader2 size={15} className="animate-spin" />
              ) : (
                <Send size={15} />
              )}
              <span>إرسال ملف الـ PDF تلقائياً عبر بوابة واتساب المنشأة</span>
            </button>
          )}

          {/* Toggle Text Preview + Copy */}
          <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-bg)] p-3">
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => setShowTextPreview(p => !p)}
                className="text-xs font-bold text-blue-700 hover:underline dark:text-blue-400"
              >
                {showTextPreview ? 'إخفاء معاينة النص' : 'معاينة الرسالة النصية قبل الإرسال'}
              </button>
              <button
                type="button"
                onClick={handleCopyText}
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-2.5 py-1 text-[11px] font-bold hover:bg-[var(--app-surface-hover)]"
              >
                {copied ? <Check size={12} className="text-emerald-600" /> : <Copy size={12} />}
                <span>{copied ? 'تم النسخ' : 'نسخ النص'}</span>
              </button>
            </div>
            {showTextPreview && (
              <pre className="mt-2.5 max-h-40 overflow-y-auto whitespace-pre-wrap rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] p-2.5 font-sans text-xs leading-relaxed text-[var(--app-text)]">
                {textMessage}
              </pre>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default WhatsAppShareChoiceModal;
