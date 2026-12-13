// SPDX-License-Identifier: EUPL-1.2
/**
 * Pure `nodeReducer` helpers for `SigmaGraphCanvas` — extracted (mirroring
 * `sigmaFocusControls.ts`) to keep the canvas within its ESLint `max-lines`
 * budget and make these visibility rules unit-testable against plain
 * graphology graphs. Sigma/graphology are imported **type-only**, so this
 * module carries no runtime dependency on either.
 */

import type { NodeDisplayData } from 'sigma/types';
import type { MultiGraph } from 'graphology';
import {
  isHiddenUnderIsolate,
  type IsolateState,
} from '../../hooks/domain/useGraphModel.helpers';

/**
 * True if `nodeId` has at least one visible edge that is NOT a former-
 * employment `works_at` edge. Used by the "show past employment" toggle
 * (Story 61.1, AC6) to hide contacts left orphaned once past-employment
 * edges are filtered out — extracted from `nodeReducer` to keep its
 * cognitive complexity within the project's ESLint budget.
 */
export function hasVisibleNonFormerEmploymentEdge(
  graph: MultiGraph,
  nodeId: string
): boolean {
  let found = false;
  graph.forEachEdge(nodeId, (_edge, edgeAttrs) => {
    if (found || edgeAttrs.hidden) return;
    const isFormerEmployment =
      edgeAttrs.relationType === 'works_at' && edgeAttrs.isCurrent === false;
    if (!isFormerEmployment) found = true;
  });
  return found;
}

/**
 * Isolate overlay (click-to-isolate) early-return for `nodeReducer` — mutates
 * `res` in place and reports whether it applied, so the reducer can `return
 * res` immediately. Extracted (mirrors `hasVisibleNonFormerEmploymentEdge`
 * above) to keep `nodeReducer`'s own cognitive complexity within budget;
 * `isHiddenUnderIsolate` stays the single source of truth for the predicate.
 */
export function applyIsolateOverride(
  isolateState: IsolateState,
  res: Partial<NodeDisplayData>
): boolean {
  if (isolateState !== 'in' && isolateState !== 'out') return false;
  const hidden = isHiddenUnderIsolate(isolateState, false);
  res.visibility = hidden ? 'hidden' : 'visible';
  if (hidden) res.label = '';
  return true;
}
