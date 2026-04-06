/**
 * Sequence 3: Knowledge Graph / Network Visualization
 * Nodes appear with spring physics, edges draw in, camera pans across the graph.
 *
 * Duration: 8s @ 30fps = 240 frames
 */
import React from 'react';
import {
  AbsoluteFill,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import { AppShell } from '../components/AppShell';
import { colors, fonts, radius } from '../tokens/brand';

interface NodeDef {
  id: string;
  x: number;
  y: number;
  label: string;
  subtitle: string;
  type: 'contact' | 'company' | 'hub';
  appearAt: number;
  color: string;
  size: number;
}

interface EdgeDef {
  from: string;
  to: string;
  label: string;
  appearAt: number;
  color: string;
}

const NODES: NodeDef[] = [
  {
    id: 'pf',
    x: 400,
    y: 220,
    label: 'You',
    subtitle: 'PersonalFLOW',
    type: 'hub',
    appearAt: 10,
    color: colors.primary,
    size: 52,
  },

  {
    id: 'sarah',
    x: 200,
    y: 110,
    label: 'Sarah Chen',
    subtitle: 'VP Eng · Acme',
    type: 'contact',
    appearAt: 25,
    color: colors.chart3,
    size: 40,
  },
  {
    id: 'marcus',
    x: 620,
    y: 100,
    label: 'Marcus Webb',
    subtitle: 'CEO · TechVentures',
    type: 'contact',
    appearAt: 35,
    color: colors.chart4,
    size: 40,
  },
  {
    id: 'priya',
    x: 680,
    y: 330,
    label: 'Priya Nair',
    subtitle: 'Head of Product',
    type: 'contact',
    appearAt: 45,
    color: colors.chart1,
    size: 38,
  },
  {
    id: 'jordan',
    x: 160,
    y: 330,
    label: 'Jordan Lee',
    subtitle: 'CTO · BuildFast',
    type: 'contact',
    appearAt: 55,
    color: colors.success,
    size: 38,
  },
  {
    id: 'alex',
    x: 400,
    y: 60,
    label: 'Alex Kim',
    subtitle: 'Partner · VC Fund',
    type: 'contact',
    appearAt: 65,
    color: '#8b5cf6',
    size: 36,
  },

  {
    id: 'acme',
    x: 110,
    y: 200,
    label: 'Acme Corp',
    subtitle: '4 contacts',
    type: 'company',
    appearAt: 80,
    color: colors.brand400,
    size: 44,
  },
  {
    id: 'techv',
    x: 700,
    y: 200,
    label: 'TechVentures',
    subtitle: '2 contacts',
    type: 'company',
    appearAt: 90,
    color: colors.chart2,
    size: 44,
  },
  {
    id: 'build',
    x: 260,
    y: 420,
    label: 'BuildFast',
    subtitle: '3 contacts',
    type: 'company',
    appearAt: 100,
    color: colors.chart4,
    size: 40,
  },
];

const EDGES: EdgeDef[] = [
  {
    from: 'pf',
    to: 'sarah',
    label: 'colleague',
    appearAt: 100,
    color: colors.chart3,
  },
  {
    from: 'pf',
    to: 'marcus',
    label: 'investor',
    appearAt: 108,
    color: colors.chart4,
  },
  {
    from: 'pf',
    to: 'priya',
    label: 'advisor',
    appearAt: 116,
    color: colors.chart1,
  },
  {
    from: 'pf',
    to: 'jordan',
    label: 'CTO',
    appearAt: 124,
    color: colors.success,
  },
  { from: 'pf', to: 'alex', label: 'partner', appearAt: 132, color: '#8b5cf6' },
  {
    from: 'sarah',
    to: 'acme',
    label: 'works at',
    appearAt: 140,
    color: colors.brand200,
  },
  {
    from: 'marcus',
    to: 'techv',
    label: 'founder',
    appearAt: 148,
    color: colors.brand200,
  },
  {
    from: 'jordan',
    to: 'build',
    label: 'CTO',
    appearAt: 156,
    color: colors.brand200,
  },
  {
    from: 'sarah',
    to: 'marcus',
    label: 'introduced',
    appearAt: 165,
    color: `${colors.muted}60`,
  },
  {
    from: 'alex',
    to: 'marcus',
    label: 'invested in',
    appearAt: 172,
    color: `${colors.muted}60`,
  },
];

const nodeMap = Object.fromEntries(NODES.map((n) => [n.id, n]));

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export const NetworkGraph: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();

  const canvasWidth = width - 200; // subtract sidebar
  const canvasHeight = height - 48; // subtract topbar

  // Gentle camera drift
  const pan = interpolate(frame, [0, 240], [0, -20], {
    extrapolateRight: 'clamp',
  });
  const scale = interpolate(frame, [0, 60, 180, 240], [0.85, 1, 1, 1.04], {
    extrapolateRight: 'clamp',
  });

  const shellOpacity = interpolate(frame, [0, 15], [0, 1], {
    extrapolateRight: 'clamp',
  });

  // Node presence
  const nodeOpacity = (node: NodeDef) =>
    interpolate(frame, [node.appearAt, node.appearAt + 12], [0, 1], {
      extrapolateRight: 'clamp',
      extrapolateLeft: 'clamp',
    });

  const nodeScale = (node: NodeDef) => {
    if (frame < node.appearAt) return 0;
    return spring({
      frame: frame - node.appearAt,
      fps,
      config: { stiffness: 180, damping: 16 },
      from: 0,
      to: 1,
    });
  };

  // Edge drawing (strokeDashoffset trick via opacity + clip)
  const edgeProgress = (edge: EdgeDef) =>
    interpolate(frame, [edge.appearAt, edge.appearAt + 18], [0, 1], {
      extrapolateRight: 'clamp',
      extrapolateLeft: 'clamp',
    });

  // Highlight pulse on hub node
  const hubPulse = interpolate(
    frame,
    [140, 160, 180, 200, 220],
    [1, 1.06, 1, 1.04, 1],
    { extrapolateRight: 'clamp' }
  );

  // Node count badge
  const badgeOpacity = interpolate(frame, [170, 185], [0, 1], {
    extrapolateRight: 'clamp',
  });

  return (
    <AbsoluteFill
      style={{ background: colors.background, fontFamily: fonts.sans }}
    >
      <AppShell activePage="network" opacity={shellOpacity}>
        {/* Graph canvas */}
        <div
          style={{
            width: canvasWidth,
            height: canvasHeight,
            position: 'relative',
            overflow: 'hidden',
            background: `radial-gradient(ellipse at center, ${colors.brand100}14 0%, ${colors.background} 70%)`,
          }}
        >
          {/* Page header */}
          <div
            style={{
              position: 'absolute',
              top: 16,
              left: 20,
              opacity: shellOpacity,
            }}
          >
            <div
              style={{ fontSize: 16, fontWeight: 600, color: colors.primary }}
            >
              Network
            </div>
            <div style={{ fontSize: 12, color: colors.muted }}>
              Knowledge Graph
            </div>
          </div>

          {/* Node count badge */}
          <div
            style={{
              position: 'absolute',
              top: 16,
              right: 20,
              opacity: badgeOpacity,
              background: colors.accent,
              border: `1px solid ${colors.brand200}`,
              borderRadius: radius.lg,
              padding: '6px 12px',
              fontSize: 12,
              fontWeight: 600,
              color: colors.primary,
            }}
          >
            {NODES.filter((n) => frame >= n.appearAt).length} nodes ·{' '}
            {EDGES.filter((e) => frame >= e.appearAt).length} connections
          </div>

          {/* SVG for edges */}
          <svg
            style={{
              position: 'absolute',
              inset: 0,
              width: '100%',
              height: '100%',
              transform: `translate(${pan}px, 0) scale(${scale})`,
              transformOrigin: '50% 50%',
            }}
          >
            <defs>
              {NODES.map((n) => (
                <radialGradient key={`glow-${n.id}`} id={`glow-${n.id}`}>
                  <stop offset="0%" stopColor={n.color} stopOpacity="0.25" />
                  <stop offset="100%" stopColor={n.color} stopOpacity="0" />
                </radialGradient>
              ))}
            </defs>

            {/* Edges */}
            {EDGES.map((edge) => {
              const from = nodeMap[edge.from];
              const to = nodeMap[edge.to];
              if (!from || !to) return null;
              const prog = edgeProgress(edge);
              if (prog <= 0) return null;

              const mx = lerp(from.x, to.x, prog);
              const my = lerp(from.y, to.y, prog);

              return (
                <g key={`${edge.from}-${edge.to}`}>
                  <line
                    x1={from.x}
                    y1={from.y}
                    x2={mx}
                    y2={my}
                    stroke={edge.color}
                    strokeWidth={1.5}
                    strokeOpacity={0.6}
                  />
                  {prog > 0.5 && (
                    <text
                      x={(from.x + to.x) / 2}
                      y={(from.y + to.y) / 2 - 6}
                      textAnchor="middle"
                      fontSize={9}
                      fill={colors.muted}
                      opacity={(prog - 0.5) * 2}
                      fontFamily={fonts.sans}
                    >
                      {edge.label}
                    </text>
                  )}
                </g>
              );
            })}

            {/* Node glow halos */}
            {NODES.map((node) => {
              const s = nodeScale(node);
              if (s <= 0) return null;
              const isHub = node.type === 'hub';
              const finalScale = isHub ? s * hubPulse : s;
              return (
                <circle
                  key={`halo-${node.id}`}
                  cx={node.x}
                  cy={node.y}
                  r={node.size * 1.8 * finalScale}
                  fill={`url(#glow-${node.id})`}
                  opacity={nodeOpacity(node) * 0.7}
                />
              );
            })}
          </svg>

          {/* Nodes (HTML for crisp text) */}
          <div
            style={{
              position: 'absolute',
              inset: 0,
              transform: `translate(${pan}px, 0) scale(${scale})`,
              transformOrigin: '50% 50%',
            }}
          >
            {NODES.map((node) => {
              const s = nodeScale(node);
              const op = nodeOpacity(node);
              if (s <= 0) return null;
              const isHub = node.type === 'hub';
              const finalScale = isHub ? s * hubPulse : s;

              return (
                <div
                  key={node.id}
                  style={{
                    position: 'absolute',
                    left: node.x,
                    top: node.y,
                    transform: `translate(-50%, -50%) scale(${finalScale})`,
                    opacity: op,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  {/* Node circle */}
                  <div
                    style={{
                      width: node.size,
                      height: node.size,
                      borderRadius: '50%',
                      background: node.color,
                      border: isHub
                        ? `3px solid ${colors.action}`
                        : `2px solid ${node.color}40`,
                      boxShadow: isHub
                        ? `0 0 20px ${colors.action}50, 0 4px 12px ${node.color}40`
                        : `0 4px 12px ${node.color}30`,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: isHub ? 18 : 14,
                      fontWeight: 700,
                      color: '#fff',
                    }}
                  >
                    {node.type === 'hub'
                      ? 'PF'
                      : node.type === 'company'
                        ? '▣'
                        : node.label
                            .split(' ')
                            .map((n) => n[0])
                            .join('')}
                  </div>

                  {/* Label */}
                  <div
                    style={{
                      background: '#ffffffee',
                      borderRadius: radius.sm,
                      padding: '2px 7px',
                      fontSize: 10,
                      fontWeight: 600,
                      color: colors.primary,
                      whiteSpace: 'nowrap',
                      boxShadow: '0 1px 4px rgba(0,0,0,0.08)',
                    }}
                  >
                    {node.label}
                  </div>
                  <div
                    style={{
                      fontSize: 9,
                      color: colors.muted,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {node.subtitle}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </AppShell>
    </AbsoluteFill>
  );
};
