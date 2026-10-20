// SPDX-License-Identifier: EUPL-1.2
/**
 * Register the agent catalog on an MCP server.
 *
 * Registration is a pure, complete enumeration of the profile's catalog: it
 * reads neither services nor the consent gate. `tools/list` therefore returns
 * the whole profile whatever the grant (hosts ignore list-changed
 * notifications), and consent is evaluated per call (AD-25): granting a
 * category no longer needs a host restart.
 *
 * Every call goes through one wrapper, in order:
 *   1. Zod validation of the arguments (by the SDK, against the entry schema);
 *   2. the consent gate, plus the writer lock for every non-read class;
 *   3. the bound handler from `toolHandlers.ts`.
 * A call to a name that is not registered for this session is refused with
 * `NOT_AVAILABLE_TO_HOSTS` and audited — it never reaches the SDK's generic
 * "tool not found" error.
 *
 * Run `installAuditLogging` first: it wraps `registerTool`, which is how each
 * registered tool gets audited.
 */

import * as z from 'zod/v4';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { CallToolRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { agentError } from '../shared/agentSurface';
import {
  catalogEntry,
  catalogForProfile,
  toolCategoryForClass,
  type ToolProfile,
} from './catalog';
import { checkGate, type ToolGate } from './consent';
import {
  NOT_AVAILABLE_TO_HOSTS_REASON,
  recordRefusal,
  type AuditLogSink,
} from './audit';
import { toolHandler, type AnyToolHandler } from './toolHandlers';
import type { ToolResult } from './toolTypes';
import type { AgentSurfaceServices } from './types';

export interface CatalogToolOptions {
  services: AgentSurfaceServices;
  gate: ToolGate;
  /** Override the bound handler (tests inject stubbed dependencies). */
  handler?: AnyToolHandler;
}

export interface RegisterCatalogOptions {
  services: AgentSurfaceServices;
  gate: ToolGate;
  /** Declared profile; `full` unless the launch arguments say otherwise. */
  profile?: ToolProfile;
  /** Where refusals of unavailable names are recorded. */
  auditLog?: AuditLogSink;
}

/**
 * Register one catalog entry with its annotations and bound handler, behind
 * the call-time consent wrapper. Throws for a name with no catalog entry.
 */
export function registerCatalogTool(
  server: McpServer,
  name: string,
  options: CatalogToolOptions
): void {
  const entry = catalogEntry(name);
  const category = toolCategoryForClass(entry.class);
  const run = options.handler ?? toolHandler(entry.name);
  const { services, gate } = options;

  server.registerTool(
    entry.name,
    {
      title: entry.title,
      description: entry.description,
      inputSchema: z.object(entry.inputSchema),
      annotations: { ...entry.annotations },
    },
    async (args: unknown): Promise<ToolResult> => {
      // Read checks consent only; every other class also needs the writer
      // lock (AD-2) — `checkGate` does both.
      const denied = await checkGate(gate, category);
      if (denied) return denied;
      return run(services, args);
    }
  );
}

/** Refusal for a name this session may not call. */
export function notAvailableToHosts(name: string): ToolResult {
  return agentError(
    'NOT_AVAILABLE_TO_HOSTS',
    `"${String(name).slice(0, 100)}" is not available to hosts. Use a tool from this server's tool list, or make the change in the PersonalFLOW app.`
  );
}

type RequestHandler = (request: any, extra: any) => unknown;

function isCallToolSchema(schema: unknown): boolean {
  if (schema === CallToolRequestSchema) return true;
  const method = (schema as { shape?: { method?: { value?: unknown } } })?.shape
    ?.method?.value;
  return method === 'tools/call';
}

/**
 * Wrap the SDK's `tools/call` handler, when `McpServer` installs it, so a
 * name outside `registered` gets the typed refusal instead of the SDK's
 * untyped "Tool X not found". Uses only the public `setRequestHandler`; the
 * interception is removed as soon as it has wrapped the handler.
 */
function interceptCallTool(
  server: McpServer,
  registered: ReadonlySet<string>,
  auditLog: AuditLogSink | undefined
): () => boolean {
  const lowLevel = server.server;
  const originalSet = lowLevel.setRequestHandler.bind(lowLevel);
  let installed = false;

  (lowLevel as any).setRequestHandler = (
    schema: unknown,
    handler: RequestHandler
  ) => {
    if (!isCallToolSchema(schema)) {
      return originalSet(schema as any, handler as any);
    }
    installed = true;
    (lowLevel as any).setRequestHandler = originalSet;
    const guarded: RequestHandler = async (request, extra) => {
      const name = String(request?.params?.name ?? '');
      if (registered.has(name)) return handler(request, extra);
      if (auditLog) {
        await recordRefusal(auditLog, {
          name,
          args: request?.params?.arguments,
          reason: NOT_AVAILABLE_TO_HOSTS_REASON,
        });
      }
      return notAvailableToHosts(name);
    };
    return originalSet(schema as any, guarded as any);
  };

  return () => installed;
}

/**
 * Register every entry of the profile's catalog. Returns the registered names,
 * in catalog order. Must be the first tool registration on `server`, so the
 * unknown-name refusal wraps the SDK's call handler.
 */
export function registerCatalog(
  server: McpServer,
  options: RegisterCatalogOptions
): readonly string[] {
  const entries = catalogForProfile(options.profile ?? 'full');
  const names = entries.map((entry) => entry.name);
  const refusalInstalled = interceptCallTool(
    server,
    new Set(names),
    options.auditLog
  );

  for (const name of names) {
    registerCatalogTool(server, name, {
      services: options.services,
      gate: options.gate,
    });
  }

  if (names.length > 0 && !refusalInstalled()) {
    throw new Error(
      'registerCatalog must be the first tool registration on this server: the NOT_AVAILABLE_TO_HOSTS refusal could not be installed.'
    );
  }
  return names;
}
