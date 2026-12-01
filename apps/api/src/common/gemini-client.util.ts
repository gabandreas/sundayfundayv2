export const GEMINI_FLASH_FALLBACK_MODELS = [
  'gemini-3.8-flash',
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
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

function isGemini3OrNewer(model: string): boolean {
  return /^gemini-(3|4)/i.test(model);
}

function isAuthCredentialError(status: number, errBody: string): boolean {
  if (status === 401 || status === 403) return true;
  if (status === 400) {
    return /api[\s_-]?key|permission_denied|unauthenticated|invalid.*key|key.*invalid/i.test(
      errBody,
    );
  }
  return false;
}

function buildModelRequestBody(
  model: string,
  body: Record<string, any>,
  fastJson?: boolean,
): Record<string, any> {
  const rawGenCfg =
    body.generationConfig && typeof body.generationConfig === 'object'
      ? { ...body.generationConfig }
      : {};

  if (isGemini3OrNewer(model)) {
    // Gemini 3.x+ ignores or rejects legacy sampling params and thinkingBudget integers
    delete rawGenCfg.temperature;
    delete rawGenCfg.topP;
    delete rawGenCfg.topK;

    const prevThinking =
      rawGenCfg.thinkingConfig && typeof rawGenCfg.thinkingConfig === 'object'
        ? { ...rawGenCfg.thinkingConfig }
        : {};
    delete prevThinking.thinkingBudget;

    if (fastJson) {
      const isFlashLite = /flash-lite/i.test(model);
      const defaultLevel = isFlashLite ? 'minimal' : 'low';
      const existingLevel =
        typeof prevThinking.thinkingLevel === 'string'
          ? prevThinking.thinkingLevel.toLowerCase()
          : '';
      const validLevel =
        existingLevel === 'low' ||
        existingLevel === 'medium' ||
        existingLevel === 'high' ||
        (existingLevel === 'minimal' && isFlashLite)
          ? existingLevel
          : defaultLevel;
      rawGenCfg.thinkingConfig = {
        ...prevThinking,
        thinkingLevel: validLevel,
      };
    } else if (Object.keys(prevThinking).length > 0) {
      rawGenCfg.thinkingConfig = prevThinking;
    } else {
      delete rawGenCfg.thinkingConfig;
    }
  } else if (fastJson && !rawGenCfg.thinkingConfig) {
    rawGenCfg.thinkingConfig = { thinkingBudget: 0 };
  }

  return Object.keys(rawGenCfg).length > 0
    ? { ...body, generationConfig: rawGenCfg }
    : { ...body, ...(body.generationConfig ? { generationConfig: rawGenCfg } : {}) };
}

function stripThinkingAndSamplingConfig(body: Record<string, any>): Record<string, any> {
  const genCfg =
    body.generationConfig && typeof body.generationConfig === 'object'
      ? { ...body.generationConfig }
      : {};
  delete genCfg.thinkingConfig;
  delete genCfg.temperature;
  delete genCfg.topP;
  delete genCfg.topK;
  if (Object.keys(genCfg).length === 0) {
    const rest = { ...body };
    delete rest.generationConfig;
    return rest;
  }
  return { ...body, generationConfig: genCfg };
}

export function extractGeminiResponseText(payload: any): string {
  const parts: any[] = payload?.candidates?.[0]?.content?.parts ?? [];
  return parts
    .filter((p) => p && p.thought !== true && typeof p.text === 'string')
    .map((p) => p.text)
    .join('\n')
    .trim();
}

export function parseGeminiJsonObject(payloadOrText: any): Record<string, any> {
  const rawText =
    typeof payloadOrText === 'string'
      ? payloadOrText.trim()
      : extractGeminiResponseText(payloadOrText);
  if (!rawText) return {};

  const fencedMatch = rawText.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  const candidate = (fencedMatch?.[1] ?? rawText).trim();
  try {
    const parsed = JSON.parse(candidate);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    const firstBrace = candidate.indexOf('{');
    const lastBrace = candidate.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      try {
        const sliced = JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
        return sliced && typeof sliced === 'object' ? sliced : {};
      } catch {
        return {};
      }
    }
    return {};
  }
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

    const requestBody = buildModelRequestBody(model, params.body, params.fastJson);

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

      if (!res.ok && res.status === 400) {
        const errBody = (await res.text().catch(() => '')) || '';
        if (isAuthCredentialError(res.status, errBody)) {
          return {
            ok: false,
            status: res.status,
            errorText: errBody || 'HTTP 400',
            triedModels,
            elapsedMs: Date.now() - startedAt,
          };
        }
        if (/thinkingConfig|thinking_config|thinkingBudget|thinkingLevel|temperature|top_p|top_k/i.test(errBody)) {
          res = await sendOnce(stripThinkingAndSamplingConfig(requestBody));
          if (!res.ok) {
            const retryErr = (await res.text().catch(() => '')) || `HTTP ${res.status}`;
            if (isAuthCredentialError(res.status, retryErr)) {
              return {
                ok: false,
                status: res.status,
                errorText: retryErr,
                triedModels,
                elapsedMs: Date.now() - startedAt,
              };
            }
            lastStatus = res.status;
            lastErrorText = retryErr;
            modelCooldownUntil.set(model, Date.now() + UNHEALTHY_COOLDOWN_MS);
            continue;
          }
        } else {
          lastStatus = res.status;
          lastErrorText = errBody || 'HTTP 400';
          modelCooldownUntil.set(model, Date.now() + UNHEALTHY_COOLDOWN_MS);
          continue;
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

      if (isAuthCredentialError(res.status, lastErrorText)) {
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
