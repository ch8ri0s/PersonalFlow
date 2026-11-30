// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, vi, afterEach } from 'vitest';

vi.mock('../../../src/renderer/src/utils/logger', () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));
import {
  notifyDuplicateQueueChanged,
  subscribeDuplicateQueueChanged,
} from '../../../src/renderer/src/hooks/domain/duplicateQueueSignal';

const cleanups: Array<() => void> = [];
const track = (off: () => void) => {
  cleanups.push(off);
  return off;
};

describe('duplicateQueueSignal (DW-344)', () => {
  afterEach(() => {
    cleanups.splice(0).forEach((off) => off());
  });

  it('notifies every subscriber until it unsubscribes', () => {
    const a = vi.fn();
    const b = vi.fn();
    const offA = track(subscribeDuplicateQueueChanged(a));
    track(subscribeDuplicateQueueChanged(b));

    notifyDuplicateQueueChanged();
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);

    offA();
    notifyDuplicateQueueChanged();
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(2);
  });

  it('keeps notifying the others when one subscriber throws', () => {
    const boom = vi.fn(() => {
      throw new Error('boom');
    });
    const ok = vi.fn();
    track(subscribeDuplicateQueueChanged(boom));
    track(subscribeDuplicateQueueChanged(ok));

    expect(() => notifyDuplicateQueueChanged()).not.toThrow();
    expect(ok).toHaveBeenCalledTimes(1);
  });
});
