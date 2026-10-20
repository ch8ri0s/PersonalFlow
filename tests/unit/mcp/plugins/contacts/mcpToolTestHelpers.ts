import { vi } from 'vitest';
import type {
  AgentSurfaceServices,
  ServiceContainer,
  ToolGate,
} from '../../../../../src/mcp/types';
import { registerCatalogTool } from '../../../../../src/mcp/registerCatalog';
import type { AnyToolHandler } from '../../../../../src/mcp/toolHandlers';

/** Gate that lets every category through. */
export const allow_gate: ToolGate = {
  allows: () => true,
  check: async () => true,
};

/** Gate whose runtime check refuses every category (registration still allowed). */
export const deny_gate: ToolGate = {
  allows: () => true,
  check: async () => false,
};

/**
 * View a test's container-shaped mock as `AgentSurfaceServices`, live: a test
 * that swaps `mock_services.entityService` after registering still reaches
 * the new mock. Legacy `db` / `repositoryManager` / `aiSuggestionRepository`
 * fields surface under `legacyDataAccess`, as the headless adapter does.
 */
export function asAgentSurface(
  services: Partial<ServiceContainer> | Record<string, any>
): AgentSurfaceServices {
  const target = services as Record<string, any>;
  return new Proxy(target, {
    get(t, key) {
      if (key !== 'legacyDataAccess') return t[key as string];
      return (
        t.legacyDataAccess ?? {
          get db() {
            return t.db;
          },
          get contactInteractionRepository() {
            return t.repositoryManager?.getContactInteractionRepository();
          },
          get aiSuggestionRepository() {
            return t.aiSuggestionRepository;
          },
        }
      );
    },
  }) as unknown as AgentSurfaceServices;
}

/**
 * Register one catalog tool on a stub server, through the real call-time
 * wrapper (consent gate + writer lock), as `registerCatalog` does.
 */
export function registerToolForTest(
  name: string,
  server: any,
  services: Partial<ServiceContainer> | Record<string, any>,
  gate: ToolGate = allow_gate,
  handler?: AnyToolHandler
): void {
  registerCatalogTool(server, name, {
    services: asAgentSurface(services),
    gate,
    handler,
  });
}

/**
 * Register one catalog tool on a stub server and hand back its handler, so a
 * test can invoke the tool directly without a live McpServer.
 */
export function captureTool(
  name: string,
  services: Partial<ServiceContainer> | Record<string, any>,
  gate: ToolGate = allow_gate,
  handler?: AnyToolHandler
): { handler: (args: any) => Promise<any>; server: any } {
  let registered: any;
  const server = {
    registerTool: vi.fn((_name: string, _config: any, fn: any) => {
      registered = fn;
    }),
  };
  registerToolForTest(name, server, services, gate, handler);
  return { handler: (args) => registered(args), server };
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
