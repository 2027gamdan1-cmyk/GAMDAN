import type React from 'react';
import { useState } from 'react';
import { formatLocalDate } from '../../../../../core/utils/dateUtils';
import { resolveWhatsAppPhone } from '../../../../../core/utils/whatsapp';
import {
  blobToBase64,
  isMobileShareDevice,
  shareExcelViaWhatsApp,
  shareMultipleFilesViaWhatsApp,
} from '../../../../../core/utils/shareUtils';
import { messagingApi } from '../../../../notifications/messagingApi';
import {
  exportStatementToExcel,
  generateStatementExcelBlob,
  type CompanyInfo,
  type StatementEntry,
} from '../../../utils/statementExcelExporter';
import {
  buildCurrencyStatementFileName,
  splitStatementEntriesByCurrency,
} from '../../../utils/statementCurrencySplit';
import { buildWarmStatementGreeting } from '../../../../../core/utils/whatsappGreeting';
import type { StatementMovement } from '../../../service';
import type { PartyType } from '../../../types';
import { notifyDirectSendFailure } from './statementWhatsAppUtils';

interface ClipboardCapabilities {
  clipboard?: {
    write?: ((items: ClipboardItem[]) => Promise<void>) | undefined;
  };
}

interface ClipboardItemGlobal {
  ClipboardItem?: typeof ClipboardItem | undefined;
}

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export interface StatementMediaHandlersParams {
  company: CompanyInfo;
  companyId?: string | undefined;
  partyId?: string | undefined;
  partyName: string;
  partyType: PartyType;
  phone: string;
  isValidPhone: boolean;
  whatsappGatewayEnabled?: boolean | undefined;
  startDate: string | undefined;
  endDate: string | undefined;
  dateRangeText?: string | undefined;
  bankInfoText?: string | undefined;
  movements: StatementMovement[];
  statementEntries: StatementEntry[];
  whatsappMessage: string;
  gridImageRef: React.RefObject<HTMLDivElement | null>;
  setCopiedType: React.Dispatch<React.SetStateAction<'text' | 'image' | null>>;
  showToast: (msg: string, type: 'success' | 'error' | 'info' | 'warning') => void;
}

export const useStatementMediaHandlers = (params: StatementMediaHandlersParams) => {
  const [isExportingExcel, setIsExportingExcel] = useState(false);
  const [isCapturingImage, setIsCapturingImage] = useState(false);
  const exportRole = params.partyType === 'supplier' ? 'supplier' : 'customer';

  const handleShareExcel = async (preferNativeShare = false): Promise<void> => {
    const cleanPhone = resolveWhatsAppPhone(params.phone, params.partyName);
    if (!params.isValidPhone || cleanPhone.length < 9) {
      params.showToast('يرجى إدخال رقم واتساب صالح للعميل أولاً لفتح محادثته مباشرة', 'error');
      return;
    }

    const willUseGateway = Boolean(
      !preferNativeShare && params.whatsappGatewayEnabled && params.companyId
    );
    const preOpenedWindow =
      !willUseGateway && !preferNativeShare && !isMobileShareDevice()
        ? window.open('about:blank', '_blank')
        : null;

    setIsExportingExcel(true);
    try {
      const split = splitStatementEntriesByCurrency(params.movements, exportRole);
      const isDual = split.isDualOrMultiCurrency;
      const groupsToExport =
        split.groups.length > 0
          ? split.groups
          : [
              {
                currency: params.statementEntries[0]?.currency || 'SAR',
                labelAr: '',
                shortSlug: params.statementEntries[0]?.currency || 'SAR',
                movements: params.movements,
                entries: params.statementEntries,
                totalDebit: 0,
                totalCredit: 0,
                finalBalance: 0,
                count: params.statementEntries.length,
              },
            ];

      const generatedFiles: Array<{ blob: Blob; fileName: string; currency: string; labelAr: string }> =
        [];
      for (const group of groupsToExport) {
        const blob = await generateStatementExcelBlob(
          params.company,
          params.partyName,
          group.entries,
          {
            partyType: exportRole,
            partyPhone: cleanPhone,
            currencyCode: group.currency,
            dateFrom: params.startDate,
            dateTo: params.endDate,
          }
        );
        const fileName = buildCurrencyStatementFileName(
          params.partyName,
          group.currency,
          'xlsx',
          isDual
        );
        generatedFiles.push({ blob, fileName, currency: group.currency, labelAr: group.labelAr });
      }

      const greetingMsg = buildWarmStatementGreeting({
        partyName: params.partyName,
        partyType: exportRole,
        companyName: params.company.name_ar,
        dateRangeText: params.dateRangeText,
        bankInfo: params.bankInfoText,
        attachmentFormat: isDual ? 'Excel — كشفين منفصلين' : 'Excel (.xlsx)',
        isSeparateDualFiles: isDual,
        currencies: groupsToExport.map(g => ({
          currency: g.currency,
          totalDebit: g.totalDebit,
          totalCredit: g.totalCredit,
          finalBalance: g.finalBalance,
        })),
      });

      if (willUseGateway && params.companyId) {
        let allSent = true;
        for (let i = 0; i < generatedFiles.length; i++) {
          const item = generatedFiles[i];
          if (!item) continue;
          const documentBase64 = await blobToBase64(item.blob);
          const perFileCaption =
            isDual
              ? i === 0
                ? `${greetingMsg}\n\n📎 مرفق (1/${generatedFiles.length}): كشف حساب ${item.labelAr || item.currency}`
                : `📎 مرفق (${i + 1}/${generatedFiles.length}): كشف حساب مستقل لعملة ${item.labelAr || item.currency}`
              : greetingMsg;
          const sendRes = await messagingApi.sendDirectWhatsApp({
            companyId: params.companyId,
            toPhone: cleanPhone,
            message: perFileCaption,
            eventType: 'share',
            ...(params.partyId ? { referenceId: params.partyId } : {}),
            documentBase64,
            documentName: item.fileName,
            mimeType: XLSX_MIME,
          });
          if (!sendRes.ok) {
            allSent = false;
            notifyDirectSendFailure(
              sendRes.error,
              'تعذر الإرسال عبر البوابة — جاري فتح المحادثة',
              params.showToast
            );
            break;
          }
        }
        if (allSent) {
          params.showToast(
            isDual
              ? 'تم إرسال كشفَي الحساب (Excel) المنفصلين لكل عملة مباشرة إلى واتساب العميل بنجاح!'
              : 'تم إرسال كشف حساب Excel مباشرة إلى واتساب العميل بنجاح!',
            'success'
          );
          return;
        }
      }

      const result =
        generatedFiles.length > 1
          ? await shareMultipleFilesViaWhatsApp({
              files: generatedFiles.map(f => ({
                blob: f.blob,
                fileName: f.fileName,
                mimeType: XLSX_MIME,
              })),
              shareText: greetingMsg,
              phone: cleanPhone,
              openWhatsAppOnDesktop: true,
              preferNativeShare,
              preOpenedWindow,
            })
          : await shareExcelViaWhatsApp({
              blob: generatedFiles[0]!.blob,
              fileName: generatedFiles[0]!.fileName,
              shareTitle: `كشف حساب ${params.partyName}`,
              shareText: greetingMsg,
              phone: cleanPhone,
              openWhatsAppOnDesktop: true,
              preferNativeShare,
              preOpenedWindow,
            });

      if (result === 'download_and_wa') {
        try {
          await navigator.clipboard.writeText(greetingMsg);
        } catch {
          // Clipboard optional
        }
        params.showToast(
          isDual
            ? 'تم تنزيل كشفين منفصلين (Excel) لكل عملة وفتح محادثة العميل مباشرة في واتساب — أرفق الملفين في المحادثة'
            : 'تم تنزيل ملف Excel وفتح محادثة العميل مباشرة في واتساب — أرفق الملف في المحادثة',
          'success'
        );
      } else if (result === 'native') {
        params.showToast(
          isDual
            ? 'تمت مشاركة كشفَي حساب Excel المنفصلين بنجاح'
            : 'تمت مشاركة كشف حساب Excel بنجاح',
          'success'
        );
      }
    } catch {
      if (preOpenedWindow && !preOpenedWindow.closed) {
        preOpenedWindow.close();
      }
      params.showToast('تعذر تصدير أو مشاركة ملف Excel', 'error');
    } finally {
      setIsExportingExcel(false);
    }
  };

  const handleDownloadExcel = async (): Promise<void> => {
    setIsExportingExcel(true);
    try {
      const split = splitStatementEntriesByCurrency(params.movements, exportRole);
      if (split.isDualOrMultiCurrency) {
        for (let i = 0; i < split.groups.length; i++) {
          const group = split.groups[i];
          if (!group) continue;
          const fileName = buildCurrencyStatementFileName(
            params.partyName,
            group.currency,
            'xlsx',
            true
          );
          const blob = await generateStatementExcelBlob(
            params.company,
            params.partyName,
            group.entries,
            {
              partyType: exportRole,
              partyPhone: params.phone,
              currencyCode: group.currency,
              dateFrom: params.startDate,
              dateTo: params.endDate,
            }
          );
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = fileName;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          setTimeout(() => URL.revokeObjectURL(url), 4000);
          if (i < split.groups.length - 1) {
            await new Promise<void>(resolve => setTimeout(resolve, 300));
          }
        }
        params.showToast('تم تنزيل كشفين منفصلين Excel (لكل عملة كشف مستقل) بنجاح', 'success');
      } else {
        await exportStatementToExcel(params.company, params.partyName, params.statementEntries, {
          partyType: exportRole,
          partyPhone: params.phone,
          dateFrom: params.startDate,
          dateTo: params.endDate,
        });
        params.showToast('تم تنزيل كشف الحساب Excel بنجاح', 'success');
      }
    } catch {
      params.showToast('فشل تنزيل ملف Excel', 'error');
    } finally {
      setIsExportingExcel(false);
    }
  };

  const handleCapturedImageBlob = async (blob: Blob | null): Promise<void> => {
    if (blob === null) {
      params.showToast('فشل توليد صورة الجريد', 'error');
      setIsCapturingImage(false);
      return;
    }

    const clipboardApi = (navigator as ClipboardCapabilities).clipboard;
    const clipboardItemCtor = (globalThis as ClipboardItemGlobal).ClipboardItem;

    if (clipboardItemCtor !== undefined && clipboardApi?.write !== undefined) {
      try {
        await clipboardApi.write([new clipboardItemCtor({ 'image/png': blob })]);
        params.setCopiedType('image');
        setTimeout(() => {
          params.setCopiedType(null);
        }, 3000);
        params.showToast(
          'تم نسخ صورة كشف الحساب بنجاح! يمكنك الآن لصقها (Ctrl+V) مباشرة في واتساب',
          'success'
        );
      } catch {
        params.showToast('المتصفح لم يسمح بالنسخ المباشر للصورة، يرجى استخدام زر التحميل', 'info');
      }
    } else {
      params.showToast('المتصفح لا يدعم نسخ الصور المباشر، تم توفير زر التحميل', 'info');
    }
    setIsCapturingImage(false);
  };

  const handleCopyGridImage = async (): Promise<void> => {
    if (!params.gridImageRef.current) return;
    setIsCapturingImage(true);
    try {
      const html2canvas = (await import('html2canvas')).default;
      const canvas = await html2canvas(params.gridImageRef.current, {
        scale: 2,
        useCORS: true,
        backgroundColor: '#ffffff',
      });
      canvas.toBlob(blob => {
        void handleCapturedImageBlob(blob);
      }, 'image/png');
    } catch {
      params.showToast('حدث خطأ أثناء التقاط صورة الجريد', 'error');
      setIsCapturingImage(false);
    }
  };

  const handleDownloadGridImage = async (): Promise<void> => {
    if (!params.gridImageRef.current) return;
    setIsCapturingImage(true);
    try {
      const html2canvas = (await import('html2canvas')).default;
      const canvas = await html2canvas(params.gridImageRef.current, {
        scale: 2,
        useCORS: true,
        backgroundColor: '#ffffff',
      });
      const a = document.createElement('a');
      a.href = canvas.toDataURL('image/png');
      a.download = `كشف_حساب_${params.partyName.replace(/\s+/g, '_')}_${formatLocalDate()}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      params.showToast('تم تحميل صورة الجريد بنجاح', 'success');
    } catch {
      params.showToast('فشل تحميل صورة الجريد', 'error');
    } finally {
      setIsCapturingImage(false);
    }
  };

  return {
    isExportingExcel,
    isCapturingImage,
    handleShareExcel,
    handleDownloadExcel,
    handleCopyGridImage,
    handleDownloadGridImage,
  };
};
