/**
 * Zero-dependency Supabase Realtime WebSocket trigger for local-edge.
 * Listens for postgres_changes on shared tables and triggers a debounced delta sync
 * in < 2 seconds while keeping setInterval polling as the offline/fallback safety net.
 */

const WATCHED_TABLES = ['products', 'product_stock', 'parties', 'exchange_rates'];

export class RealtimeTrigger {
  /**
   * @param {{
   *   supabaseUrl: string,
   *   anonKey: string,
   *   onChange: (table?: string) => void,
   *   debounceMs?: number,
   * }} opts
   */
  constructor({ supabaseUrl, anonKey, onChange, debounceMs = 1500 }) {
    this.supabaseUrl = (supabaseUrl || '').replace(/\/+$/, '');
    this.anonKey = anonKey || '';
    this.onChange = onChange;
    this.debounceMs = debounceMs;
    this.ws = null;
    this.heartbeatTimer = null;
    this.reconnectTimer = null;
    this.debounceTimer = null;
    this.stopped = true;
    this.connected = false;
    this.lastEventAt = null;
    this.reconnectAttempt = 0;
    this.ref = 1;
  }

  getStatus() {
    return {
      connected: this.connected,
      lastEventAt: this.lastEventAt,
      reconnectAttempt: this.reconnectAttempt,
      stopped: this.stopped,
    };
  }

  getWsUrl() {
    if (!this.supabaseUrl || !this.anonKey) return null;
    const base = this.supabaseUrl.replace(/^http/i, 'ws');
    return `${base}/realtime/v1/websocket?apikey=${encodeURIComponent(this.anonKey)}&vsn=1.0.0`;
  }

  scheduleSync(table) {
    if (this.stopped) return;
    if (this.debounceTimer) clearTimeout(this.debounceTimer);
    this.debounceTimer = setTimeout(() => {
      this.debounceTimer = null;
      if (!this.stopped) {
        try {
          this.onChange(table);
        } catch {
          // Non-fatal: periodic polling remains active as fallback
        }
      }
    }, this.debounceMs);
    this.debounceTimer.unref?.();
  }

  sendJson(payload) {
    if (this.ws && this.ws.readyState === 1) {
      this.ws.send(JSON.stringify(payload));
    }
  }

  start() {
    if (typeof WebSocket !== 'function') {
      return false;
    }
    const url = this.getWsUrl();
    if (!url) return false;
    this.stopped = false;
    this.connect(url);
    return true;
  }

  connect(url) {
    if (this.stopped) return;
    try {
      const ws = new WebSocket(url);
      this.ws = ws;

      ws.addEventListener('open', () => {
        if (this.stopped) {
          ws.close();
          return;
        }
        this.connected = true;
        this.reconnectAttempt = 0;
        const postgresChanges = WATCHED_TABLES.map(table => ({
          event: '*',
          schema: 'public',
          table,
        }));
        this.sendJson({
          topic: 'realtime:edge-mirror',
          event: 'phx_join',
          payload: { config: { postgres_changes: postgresChanges } },
          ref: String(this.ref++),
        });
        this.heartbeatTimer = setInterval(() => {
          this.sendJson({
            topic: 'phoenix',
            event: 'heartbeat',
            payload: {},
            ref: String(this.ref++),
          });
        }, 25_000);
        this.heartbeatTimer.unref?.();
      });

      ws.addEventListener('message', event => {
        try {
          const msg = JSON.parse(String(event.data || '{}'));
          if (msg.event === 'postgres_changes') {
            this.lastEventAt = new Date().toISOString();
            const table = msg?.payload?.data?.table;
            this.scheduleSync(table);
          }
        } catch {
          // Ignore non-JSON frames
        }
      });

      const handleCloseOrError = () => {
        this.connected = false;
        this.clearTimers();
        this.ws = null;
        if (!this.stopped) {
          const delayMs = Math.min(60_000, 5_000 * Math.pow(2, this.reconnectAttempt));
          this.reconnectAttempt += 1;
          this.reconnectTimer = setTimeout(() => this.connect(url), delayMs);
          this.reconnectTimer.unref?.();
        }
      };

      ws.addEventListener('close', handleCloseOrError);
      ws.addEventListener('error', handleCloseOrError);
    } catch {
      if (!this.stopped) {
        const delayMs = Math.min(60_000, 5_000 * Math.pow(2, this.reconnectAttempt));
        this.reconnectAttempt += 1;
        this.reconnectTimer = setTimeout(() => this.connect(url), delayMs);
        this.reconnectTimer.unref?.();
      }
    }
  }

  clearTimers() {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
  }

  stop() {
    this.stopped = true;
    this.clearTimers();
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // Ignore close errors during shutdown
      }
      this.ws = null;
    }
  }
}
