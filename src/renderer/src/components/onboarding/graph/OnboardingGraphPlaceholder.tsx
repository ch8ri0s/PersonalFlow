// SPDX-License-Identifier: EUPL-1.2
/**
 * The graph pane before any contact exists (Story 93.2, UX-DR16): the orange
 * "You" node (navy ring in light only) plus empty dashed circles joined by
 * dashed edges. Never sample people. Static SVG, because sigma cannot draw
 * dashes; hidden from assistive technology (the pane's text says "waiting").
 * The "You" label is an HTML span centred over the SVG, so it keeps the
 * label type role's size instead of scaling with the viewBox.
 *
 * Story 93.8: helpers set up in step 2 are drawn here too (with no contacts
 * yet): a solid edge from "You", like the real graph's edges (the
 * placeholder's own edges stay dashed), and the same HTML pill as the real
 * graph, at the helper's layout slot mapped into the viewBox, so the label
 * keeps its size and is never clipped by an SVG box.
 */
import React, { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from '../../../hooks/app/useTranslation';
import {
  helperPoint,
  LAYOUT_EXTENT,
  type GraphHelper,
  type Point,
} from './onboardingGraphModel';
import { OnboardingHelperPills } from './OnboardingHelperPills';

const WIDTH = 600;
const HEIGHT = 620;
const CENTRE = { x: WIDTH / 2, y: HEIGHT / 2 };

interface Circle {
  id: string;
  x: number;
  y: number;
  r: number;
}

interface Edge {
  id: string;
  from: Circle;
  to: Circle;
}

const HUB_COUNT = 6;
const HUB_RING = 170;
const LEAF_RING = 62;
const LEAVES_PER_HUB = [5, 4, 6, 3, 5, 4];

function around(
  centre: { x: number; y: number },
  radius: number,
  angle: number
) {
  return {
    x: Math.round(centre.x + radius * Math.cos(angle)),
    y: Math.round(centre.y + radius * Math.sin(angle)),
  };
}

/** A fixed, hand-tuned shape: six dashed hubs, each with a few dashed leaves. */
function buildShape(): { circles: Circle[]; edges: Edge[] } {
  const you: Circle = { id: 'you', ...CENTRE, r: 23 };
  const circles: Circle[] = [];
  const edges: Edge[] = [];
  for (let h = 0; h < HUB_COUNT; h += 1) {
    const hubAngle = (h / HUB_COUNT) * 2 * Math.PI - Math.PI / 2 + 0.35;
    const hub: Circle = {
      id: `hub-${h}`,
      ...around(CENTRE, HUB_RING, hubAngle),
      r: 9,
    };
    circles.push(hub);
    edges.push({ id: `you-${hub.id}`, from: you, to: hub });
    const leaves = LEAVES_PER_HUB[h % LEAVES_PER_HUB.length];
    for (let l = 0; l < leaves; l += 1) {
      const spread = ((l - (leaves - 1) / 2) / leaves) * 2.2;
      const leaf: Circle = {
        id: `${hub.id}-leaf-${l}`,
        ...around(hub, LEAF_RING, hubAngle + spread),
        r: 6,
      };
      circles.push(leaf);
      edges.push({ id: `${hub.id}-${leaf.id}`, from: hub, to: leaf });
    }
  }
  return { circles, edges };
}

const SHAPE = buildShape();

/** Graph units to viewBox units: the layout extent reaches near the edge. */
const VIEWBOX_PER_GRAPH_UNIT = (WIDTH / 2 - 10) / LAYOUT_EXTENT;

/** A helper's slot in viewBox coordinates (graph y is up, SVG y is down). */
export function placeholderHelperPoint(id: string): Point {
  const point = helperPoint(id);
  return {
    x: Math.round(CENTRE.x + point.x * VIEWBOX_PER_GRAPH_UNIT),
    y: Math.round(CENTRE.y - point.y * VIEWBOX_PER_GRAPH_UNIT),
  };
}

const SOLID_EDGE = {
  stroke: 'var(--setup-graph-edge)',
  strokeOpacity: 'var(--setup-graph-edge-opacity)',
  strokeWidth: 1,
} as const;

interface Size {
  width: number;
  height: number;
}

/** The wrapper's size, kept current (the SVG fills it, `meet`-fitted). */
function useSize(
  ref: React.RefObject<HTMLDivElement | null>,
  active: boolean
): Size | null {
  const [size, setSize] = useState<Size | null>(null);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!active || !element) return undefined;
    const measure = () => {
      const { width, height } = element.getBoundingClientRect();
      setSize((previous) =>
        previous?.width === width && previous.height === height
          ? previous
          : { width, height }
      );
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref, active]);
  return size;
}

export interface OnboardingGraphPlaceholderProps {
  /** Helpers joined to "You" (Story 93.8). */
  helpers?: readonly GraphHelper[];
}

const NO_HELPERS: readonly GraphHelper[] = [];

const DASHED = {
  fill: 'none',
  stroke: 'var(--setup-graph-edge)',
  strokeOpacity: 'var(--setup-graph-edge-opacity)',
  strokeWidth: 1,
  strokeDasharray: '3 3',
} as const;

export const OnboardingGraphPlaceholder: React.FC<
  OnboardingGraphPlaceholderProps
> = ({ helpers = NO_HELPERS }) => {
  const { t } = useTranslation();
  const wrapperRef = useRef<HTMLDivElement>(null);
  const size = useSize(wrapperRef, helpers.length > 0);
  // viewBox → wrapper pixels under `xMidYMid meet`.
  const place = useCallback(
    (id: string): Point | null => {
      if (!size || size.width === 0 || size.height === 0) return null;
      const scale = Math.min(size.width / WIDTH, size.height / HEIGHT);
      const point = placeholderHelperPoint(id);
      return {
        x: (size.width - WIDTH * scale) / 2 + point.x * scale,
        y: (size.height - HEIGHT * scale) / 2 + point.y * scale,
      };
    },
    [size]
  );
  return (
    <div ref={wrapperRef} className="relative h-full w-full">
      <svg
        data-testid="onboarding-graph-placeholder"
        aria-hidden="true"
        focusable="false"
        className="h-full w-full"
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        preserveAspectRatio="xMidYMid meet"
      >
        <g {...DASHED}>
          {SHAPE.edges.map((edge) => (
            <line
              key={edge.id}
              x1={edge.from.x}
              y1={edge.from.y}
              x2={edge.to.x}
              y2={edge.to.y}
            />
          ))}
          {SHAPE.circles.map((circle) => (
            <circle key={circle.id} cx={circle.x} cy={circle.y} r={circle.r} />
          ))}
        </g>
        <g {...SOLID_EDGE}>
          {helpers.map((helper) => {
            const point = placeholderHelperPoint(helper.id);
            return (
              <line
                key={helper.id}
                data-testid={`onboarding-graph-helper-edge-${helper.id}`}
                x1={CENTRE.x}
                y1={CENTRE.y}
                x2={point.x}
                y2={point.y}
              />
            );
          })}
        </g>
        <circle
          cx={CENTRE.x}
          cy={CENTRE.y}
          r={23}
          fill="var(--setup-accent-orange)"
        />
        {/* Light only: dark mode draws no ring (DESIGN open item 1). */}
        <circle
          data-testid="onboarding-graph-you-ring"
          className="dark:hidden"
          cx={CENTRE.x}
          cy={CENTRE.y}
          r={24}
          fill="none"
          stroke="var(--setup-graph-ring)"
          strokeWidth={2}
        />
      </svg>
      <span
        data-testid="onboarding-graph-placeholder-you"
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 text-setup-graph-label"
        style={{ fontWeight: 600, color: 'var(--setup-accent-orange-fg)' }}
      >
        {t('onboarding.graph.you')}
      </span>
      {helpers.length > 0 ? (
        <OnboardingHelperPills helpers={helpers} place={place} />
      ) : null}
    </div>
  );
};
