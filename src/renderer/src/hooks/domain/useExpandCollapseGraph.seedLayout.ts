// SPDX-License-Identifier: EUPL-1.2
/**
 * Seed-layout entry points for `useExpandCollapseGraph` (Story 61.2).
 *
 * Split out of the hook because the hook file sits against a hard 700-line
 * ESLint cap, and because neither function touches React — both are plain
 * graph-in / callback-out and are testable without a renderer.
 */

import type { MultiGraph } from 'graphology';
import { logger } from '../../utils/logger';
import {
  countVisibleNodes,
  runForceLayoutOnVisibleNodesChunked,
} from './useExpandCollapseGraph.helpers';
import {
  type GraphNodeMode,
  type GraphPositionCache,
  applyCachedPositions,
  readCachedPositions,
  writeCachedPositions,
} from './useExpandCollapseGraph.positionCache';
import { placeNewNodes } from './useExpandCollapseGraph.carryOver';

/**
 * Run the seed layout for the active mode and call `onSettled` once positions
 * are final.
 *
 * Both modes go through the chunked ForceAtlas2 runner (Story 61.2). Tag
 * mode's old layered Y-band layout existed to stack THREE entity types
 * (Tags / Contacts / Companies); with Companies out of the tag topology its
 * premise is gone, and a re-runnable layered layout contradicts both the
 * position cache and Story 61.3's frozen-position camera.
 *
 * `onLayoutStart` fires ONCE, on the first layout frame — not per frame
 * (PERF-01). The hook used it to `syncMirror` every frame, which walks every
 * node and edge, re-renders the graph host and forces a full Sigma refresh
 * on each of the ~10–20 frames a seed layout takes. Mid-layout only positions
 * change, and Sigma repaints those from graph attribute events on its own; the
 * one early publish is kept so the declutter summary and counts land before
 * the layout converges.
 */
export function runSeedLayoutForMode(
  graph: MultiGraph,
  options: {
    mode: GraphNodeMode;
    onLayoutStart?: () => void;
    onSettled: () => void;
  }
): { cancel: () => void } | null {
  const { mode, onLayoutStart, onSettled } = options;

  if (graph.size === 0) {
    onSettled();
    return null;
  }

  let started = false;
  const onFrame = () => {
    if (started) return;
    started = true;
    onLayoutStart?.();
  };

  // Chunked across animation frames (Story 61.1, AC7) — visible-nodes-only,
  // but spread over frames so the canvas paints seeded positions first
  // instead of blocking the main thread for the whole iteration budget.
  try {
    return runForceLayoutOnVisibleNodesChunked(graph, {
      mode,
      onFrame,
      onComplete: () => {
        logger.debug(
          `ForceAtlas2 seed layout on visible nodes (${countVisibleNodes(graph)} of ${graph.order} total)`
        );
        onSettled();
      },
    });
  } catch (err) {
    logger.error('useExpandCollapseGraph: ForceAtlas2 seed layout failed', {
      error: err instanceof Error ? err.message : String(err),
    });
    onSettled();
    return null;
  }
}

/**
 * Restore the mode's cached positions when the seed signature still matches,
 * otherwise run the layout and cache its result (Story 61.2).
 *
 * Restore-then-finish, never restore-then-return: `onSettled`
 * (`finishSeedPopulation`) is the sole writer of `layoutSettled`, and Story
 * 61.3's focus queue drains on it — skipping it would hang a queued focus
 * click forever.
 *
 * `cacheable` is false for seeds that are not mode-scoped (the focused-entity
 * path): the cache holds one entry per mode, so caching a curated 2-hop
 * network under the default mode would evict the full graph's entry.
 *
 * `carriedNewIds` marks a refresh rebuild (Story 86.5): surviving nodes
 * already hold their live positions, so only the new ones are placed — no
 * layout, and no cache read, which would undo drags — and the result is
 * cached.
 */
export function layoutOrRestoreSeedPositions(
  graph: MultiGraph,
  options: {
    cache: GraphPositionCache;
    cacheable: boolean;
    mode: GraphNodeMode;
    signature: string;
    /** New node ids of a refresh rebuild (see above), or `null`. */
    carriedNewIds?: ReadonlySet<string> | null;
    /** Fires once on the first layout frame; never fires on a cache restore. */
    onLayoutStart?: () => void;
    onSettled: () => void;
  }
): { cancel: () => void } | null {
  const { cache, cacheable, mode, signature, onLayoutStart, onSettled } =
    options;

  if (options.carriedNewIds) {
    placeNewNodes(graph, options.carriedNewIds);
    if (cacheable) writeCachedPositions(cache, mode, signature, graph);
    onSettled();
    return null;
  }

  const cachedPositions = cacheable
    ? readCachedPositions(cache, mode, signature)
    : null;
  if (cachedPositions) {
    applyCachedPositions(graph, cachedPositions);
    onSettled();
    return null;
  }

  return runSeedLayoutForMode(graph, {
    mode,
    onLayoutStart,
    onSettled: () => {
      if (cacheable) writeCachedPositions(cache, mode, signature, graph);
      onSettled();
    },
  });
}
