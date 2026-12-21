import { create } from 'zustand';
import { playAlertSound, type AlertSoundPattern } from './alertAudioService';
import {
  showDesktopNotification,
  startTitleFlash,
  stopTitleFlash,
} from './desktopNotificationService';

export type LiveAlertKind =
  | 'transfer_request'
  | 'fulfillment'
  | 'transfer_approved'
  | 'transfer_rejected'
  | 'chat'
  | 'internal_sale'
  | 'sale'
  | 'purchase'
  | 'bond';

export type LiveAlertUrgency = 'urgent' | 'high' | 'normal';

export interface LiveAlertAction {
  label: string;
  link?: string | undefined;
  onClick?: (() => void) | undefined;
}

export interface LiveAlertItem {
  id: string;
  dedupKey: string;
  kind: LiveAlertKind;
  urgency: LiveAlertUrgency;
  soundPattern: AlertSoundPattern;
  badgeLabel: string;
  title: string;
  message: string;
  metaTags: string[];
  sticky: boolean;
  autoDismissMs: number;
  createdAt: number;
  repeatCount: number;
  snoozedUntil: number | null;
  primaryAction?: LiveAlertAction | undefined;
}

export interface PushLiveAlertInput {
  dedupKey?: string | undefined;
  kind: LiveAlertKind;
  urgency: LiveAlertUrgency;
  soundPattern?: AlertSoundPattern | undefined;
  badgeLabel: string;
  title: string;
  message: string;
  metaTags?: string[] | undefined;
  sticky?: boolean | undefined;
  autoDismissMs?: number | undefined;
  primaryAction?: LiveAlertAction | undefined;
  playSound?: boolean | undefined;
  desktopNotify?: boolean | undefined;
}

const DEFAULT_SOUND_BY_KIND: Record<LiveAlertKind, AlertSoundPattern> = {
  transfer_request: 'transfer_request',
  fulfillment: 'fulfillment',
  transfer_approved: 'transfer_approved',
  transfer_rejected: 'transfer_rejected',
  chat: 'chat',
  internal_sale: 'internal_sale',
  sale: 'activity',
  purchase: 'activity',
  bond: 'activity',
};

const MAX_STORED_ALERTS = 25;

interface LiveAlertsState {
  alerts: LiveAlertItem[];
  isMinimized: boolean;
  pushAlert: (input: PushLiveAlertInput) => string;
  dismissAlert: (id: string) => void;
  dismissAll: () => void;
  snoozeAlert: (id: string, durationMs?: number) => void;
  markRepeated: (id: string) => void;
  setMinimized: (minimized: boolean) => void;
}

const syncDocumentFlash = (alerts: LiveAlertItem[]): void => {
  const now = Date.now();
  const urgentActive = alerts.filter(
    a =>
      (a.urgency === 'urgent' || a.sticky) &&
      (a.snoozedUntil === null || a.snoozedUntil <= now)
  );
  if (urgentActive.length > 0) {
    startTitleFlash(`🚨 ${String(urgentActive.length)} تنبيه عاجل!`);
  } else {
    stopTitleFlash();
  }
};

const buildLiveAlertItem = (input: PushLiveAlertInput, dedupKey: string): LiveAlertItem => {
  const sticky =
    input.sticky ?? (input.kind === 'transfer_request' || input.kind === 'fulfillment');
  const fallbackMs =
    input.urgency === 'high' ? 12000 : input.kind === 'chat' ? 10000 : 7000;
  const autoDismissMs = input.autoDismissMs ?? (sticky ? 0 : fallbackMs);

  return {
    id: `la_${String(Date.now())}_${Math.random().toString(36).slice(2, 8)}`,
    dedupKey,
    kind: input.kind,
    urgency: input.urgency,
    soundPattern: input.soundPattern ?? DEFAULT_SOUND_BY_KIND[input.kind],
    badgeLabel: input.badgeLabel,
    title: input.title,
    message: input.message,
    metaTags: input.metaTags ?? [],
    sticky,
    autoDismissMs,
    createdAt: Date.now(),
    repeatCount: 0,
    snoozedUntil: null,
    primaryAction: input.primaryAction,
  };
};

const emitAlertSideEffects = (input: PushLiveAlertInput, item: LiveAlertItem): void => {
  if (input.playSound !== false) {
    void playAlertSound(item.soundPattern, item.urgency === 'urgent');
  }
  const hidden = typeof document !== 'undefined' && document.hidden;
  if (input.desktopNotify ?? (item.sticky || hidden)) {
    showDesktopNotification({
      title: item.title,
      body: item.message,
      link: item.primaryAction?.link,
      tag: `live_${item.dedupKey}`,
      requireInteraction: item.sticky,
      silent: true,
      onClick: item.primaryAction?.onClick,
    });
  }
};

const applyAlertTransform = (
  set: (
    partial: Partial<LiveAlertsState> | ((state: LiveAlertsState) => Partial<LiveAlertsState>)
  ) => void,
  updater: (alerts: LiveAlertItem[]) => LiveAlertItem[]
): void => {
  set(state => {
    const next = updater(state.alerts);
    syncDocumentFlash(next);
    return { alerts: next };
  });
};

const createLiveAlertsSlice = (
  set: (
    partial: Partial<LiveAlertsState> | ((state: LiveAlertsState) => Partial<LiveAlertsState>)
  ) => void,
  get: () => LiveAlertsState
): LiveAlertsState => ({
  alerts: [],
  isMinimized: false,
  pushAlert: input => {
    const dedupKey = input.dedupKey ?? `${input.kind}:${input.title}:${input.message}`;
    const existing = get().alerts.find(a => a.dedupKey === dedupKey);
    if (existing !== undefined) return existing.id;
    const newAlert = buildLiveAlertItem(input, dedupKey);
    set(state => {
      const merged = [newAlert, ...state.alerts];
      const sticky = merged.filter(a => a.sticky);
      const routine = merged.filter(a => !a.sticky);
      const next = [...sticky, ...routine.slice(0, Math.max(0, MAX_STORED_ALERTS - sticky.length))];
      syncDocumentFlash(next);
      return { alerts: next, isMinimized: false };
    });
    emitAlertSideEffects(input, newAlert);
    return newAlert.id;
  },
  dismissAlert: id => {
    applyAlertTransform(set, list => list.filter(a => a.id !== id));
  },
  dismissAll: () => {
    stopTitleFlash();
    set({ alerts: [], isMinimized: false });
  },
  snoozeAlert: (id, durationMs = 5 * 60 * 1000) => {
    applyAlertTransform(set, list =>
      list.map(a => (a.id === id ? { ...a, snoozedUntil: Date.now() + durationMs } : a))
    );
  },
  markRepeated: id => {
    set(state => ({
      alerts: state.alerts.map(a =>
        a.id === id ? { ...a, repeatCount: a.repeatCount + 1 } : a
      ),
    }));
  },
  setMinimized: isMinimized => {
    set({ isMinimized });
  },
});

export const useLiveAlertsStore = create<LiveAlertsState>(createLiveAlertsSlice);

type TestAlertKind = 'transfer_request' | 'fulfillment' | 'chat';

const buildTestAlertPayload = (kind: TestAlertKind): PushLiveAlertInput => {
  const stamp = String(Date.now());
  if (kind === 'fulfillment') {
    return {
      dedupKey: `test_ful_${stamp}`,
      kind: 'fulfillment',
      urgency: 'urgent',
      badgeLabel: 'تسليم عميل من فرعك',
      title: '🚚 فاتورة مبيعات بينية — العميل قادم للاستلام',
      message: 'باع فرع وائل النظاري فاتورة وطلب تسليم البضاعة من مخزن غمدان الرئيسي',
      metaTags: ['تجريبي', 'وائل ← غمدان'],
      sticky: true,
      primaryAction: { label: 'فتح أذون التسليم', link: '#/inventory' },
    };
  }
  if (kind === 'chat') {
    return {
      dedupKey: `test_chat_${stamp}`,
      kind: 'chat',
      urgency: 'high',
      badgeLabel: 'رسالة دردشة جديدة',
      title: '💬 رسالة من: فريق المبيعات',
      message: 'هل القطعة متوفرة في المخزن الرئيسي لتجهيزها للعميل الآن؟',
      metaTags: ['تجريبي'],
      sticky: false,
      autoDismissMs: 10000,
      primaryAction: { label: 'فتح والرد', link: '#/chat' },
    };
  }
  return {
    dedupKey: `test_trf_${stamp}`,
    kind: 'transfer_request',
    urgency: 'urgent',
    badgeLabel: 'طلب مناقلة عاجل',
    title: '🚨 طلب مناقلة وارد من فرع وائل النظاري',
    message: 'تم طلب تحويل قطع غيار من فرعك — يرجى المراجعة والاعتماد أو الرفض.',
    metaTags: ['تجريبي', 'عاجل'],
    sticky: true,
    primaryAction: { label: 'مراجعة والاعتماد', link: '#/inventory' },
  };
};

/**
 * Fires a sample live alert + melody so users can preview popups & sounds anytime.
 */
export const triggerTestLiveAlert = (kind: TestAlertKind = 'transfer_request'): void => {
  useLiveAlertsStore.getState().pushAlert(buildTestAlertPayload(kind));
};
