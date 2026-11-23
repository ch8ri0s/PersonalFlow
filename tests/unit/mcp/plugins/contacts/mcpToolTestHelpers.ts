import { vi } from 'vitest';
import type { ServiceContainer, ToolGate } from '../../../../../src/mcp/types';
import { getCatalogEntry } from '../../../../../src/mcp/catalog';
import type { AgentToolName } from '../../../../../src/mcp/catalog';
import { registerCatalogEntry } from '../../../../../src/mcp/catalog/registerCatalog';
import { agentErrorResult } from '../../../../../src/shared/agentSurface/agentSurfaceTypes';
import { withLegacyAgentReads } from '../legacyAgentReads';

/**
 * Gate that lets every tool through. Story 72.4: it admits with a grant that
 * redacts nothing and has Summaries Only off, so tool tests see each
 * handler's full payload (plus the envelope); the filter has its own tests.
 */
export const allow_gate: ToolGate = {
  check: async () => null,
  admit: async () => ({
    refusal: null,
    grant: {
      host_id: 'legacy-unnamed',
      redacted_fields: [],
      summaries_only: false,
    },
  }),
};

/**
 * Story 72.4: a success payload without the envelope keys the response
 * filter adds (`via`, `entity_refs`, `omitted_fields`, `summaries_only`),
 * for tests that pin a handler's own payload.
 */
export function withoutEnvelope(
  body: Record<string, unknown>
): Record<string, unknown> {
  const {
    via: _via,
    entity_refs: _refs,
    omitted_fields: _omitted,
    summaries_only: _summaries,
    ...payload
  } = body;
  return payload;
}

/** Gate whose runtime check refuses every tool (registration still allowed). */
export const deny_gate: ToolGate = {
  check: async () => agentErrorResult('TOOL_OFF', 'off'),
};

/**
 * A `register(server, services, gate)` function for one catalog tool, built on
 * the real catalog path (`registerCatalogEntry`): the static definition comes
 * from the catalog and the handler sits behind the call-time gate.
 *
 * `createHandler` overrides the handler binding (e.g. to inject a stub).
 *
 * Story 72.5: unless the test passes its own `agentReadService`, the tool
 * reads through `legacyAgentReads` over the test's per-service mocks.
 */
export function catalogRegistrar(
  name: AgentToolName,
  createHandler?: (services: any) => (args: any, context: any) => Promise<any>
): ToolRegistrar {
  return (server, services, gate = allow_gate) =>
    registerCatalogEntry(server, {
      entry: getCatalogEntry(name),
      services: withLegacyAgentReads(services as any),
      gate,
      createHandler,
    });
}

type ToolRegistrar = (
  server: any,
  services: ServiceContainer,
  gate: ToolGate,
  ...extra: any[]
) => void;

/**
 * Register one tool on a stub server and hand back its handler, so a test
 * can invoke the tool directly without a live McpServer.
 */
export function captureTool(
  register: ToolRegistrar,
  services: Partial<ServiceContainer>,
  gate: ToolGate = allow_gate,
  ...extra: any[]
): { handler: (args: any) => Promise<any>; server: any } {
  let handler: any;
  const server = {
    registerTool: vi.fn((_name: string, _config: any, fn: any) => {
      handler = fn;
    }),
  };
  register(server, services as ServiceContainer, gate, ...extra);
  return { handler: (args) => handler(args), server };
}

/** Same idea for a prompt: capture the prompt handler off a stub server. */
export function capturePrompt(register: (server: any) => void): {
  handler: (args: any) => Promise<any>;
  server: any;
} {
  let handler: any;
  const server = {
    registerPrompt: vi.fn((_name: string, _config: any, fn: any) => {
      handler = fn;
    }),
  };
  register(server);
  return { handler: (args) => handler(args), server };
}

/** Text of the first message a prompt handler returns. */
export async function promptText(
  handler: (args: any) => Promise<any>,
  args: any = {}
): Promise<string> {
  const result = await handler(args);
  return result.messages[0].content.text;
}
