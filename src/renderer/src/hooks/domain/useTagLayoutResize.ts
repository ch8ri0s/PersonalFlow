// SPDX-License-Identifier: EUPL-1.2
/**
 * useTagLayoutResize — keeps the tag-mode layered layout fitted to the
 * viewport. runLayeredLayout shapes its bounding box to the canvas aspect
 * ratio so the camera's zoom-to-fit fills the screen; when the window
 * resizes that ratio changes, so the layout is re-run (debounced) and
 * layoutVersion bumped so the camera refits to the reshaped bands.
 *
 * Extracted from useExpandCollapseGraph to keep that file under max-lines.
 */
import { useEffect } from 'react';
import type { MutableRefObject } from 'react';
import type { MultiGraph } from 'graphology';
import { runLayeredLayout } from './useExpandCollapseGraph.helpers';
import { logger } from '../../utils/logger';

const RESIZE_DEBOUNCE_MS = 250;

export function useTagLayoutResize(
  graph: MultiGraph,
  filterOptionsRef: MutableRefObject<
    { filterByRelationType?: string[] } | undefined
  >,
  syncMirror: (
    selectedNodeId?: string | null,
    seedEdgesLoaded?: boolean,
    bumpLayout?: boolean
  ) => void
): void {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const onResize = () => {
      const inTagMode =
        filterOptionsRef.current?.filterByRelationType?.includes(
          'tagged_with'
        ) === true;
      if (!inTagMode || graph.order === 0) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        try {
          runLayeredLayout(graph);
          syncMirror(undefined, undefined, true);
        } catch (err) {
          logger.error('useTagLayoutResize: resize re-layout failed', {
            error: err instanceof Error ? err.message : String(err),
          });
        }
      }, RESIZE_DEBOUNCE_MS);
    };
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      if (timer) clearTimeout(timer);
    };
    // filterOptionsRef is a stable ref — intentionally not a dependency.
  }, [graph, syncMirror, filterOptionsRef]);
}
