/**
 * @vitest-environment happy-dom
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';

// Import hook after mocks are set up (window.kg is globally mocked)
const { useContextualTips, CONTEXTUAL_TIPS } =
  await import('../../../src/renderer/src/hooks/app/useContextualTips');

describe('useContextualTips', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Reset settings.get to return empty dismissed tips by default
    (window.kg.settings.get as ReturnType<typeof vi.fn>).mockResolvedValue({
      success: true,
      data: null,
    });
    (window.kg.settings.set as ReturnType<typeof vi.fn>).mockResolvedValue({
      success: true,
      data: undefined,
    });
  });

  it('loads dismissed tips from settings', async () => {
    (window.kg.settings.get as ReturnType<typeof vi.fn>).mockResolvedValue({
      success: true,
      data: JSON.stringify(['cmdK', 'sidebar']),
    });

    const { result } = renderHook(() => useContextualTips());

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(window.kg.settings.get).toHaveBeenCalledWith('app.dismissedTips');
    // Only createContact and networkGraph should be active
    expect(result.current.activeTips).toHaveLength(2);
    expect(result.current.activeTips.map((t) => t.id)).toEqual([
      'createContact',
      'networkGraph',
    ]);
  });

  it('activeTips returns all tips when none are dismissed', async () => {
    const { result } = renderHook(() => useContextualTips());

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(result.current.activeTips).toHaveLength(CONTEXTUAL_TIPS.length);
  });

  it('activeTips excludes dismissed ones', async () => {
    (window.kg.settings.get as ReturnType<typeof vi.fn>).mockResolvedValue({
      success: true,
      data: JSON.stringify(['cmdK']),
    });

    const { result } = renderHook(() => useContextualTips());

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(result.current.activeTips).toHaveLength(CONTEXTUAL_TIPS.length - 1);
    expect(
      result.current.activeTips.find((t) => t.id === 'cmdK')
    ).toBeUndefined();
  });

  it('dismissTip adds to dismissed and saves to settings', async () => {
    const { result } = renderHook(() => useContextualTips());

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    await act(async () => {
      await result.current.dismissTip('cmdK');
    });

    expect(window.kg.settings.set).toHaveBeenCalledWith(
      'app.dismissedTips',
      JSON.stringify(['cmdK'])
    );

    // Tip should now be excluded from active
    expect(
      result.current.activeTips.find((t) => t.id === 'cmdK')
    ).toBeUndefined();
  });

  it('handles empty/missing settings gracefully', async () => {
    (window.kg.settings.get as ReturnType<typeof vi.fn>).mockResolvedValue({
      success: true,
      data: null,
    });

    const { result } = renderHook(() => useContextualTips());

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(result.current.activeTips).toHaveLength(CONTEXTUAL_TIPS.length);
  });

  it('handles settings.get failure gracefully', async () => {
    (window.kg.settings.get as ReturnType<typeof vi.fn>).mockRejectedValue(
      new Error('Settings failed')
    );

    const { result } = renderHook(() => useContextualTips());

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    // Should default to all tips active
    expect(result.current.activeTips).toHaveLength(CONTEXTUAL_TIPS.length);
  });

  it('shouldShowTips is true when not all tips dismissed', async () => {
    const { result } = renderHook(() => useContextualTips());

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(result.current.shouldShowTips).toBe(true);
  });

  it('shouldShowTips is false when all tips dismissed', async () => {
    const allIds = CONTEXTUAL_TIPS.map((t) => t.id);
    (window.kg.settings.get as ReturnType<typeof vi.fn>).mockResolvedValue({
      success: true,
      data: JSON.stringify(allIds),
    });

    const { result } = renderHook(() => useContextualTips());

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(result.current.shouldShowTips).toBe(false);
    expect(result.current.hasDismissedAll).toBe(true);
  });

  it('handles non-array data from settings', async () => {
    (window.kg.settings.get as ReturnType<typeof vi.fn>).mockResolvedValue({
      success: true,
      data: JSON.stringify({ not: 'an array' }),
    });

    const { result } = renderHook(() => useContextualTips());

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    // Should default to all tips active since data is not an array
    expect(result.current.activeTips).toHaveLength(CONTEXTUAL_TIPS.length);
  });

  it('handles already-parsed array data from settings', async () => {
    // Settings might return already-parsed array (not stringified)
    (window.kg.settings.get as ReturnType<typeof vi.fn>).mockResolvedValue({
      success: true,
      data: ['cmdK', 'sidebar'],
    });

    const { result } = renderHook(() => useContextualTips());

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(result.current.activeTips).toHaveLength(CONTEXTUAL_TIPS.length - 2);
  });
});
