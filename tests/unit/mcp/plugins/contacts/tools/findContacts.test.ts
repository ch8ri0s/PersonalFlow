import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('zod/v4', async () => {
  const actual = await vi.importActual('zod');
  return { ...actual, default: actual };
});
vi.mock('@modelcontextprotocol/sdk/server/mcp.js', () => ({
  McpServer: vi.fn(),
}));

import { catalogRegistrar } from '../mcpToolTestHelpers';
import type { ServiceContainer } from '../../../../../../src/mcp/types';

/** Registers this one tool through the real catalog path (Story 69.3). */
const registerFindContacts = catalogRegistrar('find-contacts');

describe('find-contacts tool', () => {
  let mock_server: any;
  let mock_services: Partial<ServiceContainer>;
  let tool_handler: any;

  beforeEach(() => {
    vi.clearAllMocks();
    mock_server = {
      registerTool: vi.fn((name: string, config: any, handler: any) => {
        tool_handler = handler;
      }),
    };
    mock_services = {
      searchService: {
        search: vi.fn(),
      } as any,
    };
    registerFindContacts(mock_server, mock_services as ServiceContainer);
  });

  it('registers tool with name "find-contacts"', () => {
    expect(mock_server.registerTool).toHaveBeenCalledWith(
      'find-contacts',
      expect.objectContaining({ title: 'Find Contacts' }),
      expect.any(Function)
    );
  });

  it('returns matching contacts', async () => {
    (mock_services.searchService as any).search.mockResolvedValue({
      success: true,
      data: [
        {
          entity: {
            id: 'c-1',
            properties: {
              first_name: 'Marie',
              last_name: 'Dupont',
              company: 'Acme',
            },
          },
        },
      ],
    });

    const result = await tool_handler({ query: 'Marie' });
    const data = JSON.parse(result.content[0].text);
    expect(data.contacts).toHaveLength(1);
    expect(data.contacts[0].first_name).toBe('Marie');
    expect(data.total).toBe(1);
  });

  it('returns empty list when no matches', async () => {
    (mock_services.searchService as any).search.mockResolvedValue({
      success: true,
      data: [],
    });

    const result = await tool_handler({ query: 'Nobody' });
    const data = JSON.parse(result.content[0].text);
    expect(data.contacts).toEqual([]);
    expect(data.total).toBe(0);
  });

  it('returns empty list on search failure', async () => {
    (mock_services.searchService as any).search.mockResolvedValue({
      success: false,
      data: null,
    });

    const result = await tool_handler({ query: 'test' });
    const data = JSON.parse(result.content[0].text);
    expect(data.contacts).toEqual([]);
  });

  it('filters by company client-side', async () => {
    (mock_services.searchService as any).search.mockResolvedValue({
      success: true,
      data: [
        {
          entity: {
            id: 'c-1',
            properties: { first_name: 'A', company: 'Acme' },
          },
        },
        {
          entity: {
            id: 'c-2',
            properties: { first_name: 'B', company: 'Beta' },
          },
        },
      ],
    });

    const result = await tool_handler({ query: 'test', company: 'Acme' });
    const data = JSON.parse(result.content[0].text);
    expect(data.contacts).toHaveLength(1);
    expect(data.contacts[0].company).toBe('Acme');
  });

  it('filters by tag client-side, exact name and case-insensitive', async () => {
    (mock_services.searchService as any).search.mockResolvedValue({
      success: true,
      data: [
        {
          entity: {
            id: 'c-1',
            properties: { first_name: 'A', tags: ['Colleague', 'vip'] },
          },
        },
        {
          entity: {
            id: 'c-2',
            properties: { first_name: 'B', tags: ['colleagues'] },
          },
        },
        { entity: { id: 'c-3', properties: { first_name: 'C' } } },
      ],
    });

    const result = await tool_handler({ query: 'test', tag: ' colleague ' });
    const data = JSON.parse(result.content[0].text);
    expect(data.contacts.map((c: any) => c.id)).toEqual(['c-1']);
    expect(data.total).toBe(1);
  });

  it('respects limit parameter', async () => {
    const entities = Array.from({ length: 5 }, (_, i) => ({
      entity: { id: `c-${i}`, properties: { first_name: `Contact${i}` } },
    }));
    (mock_services.searchService as any).search.mockResolvedValue({
      success: true,
      data: entities,
    });

    const result = await tool_handler({ query: 'Contact', limit: 2 });
    const data = JSON.parse(result.content[0].text);
    expect(data.contacts).toHaveLength(2);
  });

  it('returns error on exception', async () => {
    (mock_services.searchService as any).search.mockRejectedValue(
      new Error('Search index corrupted')
    );

    const result = await tool_handler({ query: 'test' });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('Search index corrupted');
  });
});
