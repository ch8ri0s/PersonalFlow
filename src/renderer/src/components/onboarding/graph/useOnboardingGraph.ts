// SPDX-License-Identifier: EUPL-1.2
/**
 * useOnboardingGraph — the onboarding frame's one graph read (Story 93.2).
 *
 * Fetches the compact snapshot from `kg:relation:getOnboardingGraph` on mount
 * and again (at most every 333ms) on every `kg:change` for contacts, organisations and generic
 * entities (relation writes announce their endpoint entities, AD-28), so the
 * pane never polls. One fetch is in flight and at most one is queued; the
 * latest wins. A failed fetch keeps the last snapshot.
 *
 * Fetched snapshots pass through the apply gate (at most every 333ms, 1000ms
 * with reduced motion); each applied batch is sampled, laid out against every
 * position assigned so far and stamped with its grow transition. When the
 * reduced-motion preference flips, the new gate receives any snapshot the old
 * one was still holding.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { relationDirectClient } from '../../../ipc/clients';
import { dataService } from '../../../services/UnifiedDataService';
import type { SubscribableEntityType } from '../../../services/UnifiedDataService';
import type { OnboardingGraphView } from '../../../types/kg-api-core';
import { logger } from '../../../utils/logger';
import {
  APPLY_INTERVAL_MS,
  APPLY_INTERVAL_REDUCED_MS,
  createApplyGate,
  transitionFor,
  type ApplyGate,
  type Schedule,
} from './onboardingGraphThrottle';
import {
  createLayoutState,
  layout,
  selectDrawn,
  type DrawnGraph,
  type LayoutState,
  type Point,
} from './onboardingGraphModel';
import { REDUCED_MOTION_QUERY, useMediaQuery } from './useMediaQuery';

/** The `kg:change` types that can change what the pane draws. */
export const ONBOARDING_GRAPH_CHANGE_TYPES: readonly SubscribableEntityType[] =
  ['contact', 'company', 'entity'];

export interface OnboardingGraphState {
  /** The last applied snapshot; null until the first fetch lands. */
  snapshot: OnboardingGraphView | null;
  /** What is drawn from it; null until the first fetch lands. */
  drawn: DrawnGraph | null;
  /** Positions of every drawn node and "You". */
  positions: ReadonlyMap<string, Point>;
  /** This batch's grow transition in ms; 0 means it appears in one step. */
  transition: number;
  /** Increments on every applied batch. */
  batch: number;
}

const INITIAL_STATE: OnboardingGraphState = {
  snapshot: null,
  drawn: null,
  positions: new Map(),
  transition: 0,
  batch: 0,
};

const scheduleTimeout: Schedule = (fn, delayMs) => {
  const timer = setTimeout(fn, delayMs);
  return () => clearTimeout(timer);
};

/** Fetch on demand: one in flight, one queued, latest wins. */
function createFetcher(onSnapshot: (snapshot: OnboardingGraphView) => void) {
  let disposed = false;
  let inFlight = false;
  let queued = false;

  const run = async (): Promise<void> => {
    inFlight = true;
    try {
      const result = await relationDirectClient.getOnboardingGraph({});
      if (disposed) return;
      if (result.success && result.data) onSnapshot(result.data);
      else
        logger.warn(
          'Onboarding graph fetch failed; keeping the last snapshot',
          {
            error: result.error,
            code: result.code,
          }
        );
    } catch (error) {
      logger.warn('Onboarding graph fetch threw; keeping the last snapshot', {
        error: error instanceof Error ? error.message : String(error),
      });
    } finally {
      inFlight = false;
      if (!disposed && queued) {
        queued = false;
        void run();
      }
    }
  };

  return {
    request: () => {
      if (disposed) return;
      if (inFlight) queued = true;
      else void run();
    },
    dispose: () => {
      disposed = true;
      queued = false;
    },
  };
}

export function useOnboardingGraph(): OnboardingGraphState {
  const reducedMotion = useMediaQuery(REDUCED_MOTION_QUERY);
  const reducedMotionRef = useRef(reducedMotion);
  reducedMotionRef.current = reducedMotion;
  const [state, setState] = useState<OnboardingGraphState>(INITIAL_STATE);
  const layoutStateRef = useRef<LayoutState>(createLayoutState());
  /** Set once, on the first batch with a contact; never reset. */
  const firstContactAtRef = useRef<number | null>(null);
  const gateRef = useRef<ApplyGate<OnboardingGraphView> | null>(null);
  const lastOfferedRef = useRef<OnboardingGraphView | null>(null);
  const lastAppliedRef = useRef<OnboardingGraphView | null>(null);

  const apply = useCallback((snapshot: OnboardingGraphView) => {
    lastAppliedRef.current = snapshot;
    const now = Date.now();
    const drawn = selectDrawn(snapshot);
    const { positions, state: layoutState } = layout(
      drawn,
      layoutStateRef.current
    );
    layoutStateRef.current = layoutState;
    if (drawn.contacts.length > 0) firstContactAtRef.current ??= now;
    const transition = transitionFor({
      firstContactAt: firstContactAtRef.current,
      now,
      reducedMotion: reducedMotionRef.current,
    });
    setState((previous) => ({
      snapshot,
      drawn,
      positions,
      transition,
      batch: previous.batch + 1,
    }));
  }, []);

  // The gate first: the fetch effect below offers into whichever is current.
  useEffect(() => {
    const gate = createApplyGate<OnboardingGraphView>({
      minIntervalMs: reducedMotion
        ? APPLY_INTERVAL_REDUCED_MS
        : APPLY_INTERVAL_MS,
      now: Date.now,
      schedule: scheduleTimeout,
      apply,
    });
    gateRef.current = gate;
    // A snapshot the previous gate was still holding is not lost.
    const pending = lastOfferedRef.current;
    if (pending && pending !== lastAppliedRef.current) gate.offer(pending);
    return () => {
      gate.dispose();
      if (gateRef.current === gate) gateRef.current = null;
    };
  }, [reducedMotion, apply]);

  useEffect(() => {
    const fetcher = createFetcher((snapshot) => {
      lastOfferedRef.current = snapshot;
      gateRef.current?.offer(snapshot);
    });
    // Fetches start at most every 333ms, the redraw cap: a long sync never
    // asks for more snapshots than the pane can apply (and stays well under
    // the channel's rate limit). The gate also folds one subscription flush,
    // which delivers one call per entity type, into a single request.
    const requestGate = createApplyGate<null>({
      minIntervalMs: APPLY_INTERVAL_MS,
      now: Date.now,
      schedule: scheduleTimeout,
      apply: () => fetcher.request(),
    });
    let requested = false;
    const onChange = () => {
      if (requested) return;
      requested = true;
      globalThis.queueMicrotask(() => {
        requested = false;
        requestGate.offer(null);
      });
    };
    requestGate.offer(null);
    const unsubscribes = ONBOARDING_GRAPH_CHANGE_TYPES.map((entityType) =>
      dataService.subscribe(entityType, onChange)
    );
    return () => {
      requestGate.dispose();
      fetcher.dispose();
      unsubscribes.forEach((unsubscribe) => unsubscribe());
    };
  }, []);

  return state;
}
