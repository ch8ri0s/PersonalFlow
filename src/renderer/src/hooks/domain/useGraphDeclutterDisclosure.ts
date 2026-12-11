// SPDX-License-Identifier: EUPL-1.2
/**
 * useGraphDeclutterDisclosure — the two questions Story 61.5 asks about a
 * decluttered graph, kept deliberately separate because they have different
 * answers and different sources:
 *
 * - **the decision** ("did the policy leave anything to draw?") is derived from
 *   the *graphology* survivor tally the policy itself writes, which exists
 *   whether or not a renderer is mounted. Sourcing it from Sigma would make
 *   `'mode'` a permanent latch: Sigma can only be measured while the canvas is
 *   mounted, and the decision is what unmounts the canvas.
 * - **the chip counts** ("what is not on screen right now?") are pulled from
 *   Sigma through `countHiddenSeedsByType`, so render-layer hides (legend,
 *   relation filter, past-employment toggle) are included.
 *
 * Extracted from `KnowledgeGraphView` for the 500-line `check:components` cap.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import type React from 'react';
import type {
  GraphFilterOptions,
  DeclutterMirrorSummary,
} from './useGraphModel';
import type { GraphNodeMode } from './useGraphModel.positionCache';
import type { SigmaNodeAttributes } from './useGraphSeed';
import {
  countSeedsByRole,
  decideGraphEmptyState,
  getDeclutterPolicy,
  type GraphEmptyDecision,
} from './graphDeclutterPolicy';

/**
 * Structural subset of `SigmaCameraControls` this hook drives — declared here
 * rather than imported so `hooks/domain` keeps no edge to the component layer
 * (the same discipline `useFocusCamera` follows).
 */
export interface HiddenSeedCounter {
  countHiddenSeedsByType: () => Record<string, number>;
}

/**
 * The shell to render AND the mode it was decided for, held together.
 *
 * `mode` is NOT necessarily the live mode: an empty state that is sticky across
 * a mode switch must keep its own title and CTA, or leaving Tag mode relabels
 * the card "No companies to show — Import from LinkedIn" before a single
 * company has been fetched, and a user who clicks that CTA acts on a state that
 * never existed.
 */
export interface GraphEmptyStateDecision {
  state: GraphEmptyDecision;
  mode: GraphNodeMode;
}

/** Off-screen seed counts for the disclosure chip. */
export interface GraphHiddenCounts {
  hiddenContactCount: number;
  hiddenHubCount: number;
}

export interface UseGraphDeclutterDisclosureOptions {
  /** The mode currently being rendered. */
  mode: GraphNodeMode;
  seedNodes: readonly SigmaNodeAttributes[];
  /** The mode `seedNodes` were fetched for; `null` before the first success. */
  seedNodesMode: GraphNodeMode | null;
  /** `useGraphSeed`'s error — a backend failure is never an empty database. */
  seedError: string | null;
  /** `useGraphSeed`'s `isLoading` — holds the error shell during a Retry. */
  seedLoading?: boolean;
  /** True for the focused-entity 2-hop network (never decluttered). */
  isFocusedNetwork: boolean;
  /** Survivor tally written by the policy, via the graph mirror state. */
  declutter: DeclutterMirrorSummary | null;
  /** Bumped on every input to the three hide layers — re-reads the chip counts. */
  graphRevision: number;
  cameraRef: React.MutableRefObject<HiddenSeedCounter | null>;
  /** The filters actually in force; drives honest reason attribution. */
  filterOptions?: GraphFilterOptions;
}

export interface UseGraphDeclutterDisclosureResult {
  emptyDecision: GraphEmptyStateDecision;
  hiddenCounts: GraphHiddenCounts;
  /** True when a render-layer filter is also narrowing the view. */
  filtersActive: boolean;
}

/**
 * Is a render-layer filter narrowing the view beyond the mode's own topology?
 *
 * A relation filter that still contains the mode's own hub relation does NOT
 * count: the shell derives that filter *from the mode* (`GraphModeCanvas` maps
 * `tagLinked → ['tagged_with']`), so treating it as a user-applied narrowing
 * would make the neutral copy permanent and the per-mode remedy CTA
 * unreachable.
 */
export function areRenderFiltersActive(
  mode: GraphNodeMode,
  filterOptions?: GraphFilterOptions
): boolean {
  if (!filterOptions) return false;
  const { hubRelationType } = getDeclutterPolicy(mode);
  const relations = filterOptions.filterByRelationType;
  if (
    relations !== undefined &&
    relations.length > 0 &&
    !relations.includes(hubRelationType)
  ) {
    return true;
  }
  if (filterOptions.showOnlyCurrentEmployment === true) return true;
  return false;
}

/** A survivor tally that is usable for a decision about `mode`, or `null`. */
function usableSummary(
  declutter: DeclutterMirrorSummary | null,
  mode: GraphNodeMode
): DeclutterMirrorSummary | null {
  if (declutter === null) return null;
  if (declutter.mode !== mode) return null;
  // An empty state is a claim about the user's data and may only be made from
  // a complete graph: a failed or truncated seed-EDGE fetch makes every tag
  // look like a zero-contact tag and every contact look employer-less.
  if (!declutter.edgesComplete) return null;
  if (declutter.isFocusedNetwork) return null;
  return declutter;
}

function canvasDecision(mode: GraphNodeMode): GraphEmptyStateDecision {
  return { state: 'canvas', mode };
}

interface DecisionInputs {
  mode: GraphNodeMode;
  seedNodes: readonly SigmaNodeAttributes[];
  seedNodesMode: GraphNodeMode | null;
  seedError: string | null;
  /** A seed load is in flight (`useGraphSeed`'s `isLoading`). */
  seedLoading?: boolean;
  isFocusedNetwork: boolean;
  declutter: DeclutterMirrorSummary | null;
  /** True when an input that could change the outcome just changed. */
  rearmed: boolean;
}

/**
 * The error shell's decision, or `null` when it does not apply.
 *
 * A backend failure is not "you have no data": it gets its own shell with a
 * Retry (DW-79), not the empty canvas. `useGraphSeed` only sets the error on
 * a failed first LOAD — a failed refresh keeps the graph on screen. Retry
 * clears the error before the load lands, so the shell is held while that
 * load is in flight, rather than mounting an empty canvas that flashes back
 * to the error if the retry fails too.
 */
function errorDecision(
  held: GraphEmptyStateDecision,
  mode: GraphNodeMode,
  seedError: string | null,
  seedLoading: boolean
): GraphEmptyStateDecision | null {
  if (seedError !== null) {
    return held.state === 'error' && held.mode === mode
      ? held
      : { state: 'error', mode };
  }
  if (held.state === 'error' && seedLoading) return held;
  return null;
}

/**
 * The `'generic'` decision, or `null` when it does not apply (Story 90.8).
 *
 * No contact at all is a claim about the seeds alone, so it needs no survivor
 * tally — and none ever arrives for an empty seed set: `useGraphModel` skips
 * seed-edge population, so the declutter policy never runs and the summary
 * stays `null`. Judged only once this mode's seeds have landed and no load is
 * in flight.
 */
function noContactsDecision(
  base: GraphEmptyStateDecision,
  {
    mode,
    seedNodes,
    seedNodesMode,
    seedLoading,
  }: Pick<DecisionInputs, 'mode' | 'seedNodes' | 'seedNodesMode'> & {
    seedLoading: boolean;
  }
): GraphEmptyStateDecision | null {
  if (seedNodesMode !== mode || seedLoading) return null;
  if (countSeedsByRole(seedNodes, mode).contactSeedCount > 0) return null;
  return base.state === 'generic' && base.mode === mode
    ? base
    : { state: 'generic', mode };
}

/**
 * The next decision, given the currently held one. Pure, so the whole gating
 * story is testable without a renderer.
 */
export function nextEmptyDecision(
  held: GraphEmptyStateDecision,
  {
    mode,
    seedNodes,
    seedNodesMode,
    seedError,
    seedLoading = false,
    isFocusedNetwork,
    declutter,
    rearmed,
  }: DecisionInputs
): GraphEmptyStateDecision {
  // A failed load gets the error shell first — for a focused ego network too
  // (DW-322), where `seedError` / `seedLoading` are the focused load's.
  const failed = errorDecision(held, mode, seedError, seedLoading);
  if (failed !== null) return failed;

  // A focused ego network is curated, not a mode topology — never empty.
  if (isFocusedNetwork) {
    return held.state === 'canvas' && held.mode === mode
      ? held
      : canvasDecision(mode);
  }

  // The error has cleared (Retry) and the load landed: the canvas is unmounted behind the error
  // shell, so nothing can refresh the survivor tally until it mounts again.
  // Fall back to the canvas and measure from there.
  const base = held.state === 'error' ? canvasDecision(mode) : held;

  // Seeds for the incoming mode have not arrived, or no usable tally exists:
  // hold the previous decision AND the mode it was made for, rather than
  // judging one mode's seeds by another mode's policy. But a held non-canvas
  // decision cannot be refreshed while the canvas is unmounted, so when the
  // inputs change it must fall back to the canvas and be measured again —
  // that is what stops `'mode'` from latching for ever.
  const noContacts = noContactsDecision(base, {
    mode,
    seedNodes,
    seedNodesMode,
    seedLoading,
  });
  if (noContacts !== null) return noContacts;

  const summary = usableSummary(declutter, mode);
  if (seedNodesMode !== mode || summary === null) {
    if (rearmed && base.state !== 'canvas') return canvasDecision(mode);
    return base;
  }

  const { contactSeedCount, hubSeedCount } = countSeedsByRole(seedNodes, mode);
  const state = decideGraphEmptyState({
    contactSeedCount,
    hubSeedCount,
    hubSurvivorCount: summary.hubSurvivorCount,
    contactSurvivorCount: summary.contactSurvivorCount,
  });
  return base.state === state && base.mode === mode ? base : { state, mode };
}

export function useGraphDeclutterDisclosure({
  mode,
  seedNodes,
  seedNodesMode,
  seedError,
  seedLoading = false,
  isFocusedNetwork,
  declutter,
  graphRevision,
  cameraRef,
  filterOptions,
}: UseGraphDeclutterDisclosureOptions): UseGraphDeclutterDisclosureResult {
  const [emptyDecision, setEmptyDecision] = useState<GraphEmptyStateDecision>(
    () => canvasDecision(mode)
  );
  const [hiddenCounts, setHiddenCounts] = useState<GraphHiddenCounts>({
    hiddenContactCount: 0,
    hiddenHubCount: 0,
  });

  /**
   * Previous decision inputs. Any change to them makes a *held* decision
   * unrefreshable while the canvas is unmounted, so a non-canvas decision must
   * fall back to the canvas and be measured again. This is precisely what stops
   * `'mode'` from latching for ever.
   */
  const inputsRef = useRef({ mode, seedNodes, filterOptions });

  useEffect(() => {
    const prev = inputsRef.current;
    const rearmed =
      prev.mode !== mode ||
      prev.seedNodes !== seedNodes ||
      prev.filterOptions !== filterOptions;
    inputsRef.current = { mode, seedNodes, filterOptions };
    const inputs: DecisionInputs = {
      mode,
      seedNodes,
      seedNodesMode,
      seedError,
      seedLoading,
      isFocusedNetwork,
      declutter,
      rearmed,
    };
    setEmptyDecision((held) => nextEmptyDecision(held, inputs));
  }, [
    mode,
    seedNodes,
    seedNodesMode,
    seedError,
    seedLoading,
    isFocusedNetwork,
    declutter,
    filterOptions,
  ]);

  /**
   * Chip counts, read in an EFFECT rather than a render-phase memo: the walk
   * touches every node through `getNodeDisplayData` (a full-graph pass at the
   * 5k-node target), and a memo would read `cameraRef` on the very render the
   * canvas is being unmounted, capturing the previous mode's numbers with
   * nothing scheduled to correct them.
   */
  const { hubEntityType } = getDeclutterPolicy(mode);
  const readCounts = useCallback(() => {
    const counts = cameraRef.current?.countHiddenSeedsByType();
    const next: GraphHiddenCounts = counts
      ? {
          hiddenContactCount: counts['Contact'] ?? 0,
          hiddenHubCount: counts[hubEntityType] ?? 0,
        }
      : { hiddenContactCount: 0, hiddenHubCount: 0 };
    setHiddenCounts((held) =>
      held.hiddenContactCount === next.hiddenContactCount &&
      held.hiddenHubCount === next.hiddenHubCount
        ? held
        : next
    );
  }, [cameraRef, hubEntityType]);

  useEffect(() => {
    readCounts();
    // `emptyDecision` is a dependency so the counts are re-read once the canvas
    // has (re)mounted, not only on the render that unmounted it.
  }, [readCounts, graphRevision, emptyDecision, declutter]);

  return {
    emptyDecision,
    hiddenCounts,
    filtersActive: areRenderFiltersActive(mode, filterOptions),
  };
}
