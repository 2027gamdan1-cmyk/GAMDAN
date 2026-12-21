import { supabase } from './supabaseClient';

export interface FallbackPollState {
  interval: ReturnType<typeof setInterval>;
  /** Guards against overlapping polls during slow/degraded networks. */
  running: boolean;
  /** Consecutive poll cycles while the channel stays down (drives backoff). */
  failures: number;
}

export type RealtimeChannel = ReturnType<typeof supabase.channel>;

export interface AlZahraGlobalRegistry {
  __ALZ_FALLBACK_INTERVALS__?: Map<string, FallbackPollState>;
  __ALZ_CHANNELS__?: Map<string, RealtimeChannel>;
}

// Registry lives on `window` so Vite HMR swaps never orphan live channels or intervals.
export const registryRef = window as unknown as AlZahraGlobalRegistry;

let fallbackPollsMap = registryRef.__ALZ_FALLBACK_INTERVALS__;
if (!fallbackPollsMap) {
  fallbackPollsMap = new Map<string, FallbackPollState>();
  registryRef.__ALZ_FALLBACK_INTERVALS__ = fallbackPollsMap;
}
export const fallbackPolls: Map<string, FallbackPollState> = fallbackPollsMap;

let realtimeGeneration = 0;

export const getRealtimeGeneration = (): number => realtimeGeneration;

/**
 * Leaf teardown helper shared by `auth/store` and `useRealtimeSync`
 * (breaks the only runtime circular dependency in the repository).
 */
export const teardownAllRealtimeSync = (): void => {
  realtimeGeneration += 1;
  if (typeof window === 'undefined') return;
  if (registryRef.__ALZ_CHANNELS__) {
    for (const channel of registryRef.__ALZ_CHANNELS__.values()) {
      void supabase.removeChannel(channel).catch(() => undefined);
    }
    registryRef.__ALZ_CHANNELS__.clear();
  }
  if (registryRef.__ALZ_FALLBACK_INTERVALS__) {
    for (const state of registryRef.__ALZ_FALLBACK_INTERVALS__.values()) {
      clearInterval(state.interval);
    }
    registryRef.__ALZ_FALLBACK_INTERVALS__.clear();
  }
};
