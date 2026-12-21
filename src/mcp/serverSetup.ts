// SPDX-License-Identifier: EUPL-1.2
/**
 * Tool wiring for the MCP server, split out of `server.ts` (which runs `main()`
 * on import) so the order can be tested with real plugins.
 *
 * Order matters: both wrappers work by replacing `server.registerTool`, so
 * they must be installed BEFORE the catalog registers a tool.
 * 1. `installAuditLogging` (#744) — every invocation is audited.
 * 2. `installMcpEnabledGate` (Story 69.9, D2) — every call re-checks
 *    `mcp_enabled` and is refused with `MCP_DISABLED` when off. Installed
 *    after the audit wrapper, so a refused call is still audited.
 * 3. `registerCatalog` (Story 69.3) — every tool of the profile, each behind
 *    the call-time host gate (Story 71.3: `HOST_NOT_ENABLED`,
 *    `CONSENT_REVOKED`, `TOOL_OFF`). Registration reads no gate.
 * 4. Plugins register their prompts. Tools come from the catalog only.
 */
/* eslint-disable no-console -- stdio MCP process: stderr is the only
   diagnostics channel, matching src/mcp/headlessServer.ts. */

import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { installAuditLogging } from './audit';
import { installMcpEnabledGate } from './consent';
import type { ToolGate } from './consent';
import { registerCatalog } from './catalog/registerCatalog';
import type { AgentToolName } from './catalog/entries';
import type { AgentProfile } from './catalog/types';
import type { MCPPlugin, ServiceContainer, ServiceKey } from './types';
import { ContactsPlugin } from './plugins/contacts/contacts.plugin';
import { RelationshipsPlugin } from './plugins/relationships/relationships.plugin';
import { MaintenancePlugin } from './plugins/maintenance/maintenance.plugin';
import { GraphPlugin } from './plugins/graph/graph.plugin';

/** Check if all required services are available. */
function hasRequiredServices(
  plugin: MCPPlugin,
  services: ServiceContainer
): boolean {
  return plugin.requiredServices.every(
    // eslint-disable-next-line security/detect-object-injection
    (key: ServiceKey) => services[key] != null
  );
}

/** Load all plugins and register their prompts. Tools come from the catalog. */
async function loadPlugins(
  server: McpServer,
  services: ServiceContainer
): Promise<MCPPlugin[]> {
  const allPlugins: MCPPlugin[] = [
    new ContactsPlugin(),
    new RelationshipsPlugin(),
    new MaintenancePlugin(),
    new GraphPlugin(),
  ];

  const loaded: MCPPlugin[] = [];

  for (const plugin of allPlugins) {
    if (!hasRequiredServices(plugin, services)) {
      console.error(
        // eslint-disable-next-line security/detect-object-injection
        `[warn] Skipping plugin "${plugin.name}" — missing required services: ${plugin.requiredServices.filter((k: ServiceKey) => services[k] == null).join(', ')}`
      );
      continue;
    }

    try {
      // Sequential on purpose: registration order is the prompt order.
      await plugin.initialize(services); // NOSONAR S9382
      plugin.register(server);
      loaded.push(plugin);
    } catch (err) {
      console.error(
        `[warn] Failed to initialize plugin "${plugin.name}":`,
        err
      );
    }
  }

  return loaded;
}

/** What `setupServerTools` registered: catalog tool names and loaded plugins. */
export interface ServerToolsSetup {
  tools: readonly AgentToolName[];
  plugins: MCPPlugin[];
}

/**
 * Steps 1–3 of the order above: install the audit wrapper and the per-call
 * `mcp_enabled` gate, then register the agent catalog for `profile` behind
 * `gate`. Returns the registered names.
 *
 * Every in-process agent front-end runs this, not its own copy of the gates:
 * the headless server (through `setupServerTools`) and the `pflow` CLI
 * (`src/cli/lib/agentCall.ts`), which needs no plugin prompts.
 */
export function setupCatalogTools(
  server: McpServer,
  services: ServiceContainer,
  gate: ToolGate,
  profile: AgentProfile = 'full'
): readonly AgentToolName[] {
  installAuditLogging(server, services.auditLogService);
  installMcpEnabledGate(server, services.settingsService);
  return registerCatalog(server, services, gate, profile);
}

/**
 * Install the audit wrapper and the per-call `mcp_enabled` gate, register the
 * agent catalog for `profile` ({@link setupCatalogTools}), then load plugins
 * for their prompts.
 */
export async function setupServerTools(
  server: McpServer,
  services: ServiceContainer,
  gate: ToolGate,
  profile: AgentProfile = 'full'
): Promise<ServerToolsSetup> {
  const tools = setupCatalogTools(server, services, gate, profile);
  const plugins = await loadPlugins(server, services);
  return { tools, plugins };
}
