// SPDX-License-Identifier: EUPL-1.2
/**
 * Skill catalog collection — enumerates the MCP tool surface for SKILL.md.
 *
 * ## Why registration is replayed rather than listed
 *
 * A hand-kept list of tools in the skill document would drift the moment tool
 * eighteen lands, and the drift would be silent: a skill that omits a tool
 * simply means the agent never calls it. So the catalog is produced by letting
 * the real plugins register against a recording stand-in for `McpServer` and
 * writing down what they asked for. This is the same seam `installAuditLogging`
 * relies on (`src/mcp/audit.ts`) and rests on the same property: registration is
 * a pure, complete enumeration — every `registerTool` call site passes
 * `services` and `gate` into the *handler closure* and reads neither at
 * registration time. That is why no database, and no `initialize()`, is needed
 * here.
 *
 * ## Where each fact comes from
 *
 * - name / title / description — the live registration call. Cannot drift.
 * - access category — `MCP_TOOL_CATEGORIES` in `src/mcp/audit.ts`, which
 *   `tests/unit/mcp/audit.test.ts` already guards in both directions (no
 *   unclassified tool, no stale entry). Deriving it a second way here would
 *   create exactly the second source of truth that guard exists to prevent.
 */

import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { MCP_TOOL_CATEGORIES } from '../audit';
import type { ToolCategory, ToolGate } from '../consent';
import type { MCPPlugin } from '../types';

import { ContactsPlugin } from '../plugins/contacts/contacts.plugin';
import { RelationshipsPlugin } from '../plugins/relationships/relationships.plugin';
import { MaintenancePlugin } from '../plugins/maintenance/maintenance.plugin';
import { GraphPlugin } from '../plugins/graph/graph.plugin';

/** One MCP tool as it should appear in the skill document. */
export interface SkillTool {
  name: string;
  title?: string;
  description: string;
  /** Consent category gating this tool (read / write / delete). */
  category: ToolCategory;
  /** Plugin that registered it. */
  plugin: string;
}

/** One MCP prompt as it should appear in the skill document. */
export interface SkillPrompt {
  name: string;
  title?: string;
  description?: string;
  plugin: string;
}

export interface SkillCatalog {
  tools: SkillTool[];
  prompts: SkillPrompt[];
}

/** Shape of the config object both `registerTool` and `registerPrompt` take. */
interface RegistrationConfig {
  title?: string;
  description?: string;
}

/**
 * Gate that admits every category.
 *
 * The document describes the *whole* surface and marks each tool's required
 * access level, rather than only the tools this machine currently consents to
 * — SKILL.md is a committed artifact, so it must not vary with local settings.
 */
const ADMIT_ALL: ToolGate = {
  allows: () => true,
  check: async () => true,
};

/** The plugins the server loads, in `src/mcp/server.ts` order. */
function createPlugins(): MCPPlugin[] {
  return [
    new ContactsPlugin(),
    new RelationshipsPlugin(),
    new MaintenancePlugin(),
    new GraphPlugin(),
  ];
}

export function collectSkillCatalog(): SkillCatalog {
  const tools: SkillTool[] = [];
  const prompts = new Map<string, SkillPrompt>();

  for (const plugin of createPlugins()) {
    const recorder = {
      registerTool(name: string, config: RegistrationConfig): void {
        tools.push({
          name,
          title: config.title,
          description: config.description ?? '',
          category: MCP_TOOL_CATEGORIES.get(name) ?? 'read',
          plugin: plugin.name,
        });
      },
      // Prompts are ungated, so a plugin registers them on every pass through
      // `register`. Keyed by name so repeats collapse.
      registerPrompt(name: string, config: RegistrationConfig): void {
        prompts.set(name, {
          name,
          title: config.title,
          description: config.description,
          plugin: plugin.name,
        });
      },
    };

    plugin.register(recorder as unknown as McpServer, ADMIT_ALL);
  }

  return { tools, prompts: [...prompts.values()] };
}
