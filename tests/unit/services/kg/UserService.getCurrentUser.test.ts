// SPDX-License-Identifier: EUPL-1.2
/**
 * UserService.getCurrentUser and the startup default-user check resolve the
 * single User entity without a `username` property filter. `username` is not
 * in EntityQueryBuilder.ALLOWED_JSON_PATHS, so the old
 * findUserByUsername('admin') lookup had its filter dropped (with a warning on
 * every onboarding-status read) and returned the first User anyway.
 */
import { describe, it, expect, vi } from 'vitest';
import { UserService } from '../../../../src/services/kg/UserService';

const osUser = {
  id: 'user-os',
  type: 'User',
  name: 'olivier',
  properties: { username: 'olivier', email: 'olivier@localhost' },
};

function makeService(entities: unknown[]) {
  const entityService = {
    queryEntities: vi
      .fn()
      .mockResolvedValue({ success: true, data: { entities } }),
    createEntity: vi.fn(),
  };
  const service = new UserService({} as never, entityService, {});
  return { service, entityService };
}

describe('UserService.getCurrentUser', () => {
  it('returns the single User whatever its username, with no property filter', async () => {
    const { service, entityService } = makeService([osUser]);

    const result = await service.getCurrentUser();

    expect(result.success).toBe(true);
    expect(result.data?.id).toBe('user-os');
    const [filter] = entityService.queryEntities.mock.calls[0];
    expect(filter).toEqual({ type: 'User', limit: 1 });
    expect(filter).not.toHaveProperty('properties');
  });

  it('returns null before any User exists', async () => {
    const { service } = makeService([]);

    const result = await service.getCurrentUser();

    expect(result.success).toBe(true);
    expect(result.data).toBeNull();
  });
});

describe('UserService startup default user', () => {
  it('does not create an admin user when a User of another name exists', async () => {
    const { service, entityService } = makeService([osUser]);

    await (
      service as unknown as { initializeUserSystem(): Promise<void> }
    ).initializeUserSystem();

    expect(entityService.createEntity).not.toHaveBeenCalled();
    const [filter] = entityService.queryEntities.mock.calls[0];
    expect(filter).toEqual({ type: 'User', limit: 1 });
  });
});
