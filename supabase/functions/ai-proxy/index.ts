import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { OpenAI } from 'https://esm.sh/openai@4.26.0';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.3';
import { buildCorsHeaders } from '../_shared/cors.ts';

const corsHeaders = (origin: string | null) => buildCorsHeaders(origin);

const ALLOWED_MODELS_BY_PROVIDER: Record<string, ReadonlySet<string>> = {
  deepseek: new Set(['deepseek-chat', 'deepseek-reasoner']),
  gemini: new Set([
    'gemini-3.5-flash-lite',
    'gemini-3.8-flash',
    'gemini-2.5-flash',
    'gemini-2.5-pro',
  ]),
  openrouter: new Set([
    'google/gemini-2.5-flash',
    'google/gemini-2.5-pro',
    'google/gemini-2.0-flash-001',
    'openai/gpt-4o',
    'anthropic/claude-3.5-sonnet',
  ]),
};

/** Maps retired Gemini 2.5 aliases to active current Gemini models. */
const GEMINI_MODEL_ALIAS: Record<string, string> = {
  'gemini-2.5-flash': 'gemini-3.5-flash-lite',
  'gemini-2.5-pro': 'gemini-3.8-flash',
};

/** Dynamically discovers the best active generateContent Gemini model if a model returns 404. */
async function discoverActiveGeminiModel(
  apiKey: string,
  preferPro: boolean,
  signal: AbortSignal
): Promise<string | null> {
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`,
      { signal }
    );
    if (!res.ok) return null;
    const data = await res.json().catch(() => ({}));
    const models: Array<{ name?: string; supportedGenerationMethods?: string[] }> = Array.isArray(
      data?.models
    )
      ? data.models
      : [];
    const candidates = models
      .filter(
        m =>
          typeof m.name === 'string' &&
          m.name.startsWith('models/gemini-') &&
          !m.name.includes('embedding') &&
          !m.name.includes('tts') &&
          !m.name.includes('imagen') &&
          Array.isArray(m.supportedGenerationMethods) &&
          m.supportedGenerationMethods.includes('generateContent')
      )
      .map(m => m.name!.replace(/^models\//, ''));

    if (candidates.length === 0) return null;

    const preferredOrder = preferPro
      ? ['gemini-3.8-flash', 'gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-2.5-pro', 'gemini-2.5-flash']
      : ['gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-3.5-flash', 'gemini-2.5-flash'];
    for (const pref of preferredOrder) {
      if (candidates.includes(pref)) return pref;
    }
    // Otherwise pick the highest-versioned flash/pro model available
    const sorted = [...candidates].sort((a, b) => b.localeCompare(a));
    return sorted[0] ?? null;
  } catch {
    return null;
  }
}

function validateRequest(body: any) {
  const { prompt, messages } = body;
  if (!prompt && (!messages || messages.length === 0)) {
    return { valid: false, error: 'Missing required field: prompt or messages' };
  }
  if (prompt && typeof prompt !== 'string') {
    return { valid: false, error: 'prompt must be a string' };
  }
  if (messages && !Array.isArray(messages)) {
    return { valid: false, error: 'messages must be an array' };
  }
  return { valid: true };
}

function hasMultimodalImages(messages: unknown[]): boolean {
  return messages.some(m => {
    if (!m || typeof m !== 'object') return false;
    const content = (m as { content?: unknown }).content;
    return (
      Array.isArray(content) &&
      content.some(
        part =>
          part &&
          typeof part === 'object' &&
          (part as { type?: unknown }).type === 'image_url'
      )
    );
  });
}

function estimateCostUsd(model: string, promptTokens: number, completionTokens: number): number {
  const m = model.toLowerCase();
  if (m.includes('gemini-2.5-pro')) {
    return Number(((promptTokens * 1.25 + completionTokens * 10) / 1_000_000).toFixed(6));
  }
  if (m.includes('gemini-2.5-flash') || m.includes('gemini-2.0-flash')) {
    return Number(((promptTokens * 0.15 + completionTokens * 0.6) / 1_000_000).toFixed(6));
  }
  if (m.includes('deepseek-reasoner')) {
    return Number(((promptTokens * 0.55 + completionTokens * 2.19) / 1_000_000).toFixed(6));
  }
  if (m.includes('deepseek')) {
    return Number(((promptTokens * 0.14 + completionTokens * 0.28) / 1_000_000).toFixed(6));
  }
  return Number(((promptTokens * 2.5 + completionTokens * 10) / 1_000_000).toFixed(6));
}

const RATE_LIMIT = { maxRequests: 10, windowSeconds: 60 };

type UserScopedClient = ReturnType<typeof createClient>;

async function resolveCompanyAndRateLimit(
  userId: string,
  supabase: UserScopedClient
): Promise<{ allowed: boolean; companyId?: string; retryAfterSec?: number }> {
  try {
    const { data: roles, error: rolesError } = await supabase
      .from('user_company_roles')
      .select('company_id')
      .eq('user_id', userId)
      .order('company_id')
      .limit(1);
    if (rolesError) throw rolesError;

    const companyId: string | undefined = roles?.[0]?.company_id;
    if (!companyId) {
      return { allowed: false, retryAfterSec: RATE_LIMIT.windowSeconds };
    }

    const { data: allowed, error: rpcError } = await supabase.rpc('check_rate_limit', {
      p_company_id: companyId,
      p_endpoint: `ai_proxy:user:${userId}`,
      p_max_requests: RATE_LIMIT.maxRequests,
      p_window_seconds: RATE_LIMIT.windowSeconds,
    });
    if (rpcError) throw rpcError;

    if (allowed !== true) {
      return { allowed: false, companyId, retryAfterSec: RATE_LIMIT.windowSeconds };
    }
    return { allowed: true, companyId };
  } catch (e) {
    console.error('[RateLimit] atomic check failed (fail-CLOSED)', e);
    return { allowed: false, retryAfterSec: RATE_LIMIT.windowSeconds };
  }
}

async function logUsageBestEffort(
  supabaseUrl: string,
  userClient: UserScopedClient,
  payload: {
    company_id: string;
    user_id: string;
    model: string;
    task_type: string;
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
    latency_ms: number;
    cost_estimate?: number;
    is_success: boolean;
    error_type?: string | null;
  }
): Promise<void> {
  try {
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    const dbClient = serviceKey
      ? createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } })
      : userClient;
    await dbClient.from('ai_usage_logs').insert(payload);
  } catch (err) {
    console.warn('[ai-proxy] Failed to persist ai_usage_logs row:', err);
  }
}

serve(async req => {
  const origin = req.headers.get('Origin');
  const headers = corsHeaders(origin);

  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers });
  }

  const reqStart = Date.now();

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(
        JSON.stringify({
          error: 'Unauthorized: Missing Authorization header',
          code: 'AUTH_MISSING',
        }),
        { status: 401, headers: { ...headers, 'Content-Type': 'application/json' } }
      );
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY');
    if (!supabaseUrl || !supabaseAnonKey) {
      return new Response(
        JSON.stringify({
          error: 'Server Error: Supabase configuration missing',
          code: 'CONFIG_ERROR',
        }),
        { status: 500, headers: { ...headers, 'Content-Type': 'application/json' } }
      );
    }

    const supabase = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const jwtToken = authHeader.replace(/^Bearer\s+/i, '').trim();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser(jwtToken);

    if (authError || !user) {
      return new Response(
        JSON.stringify({ error: 'Unauthorized: Invalid token', code: 'AUTH_INVALID' }),
        { status: 401, headers: { ...headers, 'Content-Type': 'application/json' } }
      );
    }

    const rate = await resolveCompanyAndRateLimit(user.id, supabase);
    if (!rate.allowed || !rate.companyId) {
      return new Response(
        JSON.stringify({
          error: 'Rate limit exceeded. Please wait and try again.',
          code: 'RATE_LIMIT',
          retry_after_sec: rate.retryAfterSec,
        }),
        { status: 429, headers: { ...headers, 'Content-Type': 'application/json' } }
      );
    }
    const companyId = rate.companyId;

    let body: any;
    try {
      body = await req.json();
    } catch {
      return new Response(
        JSON.stringify({ error: 'Invalid JSON in request body', code: 'INVALID_BODY' }),
        { status: 400, headers: { ...headers, 'Content-Type': 'application/json' } }
      );
    }

    const validation = validateRequest(body);
    if (!validation.valid) {
      return new Response(
        JSON.stringify({ error: validation.error, code: 'VALIDATION_ERROR' }),
        { status: 400, headers: { ...headers, 'Content-Type': 'application/json' } }
      );
    }

    const {
      prompt,
      messages,
      model,
      systemInstruction,
      temperature,
      maxTokens,
      jsonMode,
      provider,
      taskType,
    } = body;

    const safeTaskType =
      typeof taskType === 'string' && taskType.trim() ? taskType.trim().slice(0, 80) : 'general';

    const finalMessages: any[] = Array.isArray(messages) ? [...messages] : [];
    if (prompt) {
      if (systemInstruction) {
        finalMessages.push({ role: 'system', content: systemInstruction });
      }
      finalMessages.push({ role: 'user', content: prompt });
    }
    const isMultimodal = hasMultimodalImages(finalMessages);
    const MAX_TEXT_PAYLOAD_BYTES = 128 * 1024; // 128 KB limit for non-multimodal payloads
    if (!isMultimodal) {
      const approxBytes = new TextEncoder().encode(JSON.stringify(finalMessages)).length;
      if (approxBytes > MAX_TEXT_PAYLOAD_BYTES) {
        return new Response(
          JSON.stringify({
            error: 'Prompt payload exceeds the 128KB limit',
            code: 'PAYLOAD_TOO_LARGE',
          }),
          { status: 413, headers: { ...headers, 'Content-Type': 'application/json' } }
        );
      }
    }

    let selectedProvider =
      typeof provider === 'string' && provider.trim()
        ? provider.trim()
        : isMultimodal
          ? 'openrouter'
          : 'deepseek';
    if (!Object.hasOwn(ALLOWED_MODELS_BY_PROVIDER, selectedProvider)) {
      return new Response(
        JSON.stringify({ error: 'Unsupported AI provider', code: 'PROVIDER_NOT_ALLOWED' }),
        { status: 400, headers: { ...headers, 'Content-Type': 'application/json' } }
      );
    }

    const deepseekKey = Deno.env.get('DEEPSEEK_API_KEY');
    const geminiKey = Deno.env.get('GEMINI_API_KEY');
    const openrouterKey = Deno.env.get('OPENROUTER_API_KEY');

    // Automatic Provider Fallback when one provider key is missing (never downgrade multimodal to text-only deepseek)
    let requestedModel = typeof model === 'string' ? model.trim() : '';
    if (selectedProvider === 'deepseek' && !deepseekKey) {
      if (geminiKey) {
        selectedProvider = 'gemini';
        requestedModel = 'gemini-2.5-flash';
      } else if (openrouterKey) {
        selectedProvider = 'openrouter';
        requestedModel = 'google/gemini-2.5-flash';
      }
    } else if (selectedProvider === 'gemini' && !geminiKey && openrouterKey) {
      selectedProvider = 'openrouter';
      requestedModel = 'google/gemini-2.5-flash';
    } else if (selectedProvider === 'openrouter' && !openrouterKey) {
      if (geminiKey) {
        selectedProvider = 'gemini';
        requestedModel = 'gemini-2.5-flash';
      } else if (deepseekKey && !isMultimodal) {
        selectedProvider = 'deepseek';
        requestedModel = 'deepseek-chat';
      }
    }

    const apiKey =
      selectedProvider === 'deepseek'
        ? deepseekKey
        : selectedProvider === 'gemini'
          ? geminiKey
          : openrouterKey;
    if (!apiKey) {
      await logUsageBestEffort(supabaseUrl, supabase, {
        company_id: companyId,
        user_id: user.id,
        model: requestedModel || selectedProvider,
        task_type: safeTaskType,
        latency_ms: Date.now() - reqStart,
        is_success: false,
        error_type: 'CONFIG_ERROR',
      });
      return new Response(
        JSON.stringify({
          error: `Server Error: ${selectedProvider.toUpperCase()}_API_KEY not configured`,
          code: 'CONFIG_ERROR',
        }),
        { status: 500, headers: { ...headers, 'Content-Type': 'application/json' } }
      );
    }

    const baseURL =
      selectedProvider === 'deepseek'
        ? 'https://api.deepseek.com/v1'
        : selectedProvider === 'gemini'
          ? 'https://generativelanguage.googleapis.com/v1beta/openai/'
          : 'https://openrouter.ai/api/v1';
    const defaultHeaders: Record<string, string> =
      selectedProvider === 'openrouter'
        ? {
            'HTTP-Referer': 'https://alzhra-erp.vercel.app',
            'X-Title': 'Al Zhra ERP Secure Proxy',
          }
        : {};

    const allowedSet = ALLOWED_MODELS_BY_PROVIDER[selectedProvider]!;
    const defaultModel =
      selectedProvider === 'deepseek'
        ? 'deepseek-chat'
        : selectedProvider === 'gemini'
          ? 'gemini-3.5-flash-lite'
          : 'google/gemini-2.5-flash';
    if (requestedModel && !allowedSet.has(requestedModel)) {
      return new Response(
        JSON.stringify({ error: 'Model is not permitted', code: 'MODEL_NOT_ALLOWED' }),
        { status: 400, headers: { ...headers, 'Content-Type': 'application/json' } }
      );
    }
    const rawSafeModel = requestedModel || defaultModel;
    let safeModel =
      selectedProvider === 'gemini'
        ? (GEMINI_MODEL_ALIAS[rawSafeModel] ?? rawSafeModel)
        : rawSafeModel;

    const openai = new OpenAI({ apiKey, baseURL, defaultHeaders });
    const isReasoner = safeModel === 'deepseek-reasoner';
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), isReasoner ? 90000 : 60000);

    // deepseek-reasoner counts chain-of-thought inside max_tokens; cap at 32768 so content isn't truncated to ""
    const maxAllowedTokens = isReasoner ? 32768 : 8192;
    const requestedMaxTokens = isReasoner
      ? Math.max(Math.floor(Number(maxTokens) || 16384), 16384)
      : Math.floor(Number(maxTokens) || 1500);
    const safeMaxTokens = Math.min(Math.max(requestedMaxTokens, 64), maxAllowedTokens);
    const safeTemperature = Math.min(Math.max(Number(temperature ?? 0.1), 0), 1.5);

    try {
      let response: any;

      if (selectedProvider === 'gemini') {
        // Call Google Gemini native generateContent API directly (supports images + PDFs + JSON mode natively)
        const systemTexts: string[] = [];
        const geminiContents: Array<{ role: string; parts: Array<Record<string, unknown>> }> = [];

        for (const msg of finalMessages) {
          if (!msg || typeof msg !== 'object') continue;
          const role = msg.role === 'assistant' ? 'model' : msg.role === 'system' ? 'system' : 'user';
          const parts: Array<Record<string, unknown>> = [];

          if (typeof msg.content === 'string') {
            if (role === 'system') {
              systemTexts.push(msg.content);
            } else {
              parts.push({ text: msg.content });
            }
          } else if (Array.isArray(msg.content)) {
            for (const part of msg.content) {
              if (!part || typeof part !== 'object') continue;
              if (part.type === 'text' && typeof part.text === 'string') {
                if (role === 'system') systemTexts.push(part.text);
                else parts.push({ text: part.text });
              } else if (part.type === 'image_url' && typeof part.image_url?.url === 'string') {
                const url: string = part.image_url.url;
                const dataUriMatch = /^data:([^;]+);base64,(.+)$/s.exec(url);
                if (dataUriMatch?.[1] && dataUriMatch?.[2]) {
                  parts.push({
                    inline_data: {
                      mime_type: dataUriMatch[1],
                      data: dataUriMatch[2],
                    },
                  });
                }
              }
            }
          }

          if (role !== 'system' && parts.length > 0) {
            geminiContents.push({ role, parts });
          }
        }

        const geminiBody: Record<string, unknown> = {
          contents: geminiContents,
          generationConfig: {
            temperature: safeTemperature,
            maxOutputTokens: safeMaxTokens,
            ...(jsonMode ? { responseMimeType: 'application/json' } : {}),
          },
        };
        if (systemTexts.length > 0) {
          geminiBody.systemInstruction = { parts: [{ text: systemTexts.join('\n\n') }] };
        }

        const callGeminiNative = async (targetModel: string) => {
          const res = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(targetModel)}:generateContent?key=${encodeURIComponent(apiKey)}`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(geminiBody),
              signal: controller.signal,
            }
          );
          const data = await res.json().catch(() => ({}));
          return { res, data };
        };

        let { res: geminiRes, data: geminiData } = await callGeminiNative(safeModel);

        // Auto-discover an active model if the requested model is retired/404 for this API key
        if (geminiRes.status === 404) {
          const preferPro = rawSafeModel.includes('pro') || rawSafeModel.includes('3.8');
          const discovered = await discoverActiveGeminiModel(apiKey, preferPro, controller.signal);
          if (discovered && discovered !== safeModel) {
            safeModel = discovered;
            ({ res: geminiRes, data: geminiData } = await callGeminiNative(safeModel));
          }
        }

        if (!geminiRes.ok) {
          const errMsg = geminiData?.error?.message || `Gemini HTTP ${geminiRes.status}`;
          const err: any = new Error(errMsg);
          err.status = geminiRes.status;
          throw err;
        }

        const textOut =
          geminiData?.candidates?.[0]?.content?.parts
            ?.map((p: { text?: string }) => p?.text ?? '')
            .join('') ?? '';
        const meta = geminiData?.usageMetadata;

        response = {
          id: `gemini-${Date.now()}`,
          object: 'chat.completion',
          model: safeModel,
          choices: [
            {
              index: 0,
              message: { role: 'assistant', content: textOut },
              finish_reason: 'stop',
            },
          ],
          usage: {
            prompt_tokens: meta?.promptTokenCount ?? 0,
            completion_tokens: meta?.candidatesTokenCount ?? 0,
            total_tokens: meta?.totalTokenCount ?? 0,
          },
        };
      } else {
        const completionParams: Record<string, unknown> = {
          model: safeModel,
          messages: finalMessages,
          max_tokens: safeMaxTokens,
        };
        // deepseek-reasoner (R1) does not accept temperature or response_format=json_object
        if (!isReasoner) {
          completionParams.temperature = safeTemperature;
          if (jsonMode) {
            completionParams.response_format = { type: 'json_object' };
          }
        }

        response = await openai.chat.completions.create(
          completionParams as Parameters<typeof openai.chat.completions.create>[0],
          { signal: controller.signal }
        );
      }

      clearTimeout(timeoutId);

      const usage = response?.usage;
      const promptTokens = usage?.prompt_tokens ?? 0;
      const completionTokens = usage?.completion_tokens ?? 0;
      const totalTokens = usage?.total_tokens ?? promptTokens + completionTokens;

      await logUsageBestEffort(supabaseUrl, supabase, {
        company_id: companyId,
        user_id: user.id,
        model: safeModel,
        task_type: safeTaskType,
        prompt_tokens: promptTokens,
        completion_tokens: completionTokens,
        total_tokens: totalTokens,
        latency_ms: Date.now() - reqStart,
        cost_estimate: estimateCostUsd(safeModel, promptTokens, completionTokens),
        is_success: true,
        error_type: null,
      });

      return new Response(JSON.stringify(response), {
        status: 200,
        headers: { ...headers, 'Content-Type': 'application/json' },
      });
    } catch (error: any) {
      clearTimeout(timeoutId);

      const errCode =
        error.status === 402
          ? 'INSUFFICIENT_FUNDS'
          : error.status === 429
            ? 'RATE_LIMIT'
            : 'UPSTREAM_ERROR';

      await logUsageBestEffort(supabaseUrl, supabase, {
        company_id: companyId,
        user_id: user.id,
        model: safeModel,
        task_type: safeTaskType,
        latency_ms: Date.now() - reqStart,
        is_success: false,
        error_type: errCode,
      });

      if (error.status === 402) {
        return new Response(
          JSON.stringify({
            error: `Insufficient funds in ${selectedProvider} account`,
            code: 'INSUFFICIENT_FUNDS',
            details: error.message,
          }),
          { status: 402, headers: { ...headers, 'Content-Type': 'application/json' } }
        );
      }

      if (error.status === 429) {
        return new Response(
          JSON.stringify({
            error: 'Rate limit exceeded',
            code: 'RATE_LIMIT',
            details: error.message,
          }),
          { status: 429, headers: { ...headers, 'Content-Type': 'application/json' } }
        );
      }

      throw error;
    }
  } catch (error: any) {
    console.error('AI Proxy Error:', error);
    return new Response(
      JSON.stringify({
        error: 'Internal server error',
        code: 'INTERNAL_ERROR',
        timestamp: new Date().toISOString(),
      }),
      { status: 500, headers: { ...headers, 'Content-Type': 'application/json' } }
    );
  }
});
