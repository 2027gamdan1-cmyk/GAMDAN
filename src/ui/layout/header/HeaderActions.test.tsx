import { render, screen } from '@testing-library/react';
import { act } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';

const themeState = { theme: 'dark' as const, toggleTheme: vi.fn() };
const authState = { user: { id: 'user-1', company_id: 'comp-1', full_name: 'أحمد' } };
const i18nState = { lang: 'ar', dir: 'rtl', setLang: vi.fn() };
const notifState = { getCompanyUnreadCount: (): number => 0, notifications: [] as unknown[] };
const soundState = { isSoundEnabled: true, toggleSound: vi.fn() };

function selectFrom<S, R = S>(state: S, sel?: (s: S) => R): R {
  return typeof sel === 'function' ? sel(state) : (state as unknown as R);
}

/**
 * Regression guard for the frozen unread badge.
 *
 * السبب: `useChatStore.getState().getTotalUnreadCount()` كانت تُقرأ داخل JSX،
 * وهذا لا يُشترك في تحديثات المخزن ⇒ الشارة لا تتغيّر عند وصول رسالة جديدة
 * خارج صفحة المحادثة (وهي الحالة الوحيدة التي تظهر فيها الشارة أصلاً).
 */
vi.mock('../../../lib/themeStore', () => ({
  useThemeStore: <R,>(sel?: (s: typeof themeState) => R): R => selectFrom(themeState, sel),
}));

vi.mock('../../../features/auth/store', () => ({
  useAuthStore: <R,>(sel?: (s: typeof authState) => R): R => selectFrom(authState, sel),
}));

vi.mock('../../../lib/i18nStore', () => ({
  useI18nStore: <R,>(sel?: (s: typeof i18nState) => R): R => selectFrom(i18nState, sel),
}));

vi.mock('../../../lib/hooks/useTranslation', () => ({
  useTranslation: () => ({ t: (key: string): string => key }),
}));

vi.mock('../../../features/notifications/store', () => ({
  useNotificationStore: <R,>(sel?: (s: typeof notifState) => R): R => selectFrom(notifState, sel),
  useSoundStore: <R,>(sel?: (s: typeof soundState) => R): R => selectFrom(soundState, sel),
}));

vi.mock('../../../lib/hooks/useNetworkStatus', () => ({
  useNetworkStatus: () => 'online',
}));

vi.mock('../../../core/lib/sync-store', () => ({
  SYNC_STORE_CHANGED_EVENT: 'alzhra-sync-store-changed',
  syncStore: {
    getPending: (): Promise<unknown[]> => Promise.resolve([]),
    getDeadLetter: (): Promise<unknown[]> => Promise.resolve([]),
  },
}));

vi.mock('../../../core/lib/react-query', () => ({
  subscribeSyncQueueProcessing: (listener: (syncing: boolean) => void) => {
    listener(false);
    return (): void => undefined;
  },
}));

vi.mock('../../../features/auth/hooks', () => ({
  useLogout: () => ({ logout: vi.fn(), isLoggingOut: false }),
  useIsSuperAdmin: () => ({ data: false }),
}));

vi.mock('../../../features/accompanying-info/store/accompanyingInfoStore', () => ({
  useAccompanyingInfoStore: () => ({ enabled: false, toggleEnabled: vi.fn() }),
}));

vi.mock('../../../features/notifications/components/NotificationDropdown', () => ({
  default: () => null,
}));
vi.mock('../../components/SyncStatusModal', () => ({ default: () => null }));
vi.mock('../../../features/auth/components/LogoutConfirmModal', () => ({
  default: () => null,
}));
vi.mock('../../../features/accompanying-info/components/AccompanyingInfoToggle', () => ({
  AccompanyingInfoToggle: () => null,
}));

import HeaderActions from './HeaderActions';
import { useChatStore } from '../../../features/chat/stores/chatStore';

const chatBadge = (): HTMLElement => screen.getByRole('button', { name: 'المحادثات والتواصل الداخلي' });

const setUnread = (counts: number[]): void => {
  act(() => {
    useChatStore.setState({
      channels: counts.map((unread_count, index) => ({
        id: `ch-${String(index)}`,
        company_id: 'comp-1',
        type: 'branch' as const,
        name: `قناة ${String(index)}`,
        is_private: false,
        created_at: '2026-11-05T08:00:00.000Z',
        updated_at: '2026-11-05T08:00:00.000Z',
        unread_count,
      })),
    });
  });
};

describe('HeaderActions — شارة المحادثات غير المقروءة', () => {
  beforeEach(() => {
    useChatStore.setState({ channels: [] });
  });

  it('تظهر وتتحدّث فوراً مع تغيّر المخزن دون إعادة تركيب', async () => {
    render(
      <MemoryRouter>
        <HeaderActions />
      </MemoryRouter>
    );
    // استقرار تحديثات المخزن غير المتزامنة (عدّاد المزامنة) قبل القياس
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 0));
    });

    expect(chatBadge()).toHaveTextContent('');

    setUnread([2, 1]);
    expect(chatBadge()).toHaveTextContent('3');

    setUnread([5, 5]);
    expect(chatBadge()).toHaveTextContent('9+');

    setUnread([1, 0]);
    expect(chatBadge()).toHaveTextContent('1');
    expect(chatBadge()).not.toHaveTextContent('9+');
  });
});
