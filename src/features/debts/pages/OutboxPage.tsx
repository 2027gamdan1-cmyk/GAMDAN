import type React from 'react';
import { useMemo, useState } from 'react';
import { MessageSquareWarning, Copy, Send, FileSpreadsheet } from 'lucide-react';
import { useDebtMessageLog, useDebtFailedMessagesCount } from '../hooks/useDebtQueries';
import { useDebtStatementExport } from '../hooks/useDebtStatementExport';
import { useFeedbackStore } from '../../feedback/store';
import { MESSAGE_STATUS_META } from '../lib/constants';
import { shareTextViaWhatsApp } from '@/core/utils/shareUtils';
import { resolveWhatsAppPhone } from '@/core/utils/whatsapp';
import StatusBadge from '../components/StatusBadge';
import DebtQueryError from '../components/DebtQueryError';
import { OutboxToolbar } from '../components/outbox/OutboxToolbar';
import MobileCardList, { MobileCardRow } from '../../../ui/base/MobileCardList';

/** إعادة إرسال رسالة عبر واتساب — يفتح محادثة المستلم مباشرة على الهاتف والكمبيوتر. */
const openWhatsAppResend = (recipient: string | null | undefined, partyPhone: string | null | undefined, text: string): void => {
  const target = resolveWhatsAppPhone(recipient ?? '') || resolveWhatsAppPhone(partyPhone ?? '');
  if (!target) return;
  shareTextViaWhatsApp(text, target);
};

const isTodayIso = (isoDate: string): boolean => {
  const d = new Date(isoDate);
  const now = new Date();
  return (
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  );
};

const OutboxPage: React.FC = () => {
  const [statusFilter, setStatusFilter] = useState('');
  const [channelFilter, setChannelFilter] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const { showToast } = useFeedbackStore();
  const { exportStatement, exportingPartyId } = useDebtStatementExport();
  const { data: messages, isLoading, isError, refetch } = useDebtMessageLog(
    statusFilter || undefined
  );
  // العدّ من الخادم (HEAD count) — لا يُشتق من الصفحة المحمّلة (حد 200) ولا من الفلتر الحالي.
  const { data: failedCount = 0 } = useDebtFailedMessagesCount();

  const allLoaded = useMemo(() => messages ?? [], [messages]);

  const todayCount = useMemo(
    () => allLoaded.filter(m => isTodayIso(m.created_at)).length,
    [allLoaded]
  );

  const filtered = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    return allLoaded.filter(m => {
      if (channelFilter !== '' && (m.channel ?? '').toLowerCase() !== channelFilter.toLowerCase()) {
        return false;
      }
      if (term === '') return true;
      return (
        (m.parties?.name ?? '').toLowerCase().includes(term) ||
        (m.recipient ?? '').toLowerCase().includes(term) ||
        (m.message_text ?? '').toLowerCase().includes(term)
      );
    });
  }, [allLoaded, channelFilter, searchTerm]);

  const handleCopy = (text: string): void => {
    void navigator.clipboard
      .writeText(text)
      .then(() => {
        showToast('تم نسخ نص الرسالة بنجاح', 'success');
      })
      .catch(() => {
        showToast('تعذر نسخ الرسالة — تحقق من إذن الحافظة', 'warning');
      });
  };

  return (
    <div className="space-y-4 max-md:space-y-2.5">
      <OutboxToolbar
        statusFilter={statusFilter}
        onStatusFilterChange={setStatusFilter}
        channelFilter={channelFilter}
        onChannelFilterChange={setChannelFilter}
        searchTerm={searchTerm}
        onSearchTermChange={setSearchTerm}
        failedCount={failedCount}
        visibleCount={filtered.length}
        todayCount={todayCount}
      />

      {isLoading ? (
        <div className="p-16 text-center text-sm text-[var(--app-text-secondary)] max-md:p-8">
          جاري التحميل...
        </div>
      ) : isError ? (
        <DebtQueryError
          message="تعذّرت قراءة سجل الرسائل من الخادم — لا تعتبر الشاشة الفارغة دليلاً على عدم إرسال أي تذكير."
          onRetry={() => void refetch()}
        />
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border-2 border-dashed border-[var(--app-border)] p-14 text-center text-sm text-[var(--app-text-secondary)] max-md:p-6">
          لا توجد رسائل تطابق خيارات التصفية الحالية
        </div>
      ) : (
        <div className="table-scroll-viewport hidden overflow-x-auto rounded-2xl border border-[var(--app-border)] bg-[var(--app-surface)] shadow-sm md:block">
          <table className="w-full text-right">
            <thead>
              <tr className="border-b border-[var(--app-border)] bg-[var(--app-surface-hover)] text-[10px] font-bold text-[var(--app-text-secondary)]">
                <th className="px-4 py-3 max-md:px-2 max-md:py-2">العميل</th>
                <th className="px-4 py-3 max-md:px-2 max-md:py-2">الرسالة</th>
                <th className="px-4 py-3 max-md:px-2 max-md:py-2">القناة</th>
                <th className="px-4 py-3 max-md:px-2 max-md:py-2">الحالة</th>
                <th className="px-4 py-3 max-md:px-2 max-md:py-2">الوقت</th>
                <th className="px-4 py-3 text-center max-md:px-2 max-md:py-2">إجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--app-border)]">
              {filtered.map(m => {
                const meta = MESSAGE_STATUS_META[m.status] ?? MESSAGE_STATUS_META.sent;
                const isExporting = exportingPartyId === m.party_id;
                return (
                  <tr key={m.id} className="transition-colors hover:bg-[var(--app-surface-hover)]">
                    <td className="px-4 py-3 max-md:px-2 max-md:py-2">
                      <span className="text-xs font-bold text-[var(--app-text)]">
                        {m.parties?.name ?? '—'}
                      </span>
                      {m.recipient !== null && m.recipient !== '' && (
                        <span
                          className="block font-mono text-[10px] text-[var(--app-text-secondary)]"
                          dir="ltr"
                        >
                          {m.recipient}
                        </span>
                      )}
                    </td>
                    <td className="max-w-md px-4 py-3 max-md:px-2 max-md:py-2">
                      <p className="line-clamp-2 whitespace-pre-wrap text-[11px] leading-relaxed text-[var(--app-text-secondary)]">
                        {m.message_text}
                      </p>
                      {m.status === 'failed' && m.error_info !== null && m.error_info !== '' && (
                        <p className="mt-1 flex items-center gap-1 text-[10px] font-bold text-rose-500">
                          <MessageSquareWarning size={11} /> {m.error_info}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 max-md:px-2 max-md:py-2">
                      <span className="text-[10px] font-bold uppercase text-[var(--app-text-secondary)]">
                        {m.channel}
                      </span>
                    </td>
                    <td className="px-4 py-3 max-md:px-2 max-md:py-2">
                      <StatusBadge {...meta} />
                    </td>
                    <td className="px-4 py-3 max-md:px-2 max-md:py-2">
                      <span className="font-mono text-[10px] text-[var(--app-text-secondary)]">
                        {new Date(m.created_at).toLocaleString('en-US')}
                      </span>
                    </td>
                    <td className="px-4 py-3 max-md:px-2 max-md:py-2">
                      <div className="flex items-center justify-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            handleCopy(m.message_text);
                          }}
                          title="نسخ نص الرسالة"
                          className="rounded-lg bg-gray-100 p-1.5 text-gray-600 transition-colors hover:bg-gray-200 dark:bg-slate-800 dark:text-slate-300"
                        >
                          <Copy size={13} />
                        </button>
                        {m.party_id !== null && m.party_id !== '' && (
                          <button
                            type="button"
                            disabled={isExporting}
                            onClick={() => {
                              void exportStatement({
                                party_id: m.party_id ?? '',
                                party_name: m.parties?.name ?? 'العميل',
                                party_phone: m.parties?.phone ?? m.recipient ?? null,
                                currency_code: 'SAR',
                                category: 'active',
                              });
                            }}
                            title="تصدير كشف حساب مزدوج العملة (SAR / YER)"
                            className="rounded-lg bg-blue-50 p-1.5 text-blue-600 transition-colors hover:bg-blue-600 hover:text-white disabled:opacity-50 dark:bg-blue-950/30 dark:text-blue-300"
                          >
                            <FileSpreadsheet size={13} />
                          </button>
                        )}
                        {(resolveWhatsAppPhone(m.recipient ?? '') || resolveWhatsAppPhone(m.parties?.phone ?? '')) !== '' && (
                          <button
                            type="button"
                            onClick={() => {
                              openWhatsAppResend(m.recipient, m.parties?.phone, m.message_text ?? '');
                            }}
                            title="إعادة إرسال عبر واتساب"
                            className="rounded-lg bg-green-50 p-1.5 text-green-600 transition-colors hover:bg-green-600 hover:text-white dark:bg-green-950/30"
                          >
                            <Send size={13} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Mobile Cards — بديل الجدول على الهاتف (يظهر فقط بعد اكتمال التحميل بلا أخطاء) */}
      {!isLoading && !isError && filtered.length > 0 && (
        <MobileCardList>
        {filtered.map(m => {
          const meta = MESSAGE_STATUS_META[m.status] ?? MESSAGE_STATUS_META.sent;
          const isExporting = exportingPartyId === m.party_id;
          return (
            <MobileCardRow
              key={m.id}
              id={m.id}
              title={m.parties?.name ?? '—'}
              subtitle={m.recipient ?? undefined}
              badge={<StatusBadge {...meta} />}
              badgeSecondary={
                <span className="text-[10px] font-bold uppercase text-[var(--app-text-secondary)]">
                  {m.channel}
                </span>
              }
              body={
                <>
                  <p className="line-clamp-3 whitespace-pre-wrap">{m.message_text}</p>
                  {m.status === 'failed' && m.error_info !== null && m.error_info !== '' && (
                    <p className="mt-1 flex items-center gap-1 text-[10px] font-bold text-rose-500">
                      <MessageSquareWarning size={11} /> {m.error_info}
                    </p>
                  )}
                </>
              }
              meta={
                <span className="font-mono text-[10px] text-[var(--app-text-secondary)]">
                  {new Date(m.created_at).toLocaleString('en-US')}
                </span>
              }
              actions={
                <>
                  <span className="flex-1" />
                  <button
                    type="button"
                    onClick={() => {
                      handleCopy(m.message_text);
                    }}
                    title="نسخ نص الرسالة"
                    className="rounded-lg bg-gray-100 p-2 text-gray-600 transition-colors hover:bg-gray-200 active:scale-90 dark:bg-slate-800 dark:text-slate-300"
                  >
                    <Copy size={14} />
                  </button>
                  {m.party_id !== null && m.party_id !== '' && (
                    <button
                      type="button"
                      disabled={isExporting}
                      onClick={() => {
                        void exportStatement({
                          party_id: m.party_id ?? '',
                          party_name: m.parties?.name ?? 'العميل',
                          party_phone: m.parties?.phone ?? m.recipient ?? null,
                          currency_code: 'SAR',
                          category: 'active',
                        });
                      }}
                      title="تصدير كشف حساب مزدوج العملة (SAR / YER)"
                      className="rounded-lg bg-blue-50 p-2 text-blue-600 transition-colors hover:bg-blue-600 hover:text-white active:scale-90 disabled:opacity-50 dark:bg-blue-950/30 dark:text-blue-300"
                    >
                      <FileSpreadsheet size={14} />
                    </button>
                  )}
                  {(resolveWhatsAppPhone(m.recipient ?? '') || resolveWhatsAppPhone(m.parties?.phone ?? '')) !== '' && (
                    <button
                      type="button"
                      onClick={() => {
                        openWhatsAppResend(m.recipient, m.parties?.phone, m.message_text ?? '');
                      }}
                      title="إعادة إرسال عبر واتساب"
                      className="rounded-lg bg-green-50 p-2 text-green-600 transition-colors hover:bg-green-600 hover:text-white active:scale-90 dark:bg-green-950/30"
                    >
                      <Send size={14} />
                    </button>
                  )}
                </>
              }
            />
          );
        })}
      </MobileCardList>
      )}
    </div>
  );
};

export default OutboxPage;
