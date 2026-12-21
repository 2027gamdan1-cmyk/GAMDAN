import React from 'react';
import { ClipboardCheck, Save, CheckCircle, Loader2, PackageSearch } from 'lucide-react';
import MicroHeader from '../../../../ui/base/MicroHeader';
import Button from '../../../../ui/base/Button';

interface AuditSessionHeaderProps {
  title: string;
  sessionType?: 'regular' | 'opening' | undefined;
  isCompleted: boolean;
  isRestoring: boolean;
  saveStatus: string;
  canManageAudit: boolean;
  isSavingProgress: boolean;
  isFinalizing: boolean;
  isPopulatingWarehouse: boolean;
  onOpenBulkConfirm: () => void;
  onSave: () => void;
  onFinalize: () => void;
}

const SaveStatusHint: React.FC<{ isRestoring: boolean; saveStatus: string }> = ({
  isRestoring,
  saveStatus,
}) => (
  <span className="ml-1 inline-block w-16 select-none self-center text-center text-[10px] font-bold sm:ml-2 sm:w-20">
    {isRestoring ? (
      <span className="animate-pulse text-blue-500">استعادة...</span>
    ) : saveStatus === 'saving' ? (
      <span className="text-amber-500">حفظ...</span>
    ) : saveStatus === 'error' ? (
      <span className="text-rose-500">تعذر الحفظ!</span>
    ) : saveStatus === 'saved' ? (
      <span className="text-emerald-600 dark:text-emerald-400">محفوظ</span>
    ) : null}
  </span>
);

const SessionTypeBadge: React.FC<{ sessionType?: 'regular' | 'opening' | undefined }> = ({
  sessionType,
}) => {
  if (!sessionType) return null;
  const isOpening = sessionType === 'opening';
  return (
    <span
      className={
        isOpening
          ? 'hidden rounded-full border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[10px] font-black text-emerald-700 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 sm:inline-flex'
          : 'hidden rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] font-black text-blue-700 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-300 sm:inline-flex'
      }
      title={
        isOpening
          ? 'جرد افتتاحي: تُرحّل الفروقات إلى حساب الأرصدة الافتتاحية (3200)'
          : 'جرد دوري: تُرحّل الفروقات إلى حساب المصروفات التشغيلية (5200)'
      }
    >
      {isOpening ? 'افتتاحي · 3200' : 'دوري · 5200'}
    </span>
  );
};

export const AuditSessionHeader: React.FC<AuditSessionHeaderProps> = ({
  title,
  sessionType,
  isCompleted,
  isRestoring,
  saveStatus,
  canManageAudit,
  isSavingProgress,
  isFinalizing,
  isPopulatingWarehouse,
  onOpenBulkConfirm,
  onSave,
  onFinalize,
}) => {
  const isSaving = isSavingProgress || saveStatus === 'saving';

  return (
    <MicroHeader
      title={title || 'جلسة جرد'}
      icon={ClipboardCheck}
      actions={
        <div className="flex items-center gap-1 sm:gap-2">
          <SessionTypeBadge sessionType={sessionType} />
          <SaveStatusHint isRestoring={isRestoring} saveStatus={saveStatus} />
          {!isCompleted && canManageAudit && (
            <Button
              variant="outline"
              size="sm"
              onClick={onOpenBulkConfirm}
              isLoading={isPopulatingWarehouse}
              leftIcon={
                isPopulatingWarehouse ? (
                  <Loader2 size={12} className="animate-spin" />
                ) : (
                  <PackageSearch size={12} />
                )
              }
              title="جرد كامل للمستودع"
              className="px-2 sm:px-3"
            >
              <span className="hidden sm:inline">جرد كامل</span>
            </Button>
          )}
          {!isCompleted && (
            <Button
              variant="outline"
              size="sm"
              onClick={onSave}
              isLoading={isSaving}
              disabled={isRestoring}
              leftIcon={<Save size={12} />}
              title="حفظ مسودة"
              className="px-2 sm:px-3"
            >
              <span className="hidden sm:inline">حفظ</span>
            </Button>
          )}
          <Button
            variant="success"
            size="sm"
            onClick={onFinalize}
            isLoading={isFinalizing}
            disabled={isCompleted || isRestoring || !canManageAudit}
            leftIcon={<CheckCircle size={12} />}
            className="border-none bg-emerald-600 px-2 hover:bg-emerald-700 sm:px-3"
            title={canManageAudit ? 'إنهاء وترحيل' : 'يتطلب صلاحية مدير/مالك'}
          >
            <span className="hidden sm:inline">{isCompleted ? 'تم الإغلاق' : 'إنهاء وترحيل'}</span>
          </Button>
        </div>
      }
    />
  );
};
