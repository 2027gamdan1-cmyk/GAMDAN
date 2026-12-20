import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DeadLetterMutation, PendingMutation } from '../../core/lib/sync-store';

const getPendingMock = vi.fn<() => Promise<PendingMutation[]>>();
const getDeadLetterMock = vi.fn<() => Promise<DeadLetterMutation[]>>();
const retryDeadLetterMock = vi.fn<(id: string) => Promise<boolean>>();
const retryAllDeadLetterMock = vi.fn<() => Promise<number>>();
const removeDeadLetterMock = vi.fn<(id: string) => Promise<void>>();
const clearDeadLetterMock = vi.fn<() => Promise<void>>();
const dequeueMock = vi.fn<(id: string) => Promise<void>>();
const clearMock = vi.fn<() => Promise<void>>();
const clearPendingMock = vi.fn<() => Promise<void>>();
const exportDiagnosticsMock = vi.fn<() => Promise<Record<string, unknown>>>();
const requestManualSyncMock = vi.fn<() => void>();

vi.mock('../../core/lib/sync-store', () => ({
  SYNC_STORE_CHANGED_EVENT: 'alzhra-sync-store-changed',
  SYNC_MANUAL_TRIGGER_EVENT: 'alzhra-sync-manual-trigger',
  requestManualSync: (): void => {
    requestManualSyncMock();
  },
  syncStore: {
    getPending: (): Promise<PendingMutation[]> => getPendingMock(),
    getDeadLetter: (): Promise<DeadLetterMutation[]> => getDeadLetterMock(),
    retryDeadLetter: (id: string): Promise<boolean> => retryDeadLetterMock(id),
    retryAllDeadLetter: (): Promise<number> => retryAllDeadLetterMock(),
    removeDeadLetter: (id: string): Promise<void> => removeDeadLetterMock(id),
    clearDeadLetter: (): Promise<void> => clearDeadLetterMock(),
    dequeue: (id: string): Promise<void> => dequeueMock(id),
    clear: (): Promise<void> => clearMock(),
    clearPending: (): Promise<void> => clearPendingMock(),
    exportDiagnostics: (): Promise<Record<string, unknown>> => exportDiagnosticsMock(),
  },
}));

vi.mock('../../core/lib/react-query', () => ({
  subscribeSyncQueueProcessing: (listener: (syncing: boolean) => void) => {
    listener(false);
    return (): void => undefined;
  },
}));

vi.mock('../../lib/hooks/useNetworkStatus', () => ({
  useNetworkStatus: () => ({ isOnline: true, isPoorConnection: false }),
}));

vi.mock('../../core/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import SyncStatusModal from './SyncStatusModal';

describe('SyncStatusModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getPendingMock.mockResolvedValue([]);
    getDeadLetterMock.mockResolvedValue([]);
    retryDeadLetterMock.mockResolvedValue(true);
    retryAllDeadLetterMock.mockResolvedValue(0);
  });

  it('renders synced empty state when both queues are empty', async () => {
    render(<SyncStatusModal isOpen={true} onClose={vi.fn()} />);

    expect(await screen.findByText('جميع البيانات متزامنة')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /مزامنة الآن/ })).toBeDisabled();
  });

  it('renders pending items and triggers manual sync on button click', async () => {
    getPendingMock.mockResolvedValue([
      {
        id: 'pending-12345678',
        mutationKey: ['sales', 'create'],
        variables: { total: 250 },
        timestamp: Date.now(),
        retryCount: 1,
        metadata: { idempotencyKey: 'idem-abcdef12' },
      },
    ]);

    render(<SyncStatusModal isOpen={true} onClose={vi.fn()} />);

    expect(await screen.findByText('إنشاء فاتورة مبيعات')).toBeInTheDocument();
    expect(screen.getByText(/المحاولة 1 \/ 5/)).toBeInTheDocument();

    const syncBtn = screen.getByRole('button', { name: /مزامنة الآن/ });
    expect(syncBtn).toBeEnabled();
    fireEvent.click(syncBtn);

    expect(requestManualSyncMock).toHaveBeenCalledTimes(1);
  });

  it('auto-switches to dead-letter tab when only failed items exist and retries an entry', async () => {
    getDeadLetterMock.mockResolvedValue([
      {
        id: 'dead-87654321',
        mutationKey: ['bonds', 'create'],
        variables: { amount: 400 },
        timestamp: Date.now() - 60_000,
        retryCount: 5,
        archivedAt: '2026-12-20T12:00:00.000Z',
        reason: '403 Forbidden: role denied',
      },
    ]);

    render(<SyncStatusModal isOpen={true} onClose={vi.fn()} />);

    expect(await screen.findByText('سند مالي')).toBeInTheDocument();
    expect(screen.getByText('403 Forbidden: role denied')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'إعادة المحاولة' }));

    await waitFor(() => {
      expect(retryDeadLetterMock).toHaveBeenCalledWith('dead-87654321');
    });
    // Queue retry is now triggered automatically via syncStore's `source: 'retry'` event
    expect(requestManualSyncMock).not.toHaveBeenCalled();
  });
});
