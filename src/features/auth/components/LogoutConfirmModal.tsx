
import type React from 'react';
import { useEffect, useState } from 'react';
import { LogOut, AlertTriangle } from 'lucide-react';
import Modal from '../../../ui/base/Modal';
import Button from '../../../ui/base/Button';
import { useTranslation } from '../../../lib/hooks/useTranslation';
import { syncStore } from '../../../core/lib/sync-store';

interface LogoutConfirmModalProps {
    isOpen: boolean;
    onClose: () => void;
    onConfirm: () => Promise<void>;
    isLoading: boolean;
}

const LogoutConfirmModal: React.FC<LogoutConfirmModalProps> = ({
    isOpen,
    onClose,
    onConfirm,
    isLoading
}) => {
    const { t } = useTranslation();
    const [pendingSyncCount, setPendingSyncCount] = useState(0);
    const [deadLetterCount, setDeadLetterCount] = useState(0);

    useEffect(() => {
        if (!isOpen) return;
        let cancelled = false;
        const deadPromise =
            typeof syncStore.getDeadLetter === 'function'
                ? syncStore.getDeadLetter()
                : Promise.resolve([]);
        void Promise.all([syncStore.getPending(), deadPromise])
            .then(([pendingList, deadList]) => {
                if (!cancelled) {
                    setPendingSyncCount(Array.isArray(pendingList) ? pendingList.length : 0);
                    setDeadLetterCount(Array.isArray(deadList) ? deadList.length : 0);
                }
            })
            .catch(() => {
                if (!cancelled) {
                    setPendingSyncCount(0);
                    setDeadLetterCount(0);
                }
            });
        return () => {
            cancelled = true;
        };
    }, [isOpen]);

    const footer = (
        <div className="flex w-full gap-2 p-1">
            <button
                type="button"
                onClick={onClose}
                disabled={isLoading}
                className="flex-1 py-3 text-[11px] font-bold text-gray-400 bg-gray-50 dark:bg-slate-800/50 border dark:border-slate-800 uppercase tracking-widest hover:bg-gray-100 dark:hover:bg-slate-800 transition-colors disabled:opacity-50"
            >
                {t('cancel') || 'إلغاء'}
            </button>
            <Button
                onClick={() => {
                    void onConfirm();
                }}
                isLoading={isLoading}
                variant="danger"
                className="flex-[2] rounded-none text-[11px] font-bold bg-rose-600 border-rose-700 shadow-xl uppercase tracking-widest"
                leftIcon={<LogOut size={16} />}
            >
                {t('logout_confirm') || 'تسجيل الخروج'}
            </Button>
        </div>
    );

    return (
        <Modal
            isOpen={isOpen}
            onClose={onClose}
            icon={AlertTriangle}
            title={t('logout_title') || 'تأكيد تسجيل الخروج'}
            description={t('logout_desc') || 'هل أنت متأكد أنك تريد تسجيل الخروج من النظام؟'}
            footer={footer}
            size="sm"
        >
            <div className="flex flex-col items-center justify-center py-6 px-4">
                <div className="w-16 h-16 rounded-full bg-rose-50 dark:bg-rose-900/20 flex items-center justify-center mb-4">
                    <LogOut size={32} className="text-rose-600 dark:text-rose-400" />
                </div>
                <p className="text-center text-sm text-gray-500 dark:text-gray-400 leading-relaxed max-w-xs">
                    {t('logout_warning') || 'سيتم مسح كافة البيانات المؤقتة وسيتم توجيهك إلى صفحة تسجيل الدخول.'}
                </p>
                {(pendingSyncCount > 0 || deadLetterCount > 0) && (
                    <div className="mt-4 w-full rounded-xl border border-amber-300 bg-amber-50 p-3 text-right text-xs font-bold text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                        ⚠️ تنبيه هام: يوجد حالياً
                        {pendingSyncCount > 0 ? ` (${String(pendingSyncCount)}) معاملة محلية غير متزامنة` : ''}
                        {pendingSyncCount > 0 && deadLetterCount > 0 ? ' و' : ''}
                        {deadLetterCount > 0 ? ` (${String(deadLetterCount)}) معاملة متعذرة في سجل الفشل` : ''}
                        . تسجيل الخروج الآن سيمسح الطابور المحلي بالكامل؛ يُفضل مزامنتها أو تصديرها أولاً.
                    </div>
                )}
            </div>
        </Modal>
    );
};

export default LogoutConfirmModal;
