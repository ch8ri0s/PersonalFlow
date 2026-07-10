// SPDX-License-Identifier: EUPL-1.2
/**
 * Model provider clients: Anthropic Messages API (direct) and any
 * OpenAI-compatible endpoint (OpenRouter). Uses global fetch (Node >= 18).
 *
 * Every call returns a normalized result:
 *   { ok, text, usage:{inputTokens,outputTokens,costUsd?}, latencyMs, attempts, error? }
 */

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function isRetryable(status) {
  return status === 408 || status === 429 || (status >= 500 && status <= 599);
}

/**
 * @param {object} model - one entry from models.json (with resolved route obj)
 * @param {object} route - the route config (baseURL, kind)
 * @param {string} apiKey
 * @param {string} prompt
 * @param {object} opts - { maxTokens, timeoutMs, retry:{max_attempts,base_delay_ms,max_delay_ms} }
 */
export async function callModel(model, route, apiKey, prompt, opts) {
  const {
    maxTokens = 32000,
    timeoutMs = 600000,
    retry = { max_attempts: 4, base_delay_ms: 2000, max_delay_ms: 60000 },
  } = opts;

  let lastError = 'unknown error';
  for (let attempt = 1; attempt <= retry.max_attempts; attempt++) {
    const started = Date.now();
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res =
        route.kind === 'anthropic-messages'
          ? await callAnthropic(route, apiKey, model.model, prompt, maxTokens, ctrl.signal)
          : await callOpenAICompatible(route, apiKey, model.model, prompt, maxTokens, ctrl.signal);
      clearTimeout(timer);

      if (res.ok) {
        return { ...res.result, latencyMs: Date.now() - started, attempts: attempt };
      }

      lastError = `HTTP ${res.status}: ${res.body?.slice(0, 400) ?? ''}`;
      if (!isRetryable(res.status) || attempt === retry.max_attempts) {
        return {
          ok: false,
          text: '',
          usage: { inputTokens: 0, outputTokens: 0 },
          latencyMs: Date.now() - started,
          attempts: attempt,
          error: lastError,
        };
      }
    } catch (err) {
      clearTimeout(timer);
      lastError = err?.name === 'AbortError' ? `timeout after ${timeoutMs}ms` : String(err);
      if (attempt === retry.max_attempts) {
        return {
          ok: false,
          text: '',
          usage: { inputTokens: 0, outputTokens: 0 },
          latencyMs: Date.now() - started,
          attempts: attempt,
          error: lastError,
        };
      }
    }

    const delay = Math.min(
      retry.max_delay_ms,
      retry.base_delay_ms * 2 ** (attempt - 1)
    );
    await sleep(delay);
  }

  return {
    ok: false,
    text: '',
    usage: { inputTokens: 0, outputTokens: 0 },
    attempts: retry.max_attempts,
    latencyMs: 0,
    error: lastError,
  };
}

async function callAnthropic(route, apiKey, modelId, prompt, maxTokens, signal) {
  const res = await fetch(`${route.baseURL}/messages`, {
    method: 'POST',
    signal,
    headers: {
      'content-type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: modelId,
      max_tokens: maxTokens,
      messages: [{ role: 'user', content: prompt }],
    }),
  });
  if (!res.ok) return { ok: false, status: res.status, body: await res.text() };
  const json = await res.json();
  const text = (json.content ?? [])
    .filter((b) => b.type === 'text')
    .map((b) => b.text)
    .join('');
  return {
    ok: true,
    result: {
      ok: true,
      text,
      usage: {
        inputTokens: json.usage?.input_tokens ?? 0,
        outputTokens: json.usage?.output_tokens ?? 0,
      },
    },
  };
}

async function callOpenAICompatible(route, apiKey, modelId, prompt, maxTokens, signal) {
  const res = await fetch(`${route.baseURL}/chat/completions`, {
    method: 'POST',
    signal,
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${apiKey}`,
      // OpenRouter attribution headers (harmless elsewhere).
      'HTTP-Referer': 'https://personalflow.local/benchmark',
      'X-Title': 'PersonalFLOW model benchmark',
    },
    body: JSON.stringify({
      model: modelId,
      messages: [{ role: 'user', content: prompt }],
      max_tokens: maxTokens,
      // Ask OpenRouter to include billed cost in usage.
      usage: { include: true },
    }),
  });
  if (!res.ok) return { ok: false, status: res.status, body: await res.text() };
  const json = await res.json();
  const text = json.choices?.[0]?.message?.content ?? '';
  return {
    ok: true,
    result: {
      ok: true,
      text,
      usage: {
        inputTokens: json.usage?.prompt_tokens ?? 0,
        outputTokens: json.usage?.completion_tokens ?? 0,
        costUsd:
          typeof json.usage?.cost === 'number' ? json.usage.cost : undefined,
      },
    },
  };
}
