// SPDX-License-Identifier: EUPL-1.2
// @vitest-environment happy-dom
/**
 * Unit tests for useGraphDeclutterDisclosure (Story 61.5) — the empty-state
 * decision and the hidden-count chip.
 *
 * This is the one new stateful module from the first two implementation
 * passes with zero direct tests, which is why a focused-network false
 * positive, a seed-error false positive, a circular Sigma-sourced decision,
 * and a stale-counts render-phase read all shipped green (see the spec's
 * Spec Change Log). Every one of those four is covered here explicitly.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import {
  areRenderFiltersActive,
  nextEmptyDecision,
  useGraphDeclutterDisclosure,
  type GraphEmptyStateDecision,
  type HiddenSeedCounter,
} from '../../../src/renderer/src/hooks/domain/useGraphDeclutterDisclosure';
import type { DeclutterMirrorSummary } from '../../../src/renderer/src/hooks/domain/useExpandCollapseGraph';
import type { GraphNodeMode } from '../../../src/renderer/src/hooks/domain/useExpandCollapseGraph.positionCache';
import type { SigmaNodeAttributes } from '../../../src/renderer/src/hooks/domain/useGraphSeed';

function makeSeedNode(entityType: string): SigmaNodeAttributes {
  return {
    id: `${entityType}-${Math.random()}`,
    label: entityType,
    x: 0,
    y: 0,
    size: 10,
    color: '#000',
    entityType,
    isSeed: true,
    hiddenNeighborCount: 0,
    expanded: false,
    loadingNeighbors: false,
  };
}

function makeSummary(
  mode: GraphNodeMode,
  overrides: Partial<DeclutterMirrorSummary> = {}
): DeclutterMirrorSummary {
  return {
    mode,
    hubSurvivorCount: 1,
    contactSurvivorCount: 1,
    edgesComplete: true,
    isFocusedNetwork: false,
    ...overrides,
  };
}

const CANVAS_COMPANY: GraphEmptyStateDecision = {
  state: 'canvas',
  mode: 'workRelationships',
};
const MODE_COMPANY: GraphEmptyStateDecision = {
  state: 'mode',
  mode: 'workRelationships',
};
const GENERIC_COMPANY: GraphEmptyStateDecision = {
  state: 'generic',
  mode: 'workRelationships',
};

describe('areRenderFiltersActive', () => {
  it('is false with no filterOptions at all', () => {
    expect(areRenderFiltersActive('workRelationships', undefined)).toBe(false);
  });

  it('is false when the relation filter only contains the mode’s own hub relation', () => {
    // GraphModeCanvas derives this filter FROM the mode — not user narrowing.
    expect(
      areRenderFiltersActive('workRelationships', {
        filterByRelationType: ['works_at'],
      })
    ).toBe(false);
  });

  it('is true when the relation filter excludes the mode’s hub relation', () => {
    expect(
      areRenderFiltersActive('workRelationships', {
        filterByRelationType: ['tagged_with'],
      })
    ).toBe(true);
  });

  it('is true for showOnlyCurrentEmployment', () => {
    expect(
      areRenderFiltersActive('workRelationships', {
        showOnlyCurrentEmployment: true,
      })
    ).toBe(true);
  });

  it('is true for a job-title filter', () => {
    expect(
      areRenderFiltersActive('workRelationships', {
        filterByJobTitle: 'CTO',
      })
    ).toBe(true);
  });

  it('is true for a company filter', () => {
    expect(
      areRenderFiltersActive('workRelationships', {
        filterByCompany: 'Acme',
      })
    ).toBe(true);
  });

  it('is true for a non-empty tag filter, false for an empty one', () => {
    expect(areRenderFiltersActive('tagLinked', { filterByTag: ['vip'] })).toBe(
      true
    );
    expect(areRenderFiltersActive('tagLinked', { filterByTag: [] })).toBe(
      false
    );
  });
});

describe('nextEmptyDecision', () => {
  it('a focused ego network always reports canvas, never an empty state', () => {
    const decision = nextEmptyDecision(MODE_COMPANY, {
      mode: 'workRelationships',
      seedNodes: [],
      seedNodesMode: 'workRelationships',
      seedError: null,
      isFocusedNetwork: true,
      declutter: null,
      rearmed: false,
    });
    expect(decision).toEqual(CANVAS_COMPANY);
  });

  it('a seed-fetch error never produces the generic empty state', () => {
    const decision = nextEmptyDecision(GENERIC_COMPANY, {
      mode: 'workRelationships',
      seedNodes: [],
      seedNodesMode: 'workRelationships',
      seedError: 'network down',
      isFocusedNetwork: false,
      declutter: null,
      rearmed: false,
    });
    expect(decision).toEqual(CANVAS_COMPANY);
  });

  it('holds the previous decision when seeds for the new mode have not arrived yet', () => {
    const held: GraphEmptyStateDecision = {
      state: 'canvas',
      mode: 'workRelationships',
    };
    const decision = nextEmptyDecision(held, {
      mode: 'tagLinked', // mode just switched
      seedNodes: [],
      seedNodesMode: 'workRelationships', // stale — old mode's seeds
      seedError: null,
      isFocusedNetwork: false,
      declutter: null,
      rearmed: false,
    });
    // Not yet re-derived for tagLinked — holds the OLD decision verbatim.
    expect(decision).toBe(held);
  });

  it('falls back to canvas (does not latch) when a held non-canvas decision cannot be refreshed and inputs just changed', () => {
    const held: GraphEmptyStateDecision = {
      state: 'mode',
      mode: 'workRelationships',
    };
    const decision = nextEmptyDecision(held, {
      mode: 'tagLinked',
      seedNodes: [],
      seedNodesMode: 'workRelationships', // still stale
      seedError: null,
      isFocusedNetwork: false,
      declutter: null,
      rearmed: true, // an input just changed
    });
    expect(decision).toEqual({ state: 'canvas', mode: 'tagLinked' });
  });

  it('ignores a declutter summary computed for a different mode', () => {
    const held: GraphEmptyStateDecision = {
      state: 'canvas',
      mode: 'tagLinked',
    };
    const decision = nextEmptyDecision(held, {
      mode: 'tagLinked',
      seedNodes: [makeSeedNode('Tag')],
      seedNodesMode: 'tagLinked',
      seedError: null,
      isFocusedNetwork: false,
      declutter: makeSummary('workRelationships'), // wrong mode
      rearmed: false,
    });
    expect(decision).toBe(held); // no usable summary — holds
  });

  it('treats an incomplete seed-edge fetch as no usable tally (never claims empty from a partial graph)', () => {
    const held: GraphEmptyStateDecision = {
      state: 'canvas',
      mode: 'tagLinked',
    };
    const decision = nextEmptyDecision(held, {
      mode: 'tagLinked',
      seedNodes: [makeSeedNode('Tag')],
      seedNodesMode: 'tagLinked',
      seedError: null,
      isFocusedNetwork: false,
      declutter: makeSummary('tagLinked', { edgesComplete: false }),
      rearmed: false,
    });
    expect(decision).toBe(held);
  });

  it('computes "mode" when seeds exist but nothing survived pruning', () => {
    const held: GraphEmptyStateDecision = {
      state: 'canvas',
      mode: 'tagLinked',
    };
    const seedNodes = Array.from({ length: 30 }, () => makeSeedNode('Tag'));
    const decision = nextEmptyDecision(held, {
      mode: 'tagLinked',
      seedNodes,
      seedNodesMode: 'tagLinked',
      seedError: null,
      isFocusedNetwork: false,
      declutter: makeSummary('tagLinked', {
        hubSurvivorCount: 0, // all 30 single-contact tags pruned
      }),
      rearmed: false,
    });
    expect(decision).toEqual({ state: 'mode', mode: 'tagLinked' });
  });

  it('computes "canvas" when at least one hub survived', () => {
    const held: GraphEmptyStateDecision = {
      state: 'mode',
      mode: 'workRelationships',
    };
    const decision = nextEmptyDecision(held, {
      mode: 'workRelationships',
      seedNodes: [makeSeedNode('Contact'), makeSeedNode('Company')],
      seedNodesMode: 'workRelationships',
      seedError: null,
      isFocusedNetwork: false,
      declutter: makeSummary('workRelationships', { hubSurvivorCount: 1 }),
      rearmed: false,
    });
    expect(decision).toEqual(CANVAS_COMPANY);
  });

  it('returns the SAME object reference when the recomputed decision is unchanged', () => {
    const decision = nextEmptyDecision(CANVAS_COMPANY, {
      mode: 'workRelationships',
      seedNodes: [makeSeedNode('Contact'), makeSeedNode('Company')],
      seedNodesMode: 'workRelationships',
      seedError: null,
      isFocusedNetwork: false,
      declutter: makeSummary('workRelationships', { hubSurvivorCount: 1 }),
      rearmed: false,
    });
    expect(decision).toBe(CANVAS_COMPANY); // identity preserved
  });
});

describe('useGraphDeclutterDisclosure (hook wiring)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  function setup(initial: {
    mode: GraphNodeMode;
    seedNodes?: SigmaNodeAttributes[];
    seedNodesMode?: GraphNodeMode | null;
    seedError?: string | null;
    isFocusedNetwork?: boolean;
    declutter?: DeclutterMirrorSummary | null;
    graphRevision?: number;
  }) {
    const counter: HiddenSeedCounter = {
      countHiddenSeedsByType: vi.fn(() => ({})),
    };
    const cameraRef = { current: null as HiddenSeedCounter | null };

    const view = renderHook(
      (props: typeof initial) =>
        useGraphDeclutterDisclosure({
          mode: props.mode,
          seedNodes: props.seedNodes ?? [],
          seedNodesMode: props.seedNodesMode ?? null,
          seedError: props.seedError ?? null,
          isFocusedNetwork: props.isFocusedNetwork ?? false,
          declutter: props.declutter ?? null,
          graphRevision: props.graphRevision ?? 0,
          cameraRef,
        }),
      { initialProps: initial }
    );

    return { ...view, cameraRef, counter };
  }

  it('mandatory: a focused network never reports an empty state, even with zero seeds', () => {
    const h = setup({
      mode: 'workRelationships',
      seedNodes: [],
      isFocusedNetwork: true,
    });
    expect(h.result.current.emptyDecision.state).toBe('canvas');
  });

  it('mandatory: a seed-fetch error does not produce the generic empty state', () => {
    const h = setup({
      mode: 'workRelationships',
      seedNodes: [],
      seedError: 'ENOTFOUND',
    });
    expect(h.result.current.emptyDecision.state).toBe('canvas');
  });

  it('mandatory: a mode switch does not flip the decision until the new mode’s seeds arrive', () => {
    const h = setup({
      mode: 'workRelationships',
      seedNodes: [makeSeedNode('Company')],
      seedNodesMode: 'workRelationships',
      declutter: makeSummary('workRelationships', { hubSurvivorCount: 1 }),
    });
    expect(h.result.current.emptyDecision).toEqual(CANVAS_COMPANY);

    // Mode flips to tagLinked, but seedNodesMode/declutter are still stale
    // (still describe workRelationships) — the decision must hold, not
    // recompute against the wrong mode's data.
    h.rerender({
      mode: 'tagLinked',
      seedNodes: [makeSeedNode('Company')],
      seedNodesMode: 'workRelationships',
      declutter: makeSummary('workRelationships', { hubSurvivorCount: 1 }),
    });
    expect(h.result.current.emptyDecision.mode).toBe('workRelationships');
    expect(h.result.current.emptyDecision.state).toBe('canvas');

    // Now the new mode's seeds and summary arrive.
    h.rerender({
      mode: 'tagLinked',
      seedNodes: [makeSeedNode('Tag'), makeSeedNode('Tag')],
      seedNodesMode: 'tagLinked',
      declutter: makeSummary('tagLinked', { hubSurvivorCount: 2 }),
    });
    expect(h.result.current.emptyDecision).toEqual({
      state: 'canvas',
      mode: 'tagLinked',
    });
  });

  it('mandatory: hidden counts are re-read once the canvas (re)mounts, not just on the unmounting render', () => {
    const h = setup({ mode: 'workRelationships', graphRevision: 0 });

    // Canvas unmounted: no counter, counts read as zero.
    expect(h.result.current.hiddenCounts).toEqual({
      hiddenContactCount: 0,
      hiddenHubCount: 0,
    });

    // Canvas mounts: cameraRef is populated (a ref mutation alone does not
    // re-render), then a graphRevision bump is the signal a fresh mount
    // produced new counts to read.
    h.cameraRef.current = {
      countHiddenSeedsByType: vi.fn(() => ({ Contact: 3, Company: 1 })),
    };
    h.rerender({ mode: 'workRelationships', graphRevision: 1 });

    expect(h.result.current.hiddenCounts).toEqual({
      hiddenContactCount: 3,
      hiddenHubCount: 1,
    });
  });

  it('counts reset to zero once the canvas unmounts again (cameraRef cleared)', () => {
    const h = setup({ mode: 'workRelationships', graphRevision: 0 });
    h.cameraRef.current = {
      countHiddenSeedsByType: vi.fn(() => ({ Contact: 5 })),
    };
    h.rerender({ mode: 'workRelationships', graphRevision: 1 });
    expect(h.result.current.hiddenCounts.hiddenContactCount).toBe(5);

    h.cameraRef.current = null;
    h.rerender({ mode: 'workRelationships', graphRevision: 2 });
    expect(h.result.current.hiddenCounts).toEqual({
      hiddenContactCount: 0,
      hiddenHubCount: 0,
    });
  });

  it('reads the hub count under the key matching the CURRENT mode’s hub entity type', () => {
    const h = setup({ mode: 'tagLinked', graphRevision: 0 });
    h.cameraRef.current = {
      countHiddenSeedsByType: vi.fn(() => ({ Contact: 2, Tag: 4, Company: 9 })),
    };
    h.rerender({ mode: 'tagLinked', graphRevision: 1 });

    // hubEntityType for tagLinked is 'Tag' — Company's count must not leak in.
    expect(h.result.current.hiddenCounts).toEqual({
      hiddenContactCount: 2,
      hiddenHubCount: 4,
    });
  });

  it('exposes filtersActive from areRenderFiltersActive', () => {
    const counter: HiddenSeedCounter = {
      countHiddenSeedsByType: vi.fn(() => ({})),
    };
    const cameraRef = { current: counter as HiddenSeedCounter | null };
    const { result } = renderHook(() =>
      useGraphDeclutterDisclosure({
        mode: 'workRelationships',
        seedNodes: [],
        seedNodesMode: null,
        seedError: null,
        isFocusedNetwork: false,
        declutter: null,
        graphRevision: 0,
        cameraRef,
        filterOptions: { filterByJobTitle: 'CTO' },
      })
    );
    expect(result.current.filtersActive).toBe(true);
  });
});
