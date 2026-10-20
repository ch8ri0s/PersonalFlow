// SPDX-License-Identifier: EUPL-1.2
/**
 * The agent catalog (Story 69.3) — every agent tool defined once.
 *
 * Pins: the snapshot of names, JSON input schemas and descriptions (a host
 * caches these, so a change must be a reviewed diff); the class and
 * annotation rules; the drift checks between catalog entries and bound
 * handlers, in both directions; the slim profile; and the values the catalog
 * restates because it may not import their sources.
 */
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as z from 'zod/v4';

import {
  AGENT_CATALOG,
  catalogEntry,
  catalogForProfile,
  isCatalogName,
  toolCategoryForClass,
} from '../../../../src/mcp/catalog';
import {
  GAP_ANALYSIS_MAX_PAGE,
  GAP_ANALYSIS_STALE_DAYS,
} from '../../../../src/mcp/catalog/entries/maintenance';
import { TOOL_HANDLERS, toolHandler } from '../../../../src/mcp/toolHandlers';
import { GAP_REVIEW_MAX_PAGE } from '../../../../src/shared/gapReviewLimits';
import { RECENCY_HALF_LIFE_DAYS } from '../../../../src/services/kg/integrations/recencyConstants';

// The shared setup mocks `fs` globally; CJS `require` reaches the real one.
const require_ = createRequire(import.meta.url);
const { readdirSync } = require_('node:fs');

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../../..');
const PLUGINS_DIR = join(REPO_ROOT, 'src/mcp/plugins');

const NAMES = AGENT_CATALOG.map((entry) => entry.name);

/** Every `src/mcp/plugins/<group>/tools/<file>.ts`, as a path. */
function toolFiles(): string[] {
  const files: string[] = [];
  for (const group of readdirSync(PLUGINS_DIR)) {
    const toolsDir = join(PLUGINS_DIR, group, 'tools');
    let entries: string[] = [];
    try {
      entries = readdirSync(toolsDir);
    } catch {
      continue;
    }
    for (const file of entries) {
      if (file.endsWith('.ts')) files.push(join(toolsDir, file));
    }
  }
  return files;
}

describe('agent catalog snapshot', () => {
  it('pins every name, title, description, class, profile and JSON input schema', () => {
    const snapshot = AGENT_CATALOG.map((entry) => ({
      name: entry.name,
      title: entry.title,
      description: entry.description,
      class: entry.class,
      profiles: entry.profiles,
      annotations: entry.annotations,
      input_schema: z.toJSONSchema(z.object(entry.inputSchema)),
    }));

    expect(snapshot).toMatchSnapshot();
  });

  it('has unique, kebab-case verb names with no kg: prefix', () => {
    expect(new Set(NAMES).size).toBe(NAMES.length);
    for (const name of NAMES) {
      expect(name).toMatch(/^[a-z]+(-[a-z]+)+$/);
    }
  });

  it('carries no delete or merge tool (AD-23)', () => {
    expect(NAMES).not.toContain('delete-contact');
    expect(NAMES).not.toContain('merge-contacts');
    expect(NAMES.filter((name) => /delete|merge/.test(name))).toEqual([]);
  });
});

describe('class rule', () => {
  it('assigns each tool its class', () => {
    const byClass = (cls: string) =>
      AGENT_CATALOG.filter((entry) => entry.class === cls).map((e) => e.name);

    expect(byClass('write')).toEqual([
      'add-contact',
      'update-contact',
      'add-note',
      'record-interaction',
      'link-contacts',
      'remove-relation',
    ]);
    expect(byClass('propose-only')).toEqual(['propose-contact']);
    expect(byClass('merge')).toEqual([]);
    expect(byClass('dismiss-proposal')).toEqual([]);
    expect(byClass('read')).toEqual([
      'find-contacts',
      'get-contact',
      'get-network',
      'find-duplicates',
      'crm-summary',
      'gap-analysis',
      'search-graph',
      'query-entities',
      'get-relations',
      'find-path',
      'common-connections',
    ]);
  });

  it('maps read to the read gate and every other class to write (until 71.3)', () => {
    expect(toolCategoryForClass('read')).toBe('read');
    expect(toolCategoryForClass('write')).toBe('write');
    expect(toolCategoryForClass('propose-only')).toBe('write');
    expect(toolCategoryForClass('merge')).toBe('write');
    expect(toolCategoryForClass('dismiss-proposal')).toBe('write');
  });
});

describe('annotation rule', () => {
  const DESTRUCTIVE = ['update-contact', 'remove-relation'];

  it.each(AGENT_CATALOG.map((entry) => [entry.name, entry] as const))(
    '%s follows the rule',
    (name, entry) => {
      // Local data only: hosts must not treat a tool as open-world.
      expect(entry.annotations.openWorldHint).toBe(false);
      if (entry.class === 'read') {
        expect(entry.annotations.readOnlyHint).toBe(true);
        return;
      }
      expect(entry.annotations.readOnlyHint).toBe(false);
      expect(entry.annotations.destructiveHint).toBe(
        DESTRUCTIVE.includes(name)
      );
    }
  );
});

describe('profiles', () => {
  it('puts every entry in full', () => {
    expect(catalogForProfile('full').map((e) => e.name)).toEqual(NAMES);
  });

  it('slim is the curated D2 set, in catalog order', () => {
    expect(catalogForProfile('slim').map((e) => e.name)).toEqual([
      'find-contacts',
      'get-contact',
      'add-note',
      'propose-contact',
      'get-network',
      'crm-summary',
      'search-graph',
    ]);
  });
});

describe('catalogEntry', () => {
  it('returns the entry for a known name', () => {
    expect(catalogEntry('get-contact').title).toBe('Get Contact');
    expect(isCatalogName('get-contact')).toBe(true);
  });

  it('throws for an unknown or retired name, never defaulting to read', () => {
    expect(() => catalogEntry('delete-contact')).toThrow(
      /Unknown agent tool "delete-contact"/
    );
    expect(() => catalogEntry('merge-contacts')).toThrow(/merge-contacts/);
    expect(isCatalogName('delete-contact')).toBe(false);
  });
});

describe('catalog ↔ handler drift', () => {
  it('every catalog name has a bound handler', () => {
    const orphans = NAMES.filter(
      // eslint-disable-next-line security/detect-object-injection -- test lookup
      (name) => typeof (TOOL_HANDLERS as any)[name] !== 'function'
    );

    expect(
      orphans,
      `Catalog entries without a handler in src/mcp/toolHandlers.ts: ${orphans.join(', ')}`
    ).toEqual([]);
  });

  it('every bound handler has a catalog name', () => {
    const orphans = Object.keys(TOOL_HANDLERS).filter(
      (name) => !isCatalogName(name)
    );

    expect(
      orphans,
      `Handlers bound to a name with no catalog entry: ${orphans.join(', ')}`
    ).toEqual([]);
  });

  it('every handler a tool file exports is bound to a catalog name', async () => {
    const bound = new Set<unknown>(Object.values(TOOL_HANDLERS));
    const files = toolFiles();
    // Guard the guard: an empty scan would pass while checking nothing.
    expect(files.length).toBeGreaterThanOrEqual(NAMES.length);

    const orphans: string[] = [];
    for (const file of files) {
      const mod = await import(file);
      for (const [exported, value] of Object.entries(mod)) {
        // `create…Handler` factories build a handler; they are not one.
        const isHandler =
          /Handler$/.test(exported) && !/^create/.test(exported);
        if (isHandler && typeof value === 'function') {
          if (!bound.has(value)) {
            orphans.push(`${file.slice(REPO_ROOT.length + 1)}#${exported}`);
          }
        }
      }
    }

    expect(
      orphans,
      `Tool handlers with no catalog entry: ${orphans.join(', ')}`
    ).toEqual([]);
  });

  it('toolHandler resolves a catalog name to its bound handler', () => {
    expect(toolHandler('get-contact')).toBe(TOOL_HANDLERS['get-contact']);
  });
});

describe('restated values', () => {
  it('gap-analysis page bound equals GAP_REVIEW_MAX_PAGE', () => {
    expect(GAP_ANALYSIS_MAX_PAGE).toBe(GAP_REVIEW_MAX_PAGE);
  });

  it('gap-analysis stale window equals RECENCY_HALF_LIFE_DAYS', () => {
    expect(GAP_ANALYSIS_STALE_DAYS).toBe(RECENCY_HALF_LIFE_DAYS);
  });
});
