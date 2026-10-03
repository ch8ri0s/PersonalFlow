import { vi } from 'vitest';
import type { ServiceContainer, ToolGate } from '../../../../../src/mcp/types';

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
