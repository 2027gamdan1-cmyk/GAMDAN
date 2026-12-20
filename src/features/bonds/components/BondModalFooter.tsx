import type React from 'react';
import { Keyboard, MessageCircle, Save } from 'lucide-react';
import type { BondType } from '../types';
import Button from '../../../ui/base/Button';

interface BondModalFooterProps {
  type: BondType;
  loading: boolean;
  onCancel: () => void;
  onSave: React.MouseEventHandler<HTMLButtonElement>;
  showWhatsAppSave?: boolean | undefined;
  onSaveAndWhatsApp?: React.MouseEventHandler<HTMLButtonElement> | undefined;
}

export function BondModalFooter({
  type,
  loading,
  onCancel,
  onSave,
  showWhatsAppSave = false,
  onSaveAndWhatsApp,
}: BondModalFooterProps): React.ReactElement {
  return (
    <div className="flex w-full items-center justify-between gap-2.5 p-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] sm:gap-3">
      <div className="hidden items-center gap-3 text-xs text-slate-400 lg:flex">
        <span className="flex items-center gap-1 font-mono">
          <Keyboard size={14} />
          <kbd className="rounded bg-slate-100 px-1.5 py-0.5 font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            Ctrl + Enter
          </kbd>{' '}
          للحفظ السريع
        </span>
        <span className="flex items-center gap-1 font-mono">
          <kbd className="rounded bg-slate-100 px-1.5 py-0.5 font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            Esc
          </kbd>{' '}
          للإلغاء
        </span>
      </div>

      <div className="flex w-full flex-wrap items-center gap-2 sm:gap-2.5 lg:w-auto lg:flex-nowrap">
        <Button
          onClick={onCancel}
          variant="outline"
          className="min-h-[44px] flex-1 px-4 py-2.5 text-xs font-bold uppercase transition-all hover:bg-gray-100 dark:hover:bg-slate-800 sm:px-5 sm:py-3 lg:flex-none"
        >
          إلغاء
        </Button>
        {showWhatsAppSave && onSaveAndWhatsApp && (
          <Button
            onClick={onSaveAndWhatsApp}
            isLoading={loading}
            disabled={loading}
            variant="outline"
            className="min-h-[44px] flex-1 border-emerald-500/40 bg-emerald-50 px-4 py-2.5 text-xs font-bold text-emerald-700 transition-all hover:bg-emerald-600 hover:text-white dark:border-emerald-500/30 dark:bg-emerald-950/30 dark:text-emerald-300 dark:hover:bg-emerald-600 dark:hover:text-white sm:px-5 sm:py-3 lg:flex-none"
            leftIcon={<MessageCircle size={17} />}
          >
            حفظ وإرسال واتساب
          </Button>
        )}
        <Button
          onClick={onSave}
          isLoading={loading}
          disabled={loading}
          variant={type === 'receipt' ? 'success' : type === 'transfer' ? 'primary' : 'danger'}
          className="min-h-[44px] flex-[2] px-5 py-2.5 text-xs font-bold uppercase shadow-xl shadow-blue-500/10 sm:px-8 sm:py-3 lg:flex-none"
          leftIcon={<Save size={18} className="transition-transform group-hover:scale-110" />}
        >
          اعتماد السند وحفظه
        </Button>
      </div>
    </div>
  );
}
