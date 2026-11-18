// SPDX-License-Identifier: EUPL-1.2
/**
 * Catalog-driven tool registration (Story 69.3).
 *
 * `registerCatalog` is a pure enumeration of the declared profile: every entry
 * is registered, whatever the consent settings, and neither the services nor
 * the gate is read while registering. Hosts cache `tools/list` and ignore
 * `list_changed`, so a tool that is off stays listed and is refused when
 * called, with a typed `TOOL_OFF`.
 *
 * The interim gate (until the per-host grants of Epic 71) maps the entry's
 * class to the old consent category and runs at call time, in one wrapper:
 * `read` → read, `write` / `propose-only` → write. `INTERIM_EXTRA_GATES` adds
 * categories a named tool must also pass (today: `remove-relation` → delete).
 *
 * A call to any name the profile does not register — a retired tool such as
 * `delete-contact` or `merge-contacts`, or anything else — is refused with
 * `NOT_AVAILABLE_TO_HOSTS` and audited "not available to hosts".
 */

import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { CallToolRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { checkGate } from '../consent';
import type { ToolCategory, ToolGate } from '../consent';
import { recordUnavailableToolCall } from '../audit';
import {
  agentErrorResult,
  type AgentErrorResult,
} from '../../shared/agentSurface/agentSurfaceTypes';
import { catalogForProfile } from './index';
import type { AgentCatalogEntry, AgentToolName } from './entries';
import { AGENT_TOOL_HANDLERS } from './handlers';
import type {
  AgentHandlerServices,
  AgentToolHandler,
  AgentToolResult,
} from './handlerTypes';
import type { AgentProfile, AgentToolClass } from './types';

/** Interim class → consent category mapping (until Epic 71's grants). */
export const CLASS_TO_GATE_CATEGORY: Readonly<
  Record<AgentToolClass, ToolCategory>
> = {
  read: 'read',
  write: 'write',
  'propose-only': 'write',
};

/**
 * Interim per-tool override: categories a tool must pass AFTER its class
 * category, in order. The class (and the catalog) are unchanged.
 *
 * `remove-relation` (class `write`, end-only) also needs `mcp_allow_delete`
 * (seeded off): ending a relationship keeps an off-by-default control, as it
 * had before Story 69.3 moved the tool to the default-on write gate (PO
 * decision 2026-10-28). The write gate runs first, so the writer-lock refusal
 * still applies.
 *
 * Exit: remove this map when Epic 71's per-host, per-tool grants land.
 */
export const INTERIM_EXTRA_GATES: Readonly<
  Partial<Record<AgentToolName, readonly ToolCategory[]>>
> = {
  'remove-relation': ['delete'],
};

export const NOT_AVAILABLE_TO_HOSTS_MESSAGE =
  'This tool is not available to assistants. Merging and deleting are done in the PersonalFLOW app.';

type CallToolHandler = (request: any, extra: any) => Promise<unknown>;

type AnyHandlerFactory = (
  services: AgentHandlerServices
) => AgentToolHandler<any>;

/**
 * Bind a handler on first call, not at registration: registration must not
 * read services. Each tool gets one handler instance for the server's life.
 */
function lazyHandler(
  createHandler: AnyHandlerFactory,
  services: AgentHandlerServices
): (args: unknown) => Promise<AgentToolResult> {
  let bound: AgentToolHandler<any> | null = null;
  return (args) => {
    bound ??= createHandler(services);
    return bound(args as any);
  };
}

/**
 * The interim call-time gate (until Epic 71's grants): the class category,
 * then any `INTERIM_EXTRA_GATES` for the tool. The first refusal wins; null
 * when the call may run. Shared by the headless wrapper below and the ledger
 * dispatcher's interim gate (Story 70.2), so the logic exists once.
 */
export async function runInterimClassGate(
  entry: Pick<AgentCatalogEntry, 'name' | 'class'>,
  gate: ToolGate
): Promise<AgentErrorResult | null> {
  const categories: readonly ToolCategory[] = [
    CLASS_TO_GATE_CATEGORY[entry.class],
    ...(INTERIM_EXTRA_GATES[entry.name as AgentToolName] ?? []),
  ];
  for (const category of categories) {
    const refused = await checkGate(gate, category);
    if (refused) return refused;
  }
  return null;
}

/** Wrap a handler with {@link runInterimClassGate}. */
function gated(
  entry: AgentCatalogEntry,
  gate: ToolGate,
  handler: (args: unknown) => Promise<AgentToolResult>
): (args: unknown) => Promise<AgentToolResult> {
  return async (args) => {
    const refused = await runInterimClassGate(entry, gate);
    if (refused) return refused;
    return handler(args);
  };
}

/**
 * Refuse, on the SDK's `tools/call` path, every name this server did not
 * register. Without it the SDK answers "Tool X not found" untyped and the call
 * leaves no audit trace.
 *
 * Reaches the protocol's request-handler map because `McpServer` keeps its own
 * `tools/call` handler private; the replacement delegates to it for every
 * registered name.
 */
function installUnavailableToolRefusal(
  server: McpServer,
  services: Pick<AgentHandlerServices, 'auditLogService'>,
  registered: ReadonlySet<string>
): void {
  const protocol = server.server as unknown as {
    _requestHandlers: Map<string, CallToolHandler>;
  };
  const sdkCallTool = protocol._requestHandlers.get('tools/call');
  if (!sdkCallTool) {
    throw new Error(
      'registerCatalog: the SDK tools/call handler is missing — register at least one tool first'
    );
  }

  server.server.setRequestHandler(
    CallToolRequestSchema,
    async (request, extra) => {
      const { name, arguments: args } = request.params;
      if (!registered.has(name)) {
        await recordUnavailableToolCall(services.auditLogService, {
          name,
          args,
        });
        return agentErrorResult(
          'NOT_AVAILABLE_TO_HOSTS',
          NOT_AVAILABLE_TO_HOSTS_MESSAGE
        );
      }
      return (await sdkCallTool(request, extra)) as any;
    }
  );
}

/**
 * Register one catalog entry: its static definition, its handler bound lazily,
 * behind the call-time class gate. `createHandler` defaults to the entry's
 * binding in `AGENT_TOOL_HANDLERS`; tests pass one to inject stubs.
 */
export function registerCatalogEntry(
  server: Pick<McpServer, 'registerTool'>,
  options: {
    entry: AgentCatalogEntry;
    services: AgentHandlerServices;
    gate: ToolGate;
    createHandler?: AnyHandlerFactory;
  }
): void {
  const { entry, services, gate } = options;
  const createHandler =
    options.createHandler ??
    (AGENT_TOOL_HANDLERS[entry.name as AgentToolName] as AnyHandlerFactory);
  server.registerTool(
    entry.name,
    {
      title: entry.title,
      description: entry.description,
      inputSchema: entry.input,
      annotations: { ...entry.annotations },
    },
    gated(entry, gate, lazyHandler(createHandler, services)) as any
  );
}

/**
 * Register every catalog entry of `profile` on `server`.
 *
 * Call `installAuditLogging` first: it wraps `registerTool`, which is how each
 * registered tool is audited. Returns the registered names.
 */
export function registerCatalog(
  server: McpServer,
  services: AgentHandlerServices,
  gate: ToolGate,
  profile: AgentProfile
): readonly AgentToolName[] {
  const entries = catalogForProfile(profile);

  for (const entry of entries) {
    registerCatalogEntry(server, { entry, services, gate });
  }

  const names = entries.map((entry) => entry.name);
  installUnavailableToolRefusal(server, services, new Set(names));
  return names;
}
