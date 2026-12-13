// SPDX-License-Identifier: EUPL-1.2
/**
 * Unit tests for the relationship graph's Sigma reducers under the sigma 4
 * contract: the reducer reads the raw graphology attributes (third argument),
 * hides through `visibility`, and its result is merged onto the style-computed
 * display data. Real graphology graphs, no Sigma runtime.
 */
import { describe, it, expect } from 'vitest';
import { MultiGraph } from 'graphology';
import type { Attributes } from 'graphology-types';
import type { EdgeDisplayData, NodeDisplayData } from 'sigma/types';
import {
  createEdgeReducer,
  createNodeReducer,
  type HoverState,
} from '../../../../src/renderer/src/components/RelationshipGraph/sigmaReducers';
import type { GraphFilterOptions } from '../../../../src/renderer/src/hooks/domain/useGraphModel';

const NO_NODE_DATA = {} as NodeDisplayData;
const NO_EDGE_DATA = {} as EdgeDisplayData;

function setup(
  options: {
    hover?: HoverState;
    filter?: GraphFilterOptions;
  } = {}
) {
  const graph = new MultiGraph();
  const context = {
    graph,
    hoverState: options.hover ?? {},
    filterOptionsRef: { current: options.filter },
  };
  const nodeReducer = createNodeReducer(context);
  const edgeReducer = createEdgeReducer(context);
  const node = (id: string) =>
    nodeReducer(id, NO_NODE_DATA, graph.getNodeAttributes(id));
  const edge = (key: string) =>
    edgeReducer(key, NO_EDGE_DATA, graph.getEdgeAttributes(key));
  return { graph, node, edge };
}

function addEdge(
  graph: MultiGraph,
  key: string,
  [source, target]: [string, string],
  attrs: Attributes
): void {
  for (const id of [source, target]) {
    if (!graph.hasNode(id)) graph.addNode(id, { entityType: 'Contact' });
  }
  graph.addEdgeWithKey(key, source, target, attrs);
}

describe('createNodeReducer (sigma 4)', () => {
  it('shows a plain node and never emits the removed `hidden` field', () => {
    const { graph, node } = setup();
    graph.addNode('a', { entityType: 'Contact', label: 'Ada' });

    const res = node('a');

    expect(res.visibility).toBe('visible');
    expect(res).not.toHaveProperty('hidden');
  });

  it('hides a node whose graphology `hidden` attribute is set (declutter)', () => {
    const { graph, node } = setup();
    graph.addNode('a', { entityType: 'Contact', hidden: true });

    expect(node('a').visibility).toBe('hidden');
  });

  it("lets isolate 'in' override a graphology `hidden` attribute", () => {
    const { graph, node } = setup();
    graph.addNode('a', {
      entityType: 'Contact',
      hidden: true,
      isolateState: 'in',
    });

    expect(node('a').visibility).toBe('visible');
  });

  it("hides and unlabels an isolate 'out' node", () => {
    const { graph, node } = setup();
    graph.addNode('a', { entityType: 'Contact', isolateState: 'out' });

    expect(node('a')).toMatchObject({ visibility: 'hidden', label: '' });
  });

  it('keeps a dragged (`highlighted`) node labelled with its backdrop', () => {
    const { graph, node } = setup();
    graph.addNode('a', { entityType: 'Contact', highlighted: true });

    expect(node('a')).toMatchObject({
      labelVisibility: 'visible',
      backdropVisibility: 'visible',
    });
  });

  it('dims every node outside the hovered neighbourhood', () => {
    const { graph, node } = setup({
      hover: { hoveredNode: 'h', hoveredNeighbors: new Set(['n']) },
    });
    for (const id of ['h', 'n', 'far']) {
      graph.addNode(id, { entityType: 'Contact', label: id });
    }

    expect(node('far')).toMatchObject({
      color: '#cccccc',
      label: '',
      zIndex: 0,
    });
    expect(node('h')).not.toHaveProperty('color');
    expect(node('n')).not.toHaveProperty('color');
  });

  it('dims a click-selection `shouldDim` node', () => {
    const { graph, node } = setup();
    graph.addNode('a', { entityType: 'Contact', shouldDim: true });

    expect(node('a')).toMatchObject({ color: '#cccccc', label: '' });
  });

  it('decorates the label with the hidden neighbour count', () => {
    const { graph, node } = setup();
    graph.addNode('a', {
      entityType: 'Contact',
      label: 'Ada',
      hiddenNeighborCount: 2,
    });

    expect(node('a').label).toBe('Ada (+2)');
  });

  it('hides Email/Phone nodes in tag mode', () => {
    const { graph, node } = setup({
      filter: { filterByRelationType: ['tagged_with'] },
    });
    graph.addNode('mail', { entityType: 'Email', isSeed: true });

    expect(node('mail')).toMatchObject({ visibility: 'hidden', label: '' });
  });
});

describe('createEdgeReducer (sigma 4)', () => {
  it('colours a current works_at edge teal at 2.5px', () => {
    const { graph, edge } = setup();
    addEdge(graph, 'e', ['c', 'co'], {
      relationType: 'works_at',
      isCurrent: true,
    });

    expect(edge('e')).toEqual({
      visibility: 'visible',
      color: '#10b981',
      size: 2.5,
    });
  });

  it('hides a former works_at edge from WebGL (drawn dashed on the overlay)', () => {
    const { graph, edge } = setup();
    addEdge(graph, 'e', ['c', 'co'], {
      relationType: 'works_at',
      isCurrent: false,
    });

    expect(edge('e').visibility).toBe('hidden');
  });

  it.each(['tagged_with', 'knows'])(
    'hides an overlay-drawn %s edge from WebGL',
    (relationType) => {
      const { graph, edge } = setup();
      addEdge(graph, 'e', ['a', 'b'], { relationType });

      expect(edge('e').visibility).toBe('hidden');
    }
  );

  it('draws any other relation slate at 1px', () => {
    const { graph, edge } = setup();
    addEdge(graph, 'e', ['a', 'b'], { relationType: 'colleagues' });

    expect(edge('e')).toEqual({
      visibility: 'visible',
      color: '#64748b',
      size: 1,
    });
  });

  it('honours the edge graphology `hidden` attribute', () => {
    const { graph, edge } = setup();
    addEdge(graph, 'e', ['a', 'b'], {
      relationType: 'colleagues',
      hidden: true,
    });

    expect(edge('e').visibility).toBe('hidden');
  });

  it('hides edges outside the active relation-type filter', () => {
    const { graph, edge } = setup({
      filter: { filterByRelationType: ['works_at'] },
    });
    addEdge(graph, 'e', ['a', 'b'], { relationType: 'colleagues' });

    expect(edge('e')).toEqual({ visibility: 'hidden' });
  });

  it('hides every edge not touching the hovered node', () => {
    const { graph, edge } = setup({ hover: { hoveredNode: 'a' } });
    addEdge(graph, 'touching', ['a', 'b'], { relationType: 'colleagues' });
    addEdge(graph, 'far', ['b', 'c'], { relationType: 'colleagues' });

    expect(edge('touching').visibility).toBe('visible');
    expect(edge('far').visibility).toBe('hidden');
  });

  it('turns an edge amber when an endpoint is a bridge, unless hidden', () => {
    const { graph, edge } = setup();
    addEdge(graph, 'e', ['a', 'b'], { relationType: 'colleagues' });
    addEdge(graph, 'h', ['a', 'c'], {
      relationType: 'colleagues',
      hidden: true,
    });
    graph.setNodeAttribute('a', 'isBridge', true);

    expect(edge('e').color).toBe('#f59e0b');
    expect(edge('h').color).toBe('#64748b');
  });
});
