/* eslint-disable max-lines-per-function, complexity, @typescript-eslint/strict-boolean-expressions, @typescript-eslint/prefer-nullish-coalescing, @typescript-eslint/explicit-function-return-type */
import { useCallback } from 'react';
import { useNotificationStore } from '../../notifications/store';
import { playAlertSound } from '../../notifications/alertAudioService';
import { useLiveAlertsStore } from '../../notifications/liveAlertsStore';
import { useAuthStore } from '../../auth/store';
import { useChatStore } from '../stores/chatStore';

// Per-channel cooldown so bursts in one room don't mute other conversations.
const NOTIFY_COOLDOWN_MS = 2500;
const lastNotifyByChannel = new Map<string, number>();

/**
 * Hook for playing distinctive chat audio chime and triggering a single deduplicated
 * live popup + notification-center entry for incoming chat messages.
 */
export const useChatNotifications = () => {
  const playIncomingBeep = useCallback(async () => {
    await playAlertSound('chat', true);
  }, []);

  const notifyIncomingMessage = useCallback(
    (senderName: string, messageText: string, conversationId?: string) => {
      const channelKey = conversationId || 'default';
      const now = Date.now();
      const prevAt = lastNotifyByChannel.get(channelKey) ?? 0;
      if (now - prevAt < NOTIFY_COOLDOWN_MS) return;
      lastNotifyByChannel.set(channelKey, now);

      const chatState = useChatStore.getState();
      const isViewingActiveChannel =
        chatState.activeChannelId === conversationId &&
        typeof document !== 'undefined' &&
        !document.hidden;

      if (!isViewingActiveChannel) {
        const preview =
          messageText.length > 90 ? `${messageText.slice(0, 90)}...` : messageText;
        // Route is strictly `/chat` (no `:channelId` param in App routes).
        const targetLink = '#/chat';

        useLiveAlertsStore.getState().pushAlert({
          dedupKey: `chat_${channelKey}_${String(Math.floor(now / 1500))}`,
          kind: 'chat',
          urgency: 'high',
          soundPattern: 'chat',
          badgeLabel: 'رسالة دردشة جديدة',
          title: `💬 رسالة من ${senderName}`,
          message: preview || 'أرسل مرفقاً أو رسالة جديدة',
          metaTags: ['الدردشة الداخلية'],
          sticky: false,
          autoDismissMs: 10000,
          playSound: true,
          desktopNotify: typeof document !== 'undefined' && document.hidden,
          primaryAction: {
            label: 'فتح والرد',
            link: targetLink,
          },
        });

        const user = useAuthStore.getState().user;
        if (user?.company_id) {
          useNotificationStore.getState().addNotification({
            companyId: user.company_id,
            title: `رسالة من ${senderName}`,
            message: preview || 'أرسل مرفقاً أو رسالة جديدة',
            type: 'info',
            category: 'system',
            priority: 'high',
            link: '/chat',
            tag: `chat_${channelKey}`,
            silent: true, // LiveAlertHub already played melody & OS toast!
          });
        }
      } else {
        void playAlertSound('chat', false);
      }
    },
    []
  );

  return {
    playIncomingBeep,
    notifyIncomingMessage,
  };
};
