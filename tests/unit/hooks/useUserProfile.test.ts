import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useUserProfile } from '../../../src/renderer/src/hooks/app/useUserProfile';
import { userUpdateSchema } from '../../../src/electron/validation/userSchemas';

const mockKgUser = () =>
  window.kg.user as unknown as Record<string, ReturnType<typeof vi.fn>>;

describe('useUserProfile', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    // getCurrent returns the User entity as the typed client delivers it:
    // camelCased, with the profile fields under `properties` and the display
    // name in the `name` column (kept equal to properties.fullName).
    mockKgUser().getCurrent.mockResolvedValue({
      success: true,
      data: {
        id: 'user-1',
        type: 'User',
        name: 'Test User',
        properties: {
          fullName: 'Test User',
          email: 'test@example.com',
          avatarUrl: 'https://example.com/avatar.png',
          username: 'testuser',
        },
      },
    });

    mockKgUser().update.mockResolvedValue({
      success: true,
      data: undefined,
    });

    // The hook now also fetches preferences and emails — return empty
    // shapes by default so the existing tests don't choke on undefined.
    mockKgUser().getPreferences.mockResolvedValue({
      success: true,
      data: { user: {}, contacts: {}, ui: {} },
    });
    mockKgUser().getEmails.mockResolvedValue({
      success: true,
      data: [],
    });
    mockKgUser().setPreference.mockResolvedValue({
      success: true,
      data: undefined,
    });
    mockKgUser().addEmail.mockResolvedValue({
      success: true,
      data: { id: 'email-new' },
    });
    mockKgUser().updateEmail.mockResolvedValue({
      success: true,
      data: undefined,
    });
    mockKgUser().removeEmail.mockResolvedValue({
      success: true,
      data: undefined,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('loads profile on mount with name, email and avatar', async () => {
    const { result } = renderHook(() => useUserProfile());

    expect(result.current.loading).toBe(true);

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(result.current.profile.name).toBe('Test User');
    expect(result.current.profile.email).toBe('test@example.com');
    expect(result.current.profile.avatarPath).toBe(
      'https://example.com/avatar.png'
    );
    expect(result.current.profile.emails).toEqual([]);
    expect(result.current.profile.region).toBe('');
    expect(window.kg.user.getCurrent).toHaveBeenCalledTimes(1);
  });

  it('loads emails as a list with isPrimary normalized from the IPC payload', async () => {
    // The IPC client transforms response keys to camelCase, so the
    // hook should accept isPrimary; the legacy is_primary form is also
    // accepted as a defensive fallback.
    mockKgUser().getEmails.mockResolvedValue({
      success: true,
      data: [
        {
          id: 'e1',
          address: 'work@example.com',
          type: 'work',
          isPrimary: true,
        },
        {
          id: 'e2',
          address: 'home@example.com',
          type: 'personal',
          is_primary: false,
        },
      ],
    });

    const { result } = renderHook(() => useUserProfile());
    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(result.current.profile.emails).toHaveLength(2);
    expect(result.current.profile.emails[0]).toEqual({
      id: 'e1',
      address: 'work@example.com',
      type: 'work',
      isPrimary: true,
    });
    expect(result.current.profile.emails[1].isPrimary).toBe(false);
    // Header email mirrors the primary
    expect(result.current.profile.email).toBe('work@example.com');
  });

  it('loads region preference from the user category sub-object', async () => {
    mockKgUser().getPreferences.mockResolvedValue({
      success: true,
      data: { user: { region: 'CH' }, contacts: {}, ui: {} },
    });

    const { result } = renderHook(() => useUserProfile());
    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(result.current.profile.region).toBe('CH');
  });

  it('handles empty profile with defaults', async () => {
    mockKgUser().getCurrent.mockResolvedValue({
      success: true,
      data: { id: 'user-1' },
    });

    const { result } = renderHook(() => useUserProfile());

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(result.current.profile.name).toBe('');
    expect(result.current.profile.email).toBe('');
    expect(result.current.profile.avatarPath).toBe('');
  });

  it('falls back to username when full_name is missing', async () => {
    mockKgUser().getCurrent.mockResolvedValue({
      success: true,
      data: {
        id: 'user-1',
        type: 'User',
        name: null,
        properties: { username: 'johndoe', email: 'john@test.com' },
      },
    });

    const { result } = renderHook(() => useUserProfile());

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(result.current.profile.name).toBe('johndoe');
  });

  it('updates the display name via IPC and reflects it in profile state', async () => {
    const { result } = renderHook(() => useUserProfile());

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    await act(async () => {
      await result.current.updateProfile({ name: 'New Name' });
    });

    // Keys of the strict userUpdateSchema — full_name was rejected
    // (VALIDATION_ERROR), so the name never saved.
    expect(window.kg.user.update).toHaveBeenCalledWith({
      data: { name: 'New Name' },
    });
    const payload = vi.mocked(window.kg.user.update).mock.calls[0][0];
    expect(userUpdateSchema.safeParse(payload).success).toBe(true);
    expect(result.current.profile.name).toBe('New Name');
    expect(result.current.saving).toBe(false);
  });

  it('updates the avatar via IPC as avatar_url', async () => {
    const { result } = renderHook(() => useUserProfile());

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    await act(async () => {
      await result.current.updateProfile({
        avatarPath: 'https://example.com/new.png',
      });
    });

    expect(window.kg.user.update).toHaveBeenCalledWith({
      data: { avatar_url: 'https://example.com/new.png' },
    });
    const payload = vi.mocked(window.kg.user.update).mock.calls[0][0];
    expect(userUpdateSchema.safeParse(payload).success).toBe(true);
    expect(result.current.profile.avatarPath).toBe(
      'https://example.com/new.png'
    );
  });

  it('updateRegion writes the region preference and updates state', async () => {
    const { result } = renderHook(() => useUserProfile());
    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    await act(async () => {
      await result.current.updateRegion('FR');
    });

    expect(window.kg.user.setPreference).toHaveBeenCalledWith('region', 'FR');
    expect(result.current.profile.region).toBe('FR');
  });

  it('addEmail forwards the request to IPC and refreshes the list', async () => {
    // After the add, the next getEmails returns the new row.
    mockKgUser()
      .getEmails.mockResolvedValueOnce({ success: true, data: [] })
      .mockResolvedValueOnce({
        success: true,
        data: [
          {
            id: 'email-new',
            address: 'add@example.com',
            type: 'work',
            isPrimary: true,
          },
        ],
      });

    const { result } = renderHook(() => useUserProfile());
    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    await act(async () => {
      await result.current.addEmail({
        address: 'add@example.com',
        isPrimary: true,
      });
    });

    expect(window.kg.user.addEmail).toHaveBeenCalledWith({
      address: 'add@example.com',
      type: undefined,
      is_primary: true,
    });
    expect(result.current.profile.emails).toHaveLength(1);
    expect(result.current.profile.email).toBe('add@example.com');
  });

  it('updateEmail forwards the patch and refreshes the list', async () => {
    mockKgUser()
      .getEmails.mockResolvedValueOnce({
        success: true,
        data: [
          {
            id: 'e1',
            address: 'old@example.com',
            type: 'work',
            isPrimary: true,
          },
        ],
      })
      .mockResolvedValueOnce({
        success: true,
        data: [
          {
            id: 'e1',
            address: 'new@example.com',
            type: 'work',
            isPrimary: true,
          },
        ],
      });

    const { result } = renderHook(() => useUserProfile());
    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    await act(async () => {
      await result.current.updateEmail({
        id: 'e1',
        address: 'new@example.com',
      });
    });

    expect(window.kg.user.updateEmail).toHaveBeenCalledWith({
      email_id: 'e1',
      address: 'new@example.com',
      type: undefined,
      is_primary: undefined,
    });
    expect(result.current.profile.emails[0].address).toBe('new@example.com');
  });

  it('removeEmail forwards the request and refreshes the list', async () => {
    mockKgUser()
      .getEmails.mockResolvedValueOnce({
        success: true,
        data: [
          {
            id: 'e1',
            address: 'gone@example.com',
            type: 'work',
            isPrimary: true,
          },
        ],
      })
      .mockResolvedValueOnce({ success: true, data: [] });

    const { result } = renderHook(() => useUserProfile());
    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    await act(async () => {
      await result.current.removeEmail('e1');
    });

    expect(window.kg.user.removeEmail).toHaveBeenCalledWith({ email_id: 'e1' });
    expect(result.current.profile.emails).toHaveLength(0);
  });

  it('handles update error', async () => {
    mockKgUser().update.mockResolvedValue({
      success: false,
      error: 'Update failed',
    });

    const { result } = renderHook(() => useUserProfile());

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    await act(async () => {
      await result.current.updateProfile({ name: 'Fail' });
    });

    expect(result.current.error).toBe('Update failed');
    // Profile should not have changed
    expect(result.current.profile.name).toBe('Test User');
  });

  it('handles load error gracefully', async () => {
    mockKgUser().getCurrent.mockRejectedValue(new Error('Network error'));

    const { result } = renderHook(() => useUserProfile());

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(result.current.profile.name).toBe('');
  });

  it('provides reload function', async () => {
    const { result } = renderHook(() => useUserProfile());

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(window.kg.user.getCurrent).toHaveBeenCalledTimes(1);

    await act(async () => {
      await result.current.reload();
    });

    expect(window.kg.user.getCurrent).toHaveBeenCalledTimes(2);
  });

  it('syncs profile updates across hook instances via custom event', async () => {
    const { result: settingsHook } = renderHook(() => useUserProfile());
    const { result: sidebarHook } = renderHook(() => useUserProfile());

    await waitFor(() => {
      expect(settingsHook.current.loading).toBe(false);
      expect(sidebarHook.current.loading).toBe(false);
    });

    expect(settingsHook.current.profile.name).toBe('Test User');
    expect(sidebarHook.current.profile.name).toBe('Test User');

    await act(async () => {
      await settingsHook.current.updateProfile({ name: 'Updated Name' });
    });

    expect(settingsHook.current.profile.name).toBe('Updated Name');

    await waitFor(() => {
      expect(sidebarHook.current.profile.name).toBe('Updated Name');
    });
  });
});
