import { describe, it, expect, vi } from 'vitest';
import { runSearch } from '../../../../src/cli/commands/search';

describe('runSearch', () => {
  it('returns search results in envelope', async () => {
    const mockServices = {
      searchService: {
        search: vi.fn().mockResolvedValue({
          success: true,
          data: [
            {
              entity: {
                id: 'uuid-1',
                entity_type: 'Contact',
                properties: {
                  first_name: 'Jane',
                  last_name: 'Doe',
                  company: 'Acme',
                },
              },
              score: 0.92,
              snippet: 'Jane Doe at Acme',
            },
          ],
        }),
      },
    } as any;

    const result = await runSearch(mockServices, 'standalone', {
      query: 'Jane',
      limit: 20,
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.results).toHaveLength(1);
      expect(result.data.results[0].entity_id).toBe('uuid-1');
      expect(result.data.results[0].name).toBe('Jane Doe');
      expect(result.data.results[0].score).toBe(0.92);
      expect(result.data.total).toBe(1);
    }
  });

  it('returns empty results on search failure', async () => {
    const mockServices = {
      searchService: {
        search: vi
          .fn()
          .mockResolvedValue({ success: false, error: 'FTS error' }),
      },
    } as any;

    const result = await runSearch(mockServices, 'standalone', {
      query: 'test',
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.results).toEqual([]);
      expect(result.data.total).toBe(0);
    }
  });
});
