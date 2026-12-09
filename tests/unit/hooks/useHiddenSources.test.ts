// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * Story 89.2 (AD-31) — the renderer's hidden-sources store: seeded from the
 * shared constant, replaced once per session by `kg:settings:getHiddenSources`,
 * failing closed on a failed or malformed answer.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { HIDDEN_SOURCES } from '../../../src/shared/hiddenSources';

const { mockGetHiddenSources, mockDebug } = vi.hoisted(() => ({
  mockGetHiddenSources: vi.fn(),
  mockDebug: vi.fn(),
}));

vi.mock('../../../src/renderer/src/ipc/clients', () => ({
  settingsClient: {
    getHiddenSources: (...args: unknown[]) => mockGetHiddenSources(...args),
  },
}));
vi.mock('../../../src/renderer/src/utils/logger', () => ({
  logger: { debug: mockDebug, info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import {
  resetHiddenSourcesForTests,
  setHiddenSourcesForTests,
  useHiddenSources,
} from '../../../src/renderer/src/hooks/app/useHiddenSources';

const flush = () => act(async () => {});

describe('useHiddenSources', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetHiddenSourcesForTests();
  });
  afterEach(() => {
    resetHiddenSourcesForTests();
  });

  it('is seeded from the shared constant before the answer arrives', () => {
    mockGetHiddenSources.mockReturnValue(new Promise(() => {}));
    const { result } = renderHook(() => useHiddenSources());

    expect(result.current.hiddenSources).toEqual([...HIDDEN_SOURCES]);
    for (const source of HIDDEN_SOURCES) {
      expect(result.current.isHidden(source)).toBe(true);
    }
    expect(result.current.isHidden('apple-contacts')).toBe(false);
  });

  it('takes the IPC answer, reading it once per session', async () => {
    mockGetHiddenSources.mockResolvedValue({
      success: true,
      data: ['Gmail '],
    });
    const first = renderHook(() => useHiddenSources());
    const second = renderHook(() => useHiddenSources());

    await waitFor(() =>
      expect(first.result.current.hiddenSources).toEqual(['gmail'])
    );
    expect(second.result.current.isHidden('gmail')).toBe(true);
    expect(second.result.current.isHidden('linkedin')).toBe(false);
    expect(mockGetHiddenSources).toHaveBeenCalledTimes(1);
  });

  it('accepts an empty list (list inactive)', async () => {
    mockGetHiddenSources.mockResolvedValue({ success: true, data: [] });
    const { result } = renderHook(() => useHiddenSources());

    await waitFor(() => expect(result.current.hiddenSources).toEqual([]));
    expect(result.current.isHidden('gmail')).toBe(false);
  });

  it.each([
    ['a failed result', { success: false, error: 'no handler' }],
    ['a non-array answer', { success: true, data: 'gmail' }],
    ['an array with a non-string', { success: true, data: ['gmail', 3] }],
    ['no result at all', undefined],
  ])(
    'keeps the seed on %s (fails closed, logged at debug)',
    async (_, answer) => {
      mockGetHiddenSources.mockResolvedValue(answer);
      const { result } = renderHook(() => useHiddenSources());
      await flush();

      expect(result.current.hiddenSources).toEqual([...HIDDEN_SOURCES]);
      expect(mockDebug).toHaveBeenCalled();
    }
  );

  it('keeps the seed when the read throws', async () => {
    mockGetHiddenSources.mockRejectedValue(new Error('ipc down'));
    const { result } = renderHook(() => useHiddenSources());
    await flush();

    expect(result.current.hiddenSources).toEqual([...HIDDEN_SOURCES]);
    expect(mockDebug).toHaveBeenCalledWith(expect.stringContaining('failed'), {
      error: 'ipc down',
    });
  });

  it('keeps the same snapshot when the answer confirms the seed', async () => {
    mockGetHiddenSources.mockResolvedValue({
      success: true,
      data: [...HIDDEN_SOURCES],
    });
    const { result } = renderHook(() => useHiddenSources());
    const before = result.current;
    await flush();

    expect(result.current).toBe(before);
  });

  it('areAllHidden is true only when every source is hidden', () => {
    setHiddenSourcesForTests(['gmail']);
    const { result } = renderHook(() => useHiddenSources());

    expect(result.current.areAllHidden(['gmail'])).toBe(true);
    expect(result.current.areAllHidden(['gmail', 'calendar'])).toBe(false);
    expect(mockGetHiddenSources).not.toHaveBeenCalled();
  });
});
