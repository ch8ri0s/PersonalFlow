// SPDX-License-Identifier: EUPL-1.2
/**
 * Connection-class error detection for Ollama requests (Story 91.1).
 *
 * The Ollama AI SDK provider surfaces a refused connection as an `OllamaError` whose
 * cause is undici's `TypeError('fetch failed')` with `cause.code ===
 * 'ECONNREFUSED'`. A missing model is an `OllamaError` with a
 * `ResponseError` cause (`status_code: 404`, "model '…' not found") — NOT a
 * connection failure; `isOllamaModelMissingError` detects it. `ai` may wrap
 * the error in a `RetryError` that carries it on `lastError`.
 */

const CONNECTION_CODES: ReadonlySet<string> = new Set([
  'ECONNREFUSED',
  'ECONNRESET',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'ENOTFOUND',
  'EAI_AGAIN',
  'ETIMEDOUT',
  'UND_ERR_CONNECT_TIMEOUT',
  'UND_ERR_SOCKET',
]);

const MAX_DEPTH = 8;

function nextLinks(value: Record<string, unknown>): unknown[] {
  return [value['cause'], value['lastError']].filter(
    (link) => link !== undefined && link !== null
  );
}

function isConnectionNode(value: Record<string, unknown>): boolean {
  const code = value['code'];
  if (typeof code === 'string' && CONNECTION_CODES.has(code)) return true;
  return (
    value['name'] === 'TypeError' &&
    typeof value['message'] === 'string' &&
    value['message'].toLowerCase().includes('fetch failed')
  );
}

function isModelMissingNode(value: Record<string, unknown>): boolean {
  if (value['status_code'] !== 404 && value['statusCode'] !== 404) {
    return false;
  }
  const message = value['message'];
  return typeof message === 'string' && /model .*not found/i.test(message);
}

/** True when the error (or anything on its cause chain) is a connection failure. */
export function isOllamaConnectionError(error: unknown): boolean {
  return someOnChain(error, isConnectionNode);
}

/** True when Ollama answered 404 "model not found" (the tag is not pulled). */
export function isOllamaModelMissingError(error: unknown): boolean {
  return someOnChain(error, isModelMissingNode);
}

function someOnChain(
  error: unknown,
  predicate: (node: Record<string, unknown>) => boolean
): boolean {
  const queue: unknown[] = [error];
  const seen = new Set<unknown>();
  let depth = 0;
  while (queue.length > 0 && depth < MAX_DEPTH * 2) {
    depth++;
    const current = queue.shift();
    if (current === null || typeof current !== 'object' || seen.has(current)) {
      continue;
    }
    seen.add(current);
    const node = current as Record<string, unknown>;
    if (predicate(node)) return true;
    queue.push(...nextLinks(node));
  }
  return false;
}
