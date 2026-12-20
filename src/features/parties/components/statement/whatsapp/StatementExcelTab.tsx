import React from 'react';
import { Download, Share2, FileSpreadsheet, Smartphone } from 'lucide-react';
import { isMobileShareDevice } from '../../../../../core/utils/shareUtils';

interface StatementExcelTabProps {
  isExportingExcel: boolean;
  onShareExcel: () => void;
  onShareExcelNative?: () => void;
  onDownloadExcel: () => void;
}

export const StatementExcelTab: React.FC<StatementExcelTabProps> = ({
  isExportingExcel,
  onShareExcel,
  onShareExcelNative,
  onDownloadExcel,
}) => {
  return (
    <div className="space-y-4">
      <div className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-emerald-300 bg-emerald-50/40 p-6 text-center dark:border-emerald-800/50 dark:bg-emerald-950/20">
        <div className="rounded-2xl bg-emerald-600 p-4 text-white shadow-lg shadow-emerald-600/20">
          <FileSpreadsheet size={36} />
        </div>
        <h3 className="mt-3 text-sm font-bold text-slate-800 dark:text-slate-100">
          كشوف إكسل تفصيلية ملونة ومنظمة (.xlsx)
        </h3>
        <p className="mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
          ملف إكسل احترافي بحدود شبكية واضحة وتلوين حسب نوع الحركة والعملة. عند وجود رصيد في كل من{' '}
          <strong>الريال السعودي (SAR)</strong> و<strong>الريال اليمني (YER)</strong> يتم إنشاء وإرسال{' '}
          <strong>كشفين منفصلين تلقائياً</strong>.
        </p>

        <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={onShareExcel}
            disabled={isExportingExcel}
            className="flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-bold text-white shadow-md transition-all hover:bg-emerald-700 disabled:opacity-50"
          >
            <Share2 size={16} />
            {isExportingExcel ? 'جاري تجهيز الملف...' : 'إرسال عبر واتساب العميل مباشرة'}
          </button>

          <button
            type="button"
            onClick={onDownloadExcel}
            disabled={isExportingExcel}
            className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 shadow-sm transition-all hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <Download size={15} />
            تنزيل Excel فقط
          </button>

          {isMobileShareDevice() && onShareExcelNative && (
            <button
              type="button"
              onClick={onShareExcelNative}
              disabled={isExportingExcel}
              className="flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2.5 text-xs font-bold text-emerald-800 shadow-sm transition-all hover:bg-emerald-100 disabled:opacity-50 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
            >
              <Smartphone size={14} />
              مشاركة الملفات عبر تطبيقات الهاتف
            </button>
          )}
        </div>
      </div>

      <div className="rounded-xl border border-[var(--app-border)] bg-slate-50 p-4 text-xs text-slate-600 dark:bg-slate-900/40 dark:text-slate-300">
        <span className="font-bold text-emerald-600 dark:text-emerald-400">
          💡 للمستخدمين على الكمبيوتر والهاتف:
        </span>
        <p className="mt-1 leading-relaxed text-[11px] text-slate-500 dark:text-slate-400">
          عند النقر على الإرسال، يتم تنزيل الملف (أو الملفين تلقائياً لعملتَي SAR و YER) ونسخ الرسالة الترحيبية وفتح محادثة العميل في واتساب مباشرة لإرفاق الملفات وإرسالها بسهولة.
        </p>
      </div>
    </div>
  );
};

