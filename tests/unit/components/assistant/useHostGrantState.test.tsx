// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * `useHostGrantState` (Story 92.7; host-change reset, Story 93.7): the
 * previous host's state never shows for a new host.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { useHostGrantState } from '../../../../src/renderer/src/components/assistant/useHostGrantState';

const mockInvoke = window.kg.invoke as ReturnType<typeof vi.fn>;

const row = (host_id: string, state: string) => ({
  host_id,
  state,
  display_name: null,
  tool_modes: [],
  merge_mode: 'off',
  redacted_fields: [],
  summaries_only: false,
});

describe('useHostGrantState', () => {
  beforeEach(() => {
    mockInvoke.mockReset();
  });

  it('reads null after a host change until that host is read', async () => {
    let resolveSecond: (value: unknown) => void = () => undefined;
    mockInvoke.mockResolvedValueOnce({
      success: true,
      data: [row('claude-desktop', 'enabled')],
    });
    const { result, rerender } = renderHook(
      ({ hostId }) => useHostGrantState(hostId),
      { initialProps: { hostId: 'claude-desktop' } }
    );
    await waitFor(() => expect(result.current.state).toBe('enabled'));

    mockInvoke.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveSecond = resolve;
        })
    );
    rerender({ hostId: 'other-assistant' });
    expect(result.current.state).toBeNull();

    resolveSecond({
      success: true,
      data: [row('other-assistant', 'pending')],
    });
    await waitFor(() => expect(result.current.state).toBe('pending'));
  });
});
