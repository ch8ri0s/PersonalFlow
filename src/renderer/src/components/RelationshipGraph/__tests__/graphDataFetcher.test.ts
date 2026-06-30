// @vitest-environment node
// SPDX-License-Identifier: EUPL-1.2
/**
 * Tests for fetchShowAllGraphData — the pure entity+relation loader/transformer
 * behind the "show all" graph view. The IPC clients are mocked at the module
 * boundary so we exercise the transform/capping/synthesis logic directly.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fetchShowAllGraphData, MAX_GRAPH_CONTACTS } from '../graphDataFetcher';
import { entityDirectClient, relationDirectClient } from '../../../ipc/clients';

vi.mock('../../../ipc/clients', () => ({
  entityDirectClient: { getByType: vi.fn() },
  relationDirectClient: { query: vi.fn() },
}));

const getByType = entityDirectClient.getByType as unknown as ReturnType<
  typeof vi.fn
>;
const query = relationDirectClient.query as unknown as ReturnType<typeof vi.fn>;

/** Configure getByType to return the given entity arrays per type. */
function mockEntities(opts: {
  contacts?: unknown[];
  companies?: unknown[];
  tags?: unknown[];
  wrap?: boolean; // wrap in { entities } vs bare array
}) {
  const { contacts = [], companies = [], tags = [], wrap = true } = opts;
  getByType.mockImplementation(({ type }: { type: string }) => {
    const pick =
      type === 'Contact' ? contacts : type === 'Company' ? companies : tags;
    return Promise.resolve({
      success: true,
      data: wrap ? { entities: pick } : pick,
    });
  });
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('fetchShowAllGraphData', () => {
  it('transforms contacts, companies, tags and relations into graph data', async () => {
    mockEntities({
      contacts: [
        { id: 'c1', properties: { first_name: 'Alice', last_name: 'A' } },
        { id: 'c2', properties: { first_name: 'Bob', last_name: 'B' } },
      ],
      companies: [{ id: 'co1', name: 'NAGRA' }],
      tags: [{ id: 't1', name: 'VIP' }],
    });
    query.mockResolvedValue({
      success: true,
      data: [
        {
          id: 'r1',
          fromEntityId: 'c1',
          toEntityId: 'co1',
          relationType: 'works_at',
          properties: { job_title: 'Engineer', is_current: true },
        },
        {
          fromEntityId: 'c1',
          toEntityId: 't1',
          relationType: 'tagged_with',
          properties: {},
        },
      ],
    });

    const { nodes, edges } = await fetchShowAllGraphData();

    expect(nodes.map((n) => n.id).sort()).toEqual(['c1', 'c2', 'co1', 't1']);
    const alice = nodes.find((n) => n.id === 'c1');
    expect(alice?.label).toBe('Alice A');
    expect(alice?.type).toBe('Contact');
    expect(nodes.find((n) => n.id === 'co1')?.label).toBe('NAGRA');

    expect(edges).toHaveLength(2);
    const worksAt = edges.find((e) => e.id === 'r1');
    expect(worksAt?.source).toBe('c1');
    expect(worksAt?.target).toBe('co1');
    expect(worksAt?.data?.employmentDetails?.jobTitle).toBe('Engineer');
    expect(worksAt?.data?.employmentDetails?.isCurrent).toBe(true);

    // tagged_with edge has no id -> synthesized deterministic id
    expect(edges.find((e) => e.type === 'tagged_with')?.id).toBe(
      'edge-c1-t1-tagged_with'
    );
  });

  it('drops relations whose endpoints are not loaded entities', async () => {
    mockEntities({
      contacts: [
        { id: 'c1', properties: { first_name: 'Al', last_name: 'A' } },
      ],
      companies: [{ id: 'co1', name: 'NAGRA' }],
    });
    query.mockResolvedValue({
      success: true,
      data: [
        {
          fromEntityId: 'c1',
          toEntityId: 'ghost',
          relationType: 'knows',
          properties: {},
        },
      ],
    });

    const { edges } = await fetchShowAllGraphData();
    expect(edges).toHaveLength(0);
  });

  it('treats a failed relation query as no relations', async () => {
    mockEntities({
      contacts: [
        { id: 'c1', properties: { first_name: 'Al', last_name: 'A' } },
      ],
    });
    query.mockResolvedValue({ success: false, error: 'boom' });

    const { nodes, edges } = await fetchShowAllGraphData();
    expect(nodes).toHaveLength(1);
    expect(edges).toHaveLength(0);
  });

  it('synthesizes tag nodes/edges from contact properties.tags', async () => {
    mockEntities({
      contacts: [
        {
          id: 'c1',
          properties: {
            first_name: 'Al',
            last_name: 'A',
            tags: ['VIP', 'New'],
          },
        },
      ],
      tags: [{ id: 't1', name: 'VIP' }],
    });
    query.mockResolvedValue({ success: true, data: [] });

    const { nodes, edges } = await fetchShowAllGraphData();

    // existing 'VIP' tag reused; 'New' synthesized as tag-new
    expect(nodes.map((n) => n.id).sort()).toEqual(['c1', 't1', 'tag-new']);
    expect(nodes.find((n) => n.id === 'tag-new')?.type).toBe('Tag');

    // two synthetic tagged_with edges
    expect(edges).toHaveLength(2);
    expect(edges.every((e) => e.type === 'tagged_with')).toBe(true);
    const targets = edges.map((e) => e.target).sort();
    expect(targets).toEqual(['t1', 'tag-new']);
  });

  it('does not duplicate a tagged_with edge that already exists as a relation', async () => {
    mockEntities({
      contacts: [
        {
          id: 'c1',
          properties: { first_name: 'Al', last_name: 'A', tags: ['VIP'] },
        },
      ],
      tags: [{ id: 't1', name: 'VIP' }],
    });
    query.mockResolvedValue({
      success: true,
      data: [
        {
          id: 'rel-tag',
          fromEntityId: 'c1',
          toEntityId: 't1',
          relationType: 'tagged_with',
          properties: {},
        },
      ],
    });

    const { edges } = await fetchShowAllGraphData();
    // only the real relation survives; no synthetic duplicate
    expect(edges).toHaveLength(1);
    expect(edges[0].id).toBe('rel-tag');
  });

  it('caps contacts at MAX_GRAPH_CONTACTS, prioritising connected ones', async () => {
    const contacts = Array.from({ length: MAX_GRAPH_CONTACTS + 5 }, (_, i) => ({
      id: `c${i}`,
      properties: { first_name: `F${i}`, last_name: `L${i}` },
    }));
    mockEntities({ contacts, companies: [{ id: 'co1', name: 'Co' }] });
    query.mockResolvedValue({
      success: true,
      data: [
        // last contact is connected -> must survive the cap
        {
          fromEntityId: `c${MAX_GRAPH_CONTACTS + 4}`,
          toEntityId: 'co1',
          relationType: 'works_at',
          properties: {},
        },
      ],
    });

    const { nodes } = await fetchShowAllGraphData();
    const contactNodes = nodes.filter((n) => n.type === 'Contact');
    expect(contactNodes).toHaveLength(MAX_GRAPH_CONTACTS);
    // the connected high-index contact is retained despite being last
    expect(
      contactNodes.some((n) => n.id === `c${MAX_GRAPH_CONTACTS + 4}`)
    ).toBe(true);
  });

  it('reads entity arrays whether wrapped in { entities } or returned bare', async () => {
    mockEntities({
      contacts: [
        { id: 'c1', properties: { first_name: 'Al', last_name: 'A' } },
      ],
      companies: [{ id: 'co1', name: 'Co' }],
      wrap: false,
    });
    query.mockResolvedValue({ success: true, data: [] });

    const { nodes } = await fetchShowAllGraphData();
    expect(nodes.map((n) => n.id).sort()).toEqual(['c1', 'co1']);
  });

  it('marks employee_of employment as former when is_current is false', async () => {
    mockEntities({
      contacts: [
        { id: 'c1', properties: { first_name: 'Al', last_name: 'A' } },
      ],
      companies: [{ id: 'co1', name: 'Co' }],
    });
    query.mockResolvedValue({
      success: true,
      data: [
        {
          id: 'r1',
          fromEntityId: 'c1',
          toEntityId: 'co1',
          relationType: 'employee_of',
          properties: { is_current: false, role: 'Advisor' },
        },
      ],
    });

    const { edges } = await fetchShowAllGraphData();
    expect(edges[0].data?.employmentDetails?.isCurrent).toBe(false);
    expect(edges[0].data?.employmentDetails?.jobTitle).toBe('Advisor');
  });
});
