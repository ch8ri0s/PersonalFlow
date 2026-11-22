// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 71.3: the per-host grant vocabulary — class defaults, mode
 * resolution (fail closed), the IG1 per-tool default (`remove-relation`
 * off) and the 69.9 toggle groups. The module stays import-free (the proxy may import it).
 */
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_REDACTED_FIELDS,
  TOOL_DEFAULT_OVERRIDES,
  defaultToolMode,
  isToggleGroupOn,
  isToolModeForClass,
  resolveToolMode,
  toggleGroupMode,
  toggleGroupOf,
  toggleGroupWrites,
  type ToolModeEntry,
} from '../../../../src/shared/agentSurface/agentHostGrant';
import { AGENT_CATALOG } from '../../../../src/mcp/catalog';

const require_ = createRequire(import.meta.url);
const { readFileSync } = require_('node:fs');
const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../../..');

const TOOLS = AGENT_CATALOG.map((e) => ({ name: e.name, class: e.class }));

describe('agentHostGrant vocabulary', () => {
  it('has no imports', () => {
    const source = readFileSync(
      join(REPO_ROOT, 'src/shared/agentSurface/agentHostGrant.ts'),
      'utf8'
    );
    expect(source).not.toMatch(/^\s*import\s/m);
  });

  it('enabled-host defaults: read on, write and propose-only propose, never direct', () => {
    expect(defaultToolMode('find-contacts', 'read')).toBe('on');
    expect(defaultToolMode('add-note', 'write')).toBe('propose');
    expect(defaultToolMode('propose-contact', 'propose-only')).toBe('propose');
    expect(DEFAULT_REDACTED_FIELDS).toEqual([
      'email',
      'phone',
      'notes',
      'observations',
    ]);
  });

  it('IG1: remove-relation is the one per-tool override, off by default', () => {
    expect(TOOL_DEFAULT_OVERRIDES).toEqual({ 'remove-relation': 'off' });
    expect(defaultToolMode('remove-relation', 'write')).toBe('off');
    expect(resolveToolMode({}, 'remove-relation', 'write')).toBe('off');
    // The End relationships switch stores `propose`, which then wins.
    expect(
      resolveToolMode(
        { 'remove-relation': 'propose' },
        'remove-relation',
        'write'
      )
    ).toBe('propose');
    // Every catalog tool but remove-relation keeps its class default.
    for (const tool of TOOLS) {
      const expected =
        tool.name === 'remove-relation'
          ? 'off'
          : tool.class === 'read'
            ? 'on'
            : 'propose';
      expect(resolveToolMode({}, tool.name, tool.class), tool.name).toBe(
        expected
      );
    }
  });

  it('modes are per class', () => {
    expect(isToolModeForClass('on', 'read')).toBe(true);
    expect(isToolModeForClass('propose', 'read')).toBe(false);
    expect(isToolModeForClass('direct', 'write')).toBe(true);
    expect(isToolModeForClass('on', 'propose-only')).toBe(false);
    expect(isToolModeForClass(1, 'read')).toBe(false);
  });

  it('resolveToolMode: stored, class default when missing, off when invalid', () => {
    expect(resolveToolMode({ a: 'off' }, 'a', 'read')).toBe('off');
    expect(resolveToolMode({}, 'a', 'read')).toBe('on');
    expect(resolveToolMode({}, 'w', 'write')).toBe('propose');
    expect(resolveToolMode({ w: 'on' }, 'w', 'write')).toBe('off');
    expect(resolveToolMode({ a: null }, 'a', 'read')).toBe('off');
    // An inherited key is not a stored mode.
    expect(resolveToolMode({}, 'toString', 'read')).toBe('on');
  });

  describe('toggle groups (decision B)', () => {
    const entries = (modes: Record<string, string>): ToolModeEntry[] =>
      TOOLS.map((t) => ({
        tool: t.name,
        toolClass: t.class,
        mode: modes[t.name] ?? resolveToolMode({}, t.name, t.class),
      }));

    it('assigns every tool to exactly one switch', () => {
      expect(toggleGroupOf('remove-relation', 'write')).toBe(
        'end_relationships'
      );
      expect(toggleGroupOf('find-contacts', 'read')).toBe('read');
      expect(toggleGroupOf('propose-contact', 'propose-only')).toBe('write');
      expect(toggleGroupOf('add-note', 'write')).toBe('write');
    });

    it('a switch writes on/off for read, propose/off otherwise', () => {
      expect(toggleGroupMode('read', true)).toBe('on');
      expect(toggleGroupMode('write', true)).toBe('propose');
      expect(toggleGroupMode('end_relationships', true)).toBe('propose');
      expect(toggleGroupMode('write', false)).toBe('off');
    });

    it('a switch is on when no tool of its group is off', () => {
      const all = entries({});
      expect(isToggleGroupOn('read', all)).toBe(true);
      expect(isToggleGroupOn('write', all)).toBe(true);
      // IG1: End relationships starts off on a new grant.
      expect(isToggleGroupOn('end_relationships', all)).toBe(false);
      const oneOff = entries({ 'get-contact': 'off' });
      expect(isToggleGroupOn('read', oneOff)).toBe(false);
      expect(isToggleGroupOn('write', oneOff)).toBe(true);
      expect(isToggleGroupOn('read', [])).toBe(false);
    });

    it('a flip writes its group only, as an array of { tool, mode }', () => {
      const writes = toggleGroupWrites('end_relationships', true, entries({}));
      expect(writes).toEqual([{ tool: 'remove-relation', mode: 'propose' }]);
      const writeOff = toggleGroupWrites('write', false, entries({}));
      expect(writeOff.map((w) => w.tool)).not.toContain('remove-relation');
      expect(writeOff.every((w) => w.mode === 'off')).toBe(true);
      expect(writeOff.map((w) => w.tool)).toContain('propose-contact');
    });
  });
});
