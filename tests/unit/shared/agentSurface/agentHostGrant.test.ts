// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 71.3: the per-host grant vocabulary — class defaults, mode
 * resolution (fail closed), the IG1 per-tool default (`remove-relation`
 * off) and, since Story 71.4, the Direct-eligible tools (the 69.9 toggle
 * groups were removed with the toggles). The module stays import-free (the proxy may import it).
 */
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_REDACTED_FIELDS,
  TOOL_DEFAULT_OVERRIDES,
  DIRECT_ELIGIBLE_TOOLS,
  defaultToolMode,
  isDirectEligibleTool,
  isToolModeForClass,
  resolveToolMode,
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

  describe('Direct-eligible tools (AD-23, 2026-10-27)', () => {
    it('only add-note and record-interaction, both write tools of the catalog', () => {
      expect([...DIRECT_ELIGIBLE_TOOLS]).toEqual([
        'add-note',
        'record-interaction',
      ]);
      for (const tool of DIRECT_ELIGIBLE_TOOLS) {
        expect(TOOLS.find((t) => t.name === tool)?.class).toBe('write');
      }
      expect(isDirectEligibleTool('add-note')).toBe(true);
      expect(isDirectEligibleTool('add-contact')).toBe(false);
      expect(isDirectEligibleTool('propose-contact')).toBe(false);
    });
  });
});
