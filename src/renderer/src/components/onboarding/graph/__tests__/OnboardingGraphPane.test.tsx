// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * Story 93.2 — the graph pane: one labelled region, nothing tabbable, a
 * legend that is not live; the dashed placeholder until a contact exists,
 * then a sigma canvas that grows only each batch's new nodes; the sampled
 * caption; and sigma's lifecycle (no zero-width create, killed on unmount
 * and on the switch back to the placeholder, placeholder when it cannot
 * start); a label dropped from a node that no longer has one.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import type Graph from 'graphology';
import type { OnboardingGraphView } from '../../../../types/kg-api-core';

const sigmaInstances: Array<{
  graph: Graph;
  settings: Record<string, unknown>;
  kill: ReturnType<typeof vi.fn>;
  setCustomBBox: ReturnType<typeof vi.fn>;
  listeners: Map<string, () => void>;
}> = [];
const mockAnimateNodes = vi.fn((..._args: unknown[]) => vi.fn());
let sigmaThrows = false;

vi.mock('sigma', () => ({
  DEFAULT_STYLES: { nodes: {}, edges: {} },
  default: class MockSigma {
    kill = vi.fn();
    setCustomBBox = vi.fn();
    listeners = new Map<string, () => void>();
    on = (event: string, listener: () => void) => {
      this.listeners.set(event, listener);
    };
    off = (event: string) => {
      this.listeners.delete(event);
    };
    // A fixed viewport mapping: graph (x, y) → (300 + x, 300 - y).
    graphToViewport = ({ x, y }: { x: number; y: number }) => ({
      x: 300 + x,
      y: 300 - y,
    });
    constructor(graph: Graph, _container: HTMLElement, settings: object) {
      if (sigmaThrows) throw new Error('no WebGL');
      sigmaInstances.push({
        graph,
        settings: settings as Record<string, unknown>,
        kill: this.kill,
        setCustomBBox: this.setCustomBBox,
        listeners: this.listeners,
      });
    }
  },
}));

vi.mock('sigma/utils', () => ({
  animateNodes: (...args: unknown[]) => mockAnimateNodes(...args),
}));

import { OnboardingGraphPane } from '../OnboardingGraphPane';
import type { OnboardingGraphState } from '../useOnboardingGraph';
import {
  CONTACT_SIZE,
  YOU_NODE_ID,
  createLayoutState,
  layout,
  selectDrawn,
  type LayoutState,
} from '../onboardingGraphModel';
import { YOU_RING_NODE_ID, helperAnchorId } from '../onboardingGraphSigma';
import { helperPoint, type GraphHelpers } from '../onboardingGraphModel';
import { placePill } from '../OnboardingHelperPills';

const BOTH_HELPERS: GraphHelpers = {
  nodes: [
    { id: 'assistant', name: 'Claude Desktop' },
    { id: 'localAi', name: 'Ollama' },
  ],
  sentences: [
    { id: 'assistant', text: 'Claude Desktop is connected.' },
    { id: 'localAi', text: 'Local AI is ready, using qwen3.5:4b-q4_K_M.' },
  ],
};

const FOCUSABLE =
  'a, button, input, select, textarea, [tabindex]:not([tabindex="-1"])';

function graphOf(
  contacts: number,
  orgs = 0,
  contactTotal = contacts
): OnboardingGraphView {
  return {
    contactTotal,
    organisationTotal: orgs,
    contacts: Array.from({ length: contacts }, (_, i) => ({ id: `c${i}` })),
    organisations: Array.from({ length: orgs }, (_, i) => ({
      id: `o${i}`,
      name: `Org ${i}`,
    })),
    links:
      orgs === 0
        ? []
        : Array.from({ length: contacts }, (_, i) => ({
            contactId: `c${i}`,
            organisationId: `o${i % orgs}`,
          })).slice(0, Math.max(0, contacts - 1)),
  };
}

let previous: OnboardingGraphState | null = null;
let layoutState: LayoutState = createLayoutState();
function stateOf(
  snapshot: OnboardingGraphView | null,
  transition = 0,
  threshold?: number
): OnboardingGraphState {
  const drawn = snapshot ? selectDrawn(snapshot, threshold) : null;
  let positions = new Map();
  if (drawn) {
    const result = layout(drawn, layoutState);
    positions = result.positions;
    layoutState = result.state;
  }
  previous = {
    snapshot,
    drawn,
    positions,
    transition,
    batch: (previous?.batch ?? 0) + 1,
  };
  return previous;
}

let width = 600;
const originalOffsetWidth = Object.getOwnPropertyDescriptor(
  HTMLElement.prototype,
  'offsetWidth'
);

/** The canvas is lazy (sigma loads on the first contact): wait for it. */
const canvas = () => screen.findByTestId('onboarding-graph-canvas');

const region = () => screen.getByRole('region', { name: 'Your graph' });
const lastSigma = () => sigmaInstances[sigmaInstances.length - 1];

describe('OnboardingGraphPane', async () => {
  beforeEach(() => {
    previous = null;
    layoutState = createLayoutState();
    sigmaThrows = false;
    width = 600;
    sigmaInstances.length = 0;
    mockAnimateNodes.mockClear();
    document.documentElement.classList.remove('dark');
    Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
      configurable: true,
      get: () => width,
    });
  });

  afterEach(() => {
    if (originalOffsetWidth) {
      Object.defineProperty(
        HTMLElement.prototype,
        'offsetWidth',
        originalOffsetWidth
      );
    }
    document.documentElement.classList.remove('dark');
  });

  describe('region and text', () => {
    it('is one labelled region with nothing tabbable and a legend that is not live', async () => {
      render(<OnboardingGraphPane graph={stateOf(graphOf(5, 2), 300)} />);
      await canvas();
      expect(screen.getAllByRole('region')).toHaveLength(1);
      const pane = region();
      expect(
        pane.querySelectorAll(
          'a, button, input, select, textarea, [tabindex]:not([tabindex="-1"])'
        )
      ).toHaveLength(0);
      expect(
        pane.querySelectorAll('[aria-live], [role="status"]')
      ).toHaveLength(0);
      expect(pane).not.toHaveAttribute('aria-hidden');
      expect(screen.getByTestId('onboarding-graph-canvas')).toHaveAttribute(
        'aria-hidden',
        'true'
      );
      expect(
        within(pane).getByText('Your graph fills in as you go')
      ).toBeInTheDocument();
    });

    it('empty: placeholder, legend zero, caption waiting', () => {
      render(<OnboardingGraphPane graph={stateOf(graphOf(0))} />);
      const placeholder = screen.getByTestId('onboarding-graph-placeholder');
      expect(placeholder).toHaveAttribute('aria-hidden', 'true');
      expect(screen.queryByTestId('onboarding-graph-canvas')).toBeNull();
      expect(screen.getByTestId('onboarding-graph-legend')).toHaveTextContent(
        '0 contacts0 organisations'
      );
      expect(screen.getByTestId('onboarding-graph-caption')).toHaveTextContent(
        'Waiting for contacts'
      );
      // Dashed shapes only, plus the orange "You" node — no sample people.
      expect(placeholder.querySelector('[stroke-dasharray]')).not.toBeNull();
      const you = screen.getByTestId('onboarding-graph-placeholder-you');
      expect(you).toHaveTextContent('You');
      expect(you).toHaveAttribute('aria-hidden', 'true');
      expect(sigmaInstances).toHaveLength(0);
    });

    it('before the first fetch reads as empty', () => {
      render(<OnboardingGraphPane graph={stateOf(null)} />);
      expect(
        screen.getByTestId('onboarding-graph-placeholder')
      ).toBeInTheDocument();
      expect(screen.getByTestId('onboarding-graph-caption')).toHaveTextContent(
        'Waiting for contacts'
      );
    });

    it('organisations only keep the placeholder; the legend counts them', () => {
      render(<OnboardingGraphPane graph={stateOf(graphOf(0, 3))} />);
      expect(
        screen.getByTestId('onboarding-graph-placeholder')
      ).toBeInTheDocument();
      expect(screen.getByTestId('onboarding-graph-legend')).toHaveTextContent(
        '3 organisations'
      );
      expect(sigmaInstances).toHaveLength(0);
    });

    it('uses singular forms for one', () => {
      render(<OnboardingGraphPane graph={stateOf(graphOf(1, 1))} />);
      expect(screen.getByTestId('onboarding-graph-legend')).toHaveTextContent(
        '1 contact1 organisation'
      );
      expect(screen.queryByTestId('onboarding-graph-caption')).toBeNull();
    });

    it('says "Showing {drawn} of {total} contacts" when sampled, with true totals', () => {
      render(
        <OnboardingGraphPane
          graph={stateOf(graphOf(3000, 10, 10000), 0, 2000)}
        />
      );
      expect(screen.getByTestId('onboarding-graph-legend')).toHaveTextContent(
        '10,000 contacts'
      );
      expect(screen.getByTestId('onboarding-graph-caption')).toHaveTextContent(
        'Showing 1,990 of 10,000 contacts'
      );
    });
  });

  describe('canvas', () => {
    it('replaces the placeholder with sigma once a contact exists, pinned and non-interactive', async () => {
      render(<OnboardingGraphPane graph={stateOf(graphOf(4, 2), 300)} />);
      await canvas();
      expect(screen.queryByTestId('onboarding-graph-placeholder')).toBeNull();
      expect(sigmaInstances).toHaveLength(1);
      const { settings, setCustomBBox } = lastSigma();
      expect(settings).toMatchObject({
        settings: {
          enableCameraZooming: false,
          enableCameraPanning: false,
          enableCameraRotation: false,
          itemSizesReference: 'screen',
        },
      });
      // sigma 4 dropped the `zIndex: true` setting: the ring-under-"You"
      // order is a style bound to the node `zIndex` attribute instead.
      const [, overrides] = (
        settings as { styles: { nodes: Record<string, unknown>[] } }
      ).styles.nodes;
      expect(overrides.zIndex).toEqual({
        attribute: 'zIndex',
        defaultValue: 0,
      });
      expect(overrides.labelFont).toMatch(/^500 /);
      // sigma 4 turns a missing label into '', which still competes in the
      // label grid: unlabelled nodes (the ring) must hide theirs or they take
      // the cell from "You".
      const labelRule = overrides.labelVisibility as {
        when: (attrs: Record<string, unknown>) => boolean;
        then: string;
        else: string;
      };
      expect(labelRule.then).toBe('hidden');
      expect(labelRule.else).toBe('auto');
      expect(labelRule.when({})).toBe(true);
      expect(labelRule.when({ label: '' })).toBe(true);
      expect(labelRule.when({ label: 'You' })).toBe(false);
      expect(setCustomBBox).toHaveBeenCalled();
      expect(screen.getByTestId('onboarding-graph-canvas').className).toMatch(
        /pointer-events-none/
      );
    });

    it('never creates sigma at zero width', async () => {
      width = 0;
      render(<OnboardingGraphPane graph={stateOf(graphOf(4), 300)} />);
      await canvas();
      expect(screen.getByTestId('onboarding-graph-canvas')).toBeInTheDocument();
      expect(sigmaInstances).toHaveLength(0);
    });

    it('draws kinds in `kind` (never `type`), labels only organisations and "You", organisations ≥1.5×', async () => {
      render(<OnboardingGraphPane graph={stateOf(graphOf(4, 2), 0)} />);
      await canvas();
      const { graph } = lastSigma();
      graph.forEachNode((id, attributes) => {
        expect(attributes.type).toBeUndefined();
        expect(attributes.hidden).toBeUndefined();
        if (attributes.kind === 'contact') {
          expect(attributes.label).toBeUndefined();
          expect(attributes.size).toBe(CONTACT_SIZE);
        }
        if (attributes.kind === 'organisation') {
          expect(attributes.label).toMatch(/^Org /);
          expect(attributes.size).toBeGreaterThanOrEqual(CONTACT_SIZE * 1.5);
        }
      });
      expect(graph.getNodeAttribute(YOU_NODE_ID, 'label')).toBe('You');
      // c3 has no organisation: joined to "You", as is every organisation.
      expect(graph.hasEdge(`${YOU_NODE_ID}->c3`)).toBe(true);
      expect(graph.hasEdge(`${YOU_NODE_ID}->o0`)).toBe(true);
      expect(graph.hasEdge('c0->o0')).toBe(true);
    });

    it('draws the navy ring around "You" in light only', async () => {
      const { unmount } = render(
        <OnboardingGraphPane graph={stateOf(graphOf(2), 0)} />
      );
      await canvas();
      expect(lastSigma().graph.hasNode(YOU_RING_NODE_ID)).toBe(true);
      unmount();

      document.documentElement.classList.add('dark');
      previous = null;
      layoutState = createLayoutState();
      render(<OnboardingGraphPane graph={stateOf(graphOf(2), 0)} />);
      await canvas();
      expect(lastSigma().graph.hasNode(YOU_RING_NODE_ID)).toBe(false);
    });

    it('grows only each batch’s new nodes, in one transition of the batch’s duration', async () => {
      const { rerender } = render(
        <OnboardingGraphPane graph={stateOf(graphOf(3), 300)} />
      );
      await canvas();
      expect(mockAnimateNodes).toHaveBeenCalledTimes(1);
      const [, firstTargets, firstOptions] = mockAnimateNodes.mock.calls[0] as [
        unknown,
        Record<string, { size: number }>,
        { duration: number },
      ];
      expect(firstOptions.duration).toBe(300);
      expect(Object.keys(firstTargets)).toEqual(
        expect.arrayContaining(['c0', 'c1', 'c2', YOU_NODE_ID])
      );
      // New nodes start at size 0 and grow to their final size.
      expect(lastSigma().graph.getNodeAttribute('c0', 'size')).toBe(0);

      rerender(<OnboardingGraphPane graph={stateOf(graphOf(5), 300)} />);
      expect(mockAnimateNodes).toHaveBeenCalledTimes(2);
      const [, secondTargets] = mockAnimateNodes.mock.calls[1] as [
        unknown,
        Record<string, { size: number }>,
      ];
      expect(Object.keys(secondTargets).sort()).toEqual(['c3', 'c4']);
      // The previous grow was snapped to its final size.
      expect(lastSigma().graph.getNodeAttribute('c0', 'size')).toBe(
        CONTACT_SIZE
      );
      expect(sigmaInstances).toHaveLength(1);
    });

    it('drops a label from a node whose spec no longer has one', async () => {
      const { rerender } = render(
        <OnboardingGraphPane graph={stateOf(graphOf(4, 2), 0)} />
      );
      await canvas();
      expect(lastSigma().graph.getNodeAttribute('o0', 'label')).toBe('Org 0');
      const renamed = graphOf(4, 2);
      renamed.organisations[0] = { id: 'o0', name: '' };
      rerender(<OnboardingGraphPane graph={stateOf(renamed, 0)} />);
      expect(lastSigma().graph.hasNodeAttribute('o0', 'label')).toBe(false);
    });

    it('keeps the placeholder when sigma cannot start', async () => {
      sigmaThrows = true;
      render(<OnboardingGraphPane graph={stateOf(graphOf(3), 0)} />);
      expect(
        await screen.findByTestId('onboarding-graph-placeholder')
      ).toBeInTheDocument();
      expect(screen.queryByTestId('onboarding-graph-canvas')).toBeNull();
    });

    it('applies a batch without transition in one step', async () => {
      render(<OnboardingGraphPane graph={stateOf(graphOf(3), 0)} />);
      await canvas();
      expect(mockAnimateNodes).not.toHaveBeenCalled();
      expect(lastSigma().graph.getNodeAttribute('c0', 'size')).toBe(
        CONTACT_SIZE
      );
    });

    it('kills sigma on the switch back to the placeholder and on unmount', async () => {
      const { rerender, unmount } = render(
        <OnboardingGraphPane graph={stateOf(graphOf(3), 0)} />
      );
      await canvas();
      const first = lastSigma();
      rerender(<OnboardingGraphPane graph={stateOf(graphOf(0), 0)} />);
      expect(first.kill).toHaveBeenCalledTimes(1);
      expect(
        screen.getByTestId('onboarding-graph-placeholder')
      ).toBeInTheDocument();

      rerender(<OnboardingGraphPane graph={stateOf(graphOf(2), 0)} />);
      await canvas();
      const second = lastSigma();
      expect(second).not.toBe(first);
      unmount();
      expect(second.kill).toHaveBeenCalledTimes(1);
    });
  });

  describe('helpers (Story 93.8)', () => {
    it('placeholder with no contacts: two pills, each joined to You by a solid edge, nothing focusable', () => {
      render(
        <OnboardingGraphPane
          graph={stateOf(graphOf(0))}
          helpers={BOTH_HELPERS}
        />
      );
      const placeholder = screen.getByTestId('onboarding-graph-placeholder');
      for (const id of ['assistant', 'localAi']) {
        const edge = screen.getByTestId(`onboarding-graph-helper-edge-${id}`);
        expect(placeholder).toContainElement(edge);
        // Solid, like the real graph's edges (never orange).
        expect(edge.closest('[stroke-dasharray]')).toBeNull();
        expect(edge.closest('g')).toHaveAttribute(
          'stroke',
          'var(--setup-graph-edge)'
        );
        expect(Number(edge.getAttribute('x1'))).toBe(300);
        expect(Number(edge.getAttribute('y1'))).toBe(310);
      }
      const assistant = screen.getByTestId('onboarding-graph-helper-assistant');
      expect(assistant).toHaveTextContent('Claude Desktop');
      expect(
        screen.getByTestId('onboarding-graph-helper-localAi')
      ).toHaveTextContent('Ollama');
      const pills = screen.getByTestId('onboarding-graph-helpers');
      expect(pills).toHaveAttribute('aria-hidden', 'true');
      expect(pills.querySelectorAll(FOCUSABLE)).toHaveLength(0);
      // Never truncated: no wrap, no ellipsis, no max width.
      expect(assistant.className).toMatch(/whitespace-nowrap/);
      expect(assistant.className).not.toMatch(/truncate|max-w|text-ellipsis/);
      expect(assistant.className).toMatch(/border-setup-accent-orange/);
      expect(assistant.className).toMatch(/dark:shadow-none/);
      expect(screen.getByTestId('onboarding-graph-captions')).toHaveTextContent(
        'Waiting for contactsClaude Desktop is connected.Local AI is ready, using qwen3.5:4b-q4_K_M.'
      );
      // The caption is not a live region.
      expect(
        region().querySelectorAll('[aria-live], [role="status"]')
      ).toHaveLength(0);
    });

    it('no helpers: no pill, no helper edge, caption unchanged', () => {
      render(<OnboardingGraphPane graph={stateOf(graphOf(0))} />);
      expect(screen.queryByTestId('onboarding-graph-helpers')).toBeNull();
      expect(
        document.querySelector('[data-testid^="onboarding-graph-helper-edge"]')
      ).toBeNull();
      expect(screen.getByTestId('onboarding-graph-captions')).toHaveTextContent(
        /^Waiting for contacts$/
      );
    });

    it('canvas: anchors of kind `helper` (no label, never hidden, no grow) joined to You; pills placed on afterRender', async () => {
      render(
        <OnboardingGraphPane
          graph={stateOf(graphOf(3, 1), 300)}
          helpers={BOTH_HELPERS}
        />
      );
      await canvas();
      const { graph, listeners } = lastSigma();
      for (const id of ['assistant', 'localAi']) {
        const anchor = helperAnchorId(id);
        const attributes = graph.getNodeAttributes(anchor);
        expect(attributes.kind).toBe('helper');
        expect(attributes.type).toBeUndefined();
        expect(attributes.label).toBeUndefined();
        expect(attributes.hidden).toBeUndefined();
        expect(attributes.size).toBeGreaterThan(0);
        expect(attributes).toMatchObject(helperPoint(id));
        expect(graph.hasEdge(`${YOU_NODE_ID}->${anchor}`)).toBe(true);
        expect(
          graph.getEdgeAttribute(`${YOU_NODE_ID}->${anchor}`, 'color')
        ).toBe(graph.getEdgeAttribute(`${YOU_NODE_ID}->o0`, 'color'));
      }
      const [, targets] = mockAnimateNodes.mock.calls[0] as [
        unknown,
        Record<string, unknown>,
      ];
      expect(Object.keys(targets)).not.toContain(helperAnchorId('assistant'));

      const pill = await screen.findByTestId(
        'onboarding-graph-helper-assistant'
      );
      pill.style.left = '0px';
      listeners.get('afterRender')?.();
      const point = helperPoint('assistant');
      expect(pill.style.left).toBe(`${300 + point.x}px`);
      expect(pill.style.top).toBe(`${300 - point.y}px`);
    });

    it('canvas: a helper removed drops its anchor and edge', async () => {
      const graphState = stateOf(graphOf(3), 0);
      const { rerender } = render(
        <OnboardingGraphPane graph={graphState} helpers={BOTH_HELPERS} />
      );
      await canvas();
      rerender(
        <OnboardingGraphPane
          graph={graphState}
          helpers={{ nodes: [BOTH_HELPERS.nodes[1]], sentences: [] }}
        />
      );
      const { graph } = lastSigma();
      expect(graph.hasNode(helperAnchorId('assistant'))).toBe(false);
      expect(graph.hasNode(helperAnchorId('localAi'))).toBe(true);
      expect(
        screen.queryByTestId('onboarding-graph-helper-assistant')
      ).toBeNull();
    });

    it('placeholder: each pill is centred on its edge end, through the meet scale and letterbox', () => {
      const rect = vi
        .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
        .mockReturnValue({
          width: 400,
          height: 620,
          x: 0,
          y: 0,
          top: 0,
          left: 0,
          right: 400,
          bottom: 620,
          toJSON: () => ({}),
        } as DOMRect);
      try {
        render(
          <OnboardingGraphPane
            graph={stateOf(graphOf(0))}
            helpers={BOTH_HELPERS}
          />
        );
        // 400×620 wrapper, 600×620 viewBox: scale 2/3, letterboxed vertically.
        const scale = Math.min(400 / 600, 620 / 620);
        const offsetX = (400 - 600 * scale) / 2;
        const offsetY = (620 - 620 * scale) / 2;
        for (const id of ['assistant', 'localAi']) {
          const edge = screen.getByTestId(`onboarding-graph-helper-edge-${id}`);
          const pill = screen.getByTestId(`onboarding-graph-helper-${id}`);
          expect(Number.parseFloat(pill.style.left)).toBeCloseTo(
            offsetX + Number(edge.getAttribute('x2')) * scale
          );
          expect(Number.parseFloat(pill.style.top)).toBeCloseTo(
            offsetY + Number(edge.getAttribute('y2')) * scale
          );
        }
      } finally {
        rect.mockRestore();
      }
    });

    it('no WebGL: the placeholder fallback still draws both pills and their solid edges', async () => {
      sigmaThrows = true;
      render(
        <OnboardingGraphPane
          graph={stateOf(graphOf(3), 0)}
          helpers={BOTH_HELPERS}
        />
      );
      const placeholder = await screen.findByTestId(
        'onboarding-graph-placeholder'
      );
      for (const id of ['assistant', 'localAi']) {
        const edge = screen.getByTestId(`onboarding-graph-helper-edge-${id}`);
        expect(placeholder).toContainElement(edge);
        expect(edge.closest('[stroke-dasharray]')).toBeNull();
      }
      expect(
        screen.getByTestId('onboarding-graph-helper-assistant')
      ).toHaveTextContent('Claude Desktop');
      expect(
        screen.getByTestId('onboarding-graph-helper-localAi')
      ).toHaveTextContent('Ollama');
    });
  });

  describe('placePill', () => {
    const sized = <T extends HTMLElement>(
      element: T,
      sizes: Record<string, number>
    ): T => {
      for (const [key, value] of Object.entries(sizes)) {
        Object.defineProperty(element, key, {
          configurable: true,
          value,
        });
      }
      return element;
    };

    const setUp = (overlaySize: { width: number; height: number }) => {
      const overlay = sized(document.createElement('div'), {
        clientWidth: overlaySize.width,
        clientHeight: overlaySize.height,
      });
      const pill = sized(document.createElement('span'), {
        offsetWidth: 120,
        offsetHeight: 24,
      });
      overlay.appendChild(pill);
      return pill;
    };

    it('keeps the whole pill inside the overlay near an edge', () => {
      const pill = setUp({ width: 500, height: 400 });
      placePill(pill, { x: 480, y: 5 });
      expect(pill.style.left).toBe('440px');
      expect(pill.style.top).toBe('12px');
      placePill(pill, { x: 10, y: 395 });
      expect(pill.style.left).toBe('60px');
      expect(pill.style.top).toBe('388px');
    });

    it('leaves a point well inside the overlay as is', () => {
      const pill = setUp({ width: 500, height: 400 });
      placePill(pill, { x: 250, y: 200 });
      expect(pill.style.left).toBe('250px');
      expect(pill.style.top).toBe('200px');
    });

    it('centres a pill wider than the overlay', () => {
      const pill = setUp({ width: 100, height: 400 });
      placePill(pill, { x: 90, y: 200 });
      expect(pill.style.left).toBe('50px');
    });

    it('uses the raw point while the overlay is unmeasured', () => {
      const pill = setUp({ width: 0, height: 0 });
      placePill(pill, { x: 480, y: 5 });
      expect(pill.style.left).toBe('480px');
      expect(pill.style.top).toBe('5px');
    });
  });
});
