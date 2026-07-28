/**
 * Graph Mode Page Object
 *
 * Encapsulates the Epic 30 graph-mode surface: the Classic/Graph toggle,
 * the graph sidebar (view mode + min connections), the Sigma canvas, and
 * the node detail overlay.
 *
 * Node-level interaction uses the __pfGraph / __pfSigma test hooks exposed
 * by SigmaGraphCanvas: graphology attributes for state assertions, and
 * Sigma's graphToViewport for clicking nodes at real screen coordinates.
 */
import { Page, Locator, expect } from '@playwright/test';
import { BasePage } from './BasePage';

export type GraphViewMode =
  | 'allRelationships'
  | 'workRelationships'
  | 'tagLinked';

export class GraphModePage extends BasePage {
  readonly canvas: Locator;
  readonly container: Locator;
  readonly nodeDetailOverlay: Locator;
  /** Focus chip shown while the focus-driven camera is active (Story 61.3). */
  readonly focusChip: Locator;

  constructor(page: Page) {
    super(page);
    this.canvas = page.locator('[data-testid="graph-mode-canvas"]');
    this.container = page.locator('[data-testid="sigma-canvas-container"]');
    this.nodeDetailOverlay = page.locator(
      '[data-testid="node-detail-overlay"]'
    );
    this.focusChip = page.locator('[data-testid="graph-focus-chip"]');
  }

  /**
   * Wait until node positions stop changing between two consecutive reads.
   * Positions are read in graph space (graphology attrs), NOT via sigma's
   * per-frame graphToViewport matrix, so there is no stale-matrix race.
   * Replaces fixed sleeps that only guessed at layout completion.
   */
  async waitForStableLayout(): Promise<void> {
    let prev = '';
    await expect
      .poll(
        async () => {
          const snap = await this.page.evaluate(() => {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const g = (window as any).__pfGraph;
            if (!g || !g.forEachNode) return 'none';
            const parts: string[] = [];
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            g.forEachNode((id: string, a: any) => {
              parts.push(
                `${id}:${Math.round((a.x ?? 0) * 100)},${Math.round(
                  (a.y ?? 0) * 100
                )},${a.hidden ? 1 : 0}`
              );
            });
            return parts.sort((l, r) => l.localeCompare(r)).join('|');
          });
          const stable = snap !== 'none' && snap === prev;
          prev = snap;
          return stable;
        },
        { timeout: 10000, intervals: [150, 300, 500] }
      )
      .toBe(true);
  }

  /**
   * Stamp the live Sigma instance so a later read proves it is the SAME one
   * (Story 61.4). `SigmaGraphCanvas` publishes a fresh `__pfSigma` object on
   * every renderer creation, so a lost mark means the graph was remounted and
   * the frozen layout discarded.
   */
  async markSigmaInstance(mark: string): Promise<void> {
    await this.page.evaluate((value) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (window as any).__pfSigma.__e2eInstanceMark = value;
    }, mark);
  }

  /** Read back the mark; null when the instance was replaced. */
  async readSigmaInstanceMark(): Promise<string | null> {
    return this.page.evaluate(
      () =>
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        ((window as any).__pfSigma?.__e2eInstanceMark as string) ?? null
    );
  }

  /** Current camera ratio (Sigma: smaller = more zoomed in). */
  async cameraRatio(): Promise<number> {
    return this.page.evaluate(
      () =>
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (window as any).__pfSigma.getCamera().getState().ratio as number
    );
  }

  /**
   * Fire Sigma's `clickNode` for `nodeId` — the deterministic equivalent of a
   * user click, without the camera-animation race that hit-testing screen
   * coordinates suffers from.
   */
  async clickNodeById(nodeId: string): Promise<void> {
    await this.page.evaluate((id) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (window as any).__pfSigma.emit('clickNode', { node: id });
    }, nodeId);
  }

  /** Enter graph mode via the Classic/Graph toggle and show all seed nodes. */
  async enter(): Promise<void> {
    const toggle = this.page.locator('[data-testid="view-mode-graph"]');
    await toggle.waitFor({ state: 'visible', timeout: 15_000 });
    if ((await toggle.getAttribute('aria-checked')) !== 'true') {
      await toggle.click();
    }
    await this.canvas.waitFor({ timeout: 15_000 });
    // Deterministic seed filter for assertions
    await this.page.locator('[data-testid="graph-sidebar-minconn-0"]').click();
  }

  /** Return to classic mode via the toggle. */
  async backToClassic(): Promise<void> {
    await this.page.locator('[data-testid="view-mode-classic"]').click();
  }

  /** Return to graph mode via the toggle (e.g. after a detail-page hop). */
  async backToGraph(): Promise<void> {
    await this.page.locator('[data-testid="view-mode-graph"]').click();
    await this.canvas.waitFor({ timeout: 15_000 });
  }

  async selectViewMode(mode: GraphViewMode): Promise<void> {
    await this.page
      .locator(`[data-testid="graph-sidebar-viewmode-${mode}"]`)
      .click();
  }

  /**
   * Pick the graph node mode with the segmented Companies|Tags toggle
   * (Story 61.2). Writes the same store field as `selectViewMode`.
   */
  async selectGraphNodeMode(
    mode: 'workRelationships' | 'tagLinked'
  ): Promise<void> {
    const testId =
      mode === 'tagLinked'
        ? 'graph-mode-toggle-tags'
        : 'graph-mode-toggle-companies';
    const option = this.page.locator(`[data-testid="${testId}"]`);
    await option.waitFor({ state: 'visible' });
    await option.click();
    // Confirm the click landed. Without this a missed click surfaces later as
    // an unrelated timeout in whatever assertion follows.
    await expect(option).toHaveAttribute('aria-pressed', 'true');
  }

  /** Distinct relation types of every edge whose endpoints are both visible. */
  async getVisibleEdgeTypes(): Promise<string[]> {
    return this.page.evaluate(() => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const graph = (window as any).__pfGraph;
      const types = new Set<string>();
      if (!graph) return [] as string[];
      graph.forEachEdge(
        (
          _edge: string,
          attrs: Record<string, unknown>,
          src: string,
          tgt: string
        ) => {
          if (attrs.hidden) return;
          if (graph.getNodeAttribute(src, 'hidden')) return;
          if (graph.getNodeAttribute(tgt, 'hidden')) return;
          types.add(String(attrs.relationType));
        }
      );
      return [...types].sort((a, b) => a.localeCompare(b));
    });
  }

  /** Read one node's graphology attributes (null when the node is absent). */
  async getNodeAttrs(nodeId: string): Promise<Record<string, unknown> | null> {
    return this.page.evaluate((id) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const graph = (window as any).__pfGraph;
      if (!graph?.hasNode?.(id)) return null;
      return graph.getNodeAttributes(id);
    }, nodeId);
  }

  /** All visible (non-hidden) nodes with type/label/position. */
  async getVisibleNodes(): Promise<
    Array<{ id: string; type: string; label: string; x: number; y: number }>
  > {
    return this.page.evaluate(() => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const graph = (window as any).__pfGraph;
      const nodes: Array<{
        id: string;
        type: string;
        label: string;
        x: number;
        y: number;
      }> = [];
      if (!graph?.forEachNode) return nodes;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      graph.forEachNode((id: string, attrs: any) => {
        if (attrs.hidden) return;
        nodes.push({
          id,
          type: attrs.entityType ?? 'Unknown',
          label: attrs.label ?? '',
          x: attrs.x ?? 0,
          y: attrs.y ?? 0,
        });
      });
      return nodes;
    });
  }

  /** Hidden nodes stranded away from the origin (must stay empty — stale
   * far-flung positions inflate the camera extent past minCameraRatio). */
  async getStrandedHiddenNodes(): Promise<string[]> {
    return this.page.evaluate(() => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const graph = (window as any).__pfGraph;
      const stranded: string[] = [];
      if (!graph?.forEachNode) return stranded;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      graph.forEachNode((id: string, attrs: any) => {
        if (!attrs.hidden) return;
        if (Math.abs(attrs.x ?? 0) > 1 || Math.abs(attrs.y ?? 0) > 1) {
          stranded.push(id);
        }
      });
      return stranded;
    });
  }

  /** works_at edges attached to a node, keyed by the other endpoint. */
  async getWorksAtEdges(
    nodeId: string
  ): Promise<Array<{ otherId: string; isCurrent: unknown }>> {
    return this.page.evaluate((id) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const graph = (window as any).__pfGraph;
      const edges: Array<{ otherId: string; isCurrent: unknown }> = [];
      if (!graph?.hasNode?.(id)) return edges;
      graph.forEachEdge(
        id,
        (
          _edge: string,
          attrs: Record<string, unknown>,
          src: string,
          tgt: string
        ) => {
          if (attrs.relationType !== 'works_at') return;
          edges.push({
            otherId: src === id ? tgt : src,
            isCurrent: attrs.isCurrent,
          });
        }
      );
      return edges;
    }, nodeId);
  }

  /** Wait until the seed-edge population pass finished for the current graph.
   * The pass ends with markBridges(), which stamps a boolean `isBridge` on
   * every node — a reliable completion marker regardless of how many
   * relations a given seed has. Then let force layout settle. */
  async waitForSeedEdges(nodeId: string): Promise<void> {
    await expect
      .poll(
        async () => {
          const attrs = await this.getNodeAttrs(nodeId);
          return typeof attrs?.isBridge === 'boolean';
        },
        { timeout: 30_000, intervals: [500] }
      )
      .toBe(true);
    await this.page.waitForTimeout(1500);
  }

  /** Wait until a node exists and is visible in the current layout. */
  async waitForNodeVisible(nodeId: string): Promise<void> {
    await expect
      .poll(
        async () => {
          const attrs = await this.getNodeAttrs(nodeId);
          return attrs !== null && attrs.hidden !== true;
        },
        { timeout: 30_000, intervals: [500] }
      )
      .toBe(true);
  }

  /** Wait until at least `count` nodes of a type are visible. */
  async waitForVisibleTypeCount(type: string, count: number): Promise<void> {
    await expect
      .poll(
        async () =>
          (await this.getVisibleNodes()).filter((n) => n.type === type).length,
        { timeout: 30_000, intervals: [500] }
      )
      .toBeGreaterThanOrEqual(count);
  }

  /** Center the camera on a node and return its screen coordinates once
   * centering HOLDS. Late layoutVersion bumps (seed-edge load, resize
   * re-layout) reset the camera to the whole-graph fit — where a top-band
   * node can sit underneath the floating graph controls — so each attempt
   * re-centers, then verifies the camera kept the requested zoom AND the
   * position is stable across two consecutive readings. */
  async nodeScreenPosition(nodeId: string): Promise<{ x: number; y: number }> {
    const CLICK_RATIO = 0.08;

    const center = () =>
      this.page.evaluate(
        ({ id, ratio }) => {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const sigma = (window as any).__pfSigma;
          const dd = sigma.getNodeDisplayData(id);
          sigma.getCamera().setState({ x: dd.x, y: dd.y, ratio });
        },
        { id: nodeId, ratio: CLICK_RATIO }
      );

    const measure = () =>
      this.page.evaluate((id) => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const sigma = (window as any).__pfSigma;
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const graph = (window as any).__pfGraph;
        const attrs = graph.getNodeAttributes(id);
        const vp = sigma.graphToViewport({ x: attrs.x, y: attrs.y });
        const rect = document
          .querySelector('[data-testid="sigma-canvas-container"]')!
          .getBoundingClientRect();
        return {
          x: rect.left + vp.x,
          y: rect.top + vp.y,
          ratio: sigma.getCamera().getState().ratio as number,
        };
      }, nodeId);

    let last = { x: 0, y: 0 };
    for (let attempt = 0; attempt < 8; attempt++) {
      await center();
      // graphToViewport reads a per-frame matrix — wait for a render frame.
      await this.page.waitForTimeout(400);
      const m1 = await measure();
      await this.page.waitForTimeout(300);
      const m2 = await measure();
      last = m2;
      const stable = Math.abs(m1.x - m2.x) < 1 && Math.abs(m1.y - m2.y) < 1;
      const centeringHeld = Math.abs(m2.ratio - CLICK_RATIO) < 0.001;
      if (stable && centeringHeld) return { x: m2.x, y: m2.y };
    }
    return last;
  }

  /** Double-click a node with a fast (real-user) click cadence — the first
   * click starts an async expansion that can reposition nodes, so the second
   * click must land before that fetch resolves. */
  async doubleClickNode(nodeId: string): Promise<void> {
    const pos = await this.nodeScreenPosition(nodeId);
    await this.page.mouse.dblclick(pos.x, pos.y);
  }

  /** Click a node until its `expanded` flag flips, falling back to the sigma
   * event after 3 attempts (camera animations can steal a click mid-frame). */
  async expandNode(nodeId: string): Promise<void> {
    for (let attempt = 0; attempt < 3; attempt++) {
      const pos = await this.nodeScreenPosition(nodeId);
      await this.page.mouse.click(pos.x, pos.y);
      try {
        await expect
          .poll(
            async () => (await this.getNodeAttrs(nodeId))?.expanded === true,
            { timeout: 5_000, intervals: [400] }
          )
          .toBe(true);
        await this.dismissNodeDetailOverlay();
        return;
      } catch {
        // retry — the click may have landed mid camera animation
      }
    }
    // Deterministic fallback: fire sigma's clickNode event directly.
    await this.page.evaluate((id) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (window as any).__pfSigma.emit('clickNode', { node: id });
    }, nodeId);
    await expect
      .poll(async () => (await this.getNodeAttrs(nodeId))?.expanded === true, {
        timeout: 10_000,
        intervals: [400],
      })
      .toBe(true);
    await this.dismissNodeDetailOverlay();
  }

  /** Close the node detail overlay a single click leaves behind. */
  async dismissNodeDetailOverlay(): Promise<void> {
    if (await this.nodeDetailOverlay.isVisible().catch(() => false)) {
      await this.page.keyboard.press('Escape');
      await this.nodeDetailOverlay.waitFor({
        state: 'hidden',
        timeout: 5_000,
      });
    }
  }
}
