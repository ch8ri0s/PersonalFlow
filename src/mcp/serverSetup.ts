// SPDX-License-Identifier: EUPL-1.2
/**
 * Tool wiring for the MCP server, split out of `server.ts` (which runs `main()`
 * on import) so the order can be tested with real plugins.
 *
 * Order matters: both wrappers work by replacing `server.registerTool`, so
 * they must be installed BEFORE any plugin registers a tool.
 * 1. `installAuditLogging` (#744) — every invocation is audited.
 * 2. `installMcpEnabledGate` (Story 69.9, D2) — every call re-checks
 *    `mcp_enabled` and is refused with `MCP_DISABLED` when off. Installed
 *    after the audit wrapper, so a refused call is still audited.
 * 3. Plugins register their tools.
 */
/* eslint-disable no-console -- stdio MCP process: stderr is the only
   diagnostics channel, matching src/mcp/server.ts. */

import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { installAuditLogging } from './audit';
import { installMcpEnabledGate } from './consent';
import type { ToolGate } from './consent';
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

/** Load and register all plugins. */
async function loadPlugins(
  server: McpServer,
  services: ServiceContainer,
  gate: ToolGate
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
      // Sequential on purpose: registration order is the tool order.
      await plugin.initialize(services); // NOSONAR S9382
      plugin.register(server, gate);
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

/** Install the audit wrapper and the per-call gate, then load plugins. */
export async function setupServerTools(
  server: McpServer,
  services: ServiceContainer,
  gate: ToolGate
): Promise<MCPPlugin[]> {
  installAuditLogging(server, services.auditLogService);
  installMcpEnabledGate(server, services.settingsService);
  return loadPlugins(server, services, gate);
}
