// SPDX-License-Identifier: EUPL-1.2
/**
 * Skill catalog collection.
 *
 * The generated SKILL.md documents the agent tool surface, so its tools come
 * from the agent catalog — the same definition registration and audit read
 * (Story 69.3) — and each carries its catalog class.
 */
import { describe, it, expect } from 'vitest';
import { collectSkillCatalog } from '../../../../src/mcp/skill/collectSkillCatalog';
import { AGENT_CATALOG } from '../../../../src/mcp/catalog';

describe('collectSkillCatalog', () => {
  it('collects every catalog tool of the full profile', () => {
    const { tools } = collectSkillCatalog();
    const names = tools.map((t) => t.name).sort();

    expect(names).toEqual(AGENT_CATALOG.map((e) => e.name).sort());
  });

  it('labels each tool with its catalog class', () => {
    const { tools } = collectSkillCatalog();
    const byName = new Map(tools.map((t) => [t.name, t.class]));

    for (const entry of AGENT_CATALOG) {
      expect(byName.get(entry.name)).toBe(entry.class);
    }
    expect(byName.get('find-contacts')).toBe('read');
    expect(byName.get('add-contact')).toBe('write');
    expect(byName.get('propose-contact')).toBe('propose-only');
    expect(byName.get('propose-batch')).toBe('propose-only');
  });

  it('documents no retired tool', () => {
    const names = collectSkillCatalog().tools.map((t) => t.name);

    expect(names).not.toContain('delete-contact');
    expect(names).not.toContain('merge-contacts');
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
