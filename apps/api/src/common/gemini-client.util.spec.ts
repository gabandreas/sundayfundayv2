import {
  callGeminiGenerateContent,
  resetGeminiCircuitBreaker,
} from './gemini-client.util';

describe('callGeminiGenerateContent (resilient Gemini 3.x Flash fallback + circuit breaker)', () => {
  beforeEach(() => {
    resetGeminiCircuitBreaker();
  });

  it('starts with gemini-3.6-flash and falls through 503 (high demand) to return first 200 OK model', async () => {
    const tried: string[] = [];
    const mockFetch: any = jest.fn(async (url: string) => {
      const m = url.match(/models\/([^:]+):generateContent/);
      const modelName = m ? m[1] : 'unknown';
      tried.push(modelName);
      if (modelName === 'gemini-3.6-flash') {
        return { ok: false, status: 503, text: async () => 'high demand' };
      }
      if (modelName === 'gemini-3.5-flash') {
        return {
          ok: true,
          status: 200,
          json: async () => ({ candidates: [{ content: { parts: [{ text: 'OK' }] } }] }),
        };
      }
      return { ok: false, status: 404, text: async () => 'not found' };
    });

    const res = await callGeminiGenerateContent({
      apiKey: 'AQ.TestKey123',
      body: { contents: [{ role: 'user', parts: [{ text: 'ping' }] }] },
      fetchFn: mockFetch,
    });

    expect(tried).toEqual(['gemini-3.6-flash', 'gemini-3.5-flash']);
    expect(res).toMatchObject({
      ok: true,
      model: 'gemini-3.5-flash',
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
      if (modelName === 'gemini-3.6-flash') {
        return { ok: false, status: 503, text: async () => 'overloaded' };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ candidates: [{ content: { parts: [{ text: 'OK' }] } }] }),
      };
    });

    await callGeminiGenerateContent({
      apiKey: 'AQ.TestKey123',
      body: { contents: [] },
      fetchFn: mockFetch,
    });
    callPhase = 2;
    const secondRes = await callGeminiGenerateContent({
      apiKey: 'AQ.TestKey123',
      body: { contents: [] },
      fetchFn: mockFetch,
    });

    expect(firstTried).toEqual(['gemini-3.6-flash', 'gemini-3.5-flash']);
    expect(secondTried).toEqual(['gemini-3.5-flash']);
    expect(secondRes).toMatchObject({ ok: true, model: 'gemini-3.5-flash' });
  });

  it('injects thinkingBudget 0 when fastJson is enabled and cleanly retries without it if unsupported', async () => {
    const seenBodies: any[] = [];
    const mockFetch: any = jest.fn(async (_url: string, init: any) => {
      const parsed = JSON.parse(init.body);
      seenBodies.push(parsed);
      if (parsed?.generationConfig?.thinkingConfig) {
        return {
          ok: false,
          status: 400,
          text: async () => 'Unknown name "thinkingConfig": Cannot find field.',
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ candidates: [{ content: { parts: [{ text: '{}' }] } }] }),
      };
    });

    const res = await callGeminiGenerateContent({
      apiKey: 'AQ.TestKey123',
      fastJson: true,
      body: {
        contents: [{ role: 'user', parts: [{ text: 'extract' }] }],
        generationConfig: { responseMimeType: 'application/json', temperature: 0.1 },
      },
      fetchFn: mockFetch,
    });

    expect(res.ok).toBe(true);
    expect(seenBodies).toHaveLength(2);
    expect(seenBodies[0].generationConfig.thinkingConfig).toEqual({ thinkingBudget: 0 });
    expect(seenBodies[1].generationConfig.thinkingConfig).toBeUndefined();
  });

  it('stops immediately on 400 / 401 / 403 invalid API key without trying remaining models', async () => {
    const tried: string[] = [];
    const mockFetch: any = jest.fn(async (url: string) => {
      const m = url.match(/models\/([^:]+):generateContent/);
      if (m) tried.push(m[1]);
      return {
        ok: false,
        status: 400,
        text: async () => 'API key not valid',
      };
    });

    const res = await callGeminiGenerateContent({
      apiKey: 'bad-key',
      body: { contents: [] },
      fetchFn: mockFetch,
    });

    expect(tried).toEqual(['gemini-3.6-flash']);
    expect(res).toMatchObject({
      ok: false,
      status: 400,
    });
  });

  it('advances past network/timeout errors cleanly to the next fallback model', async () => {
    const tried: string[] = [];
    const mockFetch: any = jest.fn(async (url: string) => {
      const m = url.match(/models\/([^:]+):generateContent/);
      const modelName = m ? m[1] : 'unknown';
      tried.push(modelName);
      if (modelName === 'gemini-3.6-flash') {
        throw new Error('The operation was aborted due to timeout');
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ candidates: [{ content: { parts: [{ text: 'OK' }] } }] }),
      };
    });

    const res = await callGeminiGenerateContent({
      apiKey: 'AQ.TestKey123',
      body: { contents: [] },
      fetchFn: mockFetch,
    });

    expect(tried).toEqual(['gemini-3.6-flash', 'gemini-3.5-flash']);
    expect(res).toMatchObject({
      ok: true,
      model: 'gemini-3.5-flash',
    });
  });
});
