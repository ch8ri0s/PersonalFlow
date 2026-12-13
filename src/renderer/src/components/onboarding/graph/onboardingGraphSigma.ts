// SPDX-License-Identifier: EUPL-1.2
/**
 * Sigma plumbing for the onboarding graph pane (Story 93.2): the theme
 * palette from the 90.7 `--setup-graph-*` tokens, the renderer settings, and
 * the sync that applies one batch to the graphology graph.
 *
 * Sigma traps honoured here: the node kind lives in `kind` (sigma reserves
 * `type` for its node program), no node is ever hidden, and the camera never
 * refits (a fixed custom bounding box), so stable positions look stable.
 */
import type Graph from 'graphology';
import type Sigma from 'sigma';
import type { DEFAULT_STYLES } from 'sigma';
import type { SigmaOptions } from 'sigma/types';
import {
  CONTACT_SIZE,
  LAYOUT_EXTENT,
  YOU_NODE_ID,
  YOU_SIZE,
  helperPoint,
  type DrawnGraph,
  type GraphHelper,
  type Point,
} from './onboardingGraphModel';

/** The ring behind "You" (light only): a 2px navy band around the fill. */
export const YOU_RING_NODE_ID = '__onboarding-you-ring__';
const RING_WIDTH = 2;

export type OnboardingNodeKind =
  'you' | 'ring' | 'organisation' | 'contact' | 'helper';

/**
 * A helper's anchor node (Story 93.8): the point its edge to "You" ends at
 * and its HTML pill is centred on. No sigma label (the pill carries the
 * name), never hidden.
 */
export const helperAnchorId = (id: string): string =>
  `__onboarding-helper-${id}__`;
const HELPER_ANCHOR_SIZE = 2;

export interface OnboardingGraphPalette {
  contact: string;
  organisation: string;
  you: string;
  ring: string | null;
  edge: string;
  label: string;
  font: string;
}

function cssVar(styles: CSSStyleDeclaration, name: string, fallback: string) {
  return styles.getPropertyValue(name).trim() || fallback;
}

/** `#rrggbb` at `opacity` as `rgba(...)`; other colour forms pass through. */
export function withOpacity(colour: string, opacity: number): string {
  const match = /^#([0-9a-f]{6})$/i.exec(colour);
  if (!match) return colour;
  const value = Number.parseInt(match[1], 16);
  const r = (value >> 16) & 255;
  const g = (value >> 8) & 255;
  const b = value & 255;
  return `rgba(${r}, ${g}, ${b}, ${opacity})`;
}

/** Reads the setup graph tokens; WebGL cannot read CSS, so this runs per renderer. */
export function readPalette(root: HTMLElement): OnboardingGraphPalette {
  const styles = globalThis.getComputedStyle(root);
  const opacity = Number.parseFloat(
    cssVar(styles, '--setup-graph-edge-opacity', '0.55')
  );
  const dark = root.classList.contains('dark');
  return {
    contact: cssVar(styles, '--setup-graph-node', '#3980BC'),
    organisation: cssVar(styles, '--setup-graph-node-organisation', '#328978'),
    you: cssVar(styles, '--setup-accent-orange', '#F2994A'),
    // `.dark` does not redefine the ring token: dark draws no ring.
    ring: dark ? null : cssVar(styles, '--setup-graph-ring', '#092C4C'),
    edge: withOpacity(
      cssVar(styles, '--setup-graph-edge', '#092C4C'),
      Number.isFinite(opacity) ? opacity : 0.55
    ),
    label: cssVar(styles, '--setup-nav-fg', '#092C4C'),
    font: globalThis.getComputedStyle(document.body).fontFamily || 'sans-serif',
  };
}

/** True for a node that carries no label of its own. */
export function hasNoLabel(attributes: { label?: unknown }): boolean {
  return typeof attributes.label !== 'string' || attributes.label === '';
}

/**
 * Non-interactive, fixed-camera renderer options.
 *
 * Sigma 4 splits these into `settings` and `styles`. The node `zIndex`
 * attribute (the ring under "You") is bound explicitly — v3's `zIndex: true`
 * setting is gone — and the label colour, font and weight (v4 reads the
 * weight from the font string) plus the edge fallback colour are styles
 * layered on sigma's `DEFAULT_STYLES`. `itemSizesReference: 'screen'` keeps
 * v3's pixel sizes (v4 defaults to layout units).
 *
 * A node without a label (contact, ring, helper anchor) hides its label:
 * sigma 4 resolves a missing label to `''`, which still enters the label
 * grid, so the ring (bigger than "You", same cell) would win the cell and
 * leave "You" unlabelled. v3 kept such nodes out of the grid.
 *
 * `defaultStyles` is sigma's `DEFAULT_STYLES`, passed in by the canvas so this
 * module keeps importing sigma for types only (loading sigma needs WebGL 2).
 */
export function sigmaSettings(
  palette: OnboardingGraphPalette,
  defaultStyles: typeof DEFAULT_STYLES
): SigmaOptions {
  return {
    settings: {
      allowInvalidContainer: true,
      renderEdgeLabels: false,
      enableEdgeEvents: false,
      enableCameraZooming: false,
      enableCameraPanning: false,
      enableCameraRotation: false,
      hideLabelsOnMove: false,
      itemSizesReference: 'screen',
      labelRenderedSizeThreshold: 0,
      labelDensity: 1,
      labelGridCellSize: 100,
      stagePadding: 24,
    },
    styles: {
      nodes: [
        defaultStyles.nodes,
        {
          zIndex: { attribute: 'zIndex', defaultValue: 0 },
          labelColor: palette.label,
          labelFont: `500 ${palette.font}`,
          labelSize: 11,
          labelVisibility: {
            when: hasNoLabel,
            then: 'hidden',
            else: 'auto',
          },
        },
      ],
      edges: [
        defaultStyles.edges,
        { color: { attribute: 'color', defaultValue: palette.edge } },
      ],
    },
  };
}

/** Pins the camera to the layout's fixed extent. */
export function pinCamera(renderer: Sigma): void {
  renderer.setCustomBBox({
    x: [-LAYOUT_EXTENT, LAYOUT_EXTENT],
    y: [-LAYOUT_EXTENT, LAYOUT_EXTENT],
  });
}

interface NodeSpec {
  id: string;
  kind: OnboardingNodeKind;
  size: number;
  color: string;
  label?: string;
  zIndex: number;
  point: Point;
}

function nodeSpecs({
  drawn,
  positions,
  palette,
  youLabel,
  helpers = [],
}: SyncOptions): NodeSpec[] {
  const at = (id: string) => positions.get(id) ?? { x: 0, y: 0 };
  const specs: NodeSpec[] = [];
  for (const id of drawn.contacts) {
    specs.push({
      id,
      kind: 'contact',
      size: CONTACT_SIZE,
      color: palette.contact,
      zIndex: 0,
      point: at(id),
    });
  }
  for (const org of drawn.organisations) {
    specs.push({
      id: org.id,
      kind: 'organisation',
      size: org.size,
      color: palette.organisation,
      label: org.name,
      zIndex: 1,
      point: at(org.id),
    });
  }
  for (const helper of helpers) {
    specs.push({
      id: helperAnchorId(helper.id),
      kind: 'helper',
      size: HELPER_ANCHOR_SIZE,
      color: palette.edge,
      zIndex: 1,
      point: helperPoint(helper.id),
    });
  }
  if (palette.ring) {
    specs.push({
      id: YOU_RING_NODE_ID,
      kind: 'ring',
      size: YOU_SIZE + RING_WIDTH,
      color: palette.ring,
      zIndex: 2,
      point: at(YOU_NODE_ID),
    });
  }
  specs.push({
    id: YOU_NODE_ID,
    kind: 'you',
    size: YOU_SIZE,
    color: palette.you,
    label: youLabel,
    zIndex: 3,
    point: at(YOU_NODE_ID),
  });
  return specs;
}

function edgeKeys(
  drawn: DrawnGraph,
  helpers: readonly GraphHelper[]
): Array<[string, string, string]> {
  const edges: Array<[string, string, string]> = drawn.links.map((link) => [
    `${link.contactId}->${link.organisationId}`,
    link.contactId,
    link.organisationId,
  ]);
  for (const id of drawn.youLinks) {
    edges.push([`${YOU_NODE_ID}->${id}`, YOU_NODE_ID, id]);
  }
  for (const helper of helpers) {
    const anchor = helperAnchorId(helper.id);
    edges.push([`${YOU_NODE_ID}->${anchor}`, YOU_NODE_ID, anchor]);
  }
  return edges;
}

export interface SyncOptions {
  drawn: DrawnGraph;
  positions: ReadonlyMap<string, Point>;
  palette: OnboardingGraphPalette;
  youLabel: string;
  /** New nodes start at size 0 so the caller can grow them. */
  grow: boolean;
  /** Helpers joined to "You" (Story 93.8); they never grow. */
  helpers?: readonly GraphHelper[];
}

/** A new node grows from 0, except a helper anchor. */
function growsOnAdd(spec: NodeSpec, grow: boolean): boolean {
  return grow && spec.kind !== 'helper';
}

function syncNodes(
  graph: Graph,
  specs: NodeSpec[],
  grow: boolean
): Record<string, { size: number }> {
  const targets: Record<string, { size: number }> = {};
  const wanted = new Set(specs.map((spec) => spec.id));
  graph.forEachNode((id) => {
    if (!wanted.has(id)) graph.dropNode(id);
  });
  for (const spec of specs) {
    const attributes = {
      x: spec.point.x,
      y: spec.point.y,
      kind: spec.kind,
      color: spec.color,
      zIndex: spec.zIndex,
      ...(spec.label ? { label: spec.label } : {}),
    };
    if (graph.hasNode(spec.id)) {
      graph.mergeNodeAttributes(spec.id, { ...attributes, size: spec.size });
      // A merge never deletes: drop a label the spec no longer has.
      if (!spec.label) graph.removeNodeAttribute(spec.id, 'label');
    } else {
      // A helper appears without transition (UX-DR19).
      const grows = growsOnAdd(spec, grow);
      graph.addNode(spec.id, { ...attributes, size: grows ? 0 : spec.size });
      if (grows) targets[spec.id] = { size: spec.size };
    }
  }
  return targets;
}

function syncEdges(
  graph: Graph,
  edges: Array<[string, string, string]>,
  colour: string
): void {
  const wanted = new Set(edges.map(([key]) => key));
  graph.forEachEdge((key) => {
    if (!wanted.has(key)) graph.dropEdge(key);
  });
  for (const [key, source, target] of edges) {
    const missing = !graph.hasEdge(key);
    if (missing && graph.hasNode(source) && graph.hasNode(target)) {
      graph.addEdgeWithKey(key, source, target, { size: 1, color: colour });
    }
  }
}

/**
 * Applies one batch to the graph: adds, updates and removes nodes and edges.
 * Returns the final sizes of the nodes it added (the grow targets).
 */
export function syncGraph(
  graph: Graph,
  options: SyncOptions
): Record<string, { size: number }> {
  const specs = nodeSpecs(options);
  const targets = syncNodes(graph, specs, options.grow);
  syncEdges(
    graph,
    edgeKeys(options.drawn, options.helpers ?? []),
    options.palette.edge
  );
  return targets;
}
