import { describe, it, expect, vi } from 'vitest';
import {
  contactMethodValue,
  isNetworkRelation,
  loadEntitiesById,
  loadOutgoingMethods,
} from '../../../src/mcp/contactRelations';

describe('contactRelations', () => {
  it('treats has_* and tag/settings links as non-network', () => {
    expect(isNetworkRelation({ relation_type: 'knows' })).toBe(true);
    expect(isNetworkRelation({ relation_type: 'works_at' })).toBe(true);
    expect(isNetworkRelation({ relation_type: 'has_email' })).toBe(false);
    expect(isNetworkRelation({ relation_type: 'tagged_with' })).toBe(false);
  });

  it('reads email address and phone number from the target entity', () => {
    expect(
      contactMethodValue(
        { name: 'Ada', properties: { address: 'ada@example.com' } },
        'has_email'
      )
    ).toBe('ada@example.com');
    expect(
      contactMethodValue({ properties: { number: '+4111' } }, 'has_phone')
    ).toBe('+4111');
    expect(contactMethodValue({ properties: {} }, 'has_email')).toBeNull();
  });

  it('indexes loaded entities by id and skips empty id lists', async () => {
    const getEntitiesByIds = vi.fn().mockResolvedValue({
      success: true,
      data: [{ id: 'e-1', properties: { address: 'a@b.com' } }],
    });
    const empty = await loadEntitiesById(
      { entityService: { getEntitiesByIds } } as any,
      []
    );
    expect(empty.size).toBe(0);
    expect(getEntitiesByIds).not.toHaveBeenCalled();

    const byId = await loadEntitiesById(
      { entityService: { getEntitiesByIds } } as any,
      ['e-1']
    );
    expect(byId.get('e-1')?.properties).toEqual({ address: 'a@b.com' });
  });

  it('loads outgoing method rows from has_email relations', async () => {
    const services = {
      relationshipService: {
        queryRelations: vi.fn().mockResolvedValue({
          success: true,
          data: [{ to_entity_id: 'email-1' }],
        }),
      },
      entityService: {
        getEntitiesByIds: vi.fn().mockResolvedValue({
          success: true,
          data: [{ id: 'email-1', properties: { address: 'ada@example.com' } }],
        }),
      },
    } as any;

    await expect(
      loadOutgoingMethods(services, 'c-1', 'has_email')
    ).resolves.toEqual([{ id: 'email-1', value: 'ada@example.com' }]);
  });
});
