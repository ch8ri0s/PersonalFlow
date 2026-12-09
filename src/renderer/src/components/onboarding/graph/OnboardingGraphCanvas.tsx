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
 */
import React, { useEffect, useRef, useState } from 'react';
import Graph from 'graphology';
import Sigma from 'sigma';
import { animateNodes } from 'sigma/utils';
import { useContainerWidthReady } from '../../RelationshipGraph/hooks/useContainerWidthReady';
import { useTranslation } from '../../../hooks/app/useTranslation';
import { logger } from '../../../utils/logger';
import type { DrawnGraph, Point } from './onboardingGraphModel';
import { OnboardingGraphPlaceholder } from './OnboardingGraphPlaceholder';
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
}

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
}) => {
  const { t } = useTranslation();
  const containerRef = useRef<HTMLDivElement>(null);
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
      sigma = new Sigma(graph, container, sigmaSettings(palette));
    } catch (error) {
      logger.warn('Onboarding graph: sigma could not start', {
        error: error instanceof Error ? error.message : String(error),
      });
      setFailed(true);
      return undefined;
    }
    pinCamera(sigma);
    setRenderer({ sigma, graph, palette });
    return () => {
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
    });
    if (grow && Object.keys(targets).length > 0) {
      const cancel = animateNodes(graph, targets, {
        duration: transition,
        easing: 'quadraticOut',
      });
      growRef.current = { cancel, targets };
    }
  }, [renderer, batch, drawn, positions, transition, youLabel]);

  if (failed) return <OnboardingGraphPlaceholder />;

  return (
    <div
      ref={containerRef}
      data-testid="onboarding-graph-canvas"
      aria-hidden="true"
      className="pointer-events-none h-full w-full"
    />
  );
};
