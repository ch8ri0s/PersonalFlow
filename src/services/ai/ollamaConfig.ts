// SPDX-License-Identifier: EUPL-1.2
/**
 * Ollama constant module (AD-29, Story 91.1).
 *
 * The ONE place that pins how PersonalFLOW talks to Ollama: base URL, model
 * tags, context size, the per-task `think` flag and the minimum Ollama
 * version. Changing the default tag or the minimum version touches only this
 * file. Story 91.6's evaluation set (`eval/nl-query/`, `npm run eval:nl-query`)
 * measures the tags below and must be rerun when any of these values changes.
 */
import type { AIMode } from './types';
import type { LLMTask } from './llm-types';

/** Ollama's default port. */
export const OLLAMA_DEFAULT_PORT = 11434;

/** Endpoint used when `OLLAMA_HOST` is unset or ignored. */
export const OLLAMA_DEFAULT_BASE_URL = `http://127.0.0.1:${OLLAMA_DEFAULT_PORT}`;

/** Why an `OLLAMA_HOST` value was ignored (Story 91.2). */
export type OllamaHostIgnoredReason =
  | 'not_loopback'
  | 'unsupported_scheme'
  | 'has_path'
  | 'invalid_port'
  | 'unparseable';

export interface OllamaHostIgnored {
  /** The raw `OLLAMA_HOST` value, trimmed. */
  value: string;
  reason: OllamaHostIgnoredReason;
}

export interface OllamaBaseUrlResolution {
  base_url: string;
  /** Set when `OLLAMA_HOST` was present but not usable; null otherwise. */
  host_override_ignored: OllamaHostIgnored | null;
}

const LOOPBACK_HOSTS: ReadonlySet<string> = new Set([
  'localhost',
  '127.0.0.1',
  '::1',
]);

function splitHostPort(
  hostPort: string
): { host: string; port: string | null } | null {
  if (hostPort.startsWith('[')) {
    const close = hostPort.indexOf(']');
    if (close < 0) return null;
    const host = hostPort.slice(1, close);
    const rest = hostPort.slice(close + 1);
    if (rest === '') return { host, port: null };
    if (!rest.startsWith(':')) return null;
    return { host, port: rest.slice(1) };
  }
  // A bare IPv6 literal (more than one colon) carries no port.
  if (hostPort.split(':').length > 2) return { host: hostPort, port: null };
  const colon = hostPort.indexOf(':');
  if (colon < 0) return { host: hostPort, port: null };
  return { host: hostPort.slice(0, colon), port: hostPort.slice(colon + 1) };
}

/** Strip an optional `http://` and a trailing `/`; reject other schemes and paths. */
function stripSchemeAndSlash(
  raw: string
): { rest: string } | { reason: OllamaHostIgnoredReason } {
  let rest = raw;
  if (/^http:\/\//i.test(rest)) {
    rest = rest.slice('http://'.length);
  } else if (/^[a-z][a-z0-9+.-]*:\/\//i.test(rest)) {
    return { reason: 'unsupported_scheme' };
  }
  if (rest.endsWith('/')) rest = rest.slice(0, -1);
  if (/[/?#]/.test(rest)) return { reason: 'has_path' };
  return { rest };
}

/** Port 1–65535, {@link OLLAMA_DEFAULT_PORT} when absent, null when invalid. */
function parsePort(port: string | null): number | null {
  if (port === null) return OLLAMA_DEFAULT_PORT;
  if (!/^\d{1,5}$/.test(port)) return null;
  const value = Number(port);
  return value >= 1 && value <= 65535 ? value : null;
}

/**
 * Resolve `OLLAMA_HOST` to the base URL every Ollama request uses. Only a
 * loopback host is honoured (`localhost`, `127.0.0.1`, `::1`; bare,
 * `host:port`, `[::1]:port`, optionally with `http://`); the port defaults
 * to {@link OLLAMA_DEFAULT_PORT}. Anything else keeps the default URL and
 * says why in `host_override_ignored`. Pure: reads only the given env.
 */
export function resolveOllamaBaseUrl(
  env: Readonly<Record<string, string | undefined>>
): OllamaBaseUrlResolution {
  const raw = env['OLLAMA_HOST']?.trim() ?? '';
  if (raw === '') {
    return { base_url: OLLAMA_DEFAULT_BASE_URL, host_override_ignored: null };
  }
  const ignored = (
    reason: OllamaHostIgnoredReason
  ): OllamaBaseUrlResolution => ({
    base_url: OLLAMA_DEFAULT_BASE_URL,
    host_override_ignored: { value: raw, reason },
  });

  const stripped = stripSchemeAndSlash(raw);
  if ('reason' in stripped) return ignored(stripped.reason);
  const parts = splitHostPort(stripped.rest);
  if (!parts || parts.host === '') return ignored('unparseable');
  const host = parts.host.toLowerCase();
  if (!LOOPBACK_HOSTS.has(host)) return ignored('not_loopback');
  const port = parsePort(parts.port);
  if (port === null) return ignored('invalid_port');

  const urlHost = host === '::1' ? '[::1]' : host;
  return { base_url: `http://${urlHost}:${port}`, host_override_ignored: null };
}

/** Resolved once at module load (`OLLAMA_HOST` is read at startup only). */
const OLLAMA_BASE_URL_RESOLUTION = resolveOllamaBaseUrl(process.env);

/**
 * Loopback Ollama endpoint (allowed by NetworkAllowlistService, `local`):
 * `OLLAMA_HOST` when it is a loopback address, the default otherwise.
 */
export const OLLAMA_BASE_URL = OLLAMA_BASE_URL_RESOLUTION.base_url;

/** Why `OLLAMA_HOST` was ignored at startup, or null when it was not. */
export const OLLAMA_HOST_IGNORED: OllamaHostIgnored | null =
  OLLAMA_BASE_URL_RESOLUTION.host_override_ignored;

/** Time limit of every status probe (version, tags, show). */
export const OLLAMA_PROBE_TIMEOUT_MS = 2000;

/** At most this many model capability (show) probes per status read. */
export const OLLAMA_MAX_SHOW_PROBES = 8;

/**
 * Memory floor in nominal GB: 8 on Apple Silicon (unified memory), 16 on
 * every other machine (Intel Macs, Windows, Linux — CPU-only inference).
 */
export const LOCAL_AI_MEMORY_FLOOR_GB = Object.freeze({
  apple_silicon: 8,
  other: 16,
});

/** macOS 14 Sonoma = Darwin 23: the lowest supported macOS. */
export const LOCAL_AI_MIN_DARWIN_MAJOR = 23;

/** Windows 10 22H2 = build 19045: the lowest supported Windows. */
export const LOCAL_AI_MIN_WINDOWS_BUILD = 19045;

/**
 * Default model, pinned by exact tag. Story 91.6 measured it against the
 * SM-L4 gate (`eval/nl-query/gate.json`), which it clears.
 */
export const OLLAMA_DEFAULT_MODEL = 'qwen3.5:4b-q4_K_M';

/** "Better answers, slower" alternative, offered only at 16 GB or more. */
export const OLLAMA_ALTERNATIVE_MODEL = 'qwen3.5:9b-q4_K_M';

/**
 * Nominal installed memory (GB, compared against `total_memory_gb`) from
 * which {@link OLLAMA_ALTERNATIVE_MODEL} is offered (Story 91.10).
 */
export const OLLAMA_ALTERNATIVE_MODEL_MIN_MEMORY_GB = 16;

/**
 * Context window sent on EVERY request. Ollama's default is 4096 on target
 * machines and overflow truncates silently, so it is never left implicit.
 */
export const OLLAMA_NUM_CTX = 8192;

/**
 * Explicit `think` request field per task. `chat` is also `false` for now:
 * the port's `chat()` serves LinkedIn JSON extraction too, and latency at the
 * memory floor matters. Story 91.6 measured `query` at false; any flip happens here only and
 * needs a rerun of `npm run eval:nl-query`.
 */
export const OLLAMA_THINK: Readonly<Record<LLMTask, boolean>> = Object.freeze({
  query: false,
  extraction: false,
  dedup: false,
  classification: false,
  chat: false,
});

/**
 * Upper bound for one generation request. Callers that pass their own
 * `abortSignal` get the earlier of the two; callers that pass none (NL query,
 * prompt services, chat) can no longer hang on a stalled daemon.
 */
export const OLLAMA_REQUEST_TIMEOUT_MS = 120_000;

/**
 * Minimum supported Ollama version. Story 91.6 ran the pinned tags on 0.40.21
 * only; versions from this floor up to 0.40.20 are not measured (DW-1231).
 */
export const OLLAMA_MIN_VERSION = '0.40.0';

/** Generation mode seeded on fresh installs (AD-29: the mode collapses to ollama). */
export const AI_MODE_DEFAULT: AIMode = 'ollama';

/**
 * Legacy `ai.model` seed values that name no Ollama tag. Existing installs
 * still carry them until Epic 94 migrates settings.
 */
const LEGACY_MODEL_VALUES: ReadonlySet<string> = new Set([
  'embedded',
  'openai',
]);

/**
 * Resolve the stored `ai.model` setting to the Ollama tag a request uses.
 * Non-strings, empty values and legacy seeds fall back to the default tag.
 */
export function resolveOllamaModel(value: unknown): string {
  if (typeof value !== 'string') return OLLAMA_DEFAULT_MODEL;
  const trimmed = value.trim();
  if (trimmed === '' || LEGACY_MODEL_VALUES.has(trimmed.toLowerCase())) {
    return OLLAMA_DEFAULT_MODEL;
  }
  return trimmed;
}
