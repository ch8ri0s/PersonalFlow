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
}> = [];
const mockAnimateNodes = vi.fn((..._args: unknown[]) => vi.fn());
let sigmaThrows = false;

vi.mock('sigma', () => ({
  default: class MockSigma {
    kill = vi.fn();
    setCustomBBox = vi.fn();
    constructor(graph: Graph, _container: HTMLElement, settings: object) {
      if (sigmaThrows) throw new Error('no WebGL');
      sigmaInstances.push({
        graph,
        settings: settings as Record<string, unknown>,
        kill: this.kill,
        setCustomBBox: this.setCustomBBox,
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
import { YOU_RING_NODE_ID } from '../onboardingGraphSigma';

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
        enableCameraZooming: false,
        enableCameraPanning: false,
        enableCameraRotation: false,
        zIndex: true,
      });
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
});
