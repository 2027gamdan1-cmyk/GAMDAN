/* eslint-disable max-lines-per-function, complexity, @typescript-eslint/strict-boolean-expressions, @typescript-eslint/prefer-nullish-coalescing, @typescript-eslint/explicit-function-return-type */
import { useCallback } from 'react';
import { useNotificationStore } from '../../notifications/store';
import { playAlertSound } from '../../notifications/alertAudioService';
import { useLiveAlertsStore } from '../../notifications/liveAlertsStore';
import { showDesktopNotification } from '../../notifications/desktopNotificationService';
import { useAuthStore } from '../../auth/store';
import { useChatStore } from '../stores/chatStore';

// Cooldown so a burst of messages does not stack beeps/desktop popups.
const NOTIFY_COOLDOWN_MS = 2500;
let lastNotifyAt = 0;

/**
 * Hook for playing distinctive chat audio chime and triggering eye-catching live popups
 * + native desktop notifications for incoming chat messages.
 */
export const useChatNotifications = () => {
  const playIncomingBeep = useCallback(async () => {
    await playAlertSound('chat', true);
  }, []);

  const notifyIncomingMessage = useCallback(
    (senderName: string, messageText: string, conversationId?: string) => {
      const now = Date.now();
      if (now - lastNotifyAt < NOTIFY_COOLDOWN_MS) return;
      lastNotifyAt = now;

      const chatState = useChatStore.getState();
      const isViewingActiveChannel =
        chatState.activeChannelId === conversationId &&
        typeof document !== 'undefined' &&
        !document.hidden;

      if (!isViewingActiveChannel) {
        const preview =
          messageText.length > 90 ? `${messageText.slice(0, 90)}...` : messageText;
        const targetLink = conversationId ? `#/chat/${conversationId}` : '#/chat';

        useLiveAlertsStore.getState().pushAlert({
          dedupKey: `chat_${conversationId || 'channel'}_${String(Math.floor(now / 1500))}`,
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
            title: `💬 رسالة محادثة - ${senderName}`,
            message: messageText,
            type: 'info',
            category: 'system',
            priority: 'normal',
            link: targetLink,
            tag: `chat_${conversationId || 'channel'}`,
          });
        }
      } else {
        // Still play a gentle distinctive chime even when viewing the channel
        void playAlertSound('chat', false);
      }

      if (typeof document !== 'undefined' && document.hidden) {
        showDesktopNotification({
          title: `💬 رسالة جديدة من: ${senderName}`,
          body: messageText,
          link: conversationId ? `#/chat/${conversationId}` : '#/chat',
          requireInteraction: true,
          silent: true,
        });
      }
    },
    []
  );

  return { playIncomingBeep, notifyIncomingMessage };
};
