// SPDX-License-Identifier: EUPL-1.2
/**
 * pflow as an agent host.
 *
 * Every pflow command is a thin front-end over the agent catalog: it calls a
 * catalog tool through the same wrappers the headless MCP server installs
 * (`setupCatalogTools`: audit → `mcp_enabled` gate → catalog), as the
 * `legacy-unnamed` host, so the per-host grant gate, the agent read scope and
 * id-argument check (Story 72.5), the response filter (Story 72.4) and the
 * AD-2 writer-lock check all bind. No gate logic lives under `src/cli`.
 *
 * Calls go through the real `tools/call` path, over an in-process SDK
 * `Client` linked to the server, so argument validation, the
 * `NOT_AVAILABLE_TO_HOSTS` refusal and the "via PersonalFLOW" marker apply
 * exactly as they do for an assistant.
 *
 * This reuses the headless database path that Story 70.8 retires; moving
 * pflow onto the app's ledger is tracked in deferred-work.md.
 */

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { ServiceContainer } from '../../mcp/types';
import type { AgentToolName } from '../../mcp/catalog/entries';
import { setMcpWriterLockDbPath } from '../../mcp/consent';
import { createHeadlessHostGateFromServices } from '../../mcp/hostGrantGate';
import { setupCatalogTools } from '../../mcp/serverSetup';
import { MCP_SERVER_INFO } from '../../mcp/serverInfo';
import { AGENT_RECORD_NOT_FOUND_TEMPLATE } from '../../mcp/utils';
import {
  readAgentErrorCode,
  type AgentErrorCode,
} from '../../shared/agentSurface/agentSurfaceTypes';
import {
  ErrorCode,
  errorEnvelope,
  successEnvelope,
  type ErrorResponse,
  type Mode,
  type SuccessResponse,
} from './output';

/** The client name pflow reports to its in-process server. */
export const PFLOW_CLIENT_NAME = 'pflow';

/** A tool call's outcome, reduced to what the CLI envelope needs. */
export type AgentCallResult =
  | { isError: false; data: unknown }
  | {
      isError: true;
      /** The typed agent code, `ENTITY_NOT_FOUND`, or a generic code. */
      code: AgentErrorCode | ErrorCode;
      /** The typed error's message, else the tool's text. */
      message: string;
    };

/** Calls one catalog tool. Commands depend on this alone. */
export interface AgentToolCaller {
  call(
    name: AgentToolName,
    args: Record<string, unknown>
  ): Promise<AgentCallResult>;
}

/** A connected caller; `close` disconnects the in-process pair. */
export interface AgentSession extends AgentToolCaller {
  close(): Promise<void>;
}

const [NOT_FOUND_PREFIX, NOT_FOUND_SUFFIX] =
  AGENT_RECORD_NOT_FOUND_TEMPLATE.split('<id>');

/** True for the one untyped answer an out-of-scope or unknown id gets. */
function isNotFoundText(text: string): boolean {
  return text.startsWith(NOT_FOUND_PREFIX) && text.endsWith(NOT_FOUND_SUFFIX);
}

/** The first text block of a tool result, or ''. */
function firstText(result: unknown): string {
  const content = (result as { content?: unknown })?.content;
  if (!Array.isArray(content)) return '';
  const first = content[0] as { type?: unknown; text?: unknown } | undefined;
  return first?.type === 'text' && typeof first.text === 'string'
    ? first.text
    : '';
}

/** The `error.message` of a typed agent error text. */
function typedMessage(text: string): string {
  try {
    const parsed = JSON.parse(text) as { error?: { message?: unknown } };
    const message = parsed?.error?.message;
    return typeof message === 'string' ? message : text;
  } catch {
    return text;
  }
}

/** Reduce a `tools/call` result to an {@link AgentCallResult}. */
export function toAgentCallResult(result: unknown): AgentCallResult {
  const text = firstText(result);
  if ((result as { isError?: unknown })?.isError === true) {
    const code = readAgentErrorCode(result);
    if (code) return { isError: true, code, message: typedMessage(text) };
    if (isNotFoundText(text)) {
      return { isError: true, code: ErrorCode.ENTITY_NOT_FOUND, message: text };
    }
    return { isError: true, code: ErrorCode.INTERNAL_ERROR, message: text };
  }
  try {
    return { isError: false, data: JSON.parse(text) };
  } catch {
    return { isError: false, data: text };
  }
}

/** The CLI envelope for a call's outcome. */
export function envelopeFor(
  result: AgentCallResult,
  mode: Mode
): SuccessResponse | ErrorResponse {
  return result.isError
    ? errorEnvelope(result.code, result.message)
    : successEnvelope(result.data, mode);
}

/**
 * Build the in-process agent server over `services` — the same gate and
 * wrappers as `src/mcp/headlessServer.ts` — and connect a client to it.
 */
export async function connectAgentSession(
  services: ServiceContainer
): Promise<AgentSession> {
  // AD-2: write tools consult `{db}.writer.lock` via checkWriterLock.
  setMcpWriterLockDbPath(services.db.getDbPath());
  const gate = createHeadlessHostGateFromServices({
    consentService: services.consentService,
    agentHostGrantRepository: {
      get: (hostId) =>
        services.repositoryManager.getAgentHostGrantRepository().get(hostId),
    },
  });

  const server = new McpServer({ ...MCP_SERVER_INFO });
  // Registration must precede connect: tool capabilities are declared then.
  setupCatalogTools(server, services, gate);

  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({
    name: PFLOW_CLIENT_NAME,
    version: MCP_SERVER_INFO.version,
  });
  await server.connect(serverSide);
  await client.connect(clientSide);

  return {
    async call(name, args) {
      try {
        return toAgentCallResult(
          await client.callTool({ name, arguments: args })
        );
      } catch (error) {
        // A protocol-level failure (the SDK rejected the request itself).
        return {
          isError: true,
          code: ErrorCode.INTERNAL_ERROR,
          message: error instanceof Error ? error.message : String(error),
        };
      }
    },
    async close() {
      await client.close();
      await server.close();
      setMcpWriterLockDbPath(null);
    },
  };
}
