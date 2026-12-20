/**
 * UltraMsg Service (WhatsApp Gateway Integration)
 *
 * Provides typed client methods for UltraMsg instances:
 * - Session status check and QR pairing
 * - Direct chat messages with priority (5 for debt/billing reminders) and reference tracking
 * - Document / Statement sending (PDF, Excel)
 * - Number verification via contacts check
 * - Instance restart / reconnect
 */

import { resolveWhatsAppPhone } from '@/core/utils/whatsapp';

export interface UltraMsgCredentials {
  url?: string | undefined;
  token?: string | undefined;
}

export interface UltraMsgStatusResult {
  ok: boolean;
  status: 'authenticated' | 'standby' | 'qr' | 'loading' | 'disconnected' | 'unknown';
  substatus?: string | undefined;
  raw?: unknown;
  error?: string | undefined;
}

export interface UltraMsgMeResult {
  ok: boolean;
  id?: string | undefined;
  name?: string | undefined;
  phone?: string | undefined;
  error?: string | undefined;
}

export interface UltraMsgSendChatOptions {
  to: string;
  body: string;
  priority?: number | undefined; // 0 = urgent/OTP, 5 = reminders/billing, 10 = queue/promotional
  referenceId?: string | undefined;
  credentials?: UltraMsgCredentials | undefined;
}

export interface UltraMsgSendResult {
  ok: boolean;
  sent: boolean;
  id?: string | undefined;
  message?: string | undefined;
  error?: string | undefined;
}

export interface UltraMsgCheckContactResult {
  ok: boolean;
  isWhatsApp: boolean;
  status?: string | undefined;
  error?: string | undefined;
}

export const DEFAULT_ULTRAMSG_URL = '';
export const DEFAULT_ULTRAMSG_TOKEN = '';
export const DEFAULT_ULTRAMSG_PHONE = '';

function resolveEndpoint(path: string, credentials?: UltraMsgCredentials): { url: string; token: string } {
  const rawUrl = credentials?.url && credentials.url.trim() !== '' ? credentials.url.trim() : DEFAULT_ULTRAMSG_URL;
  const token = credentials?.token && credentials.token.trim() !== '' ? credentials.token.trim() : DEFAULT_ULTRAMSG_TOKEN;
  if (!rawUrl || !token) {
    throw new Error('إعدادات بوابة UltraMsg (الرابط والمفتاح) غير مكتملة');
  }
  const cleanUrl = rawUrl.replace(/\/+$/, '');
  const finalPath = path.replace(/^\/+/, '');
  return {
    url: `${cleanUrl}/${finalPath}`,
    token,
  };
}

export const ultraMsgService = {
  /**
   * Normalizes phone numbers to standard WhatsApp format (e.g. 967XXXXXXXXX).
   */
  formatToPhone(rawPhone: string): string {
    return resolveWhatsAppPhone(rawPhone);
  },

  /**
   * Extracts instance ID (e.g. instanceXXXX) from API URL.
   */
  extractInstanceId(url?: string): string {
    if (!url) return 'غير مهيأ';
    const match = /instance\d+/i.exec(url);
    return match ? match[0] : 'غير مهيأ';
  },

  /**
   * Queries instance connection status (e.g. authenticated, standby, qr).
   */
  async getStatus(credentials?: UltraMsgCredentials): Promise<UltraMsgStatusResult> {
    try {
      const { url, token } = resolveEndpoint('instance/status', credentials);
      const res = await fetch(`${url}?token=${encodeURIComponent(token)}`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
      });
      const data = (await res.json().catch(() => null)) as {
        status?: { accountStatus?: { status?: string; substatus?: string } };
        error?: string;
      } | null;

      if (!res.ok) {
        return {
          ok: false,
          status: 'disconnected',
          error: data?.error || `HTTP ${res.status}`,
        };
      }

      const accStatus = data?.status?.accountStatus?.status;
      const substatus = data?.status?.accountStatus?.substatus;

      let normalizedStatus: UltraMsgStatusResult['status'] = 'unknown';
      if (accStatus === 'authenticated') normalizedStatus = 'authenticated';
      else if (accStatus === 'standby') normalizedStatus = 'standby';
      else if (accStatus === 'qr') normalizedStatus = 'qr';
      else if (accStatus === 'loading') normalizedStatus = 'loading';
      else if (accStatus === 'disconnected') normalizedStatus = 'disconnected';

      return {
        ok: true,
        status: normalizedStatus,
        ...(substatus ? { substatus } : {}),
        raw: data,
      };
    } catch (err) {
      return {
        ok: false,
        status: 'disconnected',
        error: (err as Error).message || 'Connection error',
      };
    }
  },

  /**
   * Returns information about the connected WhatsApp account (or error if not connected).
   */
  async getMe(credentials?: UltraMsgCredentials): Promise<UltraMsgMeResult> {
    try {
      const { url, token } = resolveEndpoint('instance/me', credentials);
      const res = await fetch(`${url}?token=${encodeURIComponent(token)}`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
      });
      const data = (await res.json().catch(() => null)) as {
        id?: string;
        name?: string;
        phone?: string;
        error?: string;
      } | null;

      if (!res.ok || data?.error) {
        return {
          ok: false,
          error: data?.error || `HTTP ${res.status}`,
        };
      }

      return {
        ok: true,
        ...(data?.id ? { id: data.id } : {}),
        ...(data?.name ? { name: data.name } : {}),
        ...(data?.phone ? { phone: data.phone } : {}),
      };
    } catch (err) {
      return {
        ok: false,
        error: (err as Error).message,
      };
    }
  },

  /**
   * Returns live QR code image URL for scanning and pairing.
   */
  getQrImageUrl(credentials?: UltraMsgCredentials): string {
    const { url, token } = resolveEndpoint('instance/qr', credentials);
    return `${url}?token=${encodeURIComponent(token)}&t=${Date.now()}`;
  },

  /**
   * Restarts the WhatsApp instance session.
   */
  async restartInstance(credentials?: UltraMsgCredentials): Promise<{ ok: boolean; error?: string | undefined }> {
    try {
      const { url, token } = resolveEndpoint('instance/restart', credentials);
      const params = new URLSearchParams({ token });
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: params.toString(),
      });
      const data = (await res.json().catch(() => null)) as { success?: boolean; error?: string } | null;
      if (!res.ok || data?.error) {
        return { ok: false, error: data?.error || `HTTP ${res.status}` };
      }
      return { ok: true };
    } catch (err) {
      return { ok: false, error: (err as Error).message };
    }
  },

  /**
   * Checks whether a phone number is registered on WhatsApp.
   */
  async checkContact(rawPhone: string, credentials?: UltraMsgCredentials): Promise<UltraMsgCheckContactResult> {
    const clean = this.formatToPhone(rawPhone);
    if (!clean) return { ok: false, isWhatsApp: false, error: 'رقم هاتف غير صالح' };

    try {
      const { url, token } = resolveEndpoint('contacts/check', credentials);
      const res = await fetch(`${url}?token=${encodeURIComponent(token)}&chatId=${encodeURIComponent(clean)}`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
      });
      const data = (await res.json().catch(() => null)) as {
        status?: string;
        error?: string;
      } | null;

      if (!res.ok || data?.error) {
        return { ok: false, isWhatsApp: false, error: data?.error || `HTTP ${res.status}` };
      }

      return {
        ok: true,
        isWhatsApp: data?.status === 'valid',
        status: data?.status,
      };
    } catch (err) {
      return { ok: false, isWhatsApp: false, error: (err as Error).message };
    }
  },

  /**
   * Sends a direct text message via UltraMsg with priority and reference tracking.
   */
  async sendChatMessage(options: UltraMsgSendChatOptions): Promise<UltraMsgSendResult> {
    const cleanTo = this.formatToPhone(options.to);
    if (!cleanTo || cleanTo.length < 8) {
      return { ok: false, sent: false, error: 'رقم هاتف العميل غير صالح للإرسال' };
    }

    try {
      const { url, token } = resolveEndpoint('messages/chat', options.credentials);
      const params = new URLSearchParams({
        token,
        to: cleanTo,
        body: options.body,
        priority: String(options.priority ?? 5),
        referenceId: options.referenceId || '',
      });

      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: params.toString(),
      });

      const data = (await res.json().catch(() => null)) as {
        sent?: string | boolean;
        message?: string;
        id?: number | string;
        error?: string;
      } | null;

      const isSent = res.ok && (data?.sent === 'true' || data?.sent === true);
      return {
        ok: res.ok,
        sent: isSent,
        ...(data?.id !== undefined ? { id: String(data.id) } : {}),
        ...(data?.message ? { message: data.message } : {}),
        ...(!isSent ? { error: data?.error || data?.message || `HTTP ${res.status}` } : {}),
      };
    } catch (err) {
      return {
        ok: false,
        sent: false,
        error: (err as Error).message || 'خطأ في الاتصال ببوابة UltraMsg',
      };
    }
  },
};

