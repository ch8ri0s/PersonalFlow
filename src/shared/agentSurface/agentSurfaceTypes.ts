// SPDX-License-Identifier: EUPL-1.2
/**
 * Agent surface vocabulary shared by every process that speaks to an AI
 * assistant: the MCP server today, the stdio proxy (70.5), the dispatcher
 * (70.2) and the artefact renderers later (Story 69.3).
 *
 * Pure TypeScript with no imports, on purpose: the proxy is built from a
 * snapshot and must be able to import this file without pulling in a service,
 * a repository or the database layer.
 */

/**
 * Closed set of assistant hosts PersonalFLOW knows how to connect.
 *
 * `other-assistant` is the shared id of the "Other assistant" copyable setup
 * (Story 92.7): any hand-set-up tool that pastes that snippet connects under
 * it, so its first call waits for approval like a named host.
 *
 * `legacy-unnamed` is reserved for a connection made before hosts were named
 * (an install artefact without `--host`). It is never offered as a choice.
 */
export const ASSISTANT_HOST_IDS = [
  'claude-desktop',
  'claude-code',
  'codex-cli',
  'chatgpt-desktop',
  'cursor',
  'goose',
  'hermes',
  'lm-studio',
  'anythingllm',
  'other-assistant',
  'legacy-unnamed',
] as const;

export type AssistantHostId = (typeof ASSISTANT_HOST_IDS)[number];

/**
 * Why PersonalFLOW refuses to render an assistant launch command (AD-26,
 * Story 92.1):
 * - `translocated`: macOS runs the app from a randomised read-only copy
 *   (`/AppTranslocation/`) until it is moved to Applications; that path
 *   disappears at the next launch.
 * - `unstable-path`: the executable sits in a versioned or toolchain path
 *   (Homebrew Cellar, `node_modules/electron/dist`, nvm, a Squirrel
 *   `app-x.y.z` folder, an AppImage mount) that an update or relaunch moves.
 */
export type LaunchRefusal = 'translocated' | 'unstable-path';

/**
 * One assistant picker row (Story 92.4, FR-L24): a host table row for this
 * platform, as `kg:settings:listAssistants` returns it (snake_case; the
 * settings client is untransformed). One shape for main and renderer.
 */
export interface AssistantPickerRow {
  /** The `--host` id and grant key (`codex-cli` for the ChatGPT desktop app). */
  host_id: AssistantHostId;
  /** The id whose label names the entry. */
  label_host_id: AssistantHostId;
  /** Whether the config location was verified on this platform. */
  verification: 'verified' | 'not-verified';
  /** How PersonalFLOW gets into the assistant's config. */
  registration: 'self' | 'manual';
  /**
   * Whether PersonalFLOW's entry is in the assistant's config. Always `null`
   * until Story 92.3's file check exists (D2): unknown, never "absent".
   */
  entry_present: boolean | null;
}

/** The reserved host id; see {@link ASSISTANT_HOST_IDS}. */
export const LEGACY_UNNAMED_HOST_ID =
  'legacy-unnamed' satisfies AssistantHostId;

export function isAssistantHostId(value: unknown): value is AssistantHostId {
  return (
    typeof value === 'string' &&
    (ASSISTANT_HOST_IDS as readonly string[]).includes(value)
  );
}

/**
 * Story 71.6 (Olivier, 2026-11-25, conservative): whether a host can send
 * what it reads to a cloud model. Only `lm-studio` and `anythingllm` are
 * local; `goose`, `hermes`, `other-assistant` and `legacy-unnamed` count as cloud because they
 * can use a cloud model. Read by Agent Activity's weekly counter.
 */
export const ASSISTANT_HOST_IS_CLOUD: Readonly<
  Record<AssistantHostId, boolean>
> = {
  'claude-desktop': true,
  'claude-code': true,
  'codex-cli': true,
  'chatgpt-desktop': true,
  cursor: true,
  goose: true,
  hermes: true,
  'lm-studio': false,
  anythingllm: false,
  'other-assistant': true,
  'legacy-unnamed': true,
};

/** True for a cloud host; an id outside the closed set counts as cloud. */
export function isCloudAssistantHost(hostId: string): boolean {
  const entry = Object.entries(ASSISTANT_HOST_IS_CLOUD).find(
    ([id]) => id === hostId
  );
  return entry ? entry[1] : true;
}

/**
 * The generic failure text of an agent tool call: the dispatcher's answer
 * when a tool or seam throws, and `add-contact`'s answer for every failure
 * (Story 72.5, D3), so a collision with a private record reads exactly like
 * a genuine failure.
 */
export const HANDLER_FAILED_MESSAGE =
  'PersonalFLOW could not complete this tool call. Try again; if it keeps failing, tell the user.';

/**
 * Typed error codes an assistant can receive. An agent call that cannot run
 * returns one of these as a typed result, never an empty success.
 */
export const AGENT_ERROR_CODES = [
  'LEDGER_NOT_RUNNING',
  'MCP_DISABLED',
  'HOST_NOT_ENABLED',
  'CONSENT_REVOKED',
  'TOOL_OFF',
  'NOT_AVAILABLE_TO_HOSTS',
  'RATE_LIMITED',
  'PROTOCOL_MISMATCH',
  'TIMEOUT',
  'INVALID_INPUT',
] as const;

export type AgentErrorCode = (typeof AGENT_ERROR_CODES)[number];

export function isAgentErrorCode(value: unknown): value is AgentErrorCode {
  return (
    typeof value === 'string' &&
    (AGENT_ERROR_CODES as readonly string[]).includes(value)
  );
}

/** Body of a typed agent error, as serialized into the result text. */
export interface AgentErrorBody {
  error: {
    code: AgentErrorCode;
    message: string;
    /**
     * A retry hint in milliseconds (Story 70.4: queue full; Story 71.8: the
     * per-host budget and ceilings).
     */
    retry_after_ms?: number;
  };
}

/** Optional fields of a typed agent error. */
export interface AgentErrorOptions {
  retry_after_ms?: number;
}

/**
 * A tool result carrying a typed error. Structurally an MCP `CallToolResult`
 * with `isError: true`; the single text block is the JSON of
 * {@link AgentErrorBody}, so a host shows a readable message and a program can
 * still branch on `code`.
 */
export interface AgentErrorResult {
  content: { type: 'text'; text: string }[];
  isError: true;
}

export function agentErrorResult(
  code: AgentErrorCode,
  message: string,
  options: AgentErrorOptions = {}
): AgentErrorResult {
  const body: AgentErrorBody = {
    error:
      options.retry_after_ms === undefined
        ? { code, message }
        : { code, message, retry_after_ms: options.retry_after_ms },
  };
  return {
    content: [{ type: 'text', text: JSON.stringify(body) }],
    isError: true,
  };
}

/** Story 70.4: how long a host should wait before retrying a refused call. */
export const QUEUE_FULL_RETRY_AFTER_MS = 1000;

export const QUEUE_FULL_MESSAGE =
  'PersonalFLOW is busy with other assistant calls. Retry in a few seconds.';

/**
 * The answer to a call refused because the ledger's call queue is full:
 * `RATE_LIMITED` with a retry hint (Story 70.4).
 */
export function queueFullResult(): AgentErrorResult {
  return agentErrorResult('RATE_LIMITED', QUEUE_FULL_MESSAGE, {
    retry_after_ms: QUEUE_FULL_RETRY_AFTER_MS,
  });
}

export const RATE_LIMITED_MESSAGE =
  'This assistant is calling PersonalFLOW too quickly. Wait for retry_after_ms, then try again.';

export const SESSION_CEILING_MESSAGE =
  'This assistant has read as much of PersonalFLOW as it may for now. Wait for retry_after_ms, then try again.';

/** A retry hint rounded up to whole seconds, at least one second. */
export function roundRetryAfterMs(ms: number): number {
  return Math.max(1000, Math.ceil(ms / 1000) * 1000);
}

/**
 * Story 71.8: the answer to a call over its host's per-minute budget:
 * `RATE_LIMITED` with a retry hint rounded up to whole seconds.
 */
export function rateLimitedResult(retry_after_ms: number): AgentErrorResult {
  return agentErrorResult('RATE_LIMITED', RATE_LIMITED_MESSAGE, {
    retry_after_ms: roundRetryAfterMs(retry_after_ms),
  });
}

/**
 * Story 71.8: the answer to a call from a host at one of its ceilings. The
 * code is `RATE_LIMITED`; the audit records the reason `session_ceiling`.
 */
export function sessionCeilingResult(retry_after_ms: number): AgentErrorResult {
  return agentErrorResult('RATE_LIMITED', SESSION_CEILING_MESSAGE, {
    retry_after_ms: roundRetryAfterMs(retry_after_ms),
  });
}

/**
 * The typed error code a result carries, or null when it is not a typed agent
 * error (a success, or an untyped error message).
 */
export function readAgentErrorCode(result: unknown): AgentErrorCode | null {
  if (typeof result !== 'object' || result === null) return null;
  const { isError, content } = result as {
    isError?: unknown;
    content?: unknown;
  };
  if (isError !== true || !Array.isArray(content)) return null;
  const first = content[0] as { type?: unknown; text?: unknown } | undefined;
  if (first?.type !== 'text' || typeof first.text !== 'string') return null;
  try {
    const parsed = JSON.parse(first.text) as Partial<AgentErrorBody>;
    const code = parsed?.error?.code;
    return isAgentErrorCode(code) ? code : null;
  } catch {
    return null;
  }
}
