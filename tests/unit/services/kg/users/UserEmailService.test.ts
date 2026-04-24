import { describe, it, expect, beforeEach, vi } from 'vitest';
import { UserEmailService } from '../../../../../src/services/kg/users/UserEmailService';

/**
 * Mock-based unit tests for UserEmailService.
 *
 * We assert the orchestration (entity + relation calls in the right
 * order, primary-demotion semantics) rather than real DB behavior. A
 * follow-up integration test should exercise this against a real
 * SQLite database alongside the Contact email flow.
 */

describe('UserEmailService', () => {
  let entityService: any;
  let relationshipService: any;
  let userService: any;
  let service: UserEmailService;

  const USER_ID = 'user-1';

  beforeEach(() => {
    entityService = {
      createEntity: vi.fn().mockResolvedValue({
        success: true,
        data: { id: 'email-new', properties: {} },
      }),
      getEntity: vi.fn(),
      updateEntity: vi.fn().mockResolvedValue({ success: true }),
      deleteEntity: vi.fn().mockResolvedValue({ success: true }),
    };

    relationshipService = {
      createRelation: vi.fn().mockResolvedValue({ success: true }),
      queryRelations: vi.fn().mockResolvedValue({ success: true, data: [] }),
      deleteRelation: vi.fn().mockResolvedValue({ success: true }),
      updateRelation: vi.fn().mockResolvedValue({ success: true }),
    };

    userService = {
      getCurrentUser: vi.fn().mockResolvedValue({
        success: true,
        data: { id: USER_ID },
      }),
    };

    service = new UserEmailService(
      {} as any,
      entityService,
      relationshipService,
      userService
    );
  });

  it('add() creates an Email entity and a has_email relation', async () => {
    const res = await service.add({ address: 'me@example.com', type: 'work' });
    expect(res.success).toBe(true);
    expect(entityService.createEntity).toHaveBeenCalledWith({
      type: 'Email',
      name: 'me@example.com',
      data: { address: 'me@example.com' },
    });
    expect(relationshipService.createRelation).toHaveBeenCalledWith({
      from: USER_ID,
      to: 'email-new',
      type: 'has_email',
      properties: { is_primary: false, type: 'work' },
    });
  });

  it('add(is_primary:true) demotes any previously primary email first', async () => {
    relationshipService.queryRelations.mockResolvedValueOnce({
      success: true,
      data: [
        {
          id: 'rel-old',
          to_entity_id: 'email-old',
          properties: { is_primary: true, type: 'work' },
        },
      ],
    });

    await service.add({ address: 'new@example.com', is_primary: true });

    // Demotion happened before create — update relation setting
    // is_primary=false on the previous primary.
    expect(relationshipService.updateRelation).toHaveBeenCalledWith({
      id: 'rel-old',
      properties: expect.objectContaining({ is_primary: false }),
    });
    // Then the new relation was created with is_primary=true.
    expect(relationshipService.createRelation).toHaveBeenCalledWith(
      expect.objectContaining({
        properties: expect.objectContaining({ is_primary: true }),
      })
    );
  });

  it('update({address}) rewrites the Email entity', async () => {
    await service.update({
      email_id: 'email-1',
      address: 'renamed@example.com',
    });
    expect(entityService.updateEntity).toHaveBeenCalledWith({
      id: 'email-1',
      data: { address: 'renamed@example.com' },
    });
  });

  it('update({is_primary:true}) demotes other primaries and patches the target relation', async () => {
    // First queryRelations call: demote sweep — find another primary to demote.
    // Second queryRelations call: patch sweep — find this relation to update.
    relationshipService.queryRelations
      .mockResolvedValueOnce({
        success: true,
        data: [
          {
            id: 'rel-other',
            to_entity_id: 'email-other',
            properties: { is_primary: true, type: 'work' },
          },
        ],
      })
      .mockResolvedValueOnce({
        success: true,
        data: [
          {
            id: 'rel-1',
            to_entity_id: 'email-1',
            properties: { is_primary: false, type: 'work' },
          },
        ],
      });

    await service.update({ email_id: 'email-1', is_primary: true });

    expect(relationshipService.updateRelation).toHaveBeenCalledWith({
      id: 'rel-other',
      properties: expect.objectContaining({ is_primary: false }),
    });
    expect(relationshipService.updateRelation).toHaveBeenCalledWith({
      id: 'rel-1',
      properties: expect.objectContaining({ is_primary: true }),
    });
  });

  it('remove() deletes the has_email relation and the Email entity', async () => {
    relationshipService.queryRelations.mockResolvedValueOnce({
      success: true,
      data: [{ id: 'rel-gone', to_entity_id: 'email-gone' }],
    });

    await service.remove('email-gone');

    expect(relationshipService.deleteRelation).toHaveBeenCalledWith('rel-gone');
    expect(entityService.deleteEntity).toHaveBeenCalledWith('email-gone');
  });

  it('list() hydrates email entities via the has_email relations', async () => {
    relationshipService.queryRelations.mockResolvedValueOnce({
      success: true,
      data: [
        {
          id: 'r1',
          to_entity_id: 'e1',
          properties: { is_primary: true, type: 'work' },
        },
        {
          id: 'r2',
          to_entity_id: 'e2',
          properties: { is_primary: false, type: 'personal' },
        },
      ],
    });
    entityService.getEntity
      .mockResolvedValueOnce({
        success: true,
        data: { id: 'e1', properties: { address: 'a@example.com' } },
      })
      .mockResolvedValueOnce({
        success: true,
        data: { id: 'e2', properties: { address: 'b@example.com' } },
      });

    const res = await service.list();
    expect(res.success).toBe(true);
    expect(res.data).toEqual([
      { id: 'e1', address: 'a@example.com', type: 'work', is_primary: true },
      {
        id: 'e2',
        address: 'b@example.com',
        type: 'personal',
        is_primary: false,
      },
    ]);
  });

  it('fails gracefully when no current user can be resolved', async () => {
    userService.getCurrentUser.mockResolvedValueOnce({
      success: true,
      data: null,
    });
    const res = await service.add({ address: 'me@example.com' });
    expect(res.success).toBe(false);
    expect(entityService.createEntity).not.toHaveBeenCalled();
  });
});
