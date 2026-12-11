// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 93.8 — helper slots in the layout and their anchors in the sigma
 * graph: two distinct fixed slots outside the organisation band and inside
 * the extent; `syncGraph` on a real graphology `Graph` adds a `kind:
 * 'helper'` anchor (no label, never hidden, never grown) joined to "You" by
 * an ordinary edge, and drops it when the helper goes.
 */
import { describe, expect, it } from 'vitest';
import Graph from 'graphology';
import {
  LAYOUT_EXTENT,
  YOU_NODE_ID,
  createLayoutState,
  helperPoint,
  layout,
  selectDrawn,
} from '../onboardingGraphModel';
import {
  helperAnchorId,
  syncGraph,
  type OnboardingGraphPalette,
} from '../onboardingGraphSigma';
import { placeholderHelperPoint } from '../OnboardingGraphPlaceholder';

const ORGANISATION_OUTER = 82;

const PALETTE: OnboardingGraphPalette = {
  contact: '#3980BC',
  organisation: '#328978',
  you: '#F2994A',
  ring: '#092C4C',
  edge: 'rgba(9, 44, 76, 0.55)',
  label: '#092C4C',
  font: 'sans-serif',
};

const radius = ({ x, y }: { x: number; y: number }) => Math.hypot(x, y);

describe('helperPoint', () => {
  it('gives the assistant and local AI two distinct, deterministic slots', () => {
    const assistant = helperPoint('assistant');
    const localAi = helperPoint('localAi');
    expect(assistant).toEqual(helperPoint('assistant'));
    expect(assistant).not.toEqual(localAi);
    // Far enough apart that two pills never sit on each other.
    expect(
      Math.hypot(assistant.x - localAi.x, assistant.y - localAi.y)
    ).toBeGreaterThan(30);
  });

  it.each(['assistant', 'localAi'])(
    '%s sits outside the organisation band, inside the extent, top right',
    (id) => {
      const point = helperPoint(id);
      expect(radius(point)).toBeGreaterThan(ORGANISATION_OUTER);
      expect(Math.abs(point.x)).toBeLessThanOrEqual(LAYOUT_EXTENT);
      expect(Math.abs(point.y)).toBeLessThanOrEqual(LAYOUT_EXTENT);
      expect(point.x).toBeGreaterThan(0);
      expect(point.y).toBeGreaterThan(0);
    }
  );

  it('maps into the placeholder viewBox top right of "You"', () => {
    for (const id of ['assistant', 'localAi']) {
      const point = placeholderHelperPoint(id);
      expect(point.x).toBeGreaterThan(300);
      expect(point.x).toBeLessThan(600);
      expect(point.y).toBeGreaterThan(0);
      expect(point.y).toBeLessThan(310);
    }
  });
});

describe('syncGraph helpers', () => {
  const drawn = selectDrawn({
    contactTotal: 2,
    organisationTotal: 1,
    contacts: [{ id: 'c0' }, { id: 'c1' }],
    organisations: [{ id: 'o0', name: 'Acme' }],
    links: [{ contactId: 'c0', organisationId: 'o0' }],
  });
  const { positions } = layout(drawn, createLayoutState());
  const base = { drawn, positions, palette: PALETTE, youLabel: 'You' };

  it('adds a labelless helper anchor joined to You, at full size even when growing', () => {
    const graph = new Graph();
    const targets = syncGraph(graph, {
      ...base,
      grow: true,
      helpers: [{ id: 'assistant', name: 'Claude Desktop' }],
    });
    const anchor = helperAnchorId('assistant');
    expect(graph.getNodeAttributes(anchor)).toMatchObject({
      kind: 'helper',
      ...helperPoint('assistant'),
    });
    expect(graph.getNodeAttribute(anchor, 'label')).toBeUndefined();
    expect(graph.getNodeAttribute(anchor, 'type')).toBeUndefined();
    expect(graph.getNodeAttribute(anchor, 'hidden')).toBeUndefined();
    expect(graph.getNodeAttribute(anchor, 'size')).toBeGreaterThan(0);
    expect(targets[anchor]).toBeUndefined();
    const edge = `${YOU_NODE_ID}->${anchor}`;
    expect(graph.source(edge)).toBe(YOU_NODE_ID);
    expect(graph.target(edge)).toBe(anchor);
    expect(graph.getEdgeAttributes(edge)).toEqual(
      graph.getEdgeAttributes(`${YOU_NODE_ID}->o0`)
    );
  });

  it('drops the anchor and its edge when the helper goes; no helpers adds nothing', () => {
    const graph = new Graph();
    syncGraph(graph, {
      ...base,
      grow: false,
      helpers: [
        { id: 'assistant', name: 'Claude Desktop' },
        { id: 'localAi', name: 'Ollama' },
      ],
    });
    expect(graph.hasNode(helperAnchorId('localAi'))).toBe(true);
    syncGraph(graph, { ...base, grow: false });
    let helpers = 0;
    graph.forEachNode((_id, attributes) => {
      if (attributes.kind === 'helper') helpers += 1;
    });
    expect(helpers).toBe(0);
    expect(
      graph.hasEdge(`${YOU_NODE_ID}->${helperAnchorId('assistant')}`)
    ).toBe(false);
  });
});
