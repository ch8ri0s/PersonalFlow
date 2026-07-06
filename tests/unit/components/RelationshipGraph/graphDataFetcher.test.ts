// SPDX-License-Identifier: EUPL-1.2
/**
 * Tests for graphDataFetcher — the pure "show all" graph data loader.
 *
 * Drives every internal helper (unwrapEntities, buildEntityMap, buildIdSet,
 * collectRelations, capContacts, buildExistingTagRelKeys, buildExistingTagIdMap,
 * resolveSyntheticTagId, synthesizeTagData, resolveEntityName, toGraphNode,
 * toGraphEdge) through the exported fetchShowAllGraphData().
 *
 * Uses the real relationshipTransformers module (pure, no React/i18n) and
 * mocks only the IPC clients and the logger.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock IPC clients (same pattern as other renderer tests)
const mockGetByType = vi.fn();
const mockGetGraphEdges = vi.fn();

vi.mock('../../../../src/renderer/src/ipc/clients', () => ({
  entityDirectClient: {
    getByType: (...args: unknown[]) => mockGetByType(...args),
  },
  relationDirectClient: {
    getGraphEdges: (...args: unknown[]) => mockGetGraphEdges(...args),
  },
}));

vi.mock('../../../../src/renderer/src/utils/logger', () => {
  const mockLogger = {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  };
  return { logger: mockLogger, default: mockLogger };
});

import {
  fetchShowAllGraphData,
  MAX_GRAPH_CONTACTS,
  type FetchedGraphData,
} from '../../../../src/renderer/src/components/RelationshipGraph/graphDataFetcher';

// ── Helpers ──────────────────────────────────────────────────────────────────

type AnyRecord = Record<string, unknown>;

/** Configure getByType with raw per-type results (for payload-shape tests). */
function mockEntityResults(results: {
  contacts?: AnyRecord;
  companies?: AnyRecord;
  tags?: AnyRecord;
}): void {
  const {
    contacts = { success: true, data: { entities: [] } },
    companies = { success: true, data: { entities: [] } },
    tags = { success: true, data: { entities: [] } },
  } = results;
  mockGetByType.mockImplementation((params: { type: string }) => {
    if (params.type === 'Contact') return Promise.resolve(contacts);
    if (params.type === 'Company') return Promise.resolve(companies);
    if (params.type === 'Tag') return Promise.resolve(tags);
    return Promise.resolve({ success: true, data: { entities: [] } });
  });
}

/** Configure getByType with plain entity arrays wrapped in {entities}. */
function mockEntities(options: {
  contacts?: AnyRecord[];
  companies?: AnyRecord[];
  tags?: AnyRecord[];
}): void {
  mockEntityResults({
    contacts: { success: true, data: { entities: options.contacts ?? [] } },
    companies: { success: true, data: { entities: options.companies ?? [] } },
    tags: { success: true, data: { entities: options.tags ?? [] } },
  });
}

function mockRelations(relations: AnyRecord[]): void {
  mockGetGraphEdges.mockResolvedValue({ success: true, data: relations });
}

function nodeById(result: FetchedGraphData, id: string) {
  return result.nodes.find((n) => n.id === id);
}

function nodeIds(result: FetchedGraphData): string[] {
  return result.nodes.map((n) => n.id);
}

beforeEach(() => {
  vi.clearAllMocks();
  mockEntities({});
  mockRelations([]);
});

// ── Entity payload unwrapping ────────────────────────────────────────────────

describe('fetchShowAllGraphData - entity payload unwrapping', () => {
  it('unwraps the {data: {entities: [...]}} payload shape', async () => {
    mockEntities({
      contacts: [{ id: 'c1', firstName: 'Ada', lastName: 'Lovelace' }],
      companies: [{ id: 'co1', name: 'Acme' }],
    });
    mockRelations([]);

    const result = await fetchShowAllGraphData();

    expect(nodeIds(result)).toEqual(['c1', 'co1']);
    expect(nodeById(result, 'c1')?.type).toBe('Contact');
    expect(nodeById(result, 'co1')?.type).toBe('Company');
  });

  it('unwraps the bare {data: [...]} payload shape', async () => {
    mockEntityResults({
      contacts: { success: true, data: [{ id: 'c1', firstName: 'Ada' }] },
      companies: { success: true, data: [{ id: 'co1', name: 'Acme' }] },
      tags: { success: true, data: [{ id: 't1', name: 'VIP' }] },
    });
    mockRelations([]);

    const result = await fetchShowAllGraphData();

    expect(nodeIds(result).sort()).toEqual(['c1', 'co1', 't1']);
  });

  it('treats non-array / missing data payloads as empty', async () => {
    mockEntityResults({
      contacts: { success: true, data: { unexpected: 'shape' } },
      companies: { success: true, data: null },
      tags: { success: false, error: 'boom' },
    });

    const result = await fetchShowAllGraphData();

    expect(result.nodes).toEqual([]);
    expect(result.edges).toEqual([]);
    expect(mockGetGraphEdges).not.toHaveBeenCalled();
  });

  it('requests all three entity types lightweight', async () => {
    mockEntities({ contacts: [{ id: 'c1' }] });
    mockRelations([]);

    await fetchShowAllGraphData();

    expect(mockGetByType).toHaveBeenCalledTimes(3);
    expect(mockGetByType).toHaveBeenCalledWith({
      type: 'Contact',
      lightweight: true,
    });
    expect(mockGetByType).toHaveBeenCalledWith({
      type: 'Company',
      lightweight: true,
    });
    expect(mockGetByType).toHaveBeenCalledWith({
      type: 'Tag',
      lightweight: true,
    });
  });
});

// ── Relations fetching ───────────────────────────────────────────────────────

describe('fetchShowAllGraphData - relations fetching', () => {
  it('does not fetch relations when no entities are loaded', async () => {
    mockEntities({});

    const result = await fetchShowAllGraphData();

    expect(mockGetGraphEdges).not.toHaveBeenCalled();
    expect(result.nodes).toEqual([]);
    expect(result.edges).toEqual([]);
  });

  it('fetches relations scoped to the loaded entity ids', async () => {
    mockEntities({
      contacts: [{ id: 'c1' }],
      companies: [{ id: 'co1' }],
      tags: [{ id: 't1', name: 'VIP' }],
    });
    mockRelations([]);

    await fetchShowAllGraphData();

    expect(mockGetGraphEdges).toHaveBeenCalledTimes(1);
    expect(mockGetGraphEdges).toHaveBeenCalledWith({
      entity_ids: ['c1', 'co1', 't1'],
    });
  });

  it('drops relations whose endpoints are not in the entity map', async () => {
    mockEntities({
      contacts: [{ id: 'c1', firstName: 'Ada' }],
      companies: [{ id: 'co1', name: 'Acme' }],
    });
    mockRelations([
      {
        id: 'rel-kept',
        fromEntityId: 'c1',
        toEntityId: 'co1',
        relationType: 'works_at',
        properties: {},
      },
      {
        id: 'rel-ghost-target',
        fromEntityId: 'c1',
        toEntityId: 'ghost',
        relationType: 'related_to',
        properties: {},
      },
      {
        id: 'rel-ghost-source',
        fromEntityId: 'ghost2',
        toEntityId: 'co1',
        relationType: 'related_to',
        properties: {},
      },
    ]);

    const result = await fetchShowAllGraphData();

    expect(result.edges).toHaveLength(1);
    expect(result.edges[0].id).toBe('rel-kept');
  });

  it('keeps company-to-company relations without marking contacts connected', async () => {
    mockEntities({
      contacts: [{ id: 'c1', firstName: 'Ada' }],
      companies: [
        { id: 'co1', name: 'Acme' },
        { id: 'co2', name: 'Globex' },
      ],
    });
    mockRelations([
      {
        id: 'rel-c2c',
        fromEntityId: 'co1',
        toEntityId: 'co2',
        relationType: 'partner_with',
        properties: {},
      },
    ]);

    const result = await fetchShowAllGraphData();

    expect(result.edges).toHaveLength(1);
    expect(result.edges[0].source).toBe('co1');
    expect(result.edges[0].target).toBe('co2');
    expect(result.edges[0].label).toBe('Partner');
  });

  it('returns nodes but no edges when the relations fetch fails', async () => {
    mockEntities({
      contacts: [{ id: 'c1', firstName: 'Ada' }],
      companies: [{ id: 'co1', name: 'Acme' }],
    });
    mockGetGraphEdges.mockResolvedValue({
      success: false,
      error: 'relations exploded',
    });

    const result = await fetchShowAllGraphData();

    expect(nodeIds(result)).toEqual(['c1', 'co1']);
    expect(result.edges).toEqual([]);
  });

  it('treats a non-array relations payload as empty', async () => {
    mockEntities({ contacts: [{ id: 'c1' }] });
    mockGetGraphEdges.mockResolvedValue({
      success: true,
      data: { weird: 'shape' },
    });

    const result = await fetchShowAllGraphData();

    expect(result.nodes).toHaveLength(1);
    expect(result.edges).toEqual([]);
  });

  it('treats a null relations payload as empty', async () => {
    mockEntities({ contacts: [{ id: 'c1' }] });
    mockGetGraphEdges.mockResolvedValue({ success: true, data: null });

    const result = await fetchShowAllGraphData();

    expect(result.edges).toEqual([]);
  });
});

// ── Contact capping ──────────────────────────────────────────────────────────

describe('fetchShowAllGraphData - contact capping', () => {
  it('keeps all contacts when at or under MAX_GRAPH_CONTACTS', async () => {
    const contacts = Array.from({ length: MAX_GRAPH_CONTACTS }, (_, i) => ({
      id: `c-${i}`,
      firstName: `Contact${i}`,
    }));
    mockEntities({ contacts });
    mockRelations([]);

    const result = await fetchShowAllGraphData();

    expect(result.nodes).toHaveLength(MAX_GRAPH_CONTACTS);
  });

  it('caps contacts at MAX_GRAPH_CONTACTS prioritising connected ones', async () => {
    const contacts = Array.from({ length: MAX_GRAPH_CONTACTS + 1 }, (_, i) => ({
      id: `c-${i}`,
      firstName: `Contact${i}`,
    }));
    const company = { id: 'co1', name: 'Acme' };
    mockEntities({ contacts, companies: [company] });
    // Connect two contacts near the end of the list so plain truncation
    // would have dropped at least one of them.
    mockRelations([
      {
        id: 'rel-1',
        fromEntityId: 'c-150',
        toEntityId: 'co1',
        relationType: 'works_at',
        properties: {},
      },
      {
        id: 'rel-2',
        fromEntityId: `c-${MAX_GRAPH_CONTACTS}`, // c-200, the 201st contact
        toEntityId: 'co1',
        relationType: 'works_at',
        properties: {},
      },
    ]);

    const result = await fetchShowAllGraphData();

    const contactNodes = result.nodes.filter((n) => n.type === 'Contact');
    expect(contactNodes).toHaveLength(MAX_GRAPH_CONTACTS);
    // Connected contacts survive the cap
    const ids = nodeIds(result);
    expect(ids).toContain('c-150');
    expect(ids).toContain(`c-${MAX_GRAPH_CONTACTS}`);
    expect(ids).toContain('co1');
    // The last unconnected contact is the one dropped (connected first,
    // then unconnected in original order)
    expect(ids).not.toContain(`c-${MAX_GRAPH_CONTACTS - 1}`);
    // Relations touching surviving contacts are all kept
    expect(result.edges.map((e) => e.id).sort()).toEqual(['rel-1', 'rel-2']);
  });

  it('marks both endpoints of contact-to-contact relations as connected', async () => {
    const contacts = Array.from({ length: MAX_GRAPH_CONTACTS + 1 }, (_, i) => ({
      id: `c-${i}`,
      firstName: `Contact${i}`,
    }));
    mockEntities({ contacts });
    // Relation targeting a contact (toEntityId is a Contact) — both endpoints
    // must survive the cap.
    mockRelations([
      {
        id: 'rel-c2c',
        fromEntityId: `c-${MAX_GRAPH_CONTACTS}`, // c-200, the 201st contact
        toEntityId: 'c-42',
        relationType: 'related_to',
        properties: {},
      },
    ]);

    const result = await fetchShowAllGraphData();

    expect(result.nodes).toHaveLength(MAX_GRAPH_CONTACTS);
    const ids = nodeIds(result);
    expect(ids).toContain(`c-${MAX_GRAPH_CONTACTS}`);
    expect(ids).toContain('c-42');
    expect(result.edges).toHaveLength(1);
    expect(result.edges[0].id).toBe('rel-c2c');
  });

  it('re-filters relations so every edge endpoint is a rendered node', async () => {
    const contacts = Array.from({ length: MAX_GRAPH_CONTACTS + 5 }, (_, i) => ({
      id: `c-${i}`,
      firstName: `Contact${i}`,
    }));
    mockEntities({ contacts, companies: [{ id: 'co1', name: 'Acme' }] });
    mockRelations([
      {
        id: 'rel-1',
        fromEntityId: 'c-0',
        toEntityId: 'co1',
        relationType: 'works_at',
        properties: {},
      },
    ]);

    const result = await fetchShowAllGraphData();

    const renderedIds = new Set(nodeIds(result));
    for (const edge of result.edges) {
      expect(renderedIds.has(edge.source)).toBe(true);
      expect(renderedIds.has(edge.target)).toBe(true);
    }
    expect(result.edges).toHaveLength(1);
  });
});

// ── Tag synthesis ────────────────────────────────────────────────────────────

describe('fetchShowAllGraphData - tag synthesis', () => {
  it('creates synthetic tag nodes and edges from contact properties.tags', async () => {
    mockEntities({
      contacts: [
        {
          id: 'c1',
          firstName: 'Ada',
          properties: { tags: ['VIP', 'Old Friend'] },
        },
      ],
    });
    mockRelations([]);

    const result = await fetchShowAllGraphData();

    const vipNode = nodeById(result, 'tag-vip');
    const friendNode = nodeById(result, 'tag-old-friend');
    expect(vipNode).toBeDefined();
    expect(vipNode?.label).toBe('VIP');
    expect(vipNode?.type).toBe('Tag');
    expect(friendNode).toBeDefined();
    expect(friendNode?.label).toBe('Old Friend');

    expect(result.edges).toHaveLength(2);
    const vipEdge = result.edges.find((e) => e.target === 'tag-vip');
    expect(vipEdge?.source).toBe('c1');
    expect(vipEdge?.type).toBe('tagged_with');
    expect(vipEdge?.id).toBe('edge-c1-tag-vip-tagged_with');
    expect(vipEdge?.label).toBe('Tagged');
  });

  it('reuses existing Tag entities by case-insensitive name match', async () => {
    mockEntities({
      contacts: [{ id: 'c1', properties: { tags: ['vip'] } }],
      tags: [{ id: 't1', name: 'VIP' }],
    });
    mockRelations([]);

    const result = await fetchShowAllGraphData();

    // No synthetic duplicate node — the real Tag entity is reused
    expect(nodeById(result, 'tag-vip')).toBeUndefined();
    const tagNodes = result.nodes.filter((n) => n.type === 'Tag');
    expect(tagNodes).toHaveLength(1);
    expect(tagNodes[0].id).toBe('t1');

    // A synthetic edge is still created towards the existing entity
    expect(result.edges).toHaveLength(1);
    expect(result.edges[0].source).toBe('c1');
    expect(result.edges[0].target).toBe('t1');
    expect(result.edges[0].type).toBe('tagged_with');
  });

  it('matches existing Tag entities via properties.name fallback', async () => {
    mockEntities({
      contacts: [{ id: 'c1', properties: { tags: ['Mentor'] } }],
      tags: [{ id: 't1', properties: { name: 'mentor' } }],
    });
    mockRelations([]);

    const result = await fetchShowAllGraphData();

    expect(nodeById(result, 'tag-mentor')).toBeUndefined();
    expect(result.edges).toHaveLength(1);
    expect(result.edges[0].target).toBe('t1');
  });

  it('skips the synthetic edge when a real tagged_with relation already exists', async () => {
    mockEntities({
      contacts: [{ id: 'c1', properties: { tags: ['VIP'] } }],
      tags: [{ id: 't1', name: 'VIP' }],
    });
    mockRelations([
      {
        id: 'real-tag-rel',
        fromEntityId: 'c1',
        toEntityId: 't1',
        relationType: 'tagged_with',
        properties: {},
      },
    ]);

    const result = await fetchShowAllGraphData();

    expect(result.edges).toHaveLength(1);
    expect(result.edges[0].id).toBe('real-tag-rel');
  });

  it('dedupes repeated tag names across contacts into one synthetic node', async () => {
    mockEntities({
      contacts: [
        { id: 'c1', properties: { tags: ['VIP'] } },
        { id: 'c2', properties: { tags: ['vip'] } },
      ],
    });
    mockRelations([]);

    const result = await fetchShowAllGraphData();

    const tagNodes = result.nodes.filter((n) => n.type === 'Tag');
    expect(tagNodes).toHaveLength(1);
    expect(tagNodes[0].id).toBe('tag-vip');

    expect(result.edges).toHaveLength(2);
    expect(result.edges.map((e) => e.source).sort()).toEqual(['c1', 'c2']);
    expect(result.edges.every((e) => e.target === 'tag-vip')).toBe(true);
  });

  it('ignores empty tag names and non-array tags values', async () => {
    mockEntities({
      contacts: [
        { id: 'c1', properties: { tags: ['', null, 'Real'] } },
        { id: 'c2', properties: { tags: 'not-an-array' } },
        { id: 'c3' }, // no properties at all
      ],
    });
    mockRelations([]);

    const result = await fetchShowAllGraphData();

    const tagNodes = result.nodes.filter((n) => n.type === 'Tag');
    expect(tagNodes).toHaveLength(1);
    expect(tagNodes[0].id).toBe('tag-real');
    expect(result.edges).toHaveLength(1);
    expect(result.edges[0].source).toBe('c1');
  });

  it('reads tags from a top-level contact.tags fallback', async () => {
    mockEntities({
      contacts: [{ id: 'c1', tags: ['Fallback Tag'] }],
    });
    mockRelations([]);

    const result = await fetchShowAllGraphData();

    expect(nodeById(result, 'tag-fallback-tag')).toBeDefined();
    expect(result.edges).toHaveLength(1);
    expect(result.edges[0].target).toBe('tag-fallback-tag');
  });

  it('ignores unnamed Tag entities when building the existing-tag map', async () => {
    mockEntities({
      contacts: [{ id: 'c1', properties: { tags: ['Orphan'] } }],
      tags: [{ id: 'tag-no-name-12345' }], // Tag entity without any name
    });
    mockRelations([]);

    const result = await fetchShowAllGraphData();

    // The unnamed tag cannot be matched, so a synthetic node is created
    expect(nodeById(result, 'tag-orphan')).toBeDefined();
    // The unnamed tag still renders with the fallback label
    const unnamed = nodeById(result, 'tag-no-name-12345');
    expect(unnamed?.label).toBe(`Tag ${'tag-no-name-12345'.slice(0, 8)}`);
  });
});

// ── Node naming ──────────────────────────────────────────────────────────────

describe('fetchShowAllGraphData - node naming', () => {
  it('builds contact labels from camelCase firstName/lastName', async () => {
    mockEntities({
      contacts: [{ id: 'c1', firstName: 'John', lastName: 'Doe' }],
    });
    mockRelations([]);

    const result = await fetchShowAllGraphData();

    expect(nodeById(result, 'c1')?.label).toBe('John Doe');
  });

  it('builds contact labels from snake_case properties', async () => {
    mockEntities({
      contacts: [
        {
          id: 'c1',
          properties: { first_name: 'Jane', last_name: 'Smith' },
        },
      ],
    });
    mockRelations([]);

    const result = await fetchShowAllGraphData();

    expect(nodeById(result, 'c1')?.label).toBe('Jane Smith');
  });

  it('prefers displayName over first/last name', async () => {
    mockEntities({
      contacts: [
        {
          id: 'c1',
          displayName: 'Dr. Jane',
          firstName: 'Jane',
          lastName: 'Smith',
        },
      ],
    });
    mockRelations([]);

    const result = await fetchShowAllGraphData();

    expect(nodeById(result, 'c1')?.label).toBe('Dr. Jane');
  });

  it('falls back to entity.name for contacts without first/last', async () => {
    mockEntities({
      contacts: [{ id: 'c1', name: 'Named Contact' }],
    });
    mockRelations([]);

    const result = await fetchShowAllGraphData();

    expect(nodeById(result, 'c1')?.label).toBe('Named Contact');
  });

  it('falls back to "Contact <id8>" when a contact has no name at all', async () => {
    mockEntities({
      contacts: [{ id: 'abcdefgh-1234' }],
    });
    mockRelations([]);

    const result = await fetchShowAllGraphData();

    expect(nodeById(result, 'abcdefgh-1234')?.label).toBe('Contact abcdefgh');
  });

  it('uses company name, falling back to "Company <id8>"', async () => {
    mockEntities({
      companies: [{ id: 'co1', name: 'Acme Corp' }, { id: 'co-unnamed-99' }],
    });
    mockRelations([]);

    const result = await fetchShowAllGraphData();

    expect(nodeById(result, 'co1')?.label).toBe('Acme Corp');
    expect(nodeById(result, 'co-unnamed-99')?.label).toBe(
      `Company ${'co-unnamed-99'.slice(0, 8)}`
    );
  });

  it('shapes node data with defaults (properties, confidence, size)', async () => {
    mockEntities({
      contacts: [
        { id: 'c1', firstName: 'Ada', confidence: 0.7, properties: { x: 1 } },
        { id: 'c2', firstName: 'Grace' },
      ],
    });
    mockRelations([]);

    const result = await fetchShowAllGraphData();

    const withMeta = nodeById(result, 'c1');
    expect(withMeta?.size).toBe(12);
    expect(withMeta?.data?.entity).toEqual({
      id: 'c1',
      type: 'Contact',
      name: 'Ada',
      properties: { x: 1 },
    });
    expect(withMeta?.data?.metadata).toEqual({
      isCenter: false,
      depth: 0,
      confidence: 0.7,
    });

    const withDefaults = nodeById(result, 'c2');
    expect(withDefaults?.data?.entity?.properties).toEqual({});
    expect(withDefaults?.data?.metadata?.confidence).toBe(1.0);
  });
});

// ── Edge mapping ─────────────────────────────────────────────────────────────

describe('fetchShowAllGraphData - edge mapping', () => {
  const baseEntities = {
    contacts: [{ id: 'c1', firstName: 'Ada' }],
    companies: [{ id: 'co1', name: 'Acme' }],
  };

  it('maps works_at relations with full employment details', async () => {
    mockEntities(baseEntities);
    mockRelations([
      {
        id: 'rel-1',
        fromEntityId: 'c1',
        toEntityId: 'co1',
        relationType: 'works_at',
        properties: {
          job_title: 'Engineer',
          is_current: true,
          start_date: '2020-01-01',
          end_date: '2024-12-31',
          strength: 0.9,
        },
      },
    ]);

    const result = await fetchShowAllGraphData();

    expect(result.edges).toHaveLength(1);
    const edge = result.edges[0];
    expect(edge.id).toBe('rel-1');
    expect(edge.source).toBe('c1');
    expect(edge.target).toBe('co1');
    expect(edge.type).toBe('works_at');
    expect(edge.label).toBe('Works at');
    expect(edge.strength).toBe(0.9);
    expect(edge.data?.relation?.type).toBe('worksAt');
    expect(edge.data?.employmentDetails).toEqual({
      jobTitle: 'Engineer',
      isCurrent: true,
      startDate: '2020-01-01',
      endDate: '2024-12-31',
    });
    expect(edge.data?.isCurrent).toBe(true);
  });

  it('maps employee_of relations using the role fallback and is_current=false', async () => {
    mockEntities(baseEntities);
    mockRelations([
      {
        id: 'rel-2',
        fromEntityId: 'c1',
        toEntityId: 'co1',
        relationType: 'employee_of',
        properties: { role: 'Advisor', is_current: false },
      },
    ]);

    const result = await fetchShowAllGraphData();

    const edge = result.edges[0];
    expect(edge.data?.relation?.type).toBe('worksAt'); // employee_of normalized
    expect(edge.label).toBe('Works at');
    expect(edge.data?.employmentDetails?.jobTitle).toBe('Advisor');
    expect(edge.data?.employmentDetails?.isCurrent).toBe(false);
    expect(edge.data?.isCurrent).toBe(false);
  });

  it('treats is_current === 0 (SQLite) as not current', async () => {
    mockEntities(baseEntities);
    mockRelations([
      {
        id: 'rel-3',
        fromEntityId: 'c1',
        toEntityId: 'co1',
        relationType: 'works_at',
        properties: { is_current: 0 },
      },
    ]);

    const result = await fetchShowAllGraphData();

    expect(result.edges[0].data?.employmentDetails?.isCurrent).toBe(false);
    expect(result.edges[0].data?.isCurrent).toBe(false);
  });

  it('defaults to current employment and 0.5 strength when properties are missing', async () => {
    mockEntities(baseEntities);
    mockRelations([
      {
        id: 'rel-4',
        fromEntityId: 'c1',
        toEntityId: 'co1',
        relationType: 'works_at',
      },
    ]);

    const result = await fetchShowAllGraphData();

    const edge = result.edges[0];
    expect(edge.strength).toBe(0.5);
    expect(edge.data?.relation?.properties).toEqual({});
    expect(edge.data?.employmentDetails).toEqual({
      jobTitle: undefined,
      isCurrent: true,
      startDate: undefined,
      endDate: undefined,
    });
    expect(edge.data?.isCurrent).toBe(true);
  });

  it('omits employmentDetails for non-employment relation types', async () => {
    mockEntities(baseEntities);
    mockRelations([
      {
        id: 'rel-5',
        fromEntityId: 'c1',
        toEntityId: 'co1',
        relationType: 'related_to',
        properties: {},
      },
    ]);

    const result = await fetchShowAllGraphData();

    const edge = result.edges[0];
    expect(edge.data?.employmentDetails).toBeUndefined();
    expect(edge.data?.relation?.type).toBe('relatedTo');
    expect(edge.label).toBe('Related to');
  });

  it('generates a fallback edge id when the relation has no id', async () => {
    mockEntities(baseEntities);
    mockRelations([
      {
        fromEntityId: 'c1',
        toEntityId: 'co1',
        relationType: 'works_at',
        properties: {},
      },
    ]);

    const result = await fetchShowAllGraphData();

    expect(result.edges[0].id).toBe('edge-c1-co1-works_at');
  });

  it('formats unknown custom relation types generically', async () => {
    mockEntities(baseEntities);
    mockRelations([
      {
        id: 'rel-6',
        fromEntityId: 'c1',
        toEntityId: 'co1',
        relationType: 'custom_link',
        properties: {},
      },
    ]);

    const result = await fetchShowAllGraphData();

    const edge = result.edges[0];
    expect(edge.data?.relation?.type).toBe('customLink');
    expect(edge.label).toBe('Custom Link');
    expect(edge.type).toBe('custom_link');
  });
});

// ── Combined ordering ────────────────────────────────────────────────────────

describe('fetchShowAllGraphData - combined output', () => {
  it('orders nodes as contacts, companies, tags, then synthetic tags', async () => {
    mockEntities({
      contacts: [{ id: 'c1', firstName: 'Ada', properties: { tags: ['New'] } }],
      companies: [{ id: 'co1', name: 'Acme' }],
      tags: [{ id: 't1', name: 'Existing' }],
    });
    mockRelations([]);

    const result = await fetchShowAllGraphData();

    expect(nodeIds(result)).toEqual(['c1', 'co1', 't1', 'tag-new']);
  });

  it('appends synthetic tag edges after real relations', async () => {
    mockEntities({
      contacts: [{ id: 'c1', firstName: 'Ada', properties: { tags: ['New'] } }],
      companies: [{ id: 'co1', name: 'Acme' }],
    });
    mockRelations([
      {
        id: 'rel-1',
        fromEntityId: 'c1',
        toEntityId: 'co1',
        relationType: 'works_at',
        properties: {},
      },
    ]);

    const result = await fetchShowAllGraphData();

    expect(result.edges.map((e) => e.type)).toEqual([
      'works_at',
      'tagged_with',
    ]);
  });
});

// ── Exported constant ────────────────────────────────────────────────────────

describe('MAX_GRAPH_CONTACTS', () => {
  it('is 200', () => {
    expect(MAX_GRAPH_CONTACTS).toBe(200);
  });
});
