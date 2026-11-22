import { vi } from 'vitest';
import type { ServiceContainer, ToolGate } from '../../../../../src/mcp/types';
import { getCatalogEntry } from '../../../../../src/mcp/catalog';
import type { AgentToolName } from '../../../../../src/mcp/catalog';
import { registerCatalogEntry } from '../../../../../src/mcp/catalog/registerCatalog';
import { agentErrorResult } from '../../../../../src/shared/agentSurface/agentSurfaceTypes';
import { withLegacyAgentReads } from '../legacyAgentReads';

/** Gate that lets every tool through. */
export const allow_gate: ToolGate = {
  check: async () => null,
};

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
