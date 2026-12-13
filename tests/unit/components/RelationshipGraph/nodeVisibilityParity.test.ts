// SPDX-License-Identifier: EUPL-1.2
// @vitest-environment happy-dom
/**
 * One visibility rule (DW-126): `isNodeVisible` must agree with the Sigma
 * `nodeReducer`'s hidden result for every node, under every filter set —
 * the focus check and the visible-node count read the former, the screen
 * draws the latter.
 */
import { describe, it, expect } from 'vitest';
import { MultiGraph } from 'graphology';
import type { NodeDisplayData } from 'sigma/types';
import { isNodeVisible } from '../../../../src/renderer/src/hooks/domain/useGraphModel.helpers';
import { createNodeReducer } from '../../../../src/renderer/src/components/RelationshipGraph/sigmaReducers';
import type { GraphFilterOptions } from '../../../../src/renderer/src/hooks/domain/useGraphModel';

function buildGraph(): MultiGraph {
  const g = new MultiGraph();
  g.addNode('seed', { entityType: 'Contact', isSeed: true });
  g.addNode('past', { entityType: 'Contact', isSeed: true });
  g.addNode('co', { entityType: 'Company', isSeed: true });
  g.addNode('tag', { entityType: 'Tag', isSeed: true });
  g.addNode('friend', { entityType: 'Contact' });
  g.addNode('email', { entityType: 'Email' });
  g.addNode('phone', { entityType: 'Phone', isSeed: true });
  g.addNode('decluttered', { entityType: 'Contact', hidden: true });
  g.addNode('isoIn', { entityType: 'Email', isolateState: 'in' });
  g.addNode('isoOut', { entityType: 'Contact', isolateState: 'out' });
  g.addEdge('seed', 'co', { relationType: 'works_at', isCurrent: true });
  g.addEdge('past', 'co', { relationType: 'works_at', isCurrent: false });
  g.addEdge('seed', 'tag', { relationType: 'tagged_with' });
  g.addEdge('friend', 'seed', { relationType: 'knows' });
  g.addEdge('seed', 'email', { relationType: 'has_email' });
  g.addEdge('seed', 'phone', { relationType: 'has_phone' });
  return g;
}

const FILTER_SETS: (GraphFilterOptions | undefined)[] = [
  undefined,
  { filterByRelationType: ['works_at'] },
  { filterByRelationType: ['tagged_with'] },
  { filterByRelationType: ['knows'] },
  { showOnlyCurrentEmployment: true },
  { filterByRelationType: ['tagged_with'], showOnlyCurrentEmployment: true },
  { filterByRelationType: ['works_at'], showOnlyCurrentEmployment: true },
];

describe('isNodeVisible ⇔ nodeReducer parity', () => {
  it.each(FILTER_SETS.map((f) => [JSON.stringify(f ?? {}), f]))(
    'agrees on every node under %s',
    (_label, filterOptions) => {
      const graph = buildGraph();
      const reducer = createNodeReducer({
        graph,
        hoverState: {},
        filterOptionsRef: { current: filterOptions },
      });
      graph.forEachNode((id, attrs) => {
        // sigma 4: display data and raw attributes are separate arguments.
        const reducerHidden =
          reducer(id, {} as NodeDisplayData, attrs).visibility === 'hidden';
        expect(
          isNodeVisible(graph, id, filterOptions ?? {}),
          `${id} under ${JSON.stringify(filterOptions)}`
        ).toBe(!reducerHidden);
      });
    }
  );
});
