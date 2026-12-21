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
 * The call-time gate runs in one wrapper per tool. Since Story 71.3 it is
 * the per-host grant gate (`src/mcp/hostGrantGate.ts`): the headless server
 * is the `legacy-unnamed` host, and each tool's mode in that host's grant
 * decides (`off` → `TOOL_OFF`).
 *
 * Story 72.4: the handler's result then goes through the response filter
 * (`responseFilter/`) with the redaction settings of the grant the gate
 * read, and every return carries the "via PersonalFLOW" `_meta` marker.
 *
 * Story 72.5: after the gate, each call builds its agent read scope — which
 * probes `entity_sensitivity`, so a database the app has not migrated yet
 * refuses every tool (fail closed, never unscoped) — then checks every
 * declared id argument against it, then runs the handler with the scope.
 *
 * A call to any name the profile does not register — a retired tool such as
 * `delete-contact` or `merge-contacts`, or anything else — is refused with
 * `NOT_AVAILABLE_TO_HOSTS` and audited "not available to hosts".
 */

import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { CallToolRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import type { GateAdmission, GatedTool, ToolGate } from '../consent';
import { recordUnavailableToolCall } from '../audit';
import {
  agentErrorResult,
  HANDLER_FAILED_MESSAGE,
} from '../../shared/agentSurface/agentSurfaceTypes';
import { errorResponse } from '../utils';
import { checkScopedArguments } from './scopeCheck';
import {
  applyResponseFilter,
  createGrantSettingsResolver,
  lookupMatchingFor,
  withAgentMarker,
  type GrantSettingsResolver,
} from './responseFilter';
import type { AgentReadScope } from '../../types/kg/agentReadScopeToken';
import { catalogForProfile } from './index';
import type { AgentCatalogEntry, AgentToolName } from './entries';
import { AGENT_TOOL_HANDLERS } from './handlers';
import type {
  AgentHandlerServices,
  AgentToolCallContext,
  AgentToolHandler,
  AgentToolResult,
} from './handlerTypes';
import type { AgentProfile } from './types';

/** Story 72.5: privacy settings could not be read, so no tool runs. */
export const PRIVACY_UNCONFIRMED_MESSAGE =
  'PersonalFLOW could not confirm privacy settings: open PersonalFLOW once, then try again.';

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
): (args: unknown, context: AgentToolCallContext) => Promise<AgentToolResult> {
  let bound: AgentToolHandler<any> | null = null;
  return (args, context) => {
    bound ??= createHandler(services);
    return bound(args as any, context);
  };
}

/**
 * Log a scope failure to stderr (stdout is the MCP transport): the error
 * name only, never its text, which can carry SQL or contact data.
 */
function logScopeFailure(step: 'scope' | 'id-check', error: unknown): void {
  // eslint-disable-next-line no-console -- stderr: stdout is the MCP transport
  console.error(
    `[agent-scope] ${step} failed, call refused: ${
      error instanceof Error ? error.name : typeof error
    }`
  );
}

/** Log a failed call to stderr by error name only (never its text). */
function logCallFailure(tool: string, error: unknown): void {
  // eslint-disable-next-line no-console -- stderr: stdout is the MCP transport
  console.error(
    `[agent] ${tool} failed, generic failure returned: ${
      error instanceof Error ? error.name : typeof error
    }`
  );
}

/** The call's agent read scope, or null when privacy settings are unreadable. */
function buildScope(services: AgentHandlerServices): AgentReadScope | null {
  try {
    return services.agentReadService.buildScope();
  } catch (error) {
    logScopeFailure('scope', error);
    return null;
  }
}

/**
 * The pre-tool id check. A throw (a database error after the probe) refuses
 * the call with the privacy-unconfirmed text instead of reaching the MCP SDK,
 * which would answer with the raw error message.
 */
async function checkIds(
  entry: AgentCatalogEntry,
  args: unknown,
  options: { services: AgentHandlerServices; scope: AgentReadScope }
): Promise<AgentToolResult | null> {
  try {
    return await checkScopedArguments(
      entry,
      args,
      options.services.agentReadService,
      options.scope
    );
  } catch (error) {
    logScopeFailure('id-check', error);
    return errorResponse(PRIVACY_UNCONFIRMED_MESSAGE);
  }
}

/** The gate's verdict and the grant it read; a gate without `admit` gives none. */
async function admitCall(
  gate: ToolGate,
  tool: GatedTool
): Promise<GateAdmission> {
  if (gate.admit) return gate.admit(tool);
  const refusal = await gate.check(tool);
  return refusal ? { refusal, grant: null } : { refusal: null, grant: null };
}

/** Report a malformed stored setting on stderr (stdout is the MCP transport). */
function reportToStderr(message: string): void {
  // eslint-disable-next-line no-console -- stderr: stdout is the MCP transport
  console.error(`[agent-filter] ${message}`);
}

/**
 * Wrap a handler with the call-time gate (its refusal wins over the tool),
 * then the agent read scope and the pre-tool id check (Story 72.5), then the
 * response filter with the grant the gate read (Story 72.4). Every return
 * carries the "via PersonalFLOW" marker.
 */
function gated(
  entry: AgentCatalogEntry,
  options: {
    gate: ToolGate;
    services: AgentHandlerServices;
    resolveSettings: GrantSettingsResolver;
  },
  handler: (
    args: unknown,
    context: AgentToolCallContext
  ) => Promise<AgentToolResult>
): (args: unknown) => Promise<AgentToolResult> {
  const { gate, services, resolveSettings } = options;
  return async (args) => {
    try {
      const admission = await admitCall(gate, {
        name: entry.name,
        class: entry.class,
      });
      if (admission.refusal) return withAgentMarker(admission.refusal);
      const scope = buildScope(services);
      if (!scope) {
        return withAgentMarker(errorResponse(PRIVACY_UNCONFIRMED_MESSAGE));
      }
      const outOfScope = await checkIds(entry, args, { services, scope });
      if (outOfScope) return withAgentMarker(outOfScope);
      const settings = resolveSettings(admission.grant);
      const raw = await handler(args, {
        scope,
        // Story 77.4: the mode on the grant the gate admitted the call with.
        ...(admission.mode ? { mode: admission.mode } : {}),
        // Story 90.6: lookups match only what the filter lets through.
        contact_lookup: lookupMatchingFor(settings),
      });
      return applyResponseFilter(entry, raw, settings);
    } catch (error) {
      // A throw from the gate, the handler factory or the handler never
      // reaches the SDK, which would answer with its raw text (Story 72.4).
      logCallFailure(entry.name, error);
      return withAgentMarker(errorResponse(HANDLER_FAILED_MESSAGE));
    }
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
        return withAgentMarker(
          agentErrorResult(
            'NOT_AVAILABLE_TO_HOSTS',
            NOT_AVAILABLE_TO_HOSTS_MESSAGE
          )
        );
      }
      // Story 72.4: what the SDK answers itself (argument validation) is
      // marked too.
      return withAgentMarker(
        (await sdkCallTool(request, extra)) as object
      ) as any;
    }
  );
}

/**
 * Register one catalog entry: its static definition, its handler bound lazily,
 * behind the call-time gate. `createHandler` defaults to the entry's
 * binding in `AGENT_TOOL_HANDLERS`; tests pass one to inject stubs.
 */
export function registerCatalogEntry(
  server: Pick<McpServer, 'registerTool'>,
  options: {
    entry: AgentCatalogEntry;
    services: AgentHandlerServices;
    gate: ToolGate;
    createHandler?: AnyHandlerFactory;
    /** Story 72.4: resolves the admitted grant's settings (logs malformed ones). */
    resolveSettings?: GrantSettingsResolver;
  }
): void {
  const { entry, services, gate } = options;
  const resolveSettings =
    options.resolveSettings ?? createGrantSettingsResolver(reportToStderr);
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
    gated(
      entry,
      { gate, services, resolveSettings },
      lazyHandler(createHandler, services)
    ) as any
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
  // One resolver per server: a malformed setting is logged once, not per tool.
  const resolveSettings = createGrantSettingsResolver(reportToStderr);

  for (const entry of entries) {
    registerCatalogEntry(server, { entry, services, gate, resolveSettings });
  }

  const names = entries.map((entry) => entry.name);
  installUnavailableToolRefusal(server, services, new Set(names));
  return names;
}
