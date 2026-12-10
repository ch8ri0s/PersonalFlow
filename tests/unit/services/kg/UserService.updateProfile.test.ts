// SPDX-License-Identifier: EUPL-1.2
/**
 * Settings → Profile save (kg:user:update → UserService.updateProfile).
 *
 * The profile speaks `name`; the User entity stores the display name as
 * `properties.full_name` (the entity `name` column is derived from it on
 * update). A `name` property would be ignored by every reader.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { UserService } from '../../../../src/services/kg/UserService';

const existingUser = {
  id: 'user-1',
  type: 'User',
  name: 'Admin',
  properties: { username: 'admin', email: 'a@b.c', full_name: 'Admin' },
};

function makeService() {
  const entityService = {
    getEntity: vi.fn().mockResolvedValue({ success: true, data: existingUser }),
    updateEntity: vi.fn(async ({ id, data }) => ({
      success: true,
      data: { ...existingUser, id, ...data },
    })),
  };
  const service = new UserService({} as never, entityService, {});
  return { service, entityService };
}

describe('UserService.updateProfile', () => {
  beforeEach(() => vi.clearAllMocks());

  it('stores the display name as full_name, never as a stray name property', async () => {
    const { service, entityService } = makeService();

    const result = await service.updateProfile('user-1', { name: 'Jane Doe' });

    expect(result.success).toBe(true);
    const call = entityService.updateEntity.mock.calls[0][0];
    expect(call.id).toBe('user-1');
    expect(call.data.full_name).toBe('Jane Doe');
    expect(call.data).not.toHaveProperty('name');
    // Existing properties survive the update.
    expect(call.data.username).toBe('admin');
  });

  it('keeps the stored name when the update carries only the avatar', async () => {
    const { service, entityService } = makeService();

    await service.updateProfile('user-1', {
      avatar_url: 'https://example.com/a.png',
    });

    const call = entityService.updateEntity.mock.calls[0][0];
    expect(call.data.avatar_url).toBe('https://example.com/a.png');
    expect(call.data.full_name).toBe('Admin');
  });

  it('reports a failed entity update instead of answering success with no data', async () => {
    const { service, entityService } = makeService();
    entityService.updateEntity.mockResolvedValueOnce({
      success: false,
      error: 'disk full',
    } as never);

    const result = await service.updateProfile('user-1', { name: 'X' });

    expect(result.success).toBe(false);
    expect(result.error).toContain('disk full');
  });
});
