// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * DW-344: the Duplicates page tells the rail badge when its post-resolution
 * refresh counter moves, never on mount.
 */
import { renderHook } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';

const notify = vi.hoisted(() => vi.fn());
vi.mock('../../../src/renderer/src/hooks/domain/duplicateQueueSignal', () => ({
  notifyDuplicateQueueChanged: notify,
}));

import { useNotifyDuplicateQueueOnRefresh } from '../../../src/renderer/src/hooks/domain/useNotifyDuplicateQueueOnRefresh';

describe('useNotifyDuplicateQueueOnRefresh', () => {
  beforeEach(() => notify.mockReset());

  it('does not notify on mount', () => {
    renderHook(({ key }) => useNotifyDuplicateQueueOnRefresh(key), {
      initialProps: { key: 0 },
    });
    expect(notify).not.toHaveBeenCalled();
  });

  it('notifies once per refresh-counter change', () => {
    const { rerender } = renderHook(
      ({ key }) => useNotifyDuplicateQueueOnRefresh(key),
      { initialProps: { key: 0 } }
    );
    rerender({ key: 1 });
    rerender({ key: 2 });
    rerender({ key: 2 });
    expect(notify).toHaveBeenCalledTimes(2);
  });
});
