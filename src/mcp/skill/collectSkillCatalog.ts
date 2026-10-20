// SPDX-License-Identifier: EUPL-1.2
/**
 * Skill catalog collection — enumerates the agent surface for SKILL.md.
 *
 * ## Where each fact comes from
 *
 * - Tools — the agent catalog (`src/mcp/catalog`), read directly: name, title,
 *   description and class are the same values the server registers, so the
 *   document cannot drift from `tools/list`. The class is the entry's own; an
 *   unknown name throws in `catalogEntry`, never defaulting to `read`.
 * - Prompts — still registered by plugins, so they are replayed against a
 *   recording stand-in for `McpServer`. Prompt registration reads no service,
 *   which is why no database is needed here.
 */

import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { catalogEntry, catalogForProfile, type ToolClass } from '../catalog';
import type { MCPPlugin } from '../types';

import { ContactsPlugin } from '../plugins/contacts/contacts.plugin';
import { MaintenancePlugin } from '../plugins/maintenance/maintenance.plugin';

/** One agent tool as it should appear in the skill document. */
export interface SkillTool {
  name: string;
  title?: string;
  description: string;
  /** The tool's class in the agent catalog. */
  class: ToolClass;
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

/** Shape of the config object `registerPrompt` takes. */
interface RegistrationConfig {
  title?: string;
  description?: string;
}

/** The prompt plugins the server loads, in `src/mcp/server.ts` order. */
function createPlugins(): MCPPlugin[] {
  return [new ContactsPlugin(), new MaintenancePlugin()];
}

/** The `full` profile's tools, in catalog order (69.11 renders per profile). */
function collectTools(): SkillTool[] {
  return catalogForProfile('full').map(({ name }) => {
    const entry = catalogEntry(name);
    return {
      name: entry.name,
      title: entry.title,
      description: entry.description,
      class: entry.class,
    };
  });
}

function collectPrompts(): SkillPrompt[] {
  const prompts = new Map<string, SkillPrompt>();
  for (const plugin of createPlugins()) {
    const recorder = {
      registerTool(name: string): never {
        throw new Error(
          `Plugin "${plugin.name}" registered tool "${name}": tools come from the agent catalog, not plugins.`
        );
      },
      // Keyed by name so a repeated registration collapses.
      registerPrompt(name: string, config: RegistrationConfig): void {
        prompts.set(name, {
          name,
          title: config.title,
          description: config.description,
          plugin: plugin.name,
        });
      },
    };
    plugin.register(recorder as unknown as McpServer);
  }
  return [...prompts.values()];
}

export function collectSkillCatalog(): SkillCatalog {
  return { tools: collectTools(), prompts: collectPrompts() };
}
