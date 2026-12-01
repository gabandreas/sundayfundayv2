import {
  GEMINI_FLASH_FALLBACK_MODELS,
  callGeminiGenerateContent,
  extractGeminiResponseText,
  parseGeminiJsonObject,
  resetGeminiCircuitBreaker,
} from './gemini-client.util';

describe('callGeminiGenerateContent (Gemini 3.x Flash fallback, thinkingLevel & JSON parsing)', () => {
  beforeEach(() => {
    resetGeminiCircuitBreaker();
  });

  it('orders GEMINI_FLASH_FALLBACK_MODELS with active Gemini 3.x models only', () => {
    expect(GEMINI_FLASH_FALLBACK_MODELS).toEqual([
      'gemini-3.8-flash',
      'gemini-3.5-flash-lite',
      'gemini-3.1-flash-lite',
    ]);
  });

  it('starts with gemini-3.8-flash and falls through 503 (high demand) to return first 200 OK model', async () => {
    const tried: string[] = [];
    const mockFetch: any = jest.fn(async (url: string) => {
      const m = url.match(/models\/([^:]+):generateContent/);
      const modelName = m ? m[1] : 'unknown';
      tried.push(modelName);
      if (modelName === 'gemini-3.8-flash') {
        return { ok: false, status: 503, text: async () => 'high demand' };
      }
      if (modelName === 'gemini-3.5-flash-lite') {
        return {
          ok: true,
          status: 200,
          json: async () => ({ candidates: [{ content: { parts: [{ text: 'OK' }] } }] }),
        };
      }
      return { ok: false, status: 404, text: async () => 'not found' };
    });

    const res = await callGeminiGenerateContent({
      apiKey: 'AIzaTestKey123',
      body: { contents: [{ role: 'user', parts: [{ text: 'ping' }] }] },
      fetchFn: mockFetch,
    });

    expect(tried).toEqual(['gemini-3.8-flash', 'gemini-3.5-flash-lite']);
    expect(res).toMatchObject({
      ok: true,
      model: 'gemini-3.5-flash-lite',
    });
  });

  it('deprioritizes a 503/404 model via cooldown circuit breaker so the next call hits the healthy model first', async () => {
    const firstTried: string[] = [];
    const secondTried: string[] = [];
    let callPhase = 1;

    const mockFetch: any = jest.fn(async (url: string) => {
      const m = url.match(/models\/([^:]+):generateContent/);
      const modelName = m ? m[1] : 'unknown';
      (callPhase === 1 ? firstTried : secondTried).push(modelName);
      if (modelName === 'gemini-3.8-flash') {
        return { ok: false, status: 503, text: async () => 'overloaded' };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ candidates: [{ content: { parts: [{ text: 'OK' }] } }] }),
      };
    });

    await callGeminiGenerateContent({
      apiKey: 'AIzaTestKey123',
      body: { contents: [] },
      fetchFn: mockFetch,
    });
    callPhase = 2;
    const secondRes = await callGeminiGenerateContent({
      apiKey: 'AIzaTestKey123',
      body: { contents: [] },
      fetchFn: mockFetch,
    });

    expect(firstTried).toEqual(['gemini-3.8-flash', 'gemini-3.5-flash-lite']);
    expect(secondTried).toEqual(['gemini-3.5-flash-lite']);
    expect(secondRes).toMatchObject({ ok: true, model: 'gemini-3.5-flash-lite' });
  });

  it('uses thinkingLevel low on gemini-3.8-flash, minimal on flash-lite, and strips deprecated temperature/topP/topK/thinkingBudget', async () => {
    const seenByModel: Array<{ model: string; genCfg: any }> = [];
    const mockFetch: any = jest.fn(async (url: string, init: any) => {
      const m = url.match(/models\/([^:]+):generateContent/);
      const modelName = m ? m[1] : 'unknown';
      const parsed = JSON.parse(init.body);
      seenByModel.push({ model: modelName, genCfg: parsed?.generationConfig });
      if (modelName === 'gemini-3.8-flash') {
        return { ok: false, status: 503, text: async () => 'busy' };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ candidates: [{ content: { parts: [{ text: '{}' }] } }] }),
      };
    });

    const res = await callGeminiGenerateContent({
      apiKey: 'AIzaTestKey123',
      fastJson: true,
      body: {
        contents: [{ role: 'user', parts: [{ text: 'extract' }] }],
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: 0.1,
          topP: 0.9,
          topK: 40,
          thinkingConfig: { thinkingBudget: 0 },
        },
      },
      fetchFn: mockFetch,
    });

    expect(res.ok).toBe(true);
    expect(seenByModel).toHaveLength(2);

    const g38 = seenByModel[0];
    expect(g38.model).toBe('gemini-3.8-flash');
    expect(g38.genCfg.thinkingConfig).toEqual({ thinkingLevel: 'low' });
    expect(g38.genCfg.thinkingConfig.thinkingBudget).toBeUndefined();
    expect(g38.genCfg.temperature).toBeUndefined();
    expect(g38.genCfg.topP).toBeUndefined();
    expect(g38.genCfg.topK).toBeUndefined();

    const g35Lite = seenByModel[1];
    expect(g35Lite.model).toBe('gemini-3.5-flash-lite');
    expect(g35Lite.genCfg.thinkingConfig).toEqual({ thinkingLevel: 'minimal' });
    expect(g35Lite.genCfg.temperature).toBeUndefined();
  });

  it('retries config-related 400 once without thinkingConfig/temperature, and falls through non-auth model 400', async () => {
    const seenBodies: Array<{ model: string; genCfg: any }> = [];
    const mockFetch: any = jest.fn(async (url: string, init: any) => {
      const m = url.match(/models\/([^:]+):generateContent/);
      const modelName = m ? m[1] : 'unknown';
      const parsed = JSON.parse(init.body);
      seenBodies.push({ model: modelName, genCfg: parsed?.generationConfig });

      if (modelName === 'gemini-3.8-flash') {
        if (parsed?.generationConfig?.thinkingConfig) {
          return {
            ok: false,
            status: 400,
            text: async () => 'Unknown name "thinkingLevel" in thinking_config',
          };
        }
        return {
          ok: false,
          status: 400,
          text: async () => 'Requested payload feature is unavailable for this model version.',
        };
      }

      return {
        ok: true,
        status: 200,
        json: async () => ({ candidates: [{ content: { parts: [{ text: '{}' }] } }] }),
      };
    });

    const res = await callGeminiGenerateContent({
      apiKey: 'AIzaTestKey123',
      fastJson: true,
      body: {
        contents: [{ role: 'user', parts: [{ text: 'extract' }] }],
        generationConfig: { responseMimeType: 'application/json', temperature: 0.2 },
      },
      fetchFn: mockFetch,
    });

    expect(res).toMatchObject({ ok: true, model: 'gemini-3.5-flash-lite' });
    expect(seenBodies).toHaveLength(3);
    expect(seenBodies[0].model).toBe('gemini-3.8-flash');
    expect(seenBodies[0].genCfg.thinkingConfig).toEqual({ thinkingLevel: 'low' });
    expect(seenBodies[1].model).toBe('gemini-3.8-flash');
    expect(seenBodies[1].genCfg.thinkingConfig).toBeUndefined();
    expect(seenBodies[1].genCfg.temperature).toBeUndefined();
    expect(seenBodies[2].model).toBe('gemini-3.5-flash-lite');
  });

  it('stops immediately on 400 invalid API key, 401, or 403 without trying remaining models', async () => {
    const tried: string[] = [];
    const mockFetch: any = jest.fn(async (url: string) => {
      const m = url.match(/models\/([^:]+):generateContent/);
      if (m) tried.push(m[1]);
      return {
        ok: false,
        status: 400,
        text: async () => 'API key not valid. Please pass a valid API key.',
      };
    });

    const res = await callGeminiGenerateContent({
      apiKey: 'bad-key',
      body: { contents: [] },
      fetchFn: mockFetch,
    });

    expect(tried).toEqual(['gemini-3.8-flash']);
    expect(res).toMatchObject({
      ok: false,
      status: 400,
    });

    resetGeminiCircuitBreaker();
    tried.length = 0;
    const mock403Fetch: any = jest.fn(async (url: string) => {
      const m = url.match(/models\/([^:]+):generateContent/);
      if (m) tried.push(m[1]);
      return { ok: false, status: 403, text: async () => 'PERMISSION_DENIED' };
    });
    const res403 = await callGeminiGenerateContent({
      apiKey: 'revoked-key',
      body: { contents: [] },
      fetchFn: mock403Fetch,
    });
    expect(tried).toEqual(['gemini-3.8-flash']);
    expect(res403).toMatchObject({ ok: false, status: 403 });
  });

  it('advances past network/timeout errors cleanly to the next fallback model', async () => {
    const tried: string[] = [];
    const mockFetch: any = jest.fn(async (url: string) => {
      const m = url.match(/models\/([^:]+):generateContent/);
      const modelName = m ? m[1] : 'unknown';
      tried.push(modelName);
      if (modelName === 'gemini-3.8-flash') {
        throw new Error('The operation was aborted due to timeout');
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ candidates: [{ content: { parts: [{ text: 'OK' }] } }] }),
      };
    });

    const res = await callGeminiGenerateContent({
      apiKey: 'AIzaTestKey123',
      body: { contents: [] },
      fetchFn: mockFetch,
    });

    expect(tried).toEqual(['gemini-3.8-flash', 'gemini-3.5-flash-lite']);
    expect(res).toMatchObject({
      ok: true,
      model: 'gemini-3.5-flash-lite',
    });
  });

  it('extractGeminiResponseText skips thought parts and parseGeminiJsonObject strips markdown fences cleanly', () => {
    const payload = {
      candidates: [
        {
          content: {
            parts: [
              { thought: true, text: 'Let me inspect the screenshot totals... {"ignore": true}' },
              {
                text: 'Here is the extracted data:\n```json\n{"reportedTotalRp": 45000, "items": [{"dateIso": "2026-12-01", "label": "QRIS Kopi Kenangan", "amountRp": 45000}]}\n```',
              },
            ],
          },
        },
      ],
    };

    const text = extractGeminiResponseText(payload);
    expect(text).not.toContain('Let me inspect');
    expect(text).toContain('QRIS Kopi Kenangan');

    const parsed = parseGeminiJsonObject(payload);
    expect(parsed).toEqual({
      reportedTotalRp: 45000,
      items: [{ dateIso: '2026-12-01', label: 'QRIS Kopi Kenangan', amountRp: 45000 }],
    });
  });
});
