// SPDX-License-Identifier: EUPL-1.2
/**
 * The ledger's `catalog` (Story 70.2): each served entry's descriptor equals
 * what the headless server publishes in `tools/list` for the same tool, so a
 * host sees one schema whichever path serves it.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import {
  findServedEntry,
  ledgerCatalog,
  servedEntries,
} from '../../../../../src/electron/main/agentDispatcher/ledgerCatalog';
import { AGENT_CATALOG } from '../../../../../src/mcp/catalog';
import {
  startCatalogServer,
  type CatalogTestServer,
} from '../../../mcp/catalog/catalogTestServer';

describe('ledgerCatalog', () => {
  let headless: CatalogTestServer;
  let headlessTools: Map<string, Record<string, unknown>>;

  beforeAll(async () => {
    headless = await startCatalogServer();
    const { tools } = await headless.client.listTools();
    headlessTools = new Map(
      tools.map((tool) => [tool.name, tool as Record<string, unknown>])
    );
  });

  afterAll(async () => {
    await headless.close();
  });

  it('serves every read and propose-only entry of the full profile, add-contact and link-contacts by name, and nothing else', () => {
    expect(servedEntries('full').map((e) => e.name)).toEqual(
      AGENT_CATALOG.filter(
        (e) =>
          e.class === 'read' ||
          e.class === 'propose-only' ||
          e.name === 'add-contact' ||
          e.name === 'link-contacts'
      ).map((e) => e.name)
    );
    // Story 77.4 / 95.7: the write tools that only ever propose.
    expect(
      servedEntries('full')
        .filter((e) => e.class === 'write')
        .map((e) => e.name)
    ).toEqual(['add-contact', 'link-contacts']);
    expect(servedEntries('slim')).toEqual([]);
  });

  it('matches headless tools/list field by field (inputSchema included)', () => {
    const { tools } = ledgerCatalog('full');
    expect(tools.length).toBeGreaterThan(0);
    for (const tool of tools) {
      const published = headlessTools.get(tool.name);
      expect(published, tool.name).toBeDefined();
      expect(tool.inputSchema, `${tool.name} inputSchema`).toEqual(
        published!.inputSchema
      );
      expect(tool.title).toBe(published!.title);
      expect(tool.description).toBe(published!.description);
      expect(tool.annotations).toEqual(published!.annotations);
    }
  });

  it('describes each tool with exactly name, title, description, inputSchema, annotations', () => {
    for (const tool of ledgerCatalog('full').tools) {
      expect(Object.keys(tool).sort()).toEqual([
        'annotations',
        'description',
        'inputSchema',
        'name',
        'title',
      ]);
    }
  });

  it('finds served entries by name and refuses the rest', () => {
    expect(findServedEntry('full', 'find-contacts')?.name).toBe(
      'find-contacts'
    );
    expect(findServedEntry('full', 'add-contact')?.name).toBe('add-contact');
    expect(findServedEntry('full', 'link-contacts')?.name).toBe(
      'link-contacts'
    );
    expect(findServedEntry('full', 'remove-relation')).toBeNull();
    expect(findServedEntry('full', 'update-contact')).toBeNull();
    expect(findServedEntry('full', 'add-note')).toBeNull();
    expect(findServedEntry('full', 'delete-contact')).toBeNull();
    expect(findServedEntry('slim', 'find-contacts')).toBeNull();
  });
});
