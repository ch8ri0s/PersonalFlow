// SPDX-License-Identifier: EUPL-1.2
/**
 * The graph pane before any contact exists (Story 93.2, UX-DR16): the orange
 * "You" node (navy ring in light only) plus empty dashed circles joined by
 * dashed edges. Never sample people. Static SVG, because sigma cannot draw
 * dashes; hidden from assistive technology (the pane's text says "waiting").
 * The "You" label is an HTML span centred over the SVG, so it keeps the
 * label type role's size instead of scaling with the viewBox.
 */
import React from 'react';
import { useTranslation } from '../../../hooks/app/useTranslation';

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

const DASHED = {
  fill: 'none',
  stroke: 'var(--setup-graph-edge)',
  strokeOpacity: 'var(--setup-graph-edge-opacity)',
  strokeWidth: 1,
  strokeDasharray: '3 3',
} as const;

export const OnboardingGraphPlaceholder: React.FC = () => {
  const { t } = useTranslation();
  return (
    <div className="relative h-full w-full">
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
    </div>
  );
};
