// SPDX-License-Identifier: EUPL-1.2
/**
 * Skill catalog collection.
 *
 * The generated SKILL.md documents the MCP tool surface, so the catalog it is
 * built from must be the *real* registration, not a hand-kept list that drifts
 * the moment tool eighteen lands. These tests pin that the catalog is derived
 * from the plugins actually registering, and that every tool carries the access
 * category the consent gate enforces.
 */
import { describe, it, expect } from 'vitest';
import { collectSkillCatalog } from '../../../../src/mcp/skill/collectSkillCatalog';
import { MCP_TOOL_CATEGORIES } from '../../../../src/mcp/audit';

describe('collectSkillCatalog', () => {
  it('collects every tool the plugins register', () => {
    const { tools } = collectSkillCatalog();
    const names = tools.map((t) => t.name).sort();

    // Tied to the map audit.test.ts already guards in both directions, so a
    // new tool cannot be documented-but-uncategorised or vice versa.
    expect(names).toEqual([...MCP_TOOL_CATEGORIES.keys()].sort());
  });

  it('labels each tool with the access category the consent gate enforces', () => {
    const { tools } = collectSkillCatalog();
    const byName = new Map(tools.map((t) => [t.name, t.category]));

    expect(byName.get('find-contacts')).toBe('read');
    expect(byName.get('add-contact')).toBe('write');
    expect(byName.get('delete-contact')).toBe('delete');
  });

  it('carries a non-empty description for every tool', () => {
    const { tools } = collectSkillCatalog();
    const undocumented = tools
      .filter((t) => !t.description?.trim())
      .map((t) => t.name);

    expect(undocumented).toEqual([]);
  });

  it('collects prompts once each, despite ungated registration', () => {
    const { prompts } = collectSkillCatalog();
    const names = prompts.map((p) => p.name).sort();

    expect(names).toEqual([...new Set(names)].sort());
    expect(names).toContain('just-met-someone');
  });
});
