// SPDX-License-Identifier: EUPL-1.2
/**
 * Unit tests for the pure `nodeReducer` helpers extracted from
 * `SigmaGraphCanvas` (Epic 61 retro 1 extraction — `max-lines` budget).
 * Real graphology graphs, no Sigma runtime.
 */
import { describe, it, expect } from 'vitest';
import { MultiGraph } from 'graphology';
import type { NodeDisplayData } from 'sigma/types';
import {
  applyIsolateOverride,
  hasVisibleNonFormerEmploymentEdge,
} from '../../../../src/renderer/src/components/RelationshipGraph/sigmaNodeReducerHelpers';
import type { IsolateState } from '../../../../src/renderer/src/hooks/domain/useGraphModel.helpers';

describe('hasVisibleNonFormerEmploymentEdge', () => {
  function graphWith(edgeAttrs: Array<Record<string, unknown>>): {
    graph: MultiGraph;
    nodeId: string;
  } {
    const graph = new MultiGraph();
    graph.addNode('contact', {});
    edgeAttrs.forEach((attrs, i) => {
      const other = `other-${i}`;
      graph.addNode(other, {});
      graph.addEdgeWithKey(`e${i}`, 'contact', other, attrs);
    });
    return { graph, nodeId: 'contact' };
  }

  it('is false when the only edge is a former works_at edge', () => {
    const { graph, nodeId } = graphWith([
      { relationType: 'works_at', isCurrent: false },
    ]);
    expect(hasVisibleNonFormerEmploymentEdge(graph, nodeId)).toBe(false);
  });

  it('is true when a current works_at edge exists', () => {
    const { graph, nodeId } = graphWith([
      { relationType: 'works_at', isCurrent: true },
    ]);
    expect(hasVisibleNonFormerEmploymentEdge(graph, nodeId)).toBe(true);
  });

  it('is true when any non-employment edge exists beside a former one', () => {
    const { graph, nodeId } = graphWith([
      { relationType: 'works_at', isCurrent: false },
      { relationType: 'tagged_with' },
    ]);
    expect(hasVisibleNonFormerEmploymentEdge(graph, nodeId)).toBe(true);
  });

  it('ignores hidden edges entirely', () => {
    const { graph, nodeId } = graphWith([
      { relationType: 'tagged_with', hidden: true },
    ]);
    expect(hasVisibleNonFormerEmploymentEdge(graph, nodeId)).toBe(false);
  });

  it('is false for a node with no edges at all', () => {
    const { graph, nodeId } = graphWith([]);
    expect(hasVisibleNonFormerEmploymentEdge(graph, nodeId)).toBe(false);
  });
});

describe('applyIsolateOverride', () => {
  it("'in' applies: forces visible and keeps the label", () => {
    const res: Partial<NodeDisplayData> = {
      visibility: 'hidden',
      label: 'Keep me',
    };
    expect(applyIsolateOverride('in', res)).toBe(true);
    expect(res.visibility).toBe('visible');
    expect(res.label).toBe('Keep me');
  });

  it("'out' applies: forces hidden and blanks the label", () => {
    const res: Partial<NodeDisplayData> = {
      visibility: 'visible',
      label: 'Drop me',
    };
    expect(applyIsolateOverride('out', res)).toBe(true);
    expect(res.visibility).toBe('hidden');
    expect(res.label).toBe('');
  });

  it('an absent isolateState does not apply and mutates nothing', () => {
    for (const state of [null, undefined] as IsolateState[]) {
      const res: Partial<NodeDisplayData> = {
        visibility: 'visible',
        label: 'Stay',
      };
      expect(applyIsolateOverride(state, res)).toBe(false);
      expect(res).toEqual({ visibility: 'visible', label: 'Stay' });
    }
  });
});
