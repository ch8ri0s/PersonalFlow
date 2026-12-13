/**
 * Graph Mode Page Object
 *
 * Encapsulates the Epic 30 graph-mode surface: the Classic/Graph toggle,
 * the graph sidebar (view mode), the Sigma canvas, and the node detail
 * overlay.
 *
 * Node-level interaction uses the __pfGraph / __pfSigma test hooks exposed
 * by SigmaGraphCanvas: graphology attributes for state assertions, and
 * Sigma's graphToViewport for clicking nodes at real screen coordinates.
 */
import { Page, Locator, expect } from '@playwright/test';
import { BasePage } from './BasePage';

export class GraphModePage extends BasePage {
  readonly canvas: Locator;
  readonly container: Locator;
  readonly nodeDetailOverlay: Locator;
  /** Focus chip shown while the focus-driven camera is active (Story 61.3). */
  readonly focusChip: Locator;
  /** Hint shown while a node is isolated (click-to-isolate). */
  readonly isolateHint: Locator;

  constructor(page: Page) {
    super(page);
    this.canvas = page.locator('[data-testid="graph-mode-canvas"]');
    this.container = page.locator('[data-testid="sigma-canvas-container"]');
    this.nodeDetailOverlay = page.locator(
      '[data-testid="node-detail-overlay"]'
    );
    this.focusChip = page.locator('[data-testid="graph-focus-chip"]');
    this.isolateHint = page.locator('[data-testid="graph-isolate-hint"]');
  }

  /**
   * Wait until the chunked layout reports completion AND node positions stop
   * changing between two consecutive reads. The settled flag alone is the
   * necessary gate: chunked ForceAtlas2 (Epic 61 post-merge fix) can pause
   * between chunks for longer than the sampling window, so two identical
   * position samples can false-stable mid-convergence — observed as
   * deterministic wrong-geometry assertions on fast local machines while CI
   * passed. Positions are read in graph space (graphology attrs), NOT via
   * sigma's per-frame graphToViewport matrix, so there is no stale-matrix
   * race.
   */
  async waitForStableLayout(): Promise<void> {
    // Gate 1: the layout pipeline's own completion signal
    // (mirrorState.layoutSettled, exposed by SigmaGraphCanvas for e2e).
    await expect
      .poll(
        () =>
          this.page.evaluate(
            () =>
              (window as unknown as Record<string, unknown>)
                .__pfLayoutSettled === true
          ),
        { timeout: 20_000, intervals: [100, 250, 500] }
      )
      .toBe(true);

    // Gate 2 (belt-and-braces under AND, never OR): positions static across
    // two consecutive samples.
    let prev = '';
    await expect
      .poll(
        async () => {
          const snap = await this.page.evaluate(() => {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const g = (window as any).__pfGraph;
            if (!g?.forEachNode) return 'none';
            const parts: string[] = [];
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            g.forEachNode((id: string, a: any) => {
              parts.push(
                `${id}:${Math.round((a.x ?? 0) * 100)},${Math.round(
                  (a.y ?? 0) * 100
                )},${a.hidden ? 1 : 0}`
              );
            });
            // Explicit code-unit comparator (sonar S2871). Deliberately NOT
            // localeCompare: this fingerprint must be identical across polls
            // and machines, and localeCompare's collation is locale/ICU-
            // dependent.
            const byCodeUnit = (l: string, r: string): number => {
              if (l < r) return -1;
              return l > r ? 1 : 0;
            };
            parts.sort(byCodeUnit);
            return parts.join('|');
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

  /**
   * Graph-mode node click that waits for the node detail overlay it opens.
   *
   * The click sets `nodeDetailOpen` synchronously, but the overlay is a
   * `React.lazy` chunk and mounts later than the focus chip — on a 2-core CI
   * runner, hundreds of ms later. `closeNodeDetailOverlay` is a zero-wait
   * no-op when the overlay is not up yet, so a caller that clicks a node and
   * then a top-right graph control (mode toggle, Reset) raced the overlay:
   * it skipped the close, then the overlay mounted over the control and
   * intercepted every click attempt until the 30s timeout.
   *
   * Graph shell only — the classic Network page has no node detail overlay.
   */
  async clickNodeAndAwaitDetail(nodeId: string): Promise<void> {
    await this.clickNodeById(nodeId);
    await expect(this.nodeDetailOverlay).toBeVisible({ timeout: 10_000 });
  }

  /**
   * Fire Sigma's `clickStage` — a click on the empty background, which clears
   * click-to-isolate and restores the full view.
   */
  async clickBackground(): Promise<void> {
    await this.page.evaluate(() => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (window as any).__pfSigma.emit('clickStage', {});
    });
  }

  /**
   * IDs of every node Sigma is actually PAINTING, read from the post-`nodeReducer`
   * display cache — NOT the graphology `hidden` attribute. Click-to-isolate hides
   * non-neighborhood nodes by setting `isolateState: 'out'`, which the reducer
   * turns into `visibility: 'hidden'` at render time WITHOUT touching the
   * graphology attribute;
   * `getVisibleNodes()` (which reads that attribute) is therefore blind to isolate,
   * so isolate assertions must read the same cache the canvas paints from.
   */
  async renderedNodeIds(): Promise<string[]> {
    return this.page.evaluate(() => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const graph = (window as any).__pfGraph;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const sigma = (window as any).__pfSigma;
      const ids: string[] = [];
      if (!graph?.forEachNode || !sigma?.getNodeDisplayData) return ids;
      graph.forEachNode((id: string) => {
        // sigma 4 reports hiding through `visibility` (no `hidden` field).
        if (sigma.getNodeDisplayData(id)?.visibility !== 'hidden') ids.push(id);
      });
      // Code-unit compare (not localeCompare) — deterministic across
      // machines/ICU builds; see waitForStableLayout.
      return ids.sort((a, b) => {
        if (a < b) return -1;
        return a > b ? 1 : 0;
      });
    });
  }

  /** Whether Sigma is currently painting `nodeId` (post-`nodeReducer`). */
  async isNodeRendered(nodeId: string): Promise<boolean> {
    return (await this.renderedNodeIds()).includes(nodeId);
  }

  /** A node's `isolateState` overlay attribute (`'in' | 'out' | null`). */
  async isolateStateOf(nodeId: string): Promise<string | null> {
    return this.page.evaluate((id) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const graph = (window as any).__pfGraph;
      if (!graph?.hasNode?.(id)) return null;
      return (graph.getNodeAttribute(id, 'isolateState') ?? null) as
        string | null;
    }, nodeId);
  }

  /** Enter graph mode via the Classic/Graph toggle. */
  async enter(): Promise<void> {
    const toggle = this.page.locator('[data-testid="view-mode-graph"]');
    await toggle.waitFor({ state: 'visible', timeout: 15_000 });
    if ((await toggle.getAttribute('aria-checked')) !== 'true') {
      await toggle.click();
    }
    await this.canvas.waitFor({ timeout: 15_000 });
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

  /** Pick the mode via the Graph rail view-mode radios (Story 87.10). */
  async selectViewMode(mode: 'workRelationships' | 'tagLinked'): Promise<void> {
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
    // On narrow CI windows the node-detail overlay can physically cover the
    // mode toggle and intercept the click. It can also open just after a
    // one-shot visibility check (slow runners), so close it and click until
    // the click lands.
    await expect(async () => {
      await this.closeNodeDetailOverlay();
      await option.click({ timeout: 2_000 });
    }).toPass({ timeout: 20_000 });
    // Confirm the click landed. Without this a missed click surfaces later as
    // an unrelated timeout in whatever assertion follows.
    await expect(option).toHaveAttribute('aria-pressed', 'true');
  }

  /**
   * Whether a pointer at the centre of `testId` would hit that element (or a
   * descendant) — i.e. no overlay sits on top of it. A real hit-test via
   * `elementFromPoint`, so it reflects stacking and the actual rendered
   * layout, which a geometry-free unit test (happy-dom) cannot see.
   */
  async receivesPointerAtCenter(testId: string): Promise<boolean> {
    return this.page.evaluate((id) => {
      const el = document.querySelector(`[data-testid="${id}"]`);
      if (!el) return false;
      const r = el.getBoundingClientRect();
      const hit = document.elementFromPoint(
        r.left + r.width / 2,
        r.top + r.height / 2
      );
      return hit !== null && el.contains(hit);
    }, testId);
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
      // Code-unit compare (not localeCompare) — deterministic across
      // machines/ICU builds; see waitForStableLayout.
      return [...types].sort((a, b) => {
        if (a < b) return -1;
        return a > b ? 1 : 0;
      });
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
    await this.waitForStableLayout();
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

    for (let attempt = 0; attempt < 8; attempt++) {
      await center();
      // graphToViewport reads a per-frame matrix — wait for a render frame.
      await this.page.waitForTimeout(400);
      const m1 = await measure();
      await this.page.waitForTimeout(300);
      const m2 = await measure();
      const stable = Math.abs(m1.x - m2.x) < 1 && Math.abs(m1.y - m2.y) < 1;
      const centeringHeld = Math.abs(m2.ratio - CLICK_RATIO) < 0.001;
      if (stable && centeringHeld) return { x: m2.x, y: m2.y };
    }
    // Never hand back a possibly-stale position — a click at stale
    // coordinates hits the wrong node (or empty canvas) and produces a
    // far-harder-to-debug downstream failure than an explicit throw here.
    throw new Error(
      `nodeScreenPosition(${nodeId}): camera centering never stabilized after 8 attempts`
    );
  }

  /** Double-click a node with a fast (real-user) click cadence — the first
   * click focuses the node, which animates the camera and can move it under
   * the pointer, so the second click must land before that animation runs. */
  async doubleClickNode(nodeId: string): Promise<void> {
    // sigma 4 hit-tests a click by reading its GPU picking buffer, so a click
    // lands on whatever the last frame drew. A late camera re-fit (layout
    // settling after the centering) can move the node away in between —
    // common on CI's software WebGL — so re-center until sigma itself reports
    // the node under the pointer.
    for (let attempt = 0; attempt < 5; attempt++) {
      const pos = await this.nodeScreenPosition(nodeId);
      await this.page.mouse.move(pos.x, pos.y);
      await this.page.waitForTimeout(250);
      const underPointer = await this.page.evaluate(
        ({ id, x, y }) => {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const sigma = (window as any).__pfSigma;
          const rect = document
            .querySelector('[data-testid="sigma-canvas-container"]')!
            .getBoundingClientRect();
          const hit = sigma.getHitAtPosition({
            x: x - rect.left,
            y: y - rect.top,
          });
          return hit?.kind === 'node' && hit.key === id;
        },
        { id: nodeId, x: pos.x, y: pos.y }
      );
      if (underPointer) {
        await this.page.mouse.dblclick(pos.x, pos.y);
        return;
      }
    }
    throw new Error(
      `doubleClickNode(${nodeId}): sigma never reported the node under the pointer`
    );
  }

  /** Close the node detail overlay via its X button — the realistic user
   * action, and unlike Escape (#719: one Escape clears isolation + focus +
   * overlay together) it preserves the isolate/focus state a test may still
   * be asserting on. No-op when the overlay is not open — a zero-wait check,
   * so after a node click use `clickNodeAndAwaitDetail` first, or the overlay
   * can mount after this returns. */
  async closeNodeDetailOverlay(): Promise<void> {
    if (!(await this.nodeDetailOverlay.isVisible().catch(() => false))) return;
    await this.nodeDetailOverlay
      .locator('[data-testid="node-detail-close"]')
      .click();
    await this.nodeDetailOverlay.waitFor({ state: 'hidden', timeout: 5000 });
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
