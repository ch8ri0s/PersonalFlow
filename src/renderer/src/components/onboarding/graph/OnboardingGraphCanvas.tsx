// SPDX-License-Identifier: EUPL-1.2
/**
 * The real graph in the onboarding pane (Story 93.2): one sigma renderer over
 * one graphology graph, fed batch by batch. Each batch grows only its new
 * nodes, in one `animateNodes` transition of the batch's duration (0 = one
 * step). Not interactive: no pointer events, no camera controls, hidden from
 * assistive technology (the pane's text is the equivalent).
 *
 * Sigma is created only once the container has a width, and killed on
 * unmount — which is also the switch back to the placeholder. If sigma
 * cannot start (no WebGL), the placeholder stays instead of an empty canvas.
 *
 * Story 93.8: each helper is an anchor node (`kind: 'helper'`, no label)
 * joined to "You", with an HTML pill over it, moved from `graphToViewport`
 * inside sigma's `afterRender` so it tracks every redraw and resize.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import Graph from 'graphology';
import Sigma, { DEFAULT_STYLES } from 'sigma';
import { animateNodes } from 'sigma/utils';
import { useContainerWidthReady } from '../../RelationshipGraph/hooks/useContainerWidthReady';
import { useTranslation } from '../../../hooks/app/useTranslation';
import { logger } from '../../../utils/logger';
import {
  helperPoint,
  type DrawnGraph,
  type GraphHelper,
  type Point,
} from './onboardingGraphModel';
import { OnboardingGraphPlaceholder } from './OnboardingGraphPlaceholder';
import {
  HELPER_PILL_ATTRIBUTE,
  OnboardingHelperPills,
  placePill,
} from './OnboardingHelperPills';
import {
  pinCamera,
  readPalette,
  sigmaSettings,
  syncGraph,
  type OnboardingGraphPalette,
} from './onboardingGraphSigma';

export interface OnboardingGraphCanvasProps {
  drawn: DrawnGraph;
  positions: ReadonlyMap<string, Point>;
  /** This batch's grow transition in ms; 0 = no transition. */
  transition: number;
  /** Increments per applied batch. */
  batch: number;
  /** Helpers joined to "You" (Story 93.8). */
  helpers?: readonly GraphHelper[];
}

const NO_HELPERS: readonly GraphHelper[] = [];

interface Renderer {
  sigma: Sigma;
  graph: Graph;
  palette: OnboardingGraphPalette;
}

/** A running grow: cancel it and snap its nodes to their final size. */
interface Grow {
  cancel: () => void;
  targets: Record<string, { size: number }>;
}

function finishGrow(graph: Graph, grow: Grow | null): void {
  if (!grow) return;
  grow.cancel();
  for (const [id, { size }] of Object.entries(grow.targets)) {
    if (graph.hasNode(id)) graph.setNodeAttribute(id, 'size', size);
  }
}

export const OnboardingGraphCanvas: React.FC<OnboardingGraphCanvasProps> = ({
  drawn,
  positions,
  transition,
  batch,
  helpers = NO_HELPERS,
}) => {
  const { t } = useTranslation();
  const containerRef = useRef<HTMLDivElement>(null);
  const pillsRef = useRef<HTMLDivElement>(null);
  const widthReady = useContainerWidthReady(containerRef);
  const [renderer, setRenderer] = useState<Renderer | null>(null);
  const [failed, setFailed] = useState(false);
  const growRef = useRef<Grow | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !widthReady) return undefined;
    const graph = new Graph();
    const palette = readPalette(document.documentElement);
    let sigma: Sigma;
    try {
      sigma = new Sigma(
        graph,
        container,
        sigmaSettings(palette, DEFAULT_STYLES)
      );
    } catch (error) {
      logger.warn('Onboarding graph: sigma could not start', {
        error: error instanceof Error ? error.message : String(error),
      });
      setFailed(true);
      return undefined;
    }
    pinCamera(sigma);
    // Pills follow every render: batches, resizes, the pinned camera.
    const placePills = () => {
      const pills = pillsRef.current?.querySelectorAll<HTMLElement>(
        `[${HELPER_PILL_ATTRIBUTE}]`
      );
      pills?.forEach((pill) => {
        const id = pill.getAttribute(HELPER_PILL_ATTRIBUTE) ?? '';
        placePill(pill, sigma.graphToViewport(helperPoint(id)));
      });
    };
    sigma.on('afterRender', placePills);
    setRenderer({ sigma, graph, palette });
    return () => {
      sigma.off('afterRender', placePills);
      growRef.current?.cancel();
      growRef.current = null;
      setRenderer(null);
      sigma.kill();
    };
  }, [widthReady]);

  const youLabel = t('onboarding.graph.you');
  useEffect(() => {
    if (!renderer) return;
    const { graph, palette } = renderer;
    finishGrow(graph, growRef.current);
    growRef.current = null;
    const grow = transition > 0;
    const targets = syncGraph(graph, {
      drawn,
      positions,
      palette,
      youLabel,
      grow,
      helpers,
    });
    if (grow && Object.keys(targets).length > 0) {
      const cancel = animateNodes(graph, targets, {
        duration: transition,
        easing: 'quadraticOut',
      });
      growRef.current = { cancel, targets };
    }
  }, [renderer, batch, drawn, positions, transition, youLabel, helpers]);

  const sigma = renderer?.sigma ?? null;
  const place = useCallback(
    (id: string) => (sigma ? sigma.graphToViewport(helperPoint(id)) : null),
    [sigma]
  );

  if (failed) return <OnboardingGraphPlaceholder helpers={helpers} />;

  return (
    <div className="relative h-full w-full">
      <div
        ref={containerRef}
        data-testid="onboarding-graph-canvas"
        aria-hidden="true"
        className="pointer-events-none h-full w-full"
      />
      {sigma ? (
        <OnboardingHelperPills
          helpers={helpers}
          place={place}
          overlayRef={pillsRef}
        />
      ) : null}
    </div>
  );
};
