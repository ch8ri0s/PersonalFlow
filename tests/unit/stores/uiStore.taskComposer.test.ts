// SPDX-License-Identifier: EUPL-1.2
/**
 * Task composer slice (M9): the one open state the `t` shortcut, the Tasks
 * page and the record Tasks tab share.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { useUIStore } from '../../../src/renderer/src/stores/uiStore';

describe('uiStore task composer slice', () => {
  beforeEach(() => {
    useUIStore.setState({ taskComposer: { open: false, recordIds: [] } });
  });

  it('starts closed with no records', () => {
    expect(useUIStore.getState().taskComposer).toEqual({
      open: false,
      recordIds: [],
    });
  });

  it('openTaskComposer opens it, optionally preselecting records', () => {
    useUIStore.getState().openTaskComposer(['c1', 'c2']);
    expect(useUIStore.getState().taskComposer).toEqual({
      open: true,
      recordIds: ['c1', 'c2'],
    });
  });

  it('openTaskComposer without records clears a previous selection', () => {
    useUIStore.getState().openTaskComposer(['c1']);
    useUIStore.getState().openTaskComposer();
    expect(useUIStore.getState().taskComposer.recordIds).toEqual([]);
  });

  it('closeTaskComposer closes it and forgets the records', () => {
    useUIStore.getState().openTaskComposer(['c1']);
    useUIStore.getState().closeTaskComposer();
    expect(useUIStore.getState().taskComposer).toEqual({
      open: false,
      recordIds: [],
    });
  });
});
