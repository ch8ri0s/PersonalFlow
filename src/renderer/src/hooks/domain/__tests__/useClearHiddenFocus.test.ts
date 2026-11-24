// @vitest-environment happy-dom
// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { MultiGraph } from 'graphology';
import { useClearHiddenFocus } from '../useClearHiddenFocus';
import type { NodeVisibilityOptions } from '../useExpandCollapseGraph.helpers';

function graph(): MultiGraph {
  const g = new MultiGraph();
  g.addNode('past', { entityType: 'Contact', isSeed: true });
  g.addNode('co', { entityType: 'Company', isSeed: true });
  g.addEdge('past', 'co', { relationType: 'works_at', isCurrent: false });
  return g;
}

function setup(focusedNodeId: string | null, g: MultiGraph | null = graph()) {
  const clearFocus = vi.fn(() => true);
  const graphRef = { current: g };
  const view = renderHook(
    (props: { filterOptions?: NodeVisibilityOptions; revision: number }) =>
      useClearHiddenFocus({
        focusedNodeId,
        graphRef,
        filterOptions: props.filterOptions,
        graphRevision: props.revision,
        clearFocus,
      }),
    { initialProps: { filterOptions: undefined, revision: 0 } }
  );
  return { ...view, clearFocus, graphRef };
}

describe('useClearHiddenFocus (DW-126)', () => {
  it('keeps a focus whose node stays visible', () => {
    const { rerender, clearFocus } = setup('past');
    rerender({
      filterOptions: { filterByRelationType: ['knows'] },
      revision: 1,
    });
    expect(clearFocus).not.toHaveBeenCalled();
  });

  it('clears the focus once a filter hides its node', () => {
    const { rerender, clearFocus } = setup('past');
    rerender({
      filterOptions: { showOnlyCurrentEmployment: true },
      revision: 0,
    });
    expect(clearFocus).toHaveBeenCalledTimes(1);
  });

  it('clears the focus when declutter hides its node (graph revision)', () => {
    const { rerender, clearFocus, graphRef } = setup('co');
    graphRef.current!.setNodeAttribute('co', 'hidden', true);
    rerender({ filterOptions: undefined, revision: 1 });
    expect(clearFocus).toHaveBeenCalledTimes(1);
  });

  it('leaves a node missing from the graph, no focus, or no graph alone', () => {
    expect(setup('gone').clearFocus).not.toHaveBeenCalled();
    expect(setup(null).clearFocus).not.toHaveBeenCalled();
    expect(setup('past', null).clearFocus).not.toHaveBeenCalled();
  });
});
