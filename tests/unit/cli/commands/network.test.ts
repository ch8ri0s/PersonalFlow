import { describe, it, expect, vi } from 'vitest';
import { runNetwork } from '../../../../src/cli/commands/network';
import { ErrorCode } from '../../../../src/cli/lib/output';

describe('runNetwork', () => {
  it('returns network connections at depth 1', async () => {
    const mockServices = {
      entityService: {
        getEntity: vi
          .fn()
          .mockResolvedValueOnce({
            success: true,
            data: {
              id: 'center-id',
              entity_type: 'Contact',
              properties: { first_name: 'Jane', last_name: 'Doe' },
            },
          })
          .mockResolvedValueOnce({
            success: true,
            data: {
              id: 'conn-1',
              entity_type: 'Company',
              properties: { name: 'Acme Corp' },
            },
          }),
      },
      relationshipService: {
        getEntityRelations: vi.fn().mockResolvedValue({
          success: true,
          data: [
            {
              from_entity_id: 'center-id',
              to_entity_id: 'conn-1',
              relation_type: 'works_at',
              properties: {},
            },
          ],
        }),
      },
    } as any;

    const result = await runNetwork(mockServices, 'standalone', {
      entity_id: 'center-id',
      depth: 1,
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.center.entity_id).toBe('center-id');
      expect(result.data.connections).toHaveLength(1);
      expect(result.data.connections[0].entity_id).toBe('conn-1');
      expect(result.data.connections[0].relation).toBe('works_at');
      expect(result.data.connections[0].depth).toBe(1);
      expect(result.data.total).toBe(1);
    }
  });

  it('returns ENTITY_NOT_FOUND for missing center entity', async () => {
    const mockServices = {
      entityService: {
        getEntity: vi.fn().mockResolvedValue({ success: false }),
      },
      relationshipService: {},
    } as any;

    const result = await runNetwork(mockServices, 'standalone', {
      entity_id: 'missing',
      depth: 1,
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe(ErrorCode.ENTITY_NOT_FOUND);
    }
  });

  it('filters by relation_type when specified', async () => {
    const mockServices = {
      entityService: {
        getEntity: vi
          .fn()
          .mockResolvedValueOnce({
            success: true,
            data: {
              id: 'c-id',
              entity_type: 'Contact',
              properties: { first_name: 'Jane' },
            },
          })
          .mockResolvedValueOnce({
            success: true,
            data: {
              id: 'r-1',
              entity_type: 'Company',
              properties: { name: 'Acme' },
            },
          }),
      },
      relationshipService: {
        getEntityRelations: vi.fn().mockResolvedValue({
          success: true,
          data: [
            {
              from_entity_id: 'c-id',
              to_entity_id: 'r-1',
              relation_type: 'works_at',
              properties: {},
            },
            {
              from_entity_id: 'c-id',
              to_entity_id: 'r-2',
              relation_type: 'knows',
              properties: {},
            },
          ],
        }),
      },
    } as any;

    const result = await runNetwork(mockServices, 'standalone', {
      entity_id: 'c-id',
      depth: 1,
      relation_type: 'works_at',
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.connections).toHaveLength(1);
      expect(result.data.connections[0].relation).toBe('works_at');
    }
  });
});
