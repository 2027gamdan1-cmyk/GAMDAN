import { type FC, useEffect, useRef, useState } from 'react';
import {
  ArrowRightLeft,
  BellRing,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  MessageCircle,
  ShoppingBag,
  Truck,
  Volume2,
  VolumeX,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import { useSoundStore } from '../store';
import { playAlertSound, unlockAndTestAlertAudio } from '../alertAudioService';
import {
  useLiveAlertsStore,
  type LiveAlertItem,
  type LiveAlertKind,
} from '../liveAlertsStore';

const MAX_VISIBLE_CARDS = 4;
const REMINDER_INTERVAL_MS = 25_000;
const MAX_REMINDER_REPEATS = 3;

interface AlertTheme {
  shell: string;
  accentBar: string;
  iconBg: string;
  badge: string;
  cta: string;
  Icon: FC<{ size?: number; className?: string }>;
}

const ALERT_THEMES: Record<LiveAlertKind, AlertTheme> = {
  transfer_request: {
    shell:
      'border-amber-400/90 bg-white/95 shadow-[0_12px_40px_rgba(245,158,11,0.32)] ring-2 ring-amber-400/50 dark:border-amber-500 dark:bg-slate-900/95',
    accentBar: 'from-amber-500 via-orange-500 to-rose-500',
    iconBg: 'bg-gradient-to-br from-amber-500 to-orange-600 text-white shadow-md shadow-amber-500/30',
    badge: 'bg-amber-100 text-amber-900 dark:bg-amber-900/50 dark:text-amber-200',
    cta: 'bg-gradient-to-l from-amber-500 to-orange-600 text-white hover:from-amber-600 hover:to-orange-700 shadow-sm',
    Icon: ArrowRightLeft,
  },
  fulfillment: {
    shell:
      'border-indigo-400/90 bg-white/95 shadow-[0_12px_40px_rgba(79,70,229,0.34)] ring-2 ring-indigo-400/50 dark:border-indigo-500 dark:bg-slate-900/95',
    accentBar: 'from-indigo-600 via-violet-500 to-fuchsia-500',
    iconBg: 'bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-md shadow-indigo-500/30',
    badge: 'bg-indigo-100 text-indigo-900 dark:bg-indigo-900/50 dark:text-indigo-200',
    cta: 'bg-gradient-to-l from-indigo-600 to-violet-600 text-white hover:from-indigo-700 hover:to-violet-700 shadow-sm',
    Icon: Truck,
  },
  transfer_approved: {
    shell:
      'border-emerald-400/80 bg-white/95 shadow-[0_10px_30px_rgba(16,185,129,0.24)] ring-1 ring-emerald-400/40 dark:border-emerald-500 dark:bg-slate-900/95',
    accentBar: 'from-emerald-500 to-teal-500',
    iconBg: 'bg-emerald-600 text-white',
    badge: 'bg-emerald-100 text-emerald-900 dark:bg-emerald-900/50 dark:text-emerald-200',
    cta: 'bg-emerald-600 text-white hover:bg-emerald-700',
    Icon: CheckCircle2,
  },
  transfer_rejected: {
    shell:
      'border-rose-400/80 bg-white/95 shadow-[0_10px_30px_rgba(244,63,94,0.24)] ring-1 ring-rose-400/40 dark:border-rose-500 dark:bg-slate-900/95',
    accentBar: 'from-rose-500 to-red-600',
    iconBg: 'bg-rose-600 text-white',
    badge: 'bg-rose-100 text-rose-900 dark:bg-rose-900/50 dark:text-rose-200',
    cta: 'bg-rose-600 text-white hover:bg-rose-700',
    Icon: XCircle,
  },
  chat: {
    shell:
      'border-sky-400/90 bg-white/95 shadow-[0_12px_36px_rgba(2,132,199,0.28)] ring-2 ring-sky-400/45 dark:border-sky-500 dark:bg-slate-900/95',
    accentBar: 'from-sky-500 via-cyan-500 to-teal-500',
    iconBg: 'bg-gradient-to-br from-sky-500 to-teal-600 text-white shadow-md shadow-sky-500/30',
    badge: 'bg-sky-100 text-sky-900 dark:bg-sky-900/50 dark:text-sky-200',
    cta: 'bg-gradient-to-l from-sky-500 to-teal-600 text-white hover:from-sky-600 hover:to-teal-700',
    Icon: MessageCircle,
  },
  internal_sale: {
    shell:
      'border-violet-400/85 bg-white/95 shadow-[0_10px_32px_rgba(124,58,237,0.25)] ring-1 ring-violet-400/40 dark:border-violet-500 dark:bg-slate-900/95',
    accentBar: 'from-violet-500 to-indigo-600',
    iconBg: 'bg-violet-600 text-white',
    badge: 'bg-violet-100 text-violet-900 dark:bg-violet-900/50 dark:text-violet-200',
    cta: 'bg-violet-600 text-white hover:bg-violet-700',
    Icon: Truck,
  },
  sale: {
    shell:
      'border-slate-300 bg-white/95 shadow-xl dark:border-slate-700 dark:bg-slate-900/95',
    accentBar: 'from-emerald-500 to-sky-500',
    iconBg: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300',
    badge: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
    cta: 'bg-slate-900 text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900',
    Icon: ShoppingBag,
  },
  purchase: {
    shell:
      'border-slate-300 bg-white/95 shadow-xl dark:border-slate-700 dark:bg-slate-900/95',
    accentBar: 'from-blue-500 to-indigo-500',
    iconBg: 'bg-blue-100 text-blue-700 dark:bg-blue-900/50 dark:text-blue-300',
    badge: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
    cta: 'bg-slate-900 text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900',
    Icon: ShoppingBag,
  },
  bond: {
    shell:
      'border-slate-300 bg-white/95 shadow-xl dark:border-slate-700 dark:bg-slate-900/95',
    accentBar: 'from-teal-500 to-emerald-500',
    iconBg: 'bg-teal-100 text-teal-700 dark:bg-teal-900/50 dark:text-teal-300',
    badge: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
    cta: 'bg-slate-900 text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900',
    Icon: Wallet,
  },
};

const runPrimaryAction = (alert: LiveAlertItem, dismiss: (id: string) => void): void => {
  if (alert.primaryAction?.onClick !== undefined) {
    alert.primaryAction.onClick();
  } else if (alert.primaryAction?.link !== undefined && alert.primaryAction.link !== '') {
    window.location.hash = alert.primaryAction.link;
  }
  dismiss(alert.id);
};

interface AlertCardProps {
  alert: LiveAlertItem;
  onDismiss: (id: string) => void;
  onSnooze: (id: string) => void;
}

const AlertIconBadge: FC<{ alert: LiveAlertItem; theme: AlertTheme }> = ({ alert, theme }) => {
  const { Icon } = theme;
  return (
    <div className="relative shrink-0">
      <div className={`flex h-10 w-10 items-center justify-center rounded-xl ${theme.iconBg}`}>
        <Icon size={20} className={alert.sticky ? 'animate-bounce' : ''} />
      </div>
      {alert.sticky && (
        <span className="absolute -right-1 -top-1 flex h-3 w-3">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rose-400 opacity-80" />
          <span className="relative inline-flex h-3 w-3 rounded-full bg-rose-500 ring-2 ring-white dark:ring-slate-900" />
        </span>
      )}
    </div>
  );
};

const AlertCardActions: FC<{
  alert: LiveAlertItem;
  ctaClass: string;
  onDismiss: (id: string) => void;
  onSnooze: (id: string) => void;
}> = ({ alert, ctaClass, onDismiss, onSnooze }) => (
  <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
    {alert.primaryAction !== undefined && (
      <button
        type="button"
        onClick={() => {
          runPrimaryAction(alert, onDismiss);
        }}
        className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-black transition-all ${ctaClass}`}
      >
        <span>{alert.primaryAction.label}</span>
        <ExternalLink size={12} />
      </button>
    )}
    {alert.sticky && (
      <button
        type="button"
        onClick={() => {
          onSnooze(alert.id);
        }}
        className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[10px] font-bold text-slate-600 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
      >
        <Clock size={11} />
        <span>تأجيل 5 د</span>
      </button>
    )}
    <button
      type="button"
      onClick={() => {
        onDismiss(alert.id);
      }}
      className="rounded-xl px-2.5 py-1.5 text-[10px] font-bold text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
    >
      تم الاطلاع
    </button>
  </div>
);

const useAutoDismissBar = (
  alert: LiveAlertItem,
  onDismiss: (id: string) => void
): { started: boolean; durationMs: number } => {
  const [started, setStarted] = useState(false);
  const remainingRef = useRef(
    alert.sticky || alert.autoDismissMs <= 0
      ? 0
      : Math.max(0, alert.createdAt + alert.autoDismissMs - Date.now())
  );

  useEffect(() => {
    if (alert.sticky || alert.autoDismissMs <= 0) return;
    const remaining = Math.max(0, alert.createdAt + alert.autoDismissMs - Date.now());
    remainingRef.current = remaining;
    if (remaining <= 0) {
      onDismiss(alert.id);
      return;
    }
    const raf = window.requestAnimationFrame(() => {
      setStarted(true);
    });
    const timer = window.setTimeout(() => {
      onDismiss(alert.id);
    }, remaining);
    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(timer);
    };
  }, [alert.id, alert.sticky, alert.autoDismissMs, alert.createdAt, onDismiss]);

  return { started, durationMs: remainingRef.current };
};

const AlertCardHeader: FC<{
  alert: LiveAlertItem;
  badgeClass: string;
  onDismiss: (id: string) => void;
}> = ({ alert, badgeClass, onDismiss }) => (
  <div className="mb-1 flex items-center justify-between gap-2">
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-black ${badgeClass}`}>
      {alert.sticky && <BellRing size={10} />}
      <span>{alert.badgeLabel}</span>
    </span>
    <button
      type="button"
      onClick={() => {
        onDismiss(alert.id);
      }}
      aria-label="إغلاق التنبيه"
      className="rounded-lg p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
    >
      <X size={14} />
    </button>
  </div>
);

const AlertMetaTags: FC<{ alertId: string; tags: string[] }> = ({ alertId, tags }) => {
  if (tags.length === 0) return null;
  return (
    <div className="mt-1.5 flex flex-wrap gap-1">
      {tags.map((tag, idx) => (
        <span
          key={`${alertId}_${String(idx)}`}
          className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300"
        >
          {tag}
        </span>
      ))}
    </div>
  );
};

const LiveAlertCard: FC<AlertCardProps> = ({ alert, onDismiss, onSnooze }) => {
  const theme = ALERT_THEMES[alert.kind];
  const { started, durationMs } = useAutoDismissBar(alert, onDismiss);
  const pulseClass = alert.sticky ? 'animate-pulse' : '';
  const showProgress = !alert.sticky && alert.autoDismissMs > 0;

  return (
    <div
      role="alert"
      aria-live={alert.urgency === 'urgent' ? 'assertive' : 'polite'}
      className={`animate-in slide-in-from-top-4 fade-in relative overflow-hidden rounded-2xl border backdrop-blur-md transition-all duration-300 ${theme.shell}`}
    >
      <div className={`h-1.5 w-full bg-gradient-to-l ${theme.accentBar} ${pulseClass}`} />
      <div className="p-3">
        <div className="flex items-start gap-2.5">
          <AlertIconBadge alert={alert} theme={theme} />
          <div className="min-w-0 flex-1">
            <AlertCardHeader alert={alert} badgeClass={theme.badge} onDismiss={onDismiss} />
            <h4 className="text-sm font-black leading-snug text-slate-900 dark:text-white">
              {alert.title}
            </h4>
            <p className="mt-0.5 line-clamp-2 text-xs font-medium leading-relaxed text-slate-600 dark:text-slate-300">
              {alert.message}
            </p>
            <AlertMetaTags alertId={alert.id} tags={alert.metaTags} />
            <AlertCardActions
              alert={alert}
              ctaClass={theme.cta}
              onDismiss={onDismiss}
              onSnooze={onSnooze}
            />
          </div>
        </div>
      </div>
      {showProgress && (
        <div className="h-1 w-full bg-slate-100 dark:bg-slate-800">
          <div
            className={`h-full bg-gradient-to-l ${theme.accentBar} transition-[width] ease-linear`}
            style={{
              width: started ? '0%' : '100%',
              transitionDuration: `${String(durationMs)}ms`,
            }}
          />
        </div>
      )}
    </div>
  );
};

const UrgentBeaconBar: FC<{
  urgentCount: number;
  isMinimized: boolean;
  isSoundEnabled: boolean;
  onToggleMinimize: () => void;
  onToggleSound: () => void;
}> = ({ urgentCount, isMinimized, isSoundEnabled, onToggleMinimize, onToggleSound }) => {
  const unitLabel = urgentCount === 1 ? 'تنبيه عاجل' : 'تنبيهات عاجلة';
  return (
    <div
      dir="rtl"
      className="no-print fixed left-0 right-0 top-0 z-[360] flex items-center justify-center gap-3 bg-gradient-to-l from-amber-500 via-orange-600 to-indigo-600 px-3 py-1.5 text-white shadow-lg"
    >
      <span className="relative flex h-2.5 w-2.5 shrink-0">
        <span className="absolute inline-flex h-2.5 w-2.5 animate-ping rounded-full bg-white opacity-80" />
        <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-white" />
      </span>
      <span className="text-xs font-black tracking-tight">
        لديك ({String(urgentCount)}) {unitLabel} بانتظار الإجراء!
      </span>
      <button
        type="button"
        onClick={onToggleMinimize}
        className="inline-flex items-center gap-1 rounded-full bg-white/20 px-2.5 py-0.5 text-[10px] font-black transition-colors hover:bg-white/30"
      >
        {isMinimized ? <ChevronDown size={12} /> : <ChevronUp size={12} />}
        <span>{isMinimized ? 'إظهار التنبيهات' : 'طي مؤقتاً'}</span>
      </button>
      <button
        type="button"
        onClick={onToggleSound}
        title={isSoundEnabled ? 'كتم صوت التنبيهات' : 'تفعيل صوت التنبيهات'}
        className="inline-flex items-center gap-1 rounded-full bg-black/20 px-2 py-0.5 text-[10px] font-bold transition-colors hover:bg-black/30"
      >
        {isSoundEnabled ? <Volume2 size={12} /> : <VolumeX size={12} />}
        <span className="hidden sm:inline">{isSoundEnabled ? 'الصوت يعمل' : 'مكتوم'}</span>
      </button>
    </div>
  );
};

const AlertStackFooter: FC<{
  overflowCount: number;
  visibleCount: number;
  onDismissAll: () => void;
}> = ({ overflowCount, visibleCount, onDismissAll }) => {
  if (overflowCount <= 0 && visibleCount <= 1) return null;
  const label =
    overflowCount > 0
      ? `+${String(overflowCount)} تنبيهات إضافية بالانتظار`
      : `${String(visibleCount)} تنبيهات نشطة`;
  return (
    <div className="pointer-events-auto flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white/95 px-3 py-1.5 text-[10px] font-bold text-slate-600 shadow-md backdrop-blur-md dark:border-slate-700 dark:bg-slate-900/95 dark:text-slate-300">
      <span>{label}</span>
      <button
        type="button"
        onClick={onDismissAll}
        className="font-black text-rose-600 hover:underline dark:text-rose-400"
      >
        إغلاق الكل
      </button>
    </div>
  );
};

const useAlertReminderLoop = (
  alertCount: number,
  markRepeated: (id: string) => void
): number => {
  const [nowTick, setNowTick] = useState(() => Date.now());
  const prevTickRef = useRef(nowTick);
  useEffect(() => {
    if (alertCount === 0) return;
    const id = window.setInterval(() => {
      const now = Date.now();
      const prev = prevTickRef.current;
      prevTickRef.current = now;
      const alerts = useLiveAlertsStore.getState().alerts;
      if (alerts.some(a => a.snoozedUntil !== null && a.snoozedUntil > prev && a.snoozedUntil <= now)) {
        setNowTick(now);
      }
      const pendingUrgent = alerts.find(
        a =>
          a.sticky &&
          a.repeatCount < MAX_REMINDER_REPEATS &&
          (a.snoozedUntil === null || a.snoozedUntil <= now) &&
          now - a.createdAt >= REMINDER_INTERVAL_MS * (a.repeatCount + 1)
      );
      if (pendingUrgent !== undefined) {
        markRepeated(pendingUrgent.id);
        void playAlertSound(pendingUrgent.soundPattern, true);
      }
    }, 5000);
    return () => {
      window.clearInterval(id);
    };
  }, [alertCount, markRepeated]);
  return nowTick;
};

const AudioUnlockPill: FC<{ pattern: LiveAlertItem['soundPattern'] }> = ({ pattern }) => (
  <button
    type="button"
    onClick={() => {
      void unlockAndTestAlertAudio(pattern);
    }}
    className="pointer-events-auto flex items-center justify-center gap-2 rounded-xl border border-amber-400 bg-amber-50 px-3 py-2 text-xs font-black text-amber-900 shadow-lg transition-colors hover:bg-amber-100 dark:border-amber-600 dark:bg-amber-950/90 dark:text-amber-100"
  >
    <Volume2 size={15} className="animate-pulse text-amber-600 dark:text-amber-300" />
    <span>اضغط هنا لتفعيل صوت التنبيهات الفوري</span>
  </button>
);

const LiveAlertStack: FC<{
  visibleAlerts: LiveAlertItem[];
  overflowCount: number;
  topOffset: string;
  showUnlock: boolean;
  onDismiss: (id: string) => void;
  onSnooze: (id: string) => void;
  onDismissAll: () => void;
}> = ({
  visibleAlerts,
  overflowCount,
  topOffset,
  showUnlock,
  onDismiss,
  onSnooze,
  onDismissAll,
}) => (
  <div
    dir="rtl"
    className={`no-print pointer-events-none fixed left-3 right-3 z-[350] flex max-w-[420px] flex-col gap-2.5 sm:left-4 sm:right-auto sm:w-[400px] ${topOffset}`}
  >
    {showUnlock && (
      <AudioUnlockPill pattern={visibleAlerts[0]?.soundPattern ?? 'transfer_request'} />
    )}
    {visibleAlerts.map(alert => (
      <div key={alert.id} className="pointer-events-auto">
        <LiveAlertCard alert={alert} onDismiss={onDismiss} onSnooze={onSnooze} />
      </div>
    ))}
    <AlertStackFooter
      overflowCount={overflowCount}
      visibleCount={visibleAlerts.length}
      onDismissAll={onDismissAll}
    />
  </div>
);

/**
 * LiveAlertHub — Always-mounted floating notification command overlay.
 * Designed for busy auto-parts shop floors.
 */
export const LiveAlertHub: FC = () => {
  const { alerts, isMinimized, dismissAlert, dismissAll, snoozeAlert, markRepeated, setMinimized } =
    useLiveAlertsStore();
  const isSoundEnabled = useSoundStore(s => s.isSoundEnabled);
  const hasUserInteracted = useSoundStore(s => s.hasUserInteracted);
  const toggleSound = useSoundStore(s => s.toggleSound);
  const nowTick = useAlertReminderLoop(alerts.length, markRepeated);

  const activeAlerts = alerts.filter(a => a.snoozedUntil === null || a.snoozedUntil <= nowTick);
  if (activeAlerts.length === 0) return null;

  const urgentCount = activeAlerts.filter(a => a.sticky || a.urgency === 'urgent').length;
  const visibleAlerts = activeAlerts.slice(0, MAX_VISIBLE_CARDS);
  const overflowCount = Math.max(0, activeAlerts.length - MAX_VISIBLE_CARDS);

  return (
    <>
      {urgentCount > 0 && (
        <UrgentBeaconBar
          urgentCount={urgentCount}
          isMinimized={isMinimized}
          isSoundEnabled={isSoundEnabled}
          onToggleMinimize={() => {
            setMinimized(!isMinimized);
          }}
          onToggleSound={toggleSound}
        />
      )}
      {!isMinimized && (
        <LiveAlertStack
          visibleAlerts={visibleAlerts}
          overflowCount={overflowCount}
          topOffset={urgentCount > 0 ? 'top-11' : 'top-4'}
          showUnlock={isSoundEnabled && !hasUserInteracted}
          onDismiss={dismissAlert}
          onSnooze={id => {
            snoozeAlert(id);
          }}
          onDismissAll={dismissAll}
        />
      )}
    </>
  );
};

export default LiveAlertHub;
