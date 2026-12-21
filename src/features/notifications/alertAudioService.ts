import { canStartWebAudio, useSoundStore } from './store';
import { logger } from '../../core/utils/logger';

export type AlertSoundPattern =
  | 'transfer_request'
  | 'fulfillment'
  | 'transfer_approved'
  | 'transfer_rejected'
  | 'chat'
  | 'internal_sale'
  | 'activity';

interface ToneStep {
  freq: number;
  startOffsetSec: number;
  durationSec: number;
  gainRatio: number;
  type: OscillatorType;
}

const SOUND_PATTERNS: Record<AlertSoundPattern, ToneStep[]> = {
  // طلب مناقلة وارد: نغمة تصاعدية مزدوجة حازمة لا تُفوَّت في المحل المزدحم
  transfer_request: [
    { freq: 880, startOffsetSec: 0.0, durationSec: 0.14, gainRatio: 0.16, type: 'triangle' },
    { freq: 1108.73, startOffsetSec: 0.14, durationSec: 0.14, gainRatio: 0.18, type: 'triangle' },
    { freq: 1318.51, startOffsetSec: 0.28, durationSec: 0.2, gainRatio: 0.2, type: 'triangle' },
    { freq: 1108.73, startOffsetSec: 0.54, durationSec: 0.12, gainRatio: 0.15, type: 'triangle' },
    { freq: 1318.51, startOffsetSec: 0.66, durationSec: 0.24, gainRatio: 0.2, type: 'triangle' },
  ],
  // فاتورة بيع بيني (العميل قادم للاستلام من فرعك): جرس استقبال مميز
  fulfillment: [
    { freq: 783.99, startOffsetSec: 0.0, durationSec: 0.16, gainRatio: 0.17, type: 'sine' },
    { freq: 659.25, startOffsetSec: 0.16, durationSec: 0.18, gainRatio: 0.16, type: 'sine' },
    { freq: 783.99, startOffsetSec: 0.42, durationSec: 0.15, gainRatio: 0.18, type: 'sine' },
    { freq: 1046.5, startOffsetSec: 0.57, durationSec: 0.28, gainRatio: 0.2, type: 'triangle' },
  ],
  // اعتماد وشحن مناقلة: تآلف إيجابي دافئ
  transfer_approved: [
    { freq: 698.46, startOffsetSec: 0.0, durationSec: 0.13, gainRatio: 0.14, type: 'sine' },
    { freq: 880, startOffsetSec: 0.12, durationSec: 0.13, gainRatio: 0.15, type: 'sine' },
    { freq: 1046.5, startOffsetSec: 0.24, durationSec: 0.24, gainRatio: 0.16, type: 'sine' },
  ],
  // رفض مناقلة: نغمة هابطة واضحة
  transfer_rejected: [
    { freq: 440, startOffsetSec: 0.0, durationSec: 0.18, gainRatio: 0.15, type: 'sawtooth' },
    { freq: 329.63, startOffsetSec: 0.2, durationSec: 0.26, gainRatio: 0.14, type: 'triangle' },
  ],
  // رسائل الدردشة: نغمة سريعة ومميزة (على نمط تطبيقات المحادثة الفورية)
  chat: [
    { freq: 587.33, startOffsetSec: 0.0, durationSec: 0.09, gainRatio: 0.14, type: 'sine' },
    { freq: 880, startOffsetSec: 0.08, durationSec: 0.12, gainRatio: 0.16, type: 'sine' },
    { freq: 1174.66, startOffsetSec: 0.17, durationSec: 0.18, gainRatio: 0.15, type: 'triangle' },
  ],
  // مبيعات داخلية
  internal_sale: [
    { freq: 987.77, startOffsetSec: 0.0, durationSec: 0.12, gainRatio: 0.14, type: 'sine' },
    { freq: 1318.51, startOffsetSec: 0.13, durationSec: 0.2, gainRatio: 0.15, type: 'sine' },
  ],
  // حركة فروع عادية (بيع / شراء / سند)
  activity: [
    { freq: 880, startOffsetSec: 0.0, durationSec: 0.11, gainRatio: 0.08, type: 'sine' },
    { freq: 659.25, startOffsetSec: 0.1, durationSec: 0.14, gainRatio: 0.07, type: 'sine' },
  ],
};

interface WindowWithWebkitAudio {
  AudioContext?: typeof AudioContext;
  webkitAudioContext?: typeof AudioContext;
}

let sharedAlertCtx: AudioContext | null = null;
const lastPlayedByPattern = new Map<AlertSoundPattern, number>();
const PATTERN_COOLDOWN_MS = 1200;

const getOrResumeContext = async (): Promise<AudioContext | null> => {
  if (typeof window === 'undefined' || !canStartWebAudio()) return null;
  const w = window as unknown as WindowWithWebkitAudio;
  const Ctor = w.AudioContext ?? w.webkitAudioContext;
  if (Ctor === undefined) return null;

  if (sharedAlertCtx === null || sharedAlertCtx.state === 'closed') {
    sharedAlertCtx = new Ctor();
  }
  if (sharedAlertCtx.state === 'suspended') {
    try {
      await sharedAlertCtx.resume();
    } catch {
      return null;
    }
  }
  return sharedAlertCtx.state === 'running' ? sharedAlertCtx : null;
};

const scheduleStep = (
  ctx: AudioContext,
  baseTime: number,
  step: ToneStep,
  volume: number
): void => {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = step.type;
  osc.frequency.setValueAtTime(step.freq, baseTime + step.startOffsetSec);

  const start = baseTime + step.startOffsetSec;
  const peak = Math.max(0.005, step.gainRatio * volume);
  const end = start + step.durationSec;

  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.linearRampToValueAtTime(peak, start + 0.018);
  gain.gain.exponentialRampToValueAtTime(0.0001, end);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(start);
  osc.stop(end + 0.02);
  osc.onended = (): void => {
    try {
      osc.disconnect();
      gain.disconnect();
    } catch {
      /* noop */
    }
  };
};

const SOUND_PATTERN_MAP = new Map<AlertSoundPattern, ToneStep[]>(
  Object.entries(SOUND_PATTERNS) as Array<[AlertSoundPattern, ToneStep[]]>
);

const shouldAllowPlayback = (pattern: AlertSoundPattern, force: boolean): boolean => {
  const state = useSoundStore.getState();
  if (!state.isSoundEnabled || state.volume <= 0 || !canStartWebAudio()) return false;
  if (!state.hasUserInteracted && !force) return false;

  const nowMs = Date.now();
  const lastAt = lastPlayedByPattern.get(pattern) ?? 0;
  if (!force && nowMs - lastAt < PATTERN_COOLDOWN_MS) return false;
  lastPlayedByPattern.set(pattern, nowMs);
  return true;
};

/**
 * Plays a distinct, unmistakable Web Audio melody for each ERP alert type.
 */
export async function playAlertSound(
  pattern: AlertSoundPattern,
  force = false
): Promise<boolean> {
  if (!shouldAllowPlayback(pattern, force)) return false;

  try {
    const ctx = await getOrResumeContext();
    if (ctx === null) return false;
    useSoundStore.getState().setUserInteracted();
    const vol = Math.max(0, Math.min(1, useSoundStore.getState().volume));
    if (vol <= 0) return false;
    const steps = SOUND_PATTERN_MAP.get(pattern) ?? [];
    const baseTime = ctx.currentTime + 0.01;
    for (const step of steps) {
      scheduleStep(ctx, baseTime, step, vol);
    }
    return true;
  } catch (err) {
    logger.debug('AlertAudio', 'Sound suppressed by browser policy', err);
    return false;
  }
}

/**
 * Unlocks Web Audio immediately on an explicit user click (e.g., "تفعيل الصوت" pill).
 */
export async function unlockAndTestAlertAudio(
  pattern: AlertSoundPattern = 'transfer_request'
): Promise<boolean> {
  useSoundStore.getState().setUserInteracted();
  return playAlertSound(pattern, true);
}
