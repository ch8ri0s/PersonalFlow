// SPDX-License-Identifier: EUPL-1.2
/**
 * Agent catalog contents (Story 69.3): what each tool is, as hosts see it.
 *
 * - A snapshot of `tools/list` from a real server (names, titles,
 *   descriptions, input JSON schemas, annotations). A change to any tool's
 *   public surface shows up as a snapshot diff in review.
 * - The class / annotation / `directEligible` table, written out by hand so
 *   it reads as the AD-23 decision it encodes.
 */
import { describe, it, expect, afterEach } from 'vitest';

import {
  AGENT_CATALOG,
  catalogForProfile,
  getCatalogEntry,
  isAgentToolName,
} from '../../../../src/mcp/catalog';
import {
  startCatalogServer,
  type CatalogTestServer,
} from './catalogTestServer';

/** [name, class, readOnlyHint, destructiveHint, directEligible] */
const EXPECTED: ReadonlyArray<
  [string, string, boolean, boolean | undefined, boolean]
> = [
  ['add-contact', 'write', false, false, false],
  ['add-note', 'write', false, false, true],
  ['common-connections', 'read', true, undefined, false],
  ['crm-summary', 'read', true, undefined, false],
  ['find-contacts', 'read', true, undefined, false],
  ['find-duplicates', 'read', true, undefined, false],
  ['find-path', 'read', true, undefined, false],
  ['gap-analysis', 'read', true, undefined, false],
  ['get-contact', 'read', true, undefined, false],
  ['get-network', 'read', true, undefined, false],
  ['get-relations', 'read', true, undefined, false],
  ['link-contacts', 'write', false, false, false],
  ['propose-batch', 'propose-only', false, false, false],
  ['propose-contact', 'propose-only', false, false, false],
  ['query-entities', 'read', true, undefined, false],
  ['record-interaction', 'write', false, false, true],
  ['remove-relation', 'write', false, true, false],
  ['search-graph', 'read', true, undefined, false],
  ['update-contact', 'write', false, true, false],
];

describe('agent catalog entries', () => {
  it('holds exactly the 19 tools, each once, in kebab-case', () => {
    const names = AGENT_CATALOG.map((e) => e.name);

    expect(names).toHaveLength(19);
    expect(new Set(names).size).toBe(names.length);
    for (const name of names) {
      expect(name).toMatch(/^[a-z]+(-[a-z]+)+$/);
      expect(name.startsWith('kg:')).toBe(false);
    }
  });

  it('matches the AD-23 class, annotation and directEligible table', () => {
    const actual = [...AGENT_CATALOG]
      .map((e) => [
        e.name,
        e.class,
        e.annotations.readOnlyHint,
        e.annotations.destructiveHint,
        e.directEligible,
      ])
      .sort((a, b) => ((a[0] as string) < (b[0] as string) ? -1 : 1));

    expect(actual).toEqual(EXPECTED);
  });

  it('marks direct-eligible only add-note and record-interaction (D2)', () => {
    expect(
      AGENT_CATALOG.filter((e) => e.directEligible)
        .map((e) => e.name)
        .sort()
    ).toEqual(['add-note', 'record-interaction']);
  });

  it('marks destructive only update-contact and remove-relation', () => {
    expect(
      AGENT_CATALOG.filter((e) => e.annotations.destructiveHint === true)
        .map((e) => e.name)
        .sort()
    ).toEqual(['remove-relation', 'update-contact']);
  });

  it('puts every entry in the full profile; slim waits for 69.12', () => {
    for (const entry of AGENT_CATALOG) {
      expect(entry.profiles).toEqual(['full']);
    }
    expect(catalogForProfile('full')).toHaveLength(AGENT_CATALOG.length);
    expect(catalogForProfile('slim')).toEqual([]);
  });

  it('gives every entry a title, a description and a service binding', () => {
    for (const entry of AGENT_CATALOG) {
      expect(entry.title.trim(), entry.name).not.toBe('');
      expect(entry.description.trim(), entry.name).not.toBe('');
      expect(entry.requires.length, entry.name).toBeGreaterThan(0);
    }
  });

  it('looks entries up by name and throws on an unknown or retired name', () => {
    expect(getCatalogEntry('add-note').class).toBe('write');
    expect(isAgentToolName('add-note')).toBe(true);

    for (const name of ['delete-contact', 'merge-contacts', 'nope']) {
      expect(isAgentToolName(name)).toBe(false);
      expect(() => getCatalogEntry(name)).toThrow(/not in the catalog/);
    }
  });

  it('describes remove-relation as ending only, with ended_on required', () => {
    const entry = getCatalogEntry('remove-relation');

    expect(entry.description).toContain('ended_on, required');
    expect(entry.description).toContain(
      'Deleting a relation is done in the PersonalFLOW app'
    );
    expect(entry.description).not.toMatch(/soft-delete/i);
  });
});

describe('tools/list as hosts see it', () => {
  let running: CatalogTestServer | null = null;

  afterEach(async () => {
    await running?.close();
    running = null;
  });

  it('matches the snapshot of names, schemas, descriptions and annotations', async () => {
    running = await startCatalogServer();
    const { tools } = await running.client.listTools();

    const surface = [...tools]
      .sort((a, b) => (a.name < b.name ? -1 : 1))
      .map((t) => ({
        name: t.name,
        title: t.title,
        description: t.description,
        inputSchema: t.inputSchema,
        annotations: t.annotations,
      }));

    expect(surface).toMatchSnapshot();
  });
});
