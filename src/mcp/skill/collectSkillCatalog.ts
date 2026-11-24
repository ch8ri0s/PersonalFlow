// SPDX-License-Identifier: EUPL-1.2
/**
 * Skill catalog collection — enumerates the agent tool surface for SKILL.md.
 *
 * ## Where each fact comes from
 *
 * - Tools — the agent catalog (`src/mcp/catalog/`), the single definition
 *   registration and audit also read (Story 69.3). Name, title, description
 *   and class come straight from the entry; there is no fallback class, so a
 *   tool cannot be documented without being catalogued.
 * - Prompts — not agent tools, so not in the catalog. They are collected by
 *   letting the real plugins register against a recording stand-in for
 *   `McpServer`. Prompt registration reads no services, which is why no
 *   database and no `initialize()` is needed here.
 */

import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { catalogForProfile } from '../catalog';
import type { AgentProfile, AgentToolClass } from '../catalog/types';
import type { MCPPlugin } from '../types';

import { ContactsPlugin } from '../plugins/contacts/contacts.plugin';
import { RelationshipsPlugin } from '../plugins/relationships/relationships.plugin';
import { MaintenancePlugin } from '../plugins/maintenance/maintenance.plugin';
import { GraphPlugin } from '../plugins/graph/graph.plugin';

/** One agent tool as it should appear in the skill document. */
export interface SkillTool {
  name: string;
  title?: string;
  description: string;
  /** Catalog class (read / write / propose-only). */
  class: AgentToolClass;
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

/** The plugins the server loads, in `src/mcp/headlessServer.ts` order. */
function createPlugins(): MCPPlugin[] {
  return [
    new ContactsPlugin(),
    new RelationshipsPlugin(),
    new MaintenancePlugin(),
    new GraphPlugin(),
  ];
}

function collectPrompts(): SkillPrompt[] {
  const prompts = new Map<string, SkillPrompt>();
  for (const plugin of createPlugins()) {
    const recorder = {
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

/**
 * The tools of `profile` (default `full`; per-profile Skills are 69.11) and
 * every prompt.
 */
export function collectSkillCatalog(
  profile: AgentProfile = 'full'
): SkillCatalog {
  const tools = catalogForProfile(profile).map((entry) => ({
    name: entry.name,
    title: entry.title,
    description: entry.description,
    class: entry.class,
  }));
  return { tools, prompts: collectPrompts() };
}
