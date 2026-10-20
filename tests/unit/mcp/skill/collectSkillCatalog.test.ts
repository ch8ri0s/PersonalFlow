// SPDX-License-Identifier: EUPL-1.2
/**
 * Skill catalog collection.
 *
 * The generated SKILL.md documents the agent surface, so its tools must come
 * from the agent catalog the server registers, not from a hand-kept list, and
 * each must carry the catalog's class. Prompts are still replayed from the
 * plugins that register them.
 */
import { describe, it, expect, vi } from 'vitest';
import { collectSkillCatalog } from '../../../../src/mcp/skill/collectSkillCatalog';
import { AGENT_CATALOG, catalogForProfile } from '../../../../src/mcp/catalog';
import { ContactsPlugin } from '../../../../src/mcp/plugins/contacts/contacts.plugin';

describe('collectSkillCatalog', () => {
  it('lists exactly the full-profile catalog, in catalog order', () => {
    const { tools } = collectSkillCatalog();

    expect(tools.map((t) => t.name)).toEqual(
      catalogForProfile('full').map((entry) => entry.name)
    );
  });

  it('carries each tool title, description and class from its catalog entry', () => {
    const { tools } = collectSkillCatalog();

    expect(tools).toEqual(
      AGENT_CATALOG.map((entry) => ({
        name: entry.name,
        title: entry.title,
        description: entry.description,
        class: entry.class,
      }))
    );
    const byName = new Map(tools.map((t) => [t.name, t.class]));
    expect(byName.get('find-contacts')).toBe('read');
    expect(byName.get('add-contact')).toBe('write');
    expect(byName.get('propose-contact')).toBe('propose-only');
  });

  it('lists no delete or merge tool', () => {
    const names = collectSkillCatalog().tools.map((t) => t.name);

    expect(names).not.toContain('delete-contact');
    expect(names).not.toContain('merge-contacts');
    expect(names.filter((n) => /delete|merge/.test(n))).toEqual([]);
  });

  it('carries a non-empty description for every tool', () => {
    const undocumented = collectSkillCatalog()
      .tools.filter((t) => !t.description?.trim())
      .map((t) => t.name);

    expect(undocumented).toEqual([]);
  });

  it('collects prompts once each, from the prompt plugins', () => {
    const { prompts } = collectSkillCatalog();
    const names = prompts.map((p) => p.name).sort();

    expect(names).toEqual([
      'just-met-someone',
      'triage-inbox',
      'weekly-review',
      'who-is-this',
    ]);
  });

  it('throws when a plugin tries to register a tool outside the catalog', () => {
    const spy = vi
      .spyOn(ContactsPlugin.prototype, 'register')
      .mockImplementation((server: any) => {
        server.registerTool('rogue-tool', {}, async () => ({}));
      });
    try {
      expect(() => collectSkillCatalog()).toThrow(/rogue-tool/);
    } finally {
      spy.mockRestore();
    }
  });
});
