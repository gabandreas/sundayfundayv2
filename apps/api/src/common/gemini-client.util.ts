export const GEMINI_FLASH_FALLBACK_MODELS = [
  'gemini-3.6-flash',
  'gemini-3.5-flash',
  'gemini-3.5-flash-lite',
  'gemini-3.8-flash',
  'gemini-3.1-flash-lite',
  'gemini-2.5-flash',
] as const;

const UNHEALTHY_COOLDOWN_MS = 5 * 60 * 1000;
const modelCooldownUntil = new Map<string, number>();

export function resetGeminiCircuitBreaker(): void {
  modelCooldownUntil.clear();
}

export type GeminiGenerateResult =
  | {
      ok: true;
      model: string;
      payload: any;
      elapsedMs: number;
    }
  | {
      ok: false;
      status: number;
      errorText: string;
      triedModels: string[];
      elapsedMs: number;
    };

function prioritizeHealthyModels(models: readonly string[], now: number): string[] {
  const healthy: string[] = [];
  const cooling: string[] = [];
  for (const model of models) {
    const until = modelCooldownUntil.get(model) ?? 0;
    if (until > now) {
      cooling.push(model);
    } else {
      if (until > 0) modelCooldownUntil.delete(model);
      healthy.push(model);
    }
  }
  return [...healthy, ...cooling];
}

function withFastJsonThinkingDisabled(body: Record<string, any>): Record<string, any> {
  const genCfg =
    body.generationConfig && typeof body.generationConfig === 'object'
      ? { ...body.generationConfig }
      : {};
  if (!genCfg.thinkingConfig) {
    genCfg.thinkingConfig = { thinkingBudget: 0 };
  }
  return { ...body, generationConfig: genCfg };
}

export async function callGeminiGenerateContent(params: {
  apiKey: string;
  body: Record<string, any>;
  timeoutMs?: number;
  models?: readonly string[];
  fastJson?: boolean;
  fetchFn?: typeof fetch;
}): Promise<GeminiGenerateResult> {
  const startedAt = Date.now();
  const orderedModels = prioritizeHealthyModels(
    params.models ?? GEMINI_FLASH_FALLBACK_MODELS,
    startedAt,
  );
  const doFetch = params.fetchFn ?? fetch;
  const timeoutMs = params.timeoutMs ?? 20_000;
  const triedModels: string[] = [];

  let lastStatus = 503;
  let lastErrorText = 'Gemini endpoint unavailable.';

  for (const model of orderedModels) {
    triedModels.push(model);
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model,
    )}:generateContent?key=${encodeURIComponent(params.apiKey)}`;

    const requestBody = params.fastJson
      ? withFastJsonThinkingDisabled(params.body)
      : params.body;

    const sendOnce = async (payloadBody: Record<string, any>) =>
      doFetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payloadBody),
        ...(typeof AbortSignal?.timeout === 'function'
          ? { signal: AbortSignal.timeout(timeoutMs) }
          : {}),
      });

    try {
      let res = await sendOnce(requestBody);

      if (!res.ok && res.status === 400 && params.fastJson) {
        const errBody = (await res.text().catch(() => '')) || '';
        if (/thinkingConfig|thinking_config|thinkingBudget/i.test(errBody)) {
          res = await sendOnce(params.body);
        } else {
          return {
            ok: false,
            status: res.status,
            errorText: errBody || 'HTTP 400',
            triedModels,
            elapsedMs: Date.now() - startedAt,
          };
        }
      }

      if (res.ok) {
        modelCooldownUntil.delete(model);
        const payload = await res.json();
        return {
          ok: true,
          model,
          payload,
          elapsedMs: Date.now() - startedAt,
        };
      }

      lastStatus = res.status;
      lastErrorText = (await res.text().catch(() => '')) || `HTTP ${res.status}`;

      // Stop immediately on invalid credentials or malformed payload
      if (res.status === 400 || res.status === 401 || res.status === 403) {
        return {
          ok: false,
          status: lastStatus,
          errorText: lastErrorText,
          triedModels,
          elapsedMs: Date.now() - startedAt,
        };
      }

      // Deprioritize congested / deprecated / rate-limited model for 5 minutes
      modelCooldownUntil.set(model, Date.now() + UNHEALTHY_COOLDOWN_MS);
    } catch (err: any) {
      lastStatus = 504;
      lastErrorText = err?.message || 'Network timeout';
      modelCooldownUntil.set(model, Date.now() + UNHEALTHY_COOLDOWN_MS);
    }
  }

  return {
    ok: false,
    status: lastStatus,
    errorText: lastErrorText,
    triedModels,
    elapsedMs: Date.now() - startedAt,
  };
}
