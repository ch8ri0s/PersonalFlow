// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * Step 1's session store (Story 93.3, UX-DR35).
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import {
  getWayInState,
  resetWaysInSession,
  setWayInState,
  useWayInStates,
} from '../waysInSession';

describe('waysInSession', () => {
  beforeEach(() => {
    resetWaysInSession();
  });

  it('starts every way idle', () => {
    expect(getWayInState('appleContacts')).toEqual({ state: 'idle' });
    expect(getWayInState('importFile')).toEqual({ state: 'idle' });
    expect(getWayInState('createContact')).toEqual({ state: 'idle' });
  });

  it('keeps a written state until reset', () => {
    const done = { state: 'done' as const, status: { words: '1 contact' } };
    setWayInState('createContact', done);
    expect(getWayInState('createContact')).toEqual(done);
    expect(getWayInState('importFile')).toEqual({ state: 'idle' });

    resetWaysInSession();
    expect(getWayInState('createContact')).toEqual({ state: 'idle' });
  });

  it('re-renders subscribers on a write and keeps the snapshot stable otherwise', () => {
    const { result, rerender } = renderHook(() => useWayInStates());
    const first = result.current;
    rerender();
    expect(result.current).toBe(first);

    act(() => setWayInState('importFile', { state: 'inProgress' }));
    expect(result.current).not.toBe(first);
    expect(result.current.importFile).toEqual({ state: 'inProgress' });
  });

  it('survives an unmount and remount (Back to step 1)', () => {
    setWayInState('createContact', {
      state: 'done',
      status: { words: '1 contact' },
    });
    const first = renderHook(() => useWayInStates());
    first.unmount();

    const second = renderHook(() => useWayInStates());
    expect(second.result.current.createContact.state).toBe('done');
  });
});
