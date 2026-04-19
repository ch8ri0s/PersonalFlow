import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useUserProfile } from '../../../src/renderer/src/hooks/app/useUserProfile';

describe('useUserProfile', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    // Reset default mock to return user data
    (window.kg.user.getCurrent as ReturnType<typeof vi.fn>).mockResolvedValue({
      success: true,
      data: {
        id: 'user-1',
        full_name: 'Test User',
        email: 'test@example.com',
        avatar_path: '/path/to/avatar.png',
        username: 'testuser',
      },
    });

    (window.kg.user.update as ReturnType<typeof vi.fn>).mockResolvedValue({
      success: true,
      data: undefined,
    });
  });

  afterEach(() => {
    // Clean up any lingering event listeners
    vi.restoreAllMocks();
  });

  it('loads profile on mount', async () => {
    const { result } = renderHook(() => useUserProfile());

    expect(result.current.loading).toBe(true);

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(result.current.profile).toEqual({
      name: 'Test User',
      email: 'test@example.com',
      avatarPath: '/path/to/avatar.png',
    });
    expect(window.kg.user.getCurrent).toHaveBeenCalledTimes(1);
  });

  it('handles empty profile with defaults', async () => {
    (window.kg.user.getCurrent as ReturnType<typeof vi.fn>).mockResolvedValue({
      success: true,
      data: { id: 'user-1' },
    });

    const { result } = renderHook(() => useUserProfile());

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(result.current.profile).toEqual({
      name: '',
      email: '',
      avatarPath: '',
    });
  });

  it('falls back to username when full_name is missing', async () => {
    (window.kg.user.getCurrent as ReturnType<typeof vi.fn>).mockResolvedValue({
      success: true,
      data: {
        id: 'user-1',
        username: 'johndoe',
        email: 'john@test.com',
      },
    });

    const { result } = renderHook(() => useUserProfile());

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(result.current.profile.name).toBe('johndoe');
  });

  it('updates profile via IPC with correct data wrapper', async () => {
    const { result } = renderHook(() => useUserProfile());

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    await act(async () => {
      await result.current.updateProfile({ name: 'New Name' });
    });

    // Must wrap in { data: {...} } to match IPC schema
    expect(window.kg.user.update).toHaveBeenCalledWith({
      data: { full_name: 'New Name' },
    });
    expect(result.current.profile.name).toBe('New Name');
    expect(result.current.saving).toBe(false);
  });

  it('updates email via IPC', async () => {
    const { result } = renderHook(() => useUserProfile());

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    await act(async () => {
      await result.current.updateProfile({ email: 'new@email.com' });
    });

    expect(window.kg.user.update).toHaveBeenCalledWith({
      data: { email: 'new@email.com' },
    });
    expect(result.current.profile.email).toBe('new@email.com');
  });

  it('handles update error', async () => {
    (window.kg.user.update as ReturnType<typeof vi.fn>).mockResolvedValue({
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
    // userDirectClient proxy catches rejections and returns { success: false, error: ... }
    // So the hook receives a failed ServiceResult — no exception is thrown
    (window.kg.user.getCurrent as ReturnType<typeof vi.fn>).mockRejectedValue(
      new Error('Network error')
    );

    const { result } = renderHook(() => useUserProfile());

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    // Proxy converts thrown errors to { success: false }, so catch is not reached
    // Hook falls through to DEFAULT_PROFILE
    expect(result.current.error).toBeNull();
    expect(result.current.profile).toEqual({
      name: '',
      email: '',
      avatarPath: '',
    });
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

  it('falls back to avatar_url when avatar_path is missing', async () => {
    (window.kg.user.getCurrent as ReturnType<typeof vi.fn>).mockResolvedValue({
      success: true,
      data: {
        id: 'user-1',
        full_name: 'User',
        avatar_url: '/url/to/avatar.jpg',
      },
    });

    const { result } = renderHook(() => useUserProfile());

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(result.current.profile.avatarPath).toBe('/url/to/avatar.jpg');
  });

  it('updates avatarPath via IPC', async () => {
    const { result } = renderHook(() => useUserProfile());

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    await act(async () => {
      await result.current.updateProfile({ avatarPath: '/new/avatar.png' });
    });

    expect(window.kg.user.update).toHaveBeenCalledWith({
      data: { avatar_path: '/new/avatar.png' },
    });
    expect(result.current.profile.avatarPath).toBe('/new/avatar.png');
  });

  it('syncs profile updates across hook instances via custom event', async () => {
    // Render two independent hook instances (simulating settings + sidebar)
    const { result: settingsHook } = renderHook(() => useUserProfile());
    const { result: sidebarHook } = renderHook(() => useUserProfile());

    await waitFor(() => {
      expect(settingsHook.current.loading).toBe(false);
      expect(sidebarHook.current.loading).toBe(false);
    });

    // Both start with same data
    expect(settingsHook.current.profile.name).toBe('Test User');
    expect(sidebarHook.current.profile.name).toBe('Test User');

    // Update via settings instance
    await act(async () => {
      await settingsHook.current.updateProfile({ name: 'Updated Name' });
    });

    // Settings instance updated directly
    expect(settingsHook.current.profile.name).toBe('Updated Name');

    // Sidebar instance received the custom event and updated too
    await waitFor(() => {
      expect(sidebarHook.current.profile.name).toBe('Updated Name');
    });
  });
});
