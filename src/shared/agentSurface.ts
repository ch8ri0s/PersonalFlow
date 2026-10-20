// SPDX-License-Identifier: EUPL-1.2
/**
 * Agent surface identifiers — the one module the stdio proxy, the dispatcher
 * and every renderer import host ids and agent error codes from (AR-29).
 *
 * Deliberately dependency-free: the 70.5 proxy bundles it into a pure-JS
 * single file, so it must never reach a service, a repository or the MCP SDK.
 * `src/mcp/catalog/**` may import this file and nothing else from the app.
 */

/**
 * Every Assistant Host PersonalFLOW knows how to configure. A closed union:
 * adding a host is a code change, never a string a host sends us.
 * `legacy-unnamed` is reserved for the single grant an install that had the
 * master switch on before per-host consent migrates to (FR-11).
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
  'legacy-unnamed',
] as const;

export type AssistantHostId = (typeof ASSISTANT_HOST_IDS)[number];

/** Host ids no installer may emit; they exist only for migrated grants. */
export const RESERVED_ASSISTANT_HOST_IDS: readonly AssistantHostId[] = [
  'legacy-unnamed',
];

export function isAssistantHostId(value: unknown): value is AssistantHostId {
  return (
    typeof value === 'string' &&
    (ASSISTANT_HOST_IDS as readonly string[]).includes(value)
  );
}

/**
 * Typed agent error codes. A refused or failed call carries one of these in
 * its tool result — never an empty success, so an assistant can tell the user
 * what to do instead of reporting "no results".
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

/** Tool result carrying a typed agent error (MCP `CallToolResult` shape). */
export interface AgentErrorResult {
  [key: string]: unknown;
  content: Array<{ type: 'text'; text: string }>;
  isError: true;
  structuredContent: { error: { code: AgentErrorCode; message: string } };
}

/**
 * Build the tool result for a typed agent error. The code leads the text so a
 * host that only shows text still surfaces it, and `structuredContent` lets a
 * host (or the eval harness) branch on it without parsing prose.
 */
export function agentError(
  code: AgentErrorCode,
  message: string
): AgentErrorResult {
  return {
    content: [{ type: 'text', text: `${code}: ${message}` }],
    isError: true,
    structuredContent: { error: { code, message } },
  };
}
