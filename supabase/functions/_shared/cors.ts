// ============================================================
// Shared CORS resolver for Supabase Edge Functions
// ============================================================

const PRODUCTION_ORIGINS = [
  'https://alnadari.vercel.app',
  'https://alndari.vercel.app',
  'https://alzhra-erp.vercel.app',
  'https://alzhra-erp.netlify.app',
  'https://alzhra-2030karim2-devs-projects.vercel.app',
  'https://zfglmfzisduofavjibby.supabase.co',
  'https://dagfjncoullstrhbjssr.supabase.co',
  'https://orxlyiokccaodypindye.supabase.co',
];

const LOOPBACK_ORIGIN = /^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/i;

function getConfiguredOrigins(): Set<string> {
  const set = new Set<string>(PRODUCTION_ORIGINS);
  try {
    const siteUrl = Deno.env.get('SITE_URL')?.trim();
    if (siteUrl) set.add(siteUrl.replace(/\/+$/, ''));

    const extra = Deno.env.get('ALLOWED_ORIGINS');
    if (extra) {
      for (const raw of extra.split(',')) {
        const cleaned = raw.trim().replace(/\/+$/, '');
        if (cleaned) set.add(cleaned);
      }
    }
  } catch {
    // fallback to static production origins
  }
  return set;
}

export interface CorsOptions {
  /** Comma separated list; defaults to 'GET, POST, PUT, PATCH, DELETE, OPTIONS'. */
  methods?: string;
  /** Comma separated list; defaults to standard Supabase/App headers. */
  headers?: string;
  /** Seconds the browser may cache the preflight result. */
  maxAgeSeconds?: number;
}

export const DEFAULT_ALLOWED_HEADERS =
  'authorization, x-client-info, apikey, content-type, x-application-name, x-supabase-api-version, x-skip-network-retry, x-cron-secret';

/** Resolves the value of `Access-Control-Allow-Origin` for a request origin. */
export function resolveAllowedOrigin(origin: string | null | undefined): string {
  const configured = getConfiguredOrigins();
  const fallback =
    (() => {
      try {
        return Deno.env.get('SITE_URL')?.trim().replace(/\/+$/, '');
      } catch {
        return undefined;
      }
    })() || PRODUCTION_ORIGINS[0];

  if (!origin) return fallback;

  const normalized = origin.trim().replace(/\/+$/, '');
  if (configured.has(normalized)) return normalized;
  if (LOOPBACK_ORIGIN.test(normalized)) return normalized;

  return fallback;
}

/** Full CORS header set for a single request. */
export function buildCorsHeaders(
  origin: string | null | undefined,
  options: CorsOptions = {}
): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': resolveAllowedOrigin(origin),
    'Access-Control-Allow-Methods': options.methods ?? 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': options.headers ?? DEFAULT_ALLOWED_HEADERS,
    'Access-Control-Max-Age': String(options.maxAgeSeconds ?? 86400),
    Vary: 'Origin',
  };
}
