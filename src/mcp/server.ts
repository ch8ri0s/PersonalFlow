#!/usr/bin/env node
/* eslint-disable no-console */
// SPDX-License-Identifier: EUPL-1.2
/**
 * PersonalFLOW MCP Server — Entry Point
 *
 * Standalone headless Node.js process exposing PersonalFLOW's contact graph
 * to AI agents (Claude Code, Cursor, Codex, etc.) via the Model Context Protocol.
 *
 * Usage:
 *   node dist-mcp/server.js [--db-path /path/to/db]
 *   node dist-mcp/server.js --install-skill ~/.claude/skills
 *   node dist-mcp/server.js --print-skill   (see note below)
 *
 * Note: stdout is reserved for JSON-RPC (and `--print-skill`). A first-import
 * guard (`stdioGuard.install`) reroutes console stdout methods to stderr and
 * silences dotenv's import-time banner. Prefer `--install-skill` when you want
 * a file. See ADR-0037.
 *
 * Environment:
 *   PERSONALFLOW_MCP=1       — required: refuse key generation / key-file writes
 *   PERSONALFLOW_DB_PATH     — path to SQLite database
 *   ELECTRON_USER_DATA       — userData dir (encryption.key lives here)
 *   PERSONALFLOW_NOTES_DIR   — path to markdown notes directory
 *
 * Story 32.1
 */

// MUST be first: installs the stdout guard before any transitive import can
// log to stdout, which is the JSON-RPC channel. `natural` still calls
// dotenv.config() at import time (historically a v17 stdout banner). See
// src/mcp/stdioGuard.ts.
import './stdioGuard.install';

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { headlessInit } from './headlessInit';
import {
  loadToolGate,
  readMcpEnabled,
  setMcpWriterLockDbPath,
} from './consent';
import { installAuditLogging } from './audit';
import type { GatedToolCategory } from './consent';
import type { MCPPlugin, ServiceContainer, ServiceKey } from './types';
import { parseSkillCommand, runSkillCommand } from './skill/skillCli';
import { registerCatalog } from './catalog/registerCatalog';
import { MCP_SERVER_INFO } from './serverInfo';

// Import plugins
import { ContactsPlugin } from './plugins/contacts/contacts.plugin';
import { RelationshipsPlugin } from './plugins/relationships/relationships.plugin';
import { MaintenancePlugin } from './plugins/maintenance/maintenance.plugin';
import { GraphPlugin } from './plugins/graph/graph.plugin';

/** Parse --db-path from CLI args. */
function parseCliDbPath(): string | undefined {
  const idx = process.argv.indexOf('--db-path');
  if (idx !== -1 && process.argv[idx + 1]) {
    return process.argv[idx + 1];
  }
  return undefined;
}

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
      await plugin.initialize(services);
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

/** Main entry point. */
async function main(): Promise<void> {
  // Phase 0: `--install-skill` / `--print-skill`. Deliberately ahead of both
  // `headlessInit` and the `mcp_enabled` gate — the skill document is static
  // text with no contact data in it, and the moment a user needs to install it
  // is before they have enabled the server. See src/mcp/skill/skillCli.ts.
  const skillCommand = parseSkillCommand(process.argv);
  if (skillCommand) {
    runSkillCommand(skillCommand);
    return;
  }

  const cliDbPath = parseCliDbPath();

  // Phase 1: Initialize services (headless — no Electron)
  console.error('PersonalFLOW MCP Server starting...');
  const services = await headlessInit(cliDbPath);
  // AD-2: write tools consult `{db}.writer.lock` via checkGate.
  setMcpWriterLockDbPath(services.db.getDbPath());
  if (!services.db.holdsWriterLock()) {
    console.error(
      'PersonalFLOW MCP: another process holds the database writer lock — serving read-only until PersonalFLOW is closed.'
    );
  }

  // Phase 1.5: Master gate — `mcp_enabled` (Settings → Integrations → AI
  // Agent Access). FAIL CLOSED: seeded default is disabled, and if the
  // setting cannot be read at all we refuse to serve rather than guess.
  let mcpEnabled = false;
  try {
    mcpEnabled = await readMcpEnabled(services.settingsService);
  } catch (err) {
    console.error(
      'PersonalFLOW MCP server: unable to read the mcp_enabled setting — refusing to serve.',
      err instanceof Error ? err.message : err
    );
    process.exit(1);
  }
  if (!mcpEnabled) {
    console.error(
      'PersonalFLOW MCP server is disabled. Enable it in Settings → Integrations → AI Agent Access.'
    );
    process.exit(1);
  }

  // Phase 1.6: Load the interim per-category consent gate (Settings → AI
  // Agent Access). It is consulted at call time only — registration lists
  // the whole profile regardless (Story 69.3). The snapshot below feeds the
  // boot log line and nothing else.
  const gate = await loadToolGate(services.settingsService);
  const categories: GatedToolCategory[] = ['read', 'write'];
  const enabledCategories = categories.filter((c) => gate.allows(c));

  // Phase 2: Create MCP server
  const server = new McpServer({ ...MCP_SERVER_INFO });

  // Phase 2.5: Audit every tool invocation (#744). Must run BEFORE the
  // catalog registers, since it works by wrapping `server.registerTool`.
  installAuditLogging(server, services.auditLogService);

  // Phase 3: Register the agent catalog (profile `full` until --profile
  // lands with 69.12), then load plugins for their prompts.
  const tools = registerCatalog(server, services, gate, 'full');
  const plugins = await loadPlugins(server, services);

  console.error(
    `PersonalFLOW MCP Server ${MCP_SERVER_INFO.version} ready — ${tools.length} tools (profile full); ${plugins.length} plugins loaded (${plugins.map((p) => p.name).join(', ')}); tool categories enabled: ${enabledCategories.join(', ') || 'none'}`
  );

  // Phase 4: Connect via stdio transport
  const transport = new StdioServerTransport();
  await server.connect(transport);

  // Graceful shutdown
  const shutdown = async (): Promise<void> => {
    console.error('Shutting down...');
    for (const plugin of plugins) {
      try {
        await plugin.shutdown();
      } catch (err) {
        console.error(`Error shutting down plugin "${plugin.name}":`, err);
      }
    }
    await services.db.close();
    process.exit(0);
  };

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

main().catch((error) => {
  console.error('Fatal error starting PersonalFLOW MCP Server:', error);
  process.exit(1);
});
