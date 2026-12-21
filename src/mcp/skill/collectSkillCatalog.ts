// SPDX-License-Identifier: EUPL-1.2
/**
 * Skill catalog collection — enumerates the agent tool surface for SKILL.md.
 *
 * ## Where each fact comes from
 *
 * - Tools — the agent catalog (`src/mcp/catalog/`), the single definition
 *   registration and audit also read (Story 69.3), narrowed to the tools the
 *   app serves to assistants (`catalog/served.ts`): the skill lists exactly
 *   what an assistant can call, never a tool that answers
 *   `NOT_AVAILABLE_TO_HOSTS`. Name, title, description and class come
 *   straight from the entry; there is no fallback class, so a tool cannot be
 *   documented without being catalogued.
 * - Prompts — not agent tools, so not in the catalog: the one definition
 *   in `src/mcp/prompts/definitions.ts`, which the headless plugins register
 *   and the stdio proxy serves.
 * - Refusals — the answers the proxy gives when PersonalFLOW cannot serve a
 *   call (`PROXY_REFUSAL_MESSAGES`, Story 70.5), so the skill explains every
 *   code with the exact message the assistant receives (Story 92.2).
 */

import { servedEntries } from '../catalog/served';
import type { AgentProfile, AgentToolClass } from '../catalog/types';
import { PROXY_REFUSAL_MESSAGES } from '../proxy/toolRelay';
import { PROMPT_DEFINITIONS } from '../prompts/definitions';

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

/** One proxy refusal: the code an assistant receives and its message. */
export interface SkillRefusal {
  code: string;
  message: string;
}

export interface SkillCatalog {
  tools: SkillTool[];
  prompts: SkillPrompt[];
  refusals: SkillRefusal[];
}

/** Every prompt, from the one definition the proxy serves too. */
function collectPrompts(): SkillPrompt[] {
  return PROMPT_DEFINITIONS.map((prompt) => ({
    name: prompt.name,
    title: prompt.title,
    description: prompt.description,
    plugin: prompt.plugin,
  }));
}

function collectRefusals(): SkillRefusal[] {
  return Object.entries(PROXY_REFUSAL_MESSAGES).map(([code, message]) => ({
    code,
    message,
  }));
}

/**
 * The tools of `profile`, every prompt and every proxy refusal. The default
 * profile is `full`: the one every named host gets, so the one skill covers
 * them all (a slim-profile skill is deferred).
 */
export function collectSkillCatalog(
  profile: AgentProfile = 'full'
): SkillCatalog {
  const tools = servedEntries(profile).map((entry) => ({
    name: entry.name,
    title: entry.title,
    description: entry.description,
    class: entry.class,
  }));
  return { tools, prompts: collectPrompts(), refusals: collectRefusals() };
}
