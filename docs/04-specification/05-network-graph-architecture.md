# PersonalFLOW - Network Graph Visualization Architecture

> **PARTLY SUPERSEDED (2026-11-19).** The expand-on-click design in this file — the `kg:graph:expand` IPC channel, `networkGraphService.expandNode`, the store's `expandNode` action and `expanding` loading state, and the "expand nodes on demand" e2e test — was never implemented, and Epic 61 deliberately retired expand-on-click. Do not restore it from this document; code wins over this prose (see the Source-of-Truth Map in the root `CLAUDE.md`).

## Executive Summary

This document defines the complete architecture for the network graph visualization feature in PersonalFLOW. The design leverages the Knowledge Graph architecture to provide performant, scalable visualization of entity relationships with support for 100+ nodes, real-time filtering, and interactive exploration.

## Architecture Overview

```mermaid
graph TB
    subgraph Frontend Layer
        NP[Network Page Component]
        GS[Graph State Manager]
        GR[Graph Renderer]
        WW[Web Worker Pool]
    end

    subgraph IPC Layer
        IH[IPC Handlers]
        QL[Query Layer]
        CM[Cache Manager]
    end

    subgraph Backend Services
        NGS[NetworkGraphService]
        RS[RelationshipService]
        ES[EntityService]
        SS[SearchService]
    end

    subgraph Data Layer
        KG[Knowledge Graph]
        VC[View Cache]
        EC[Entity Cache]
    end

    NP --> GS
    GS --> GR
    GS --> WW
    GS --> IH
    IH --> QL
    QL --> CM
    QL --> NGS
    NGS --> RS
    NGS --> ES
    NGS --> SS
    RS --> KG
    ES --> KG
    SS --> KG
    CM --> VC
    ES --> EC
```

---

## 1. Data Architecture

### 1.1 Graph Query Architecture

```typescript
// Optimized graph query using recursive CTE
interface GraphQuery {
  rootEntityId: string;
  maxDepth: number; // 1-5 levels
  filters: {
    entityTypes?: EntityType[];
    relationTypes?: RelationType[];
    timeRange?: { from: Date; to: Date };
    confidenceThreshold?: number;
  };
  pagination: {
    nodeLimit?: number; // Max nodes to return
    pageSize?: number; // For paginated loading
    cursor?: string; // For cursor-based pagination
  };
}

// Query result with performance metrics
interface GraphQueryResult {
  nodes: GraphNode[];
  edges: GraphEdge[];
  metadata: {
    totalNodes: number;
    totalEdges: number;
    truncated: boolean;
    executionTimeMs: number;
    cacheHit: boolean;
  };
  pagination: {
    hasMore: boolean;
    nextCursor?: string;
  };
}
```

### 1.2 Optimal Data Structure

```typescript
// Lightweight node structure for rendering
interface GraphNode {
  id: string;
  type: EntityType;
  label: string;
  properties: {
    // Only essential properties for display
    displayName?: string;
    subtitle?: string;
    avatarUrl?: string;
    color?: string;
    size?: number;
  };
  metrics: {
    degree: number; // Number of connections
    centrality?: number; // Importance in network
    depth: number; // Distance from root
  };
}

// Edge structure with metadata
interface GraphEdge {
  id: string;
  source: string;
  target: string;
  type: RelationType;
  properties?: {
    strength?: number;
    confidence?: number;
    label?: string;
    since?: Date;
  };
}

// Adjacency list for efficient traversal
interface GraphStructure {
  adjacencyList: Map<string, Set<string>>;
  nodeMap: Map<string, GraphNode>;
  edgeMap: Map<string, GraphEdge>;

  // Performance optimizations
  nodesByType: Map<EntityType, Set<string>>;
  edgesByType: Map<RelationType, Set<string>>;
  nodesByDepth: Map<number, Set<string>>;
}
```

### 1.3 Caching Strategy

```typescript
// Multi-layer caching architecture
interface CacheStrategy {
  // L1: Frontend memory cache (session-based)
  memoryCache: {
    type: 'LRU';
    maxSize: 100; // Max cached graphs
    ttl: 300000; // 5 minutes
    keyStrategy: 'entityId:depth:filters';
  };

  // L2: IPC result cache (process-based)
  ipcCache: {
    type: 'LRU';
    maxSize: 50;
    ttl: 600000; // 10 minutes
    invalidateOn: ['entity:update', 'relation:create', 'relation:delete'];
  };

  // L3: SQLite materialized views
  databaseCache: {
    type: 'MATERIALIZED_VIEW';
    refreshStrategy: 'ON_DEMAND' | 'SCHEDULED';
    views: [
      'network_1_hop', // Pre-computed 1-hop networks
      'network_2_hop', // Pre-computed 2-hop networks
      'entity_metrics' // Pre-computed centrality metrics
    ];
  };
}

// Cache invalidation strategy
interface CacheInvalidation {
  strategies: {
    immediate: ['entity:delete', 'relation:delete'];
    delayed: ['entity:update', 'relation:update'];
    batch: ['bulk:import', 'merge:complete'];
  };
  propagation: 'CASCADE' | 'SELECTIVE';
}
```

### 1.4 Pagination & Lazy Loading

```typescript
// Progressive loading strategy
interface ProgressiveLoadingStrategy {
  initial: {
    strategy: 'DEPTH_FIRST';
    loadDepth: 2;
    maxNodes: 50;
  };

  expansion: {
    strategy: 'ON_DEMAND';
    trigger: 'NODE_CLICK' | 'VIEWPORT_PROXIMITY';
    batchSize: 25;
    maxTotalNodes: 500;
  };

  virtualization: {
    enabled: true;
    visibleNodeBuffer: 1.5; // Load 1.5x viewport
    cullInvisible: true;
    lodThreshold: 100; // Level-of-detail at 100+ nodes
  };
}
```

---

## 2. Backend Services Architecture

### 2.1 NetworkGraphService (New Service)

```typescript
/**
 * Dedicated service for network graph operations
 * Optimized for graph queries and visualization data
 */
export class NetworkGraphService extends BaseService {
  private cacheManager: GraphCacheManager;
  private metricsCalculator: GraphMetricsCalculator;

  /**
   * Get network graph with optimizations
   * Uses CTE for efficient traversal
   */
  async getNetworkGraph(
    options: GraphQuery
  ): Promise<ServiceResult<GraphQueryResult>> {
    // Check cache first
    const cached = await this.cacheManager.get(options);
    if (cached) return { success: true, data: cached };

    // Execute optimized CTE query
    const result = await this.executeGraphQuery(options);

    // Calculate metrics in parallel
    const metrics = await this.metricsCalculator.calculate(result);

    // Cache result
    await this.cacheManager.set(options, result);

    return { success: true, data: result };
  }

  /**
   * Get graph metrics for analytics
   */
  async getGraphMetrics(entityId: string): Promise<ServiceResult<GraphMetrics>> {
    const metrics = await this.db.query(`
      WITH RECURSIVE network AS (
        -- CTE for network metrics calculation
        SELECT
          COUNT(DISTINCT entity_id) as node_count,
          COUNT(*) as edge_count,
          AVG(degree) as avg_degree,
          MAX(depth) as max_depth
        FROM network_traversal
      )
    `);

    return { success: true, data: metrics };
  }

  /**
   * Stream large graphs for progressive rendering
   */
  async *streamNetworkGraph(
    options: GraphQuery
  ): AsyncGenerator<GraphChunk, void, unknown> {
    const pageSize = options.pagination?.pageSize || 50;
    let cursor = options.pagination?.cursor;

    while (true) {
      const chunk = await this.getGraphChunk(options, cursor, pageSize);
      yield chunk;

      if (!chunk.hasMore) break;
      cursor = chunk.nextCursor;
    }
  }
}
```

### 2.2 IPC Handler Extensions

```typescript
// New IPC channels for graph operations
export const graphHandlers = {
  'kg:graph:network': {
    schema: z.object({
      entityId: z.string().uuid(),
      depth: z.number().min(1).max(5),
      filters: z.object({
        entityTypes: z.array(z.string()).optional(),
        relationTypes: z.array(z.string()).optional(),
      }).optional(),
      pagination: z.object({
        limit: z.number().optional(),
        cursor: z.string().optional(),
      }).optional(),
    }),
    handler: async (params) => {
      return services.networkGraphService.getNetworkGraph(params);
    },
    rateLimit: { maxRequests: 50, windowMs: 60000 },
  },

  'kg:graph:metrics': {
    schema: z.object({ entityId: z.string().uuid() }),
    handler: async (params) => {
      return services.networkGraphService.getGraphMetrics(params.entityId);
    },
  },

  // SUPERSEDED: never implemented; expand-on-click was retired in Epic 61.
  'kg:graph:expand': {
    schema: z.object({
      nodeId: z.string().uuid(),
      depth: z.number().min(1).max(2),
    }),
    handler: async (params) => {
      return services.networkGraphService.expandNode(params);
    },
  },

  'kg:graph:stream': {
    schema: z.object({
      entityId: z.string().uuid(),
      depth: z.number(),
      chunkSize: z.number().default(50),
    }),
    handler: async function* (params) {
      yield* services.networkGraphService.streamNetworkGraph(params);
    },
  },
};
```

### 2.3 Graph Traversal Algorithms

```typescript
// Optimized traversal strategies
interface TraversalStrategy {
  algorithm: 'BFS' | 'DFS' | 'BIDIRECTIONAL' | 'A_STAR';

  // BFS with level-order traversal
  bfs: {
    visitOrder: 'LEVEL_ORDER';
    pruning: {
      maxNodesPerLevel: 100;
      skipLowConfidence: true;
      confidenceThreshold: 0.5;
    };
  };

  // Bidirectional for path finding
  bidirectional: {
    meetInMiddle: true;
    maxDepthEachDirection: 3;
  };

  // A* for weighted shortest path
  aStar: {
    heuristic: 'EUCLIDEAN' | 'MANHATTAN';
    weightProperty: 'strength' | 'confidence';
  };
}

// SQL CTE implementation for efficient traversal
const GRAPH_TRAVERSAL_CTE = `
WITH RECURSIVE network(
  entity_id, depth, path, visited,
  relation_type, confidence, cycle_detected
) AS (
  -- Base case: start node
  SELECT
    id as entity_id,
    0 as depth,
    json_array(id) as path,
    json_array(id) as visited,
    NULL as relation_type,
    1.0 as confidence,
    0 as cycle_detected
  FROM entities
  WHERE id = $rootId AND is_current = 1

  UNION ALL

  -- Recursive case with optimizations
  SELECT
    CASE
      WHEN $direction IN ('outgoing', 'both') THEN r.to_entity_id
      WHEN $direction = 'incoming' THEN r.from_entity_id
    END as entity_id,
    n.depth + 1,
    json_insert(n.path, '$[#]', r.to_entity_id),
    json_insert(n.visited, '$[#]', r.to_entity_id),
    r.relation_type,
    r.confidence * n.confidence, -- Propagate confidence
    CASE
      WHEN json_array_length(n.visited) != json_array_length(DISTINCT n.visited)
      THEN 1 ELSE 0
    END as cycle_detected
  FROM network n
  JOIN relations r ON (
    ($direction IN ('outgoing', 'both') AND r.from_entity_id = n.entity_id) OR
    ($direction IN ('incoming', 'both') AND r.to_entity_id = n.entity_id)
  )
  JOIN entities e ON e.id = r.to_entity_id
  WHERE
    n.depth < $maxDepth
    AND r.is_current = 1
    AND e.is_current = 1
    AND ($relationTypes IS NULL OR r.relation_type IN ($relationTypes))
    AND r.confidence >= $minConfidence
    AND n.cycle_detected = 0
    -- Pruning: limit nodes per level
    AND (
      SELECT COUNT(*)
      FROM network n2
      WHERE n2.depth = n.depth + 1
    ) < $maxNodesPerLevel
)
SELECT * FROM network;
`;
```

### 2.4 Filtering & Aggregation

```typescript
// Advanced filtering capabilities
interface GraphFilters {
  // Entity filters
  entityFilters: {
    types?: EntityType[];
    properties?: Record<string, any>;
    search?: string;
    tags?: string[];
    dateRange?: { from: Date; to: Date };
  };

  // Relationship filters
  relationFilters: {
    types?: RelationType[];
    minStrength?: number;
    minConfidence?: number;
    properties?: Record<string, any>;
  };

  // Graph-specific filters
  graphFilters: {
    minDegree?: number; // Hide nodes with few connections
    maxDegree?: number; // Hide super-connectors
    clustering?: boolean; // Group by communities
    hideOrphans?: boolean; // Hide unconnected nodes
  };
}

// Aggregation for dense networks
interface GraphAggregation {
  strategy: 'CLUSTER' | 'SUMMARIZE' | 'SAMPLE';

  clustering: {
    algorithm: 'LOUVAIN' | 'LABEL_PROPAGATION';
    minClusterSize: 3;
    maxClusters: 20;
  };

  summarization: {
    groupBy: 'TYPE' | 'TAG' | 'PROPERTY';
    showTopN: 10;
    aggregateEdges: true;
  };

  sampling: {
    strategy: 'RANDOM' | 'DEGREE_BIASED' | 'CENTRALITY_BIASED';
    sampleSize: 100;
    preserveImportant: true;
  };
}
```

---

## 3. State Management Architecture

### 3.1 Graph State Manager

```typescript
// Centralized graph state management
interface GraphState {
  // Core graph data
  graph: {
    nodes: Map<string, GraphNode>;
    edges: Map<string, GraphEdge>;
    structure: GraphStructure;
  };

  // View state
  view: {
    center: { x: number; y: number };
    zoom: number;
    rotation: number;
    viewport: { width: number; height: number };
  };

  // Selection state
  selection: {
    selectedNodes: Set<string>;
    selectedEdges: Set<string>;
    hoveredNode?: string;
    focusedNode?: string;
  };

  // Filter state
  filters: GraphFilters;

  // Layout state
  layout: {
    algorithm: LayoutAlgorithm;
    running: boolean;
    progress: number;
    positions: Map<string, Position>;
  };

  // Performance state
  performance: {
    fps: number;
    renderTime: number;
    nodeCount: number;
    visibleNodes: number;
    culledNodes: number;
  };

  // Loading state
  loading: {
    initial: boolean;
    expanding: Set<string>;
    error?: Error;
  };
}

// State management with React Context + Zustand
export const useGraphStore = create<GraphStore>((set, get) => ({
  // State
  ...initialGraphState,

  // Actions
  loadGraph: async (entityId: string, options: GraphOptions) => {
    set({ loading: { initial: true } });

    try {
      const result = await window.kg.graph.getNetwork({
        entityId,
        depth: options.depth,
        filters: options.filters,
      });

      if (result.success) {
        const graph = processGraphData(result.data);
        set({
          graph,
          loading: { initial: false },
        });

        // Start layout calculation in worker
        get().calculateLayout();
      }
    } catch (error) {
      set({
        loading: { initial: false, error },
      });
    }
  },

  // SUPERSEDED: never implemented; expand-on-click was retired in Epic 61.
  expandNode: async (nodeId: string) => {
    const { loading } = get();
    set({
      loading: {
        ...loading,
        expanding: new Set([...loading.expanding, nodeId]),
      },
    });

    const result = await window.kg.graph.expand({
      nodeId,
      depth: 1,
    });

    if (result.success) {
      get().mergeGraphData(result.data);
    }

    set({
      loading: {
        ...loading,
        expanding: new Set(
          [...loading.expanding].filter(id => id !== nodeId)
        ),
      },
    });
  },

  // ... other actions
}));
```

### 3.2 Selection & Navigation State

```typescript
// Selection management
interface SelectionManager {
  // Single selection
  selectNode(nodeId: string): void;
  selectEdge(edgeId: string): void;

  // Multi-selection
  addToSelection(ids: string[]): void;
  removeFromSelection(ids: string[]): void;
  toggleSelection(id: string): void;

  // Selection queries
  getSelectedNodes(): GraphNode[];
  getSelectedSubgraph(): GraphStructure;

  // Selection operations
  selectConnected(nodeId: string, depth: number): void;
  selectPath(fromId: string, toId: string): void;
  selectByFilter(filter: (node: GraphNode) => boolean): void;

  // Clear
  clearSelection(): void;
}

// Navigation state
interface NavigationState {
  history: NavigationEntry[];
  currentIndex: number;

  // Navigation actions
  navigateToNode(nodeId: string): void;
  navigateBack(): void;
  navigateForward(): void;

  // Bookmarks
  bookmarks: Map<string, ViewState>;
  saveBookmark(name: string): void;
  loadBookmark(name: string): void;
}
```

### 3.3 Filter State Management

```typescript
// Dynamic filter state
interface FilterState {
  active: GraphFilters;
  presets: Map<string, GraphFilters>;

  // Filter actions
  applyFilter(filter: Partial<GraphFilters>): void;
  clearFilter(filterKey: string): void;
  clearAllFilters(): void;

  // Preset management
  savePreset(name: string, filters: GraphFilters): void;
  loadPreset(name: string): void;
  deletePreset(name: string): void;

  // Filter effects
  getFilteredGraph(): GraphStructure;
  getHiddenNodes(): Set<string>;
  getHiddenEdges(): Set<string>;
}

// Real-time filter updates
const useFilteredGraph = () => {
  const { graph, filters } = useGraphStore();

  return useMemo(() => {
    return applyFilters(graph, filters);
  }, [graph, filters]);
};
```

---

## 4. Component Architecture

### 4.1 Component Hierarchy

```typescript
// Main network page component
<NetworkPage>
  <GraphProvider>
    <GraphToolbar>
      <SearchBar />
      <FilterPanel />
      <LayoutControls />
      <ViewControls />
    </GraphToolbar>

    <GraphContainer>
      <GraphCanvas>
        <WebGLRenderer />
        <SVGOverlay />
        <InteractionLayer />
      </GraphCanvas>

      <GraphMinimap />
      <GraphLegend />
    </GraphContainer>

    <GraphSidebar>
      <NodeDetailsPanel />
      <PathAnalysis />
      <GraphStatistics />
    </GraphSidebar>
  </GraphProvider>
</NetworkPage>
```

### 4.2 Rendering Components

```typescript
// WebGL-based graph renderer for performance
interface GraphRenderer {
  renderer: 'WEBGL' | 'CANVAS' | 'SVG';

  // WebGL renderer for large graphs
  webgl: {
    library: 'THREE.js' | 'PIXI.js' | 'CUSTOM';
    features: {
      instancing: true; // Instance rendering for nodes
      batching: true; // Batch draw calls
      culling: true; // Frustum culling
      lod: true; // Level of detail
      atlas: true; // Texture atlasing for icons
    };
  };

  // Hybrid rendering strategy
  hybrid: {
    nodes: 'WEBGL'; // Fast node rendering
    edges: 'WEBGL'; // Fast edge rendering
    labels: 'HTML'; // Clear text rendering
    overlays: 'SVG'; // Precise interactions
  };

  // Progressive enhancement
  fallback: {
    maxNodesForSVG: 100;
    maxNodesForCanvas: 500;
    defaultToWebGL: true;
  };
}

// Graph canvas component
export const GraphCanvas: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<GraphRenderer>();
  const { graph, view, selection } = useGraphStore();

  useEffect(() => {
    // Initialize renderer based on graph size
    const nodeCount = graph.nodes.size;

    if (nodeCount > 500) {
      rendererRef.current = new WebGLRenderer(canvasRef.current);
    } else if (nodeCount > 100) {
      rendererRef.current = new CanvasRenderer(canvasRef.current);
    } else {
      rendererRef.current = new SVGRenderer(canvasRef.current);
    }

    return () => rendererRef.current?.dispose();
  }, []);

  // Render loop with RAF
  useAnimationFrame(() => {
    rendererRef.current?.render(graph, view, selection);
  });

  return (
    <div className="relative w-full h-full">
      <canvas ref={canvasRef} className="absolute inset-0" />
      <InteractionOverlay />
      <LabelLayer />
    </div>
  );
};
```

### 4.3 Interaction Components

```typescript
// Interaction layer for mouse/touch events
interface InteractionLayer {
  // Mouse interactions
  mouse: {
    pan: boolean;
    zoom: 'WHEEL' | 'PINCH' | 'BUTTONS';
    rotate: boolean;
    select: 'CLICK' | 'DRAG' | 'LASSO';
  };

  // Touch interactions
  touch: {
    pan: 'SINGLE' | 'DOUBLE';
    zoom: 'PINCH';
    tap: 'SELECT';
    longPress: 'CONTEXT_MENU';
  };

  // Keyboard shortcuts
  keyboard: {
    'Cmd+A': 'SELECT_ALL';
    'Delete': 'DELETE_SELECTED';
    'Space': 'FIT_TO_SCREEN';
    'F': 'FOCUS_SELECTED';
    'L': 'TOGGLE_LABELS';
  };
}

// Interaction handlers
export const useGraphInteractions = () => {
  const { graph, selection, view } = useGraphStore();

  const handleNodeClick = useCallback((nodeId: string, event: MouseEvent) => {
    if (event.shiftKey) {
      selection.toggleSelection(nodeId);
    } else if (event.metaKey) {
      selection.addToSelection([nodeId]);
    } else {
      selection.selectNode(nodeId);
    }
  }, [selection]);

  const handleCanvasDrag = useCallback((delta: Point) => {
    view.pan(delta);
  }, [view]);

  const handleWheel = useCallback((delta: number, point: Point) => {
    view.zoomAt(point, delta);
  }, [view]);

  return {
    handleNodeClick,
    handleCanvasDrag,
    handleWheel,
    // ... other handlers
  };
};
```

### 4.4 Control Components

```typescript
// Graph controls toolbar
export const GraphControls: React.FC = () => {
  const { layout, view, filters } = useGraphStore();

  return (
    <div className="flex items-center gap-2 p-2">
      {/* Layout controls */}
      <LayoutSelector
        current={layout.algorithm}
        onChange={layout.setAlgorithm}
        options={['force', 'hierarchical', 'circular', 'grid']}
      />

      {/* View controls */}
      <ViewControls
        zoom={view.zoom}
        onZoomIn={() => view.zoomIn()}
        onZoomOut={() => view.zoomOut()}
        onFitToScreen={() => view.fitToScreen()}
        onResetView={() => view.reset()}
      />

      {/* Filter controls */}
      <FilterDropdown
        filters={filters.active}
        onChange={filters.applyFilter}
        presets={filters.presets}
      />

      {/* Search */}
      <GraphSearch
        onSearch={(query) => filters.applyFilter({ search: query })}
      />

      {/* Export */}
      <ExportButton
        formats={['PNG', 'SVG', 'JSON']}
        onExport={(format) => exportGraph(format)}
      />
    </div>
  );
};
```

---

## 5. Performance Optimization

### 5.1 Rendering Optimizations

```typescript
// Performance optimization strategies
interface RenderingOptimizations {
  // Viewport culling
  culling: {
    strategy: 'FRUSTUM' | 'QUADTREE';
    margin: 1.2; // Render 20% outside viewport
    updateFrequency: 'IMMEDIATE' | 'DEBOUNCED';
  };

  // Level of detail (LOD)
  lod: {
    levels: [
      { distance: 0, detail: 'FULL' },
      { distance: 100, detail: 'MEDIUM' },
      { distance: 200, detail: 'LOW' },
      { distance: 300, detail: 'ICON' },
    ];

    nodeSimplification: {
      full: 'COMPLEX_SHAPE',
      medium: 'SIMPLE_SHAPE',
      low: 'CIRCLE',
      icon: 'DOT',
    };

    edgeSimplification: {
      full: 'CURVED_WITH_ARROW',
      medium: 'STRAIGHT_WITH_ARROW',
      low: 'STRAIGHT_LINE',
      icon: 'HIDDEN',
    };
  };

  // Batching
  batching: {
    nodes: true;
    edges: true;
    labels: true;
    maxBatchSize: 1000;
  };

  // Texture atlasing
  atlas: {
    nodeIcons: true;
    maxTextureSize: 2048;
    padding: 2;
  };
}

// Frame budget management
class FrameBudgetManager {
  private targetFPS = 60;
  private frameTime = 1000 / this.targetFPS;
  private lastFrameTime = 0;

  shouldRender(): boolean {
    const now = performance.now();
    const delta = now - this.lastFrameTime;

    if (delta >= this.frameTime) {
      this.lastFrameTime = now;
      return true;
    }

    return false;
  }

  async renderWithBudget(tasks: RenderTask[]): Promise<void> {
    const deadline = performance.now() + this.frameTime;

    for (const task of tasks) {
      if (performance.now() > deadline) {
        // Defer remaining tasks to next frame
        requestAnimationFrame(() => this.renderWithBudget(tasks));
        break;
      }

      await task.execute();
    }
  }
}
```

### 5.2 Web Worker Architecture

```typescript
// Web Worker pool for heavy computations
interface WorkerPool {
  workers: Worker[];
  maxWorkers: number;
  taskQueue: WorkerTask[];

  // Layout calculation worker
  layoutWorker: {
    path: './workers/layout.worker.js';
    tasks: ['forceLayout', 'hierarchicalLayout', 'circularLayout'];
  };

  // Metrics calculation worker
  metricsWorker: {
    path: './workers/metrics.worker.js';
    tasks: ['centrality', 'clustering', 'pathfinding'];
  };

  // Filter/search worker
  searchWorker: {
    path: './workers/search.worker.js';
    tasks: ['fuzzySearch', 'filterGraph', 'findPaths'];
  };
}

// Layout calculation in worker
// workers/layout.worker.ts
self.onmessage = (event: MessageEvent) => {
  const { type, data } = event.data;

  switch (type) {
    case 'FORCE_LAYOUT':
      const positions = calculateForceLayout(data.nodes, data.edges);
      self.postMessage({ type: 'LAYOUT_COMPLETE', positions });
      break;

    case 'HIERARCHICAL_LAYOUT':
      const hierarchy = calculateHierarchicalLayout(data.nodes, data.edges);
      self.postMessage({ type: 'LAYOUT_COMPLETE', positions: hierarchy });
      break;
  }
};

// Using workers in component
const useLayoutWorker = () => {
  const workerRef = useRef<Worker>();
  const [positions, setPositions] = useState<Map<string, Position>>();

  useEffect(() => {
    workerRef.current = new Worker('./workers/layout.worker.js');

    workerRef.current.onmessage = (event) => {
      if (event.data.type === 'LAYOUT_COMPLETE') {
        setPositions(new Map(event.data.positions));
      }
    };

    return () => workerRef.current?.terminate();
  }, []);

  const calculateLayout = useCallback((nodes: GraphNode[], edges: GraphEdge[]) => {
    workerRef.current?.postMessage({
      type: 'FORCE_LAYOUT',
      data: { nodes, edges },
    });
  }, []);

  return { positions, calculateLayout };
};
```

### 5.3 Virtualization & Scrolling

```typescript
// Virtual scrolling for node lists
interface VirtualScrolling {
  // Viewport-based culling
  viewport: {
    visible: Rectangle;
    buffer: Rectangle; // Slightly larger than visible
    total: Rectangle; // Full graph bounds
  };

  // Quadtree for spatial indexing
  quadtree: {
    maxDepth: 8;
    maxNodesPerQuad: 10;
    dynamicRebalancing: true;
  };

  // Render only visible nodes
  getVisibleNodes(viewport: Rectangle): GraphNode[] {
    return this.quadtree.query(viewport);
  }

  // Progressive rendering
  renderProgressive(nodes: GraphNode[]): void {
    const chunks = chunk(nodes, 50);

    chunks.forEach((chunk, i) => {
      requestIdleCallback(() => {
        this.renderChunk(chunk);
      }, { timeout: 100 * i });
    });
  }
}
```

### 5.4 Debouncing & Throttling

```typescript
// Performance-critical event handling
interface EventOptimization {
  // Debounced events
  debounced: {
    search: 250; // ms
    filter: 150;
    layout: 500;
  };

  // Throttled events
  throttled: {
    zoom: 16; // ~60fps
    pan: 16;
    hover: 100;
  };

  // Request animation frame
  animated: ['render', 'layout', 'transition'];
}

// Optimized event handlers
export const useOptimizedHandlers = () => {
  // Debounced search
  const handleSearch = useMemo(
    () => debounce((query: string) => {
      searchGraph(query);
    }, 250),
    []
  );

  // Throttled zoom
  const handleZoom = useMemo(
    () => throttle((delta: number) => {
      view.zoom(delta);
    }, 16),
    []
  );

  // RAF-based rendering
  const handleRender = useCallback(() => {
    requestAnimationFrame(() => {
      renderer.render();
    });
  }, []);

  return { handleSearch, handleZoom, handleRender };
};
```

---

## 6. Integration Architecture

### 6.1 Search Integration

```typescript
// Integration with SearchService
interface GraphSearchIntegration {
  // Real-time search
  search: {
    index: 'ENTITIES' | 'RELATIONS' | 'FULL_TEXT';
    fields: ['name', 'type', 'properties'];
    fuzzy: true;
    maxResults: 50;
  };

  // Search-to-graph navigation
  navigation: {
    onSelect: (entity: Entity) => void;
    highlightPath: boolean;
    centerOnResult: true;
    zoomToFit: true;
  };

  // Search filters as graph filters
  searchFilters: {
    convertToGraphFilter: (search: SearchQuery) => GraphFilters;
    applyToGraph: (filters: GraphFilters) => void;
  };
}

// Search integration hook
export const useGraphSearch = () => {
  const { filters, view, graph } = useGraphStore();
  const [results, setResults] = useState<SearchResult[]>([]);

  const search = useCallback(async (query: string) => {
    const searchResult = await window.kg.search.entities({
      query,
      types: filters.active.entityTypes,
    });

    if (searchResult.success) {
      setResults(searchResult.data);

      // Highlight search results in graph
      const resultIds = new Set(searchResult.data.map(r => r.id));
      graph.highlightNodes(resultIds);
    }
  }, [filters, graph]);

  const navigateToResult = useCallback((entityId: string) => {
    const node = graph.nodes.get(entityId);

    if (node) {
      view.centerOn(node.position);
      selection.selectNode(entityId);
    } else {
      // Load node into graph if not present
      expandToNode(entityId);
    }
  }, [graph, view]);

  return { search, results, navigateToResult };
};
```

### 6.2 RelationshipService Integration

```typescript
// Direct integration with RelationshipService
interface RelationshipIntegration {
  // Live relationship updates
  subscriptions: {
    onCreate: (callback: (relation: Relation) => void) => void;
    onUpdate: (callback: (relation: Relation) => void) => void;
    onDelete: (callback: (relationId: string) => void) => void;
  };

  // Relationship operations from graph
  operations: {
    createFromGraph: (from: string, to: string, type: RelationType) => Promise<void>;
    updateFromGraph: (relationId: string, updates: Partial<Relation>) => Promise<void>;
    deleteFromGraph: (relationId: string) => Promise<void>;
  };

  // Relationship analysis
  analysis: {
    findPaths: (from: string, to: string) => Promise<Path[]>;
    getCommonConnections: (ids: string[]) => Promise<Entity[]>;
    calculateCentrality: (entityId: string) => Promise<number>;
  };
}
```

### 6.3 Contact/Company Detail Integration

```typescript
// Navigation to detail views
interface DetailViewIntegration {
  // Open entity details
  openDetails: {
    trigger: 'DOUBLE_CLICK' | 'CONTEXT_MENU' | 'HOTKEY';
    target: 'MODAL' | 'SIDEBAR' | 'NEW_TAB';

    routing: {
      contact: '/contacts/:id';
      company: '/companies/:id';
      generic: '/entities/:id';
    };
  };

  // Quick actions from graph
  quickActions: {
    contact: ['edit', 'email', 'addNote', 'schedule'];
    company: ['edit', 'website', 'employees', 'addNote'];
  };

  // Context menu
  contextMenu: {
    node: NodeContextMenu;
    edge: EdgeContextMenu;
    canvas: CanvasContextMenu;
  };
}

// Entity detail panel
export const EntityDetailPanel: React.FC<{ entityId: string }> = ({ entityId }) => {
  const entity = useEntity(entityId);
  const relations = useEntityRelations(entityId);

  return (
    <div className="p-4 space-y-4">
      <EntityHeader entity={entity} />

      <QuickActions
        entity={entity}
        onAction={(action) => handleQuickAction(action, entity)}
      />

      <RelationshipList
        relations={relations}
        onSelect={(relation) => navigateToEntity(relation.to_entity_id)}
      />

      <EntityMetrics entity={entity} />
    </div>
  );
};
```

---

## 7. Testing Strategy

### 7.1 Unit Testing

```typescript
// Service layer tests
describe('NetworkGraphService', () => {
  it('should return graph within depth limit', async () => {
    const result = await service.getNetworkGraph({
      rootEntityId: 'test-id',
      maxDepth: 2,
    });

    expect(result.data.nodes).toHaveLength(expectedNodeCount);
    expect(Math.max(...result.data.nodes.map(n => n.metrics.depth))).toBe(2);
  });

  it('should cache repeated queries', async () => {
    const query = { rootEntityId: 'test-id', maxDepth: 2 };

    const result1 = await service.getNetworkGraph(query);
    const result2 = await service.getNetworkGraph(query);

    expect(result2.data.metadata.cacheHit).toBe(true);
    expect(result2.data.metadata.executionTimeMs).toBeLessThan(
      result1.data.metadata.executionTimeMs
    );
  });
});

// Component tests
describe('GraphCanvas', () => {
  it('should render nodes and edges', () => {
    const { container } = render(
      <GraphCanvas nodes={mockNodes} edges={mockEdges} />
    );

    expect(container.querySelectorAll('.graph-node')).toHaveLength(mockNodes.length);
    expect(container.querySelectorAll('.graph-edge')).toHaveLength(mockEdges.length);
  });

  it('should handle node selection', () => {
    const onSelect = jest.fn();
    const { getByTestId } = render(
      <GraphCanvas nodes={mockNodes} onNodeSelect={onSelect} />
    );

    fireEvent.click(getByTestId('node-1'));
    expect(onSelect).toHaveBeenCalledWith('node-1');
  });
});
```

### 7.2 Integration Testing

```typescript
// E2E graph visualization tests
describe('Network Graph Page', () => {
  it('should load and display graph', async () => {
    await page.goto('/network');

    // Search for entity
    await page.fill('[data-testid="graph-search"]', 'John Doe');
    await page.click('[data-testid="search-result-1"]');

    // Wait for graph to load
    await page.waitForSelector('[data-testid="graph-canvas"]');

    // Verify nodes are rendered
    const nodeCount = await page.locator('.graph-node').count();
    expect(nodeCount).toBeGreaterThan(0);
  });

  it('should expand nodes on demand', async () => {
    await page.goto('/network');

    // Load initial graph
    await page.click('[data-testid="load-graph"]');
    const initialNodes = await page.locator('.graph-node').count();

    // Expand a node
    await page.dblclick('[data-testid="node-1"]');
    await page.waitForTimeout(500);

    const expandedNodes = await page.locator('.graph-node').count();
    expect(expandedNodes).toBeGreaterThan(initialNodes);
  });
});
```

### 7.3 Performance Testing

```typescript
// Performance benchmarks
describe('Graph Performance', () => {
  it('should render 100 nodes in < 100ms', async () => {
    const start = performance.now();

    await service.getNetworkGraph({
      rootEntityId: 'test-id',
      maxDepth: 3,
      pagination: { nodeLimit: 100 },
    });

    const duration = performance.now() - start;
    expect(duration).toBeLessThan(100);
  });

  it('should maintain 60fps with 500 nodes', async () => {
    const graph = await loadLargeGraph(500);
    const fps = await measureFPS(() => {
      renderer.render(graph);
    });

    expect(fps).toBeGreaterThanOrEqual(60);
  });

  it('should efficiently handle graph updates', async () => {
    const graph = await loadGraph(100);

    const start = performance.now();
    await graph.addNodes(generateNodes(50));
    const duration = performance.now() - start;

    expect(duration).toBeLessThan(50);
  });
});
```

---

## 8. Error Handling & Recovery

### 8.1 Error Handling Strategy

```typescript
// Comprehensive error handling
interface GraphErrorHandling {
  // Loading errors
  loadingErrors: {
    networkError: 'RETRY' | 'FALLBACK_CACHE' | 'SHOW_MESSAGE';
    timeout: { duration: 30000; action: 'ABORT' };
    invalidData: 'SANITIZE' | 'REJECT';
  };

  // Rendering errors
  renderingErrors: {
    webglContextLost: 'RESTORE' | 'FALLBACK_CANVAS';
    outOfMemory: 'REDUCE_QUALITY' | 'PAGINATE';
    shaderCompilation: 'USE_FALLBACK_SHADER';
  };

  // Data errors
  dataErrors: {
    cyclicGraph: 'BREAK_CYCLES' | 'LIMIT_DEPTH';
    missingNodes: 'SKIP' | 'FETCH';
    invalidRelations: 'FILTER' | 'REPAIR';
  };
}

// Error recovery component
export const GraphErrorBoundary: React.FC = ({ children }) => {
  const [error, setError] = useState<Error | null>(null);
  const [retryCount, setRetryCount] = useState(0);

  const handleError = useCallback((error: Error) => {
    logger.error('Graph error', error);

    // Attempt recovery based on error type
    if (error.message.includes('WebGL context lost')) {
      restoreWebGLContext();
    } else if (error.message.includes('Network')) {
      if (retryCount < 3) {
        setTimeout(() => retry(), 1000 * Math.pow(2, retryCount));
        setRetryCount(r => r + 1);
      }
    }

    setError(error);
  }, [retryCount]);

  if (error) {
    return (
      <GraphErrorFallback
        error={error}
        onRetry={() => {
          setError(null);
          setRetryCount(0);
        }}
      />
    );
  }

  return (
    <ErrorBoundary onError={handleError}>
      {children}
    </ErrorBoundary>
  );
};
```

---

## 9. Security & Privacy

### 9.1 Data Privacy

```typescript
// Privacy-focused graph operations
interface GraphPrivacy {
  // Local-only processing
  processing: {
    layout: 'LOCAL_ONLY';
    search: 'LOCAL_ONLY';
    metrics: 'LOCAL_ONLY';
  };

  // Data filtering
  filtering: {
    excludeSensitive: boolean;
    anonymizeLabels: boolean;
    hiddenProperties: string[];
  };

  // Export controls
  export: {
    requireConfirmation: true;
    excludeProperties: ['ssn', 'salary', 'private_notes'];
    watermark: boolean;
  };
}
```

---

## 10. Implementation Roadmap

### Phase 1: Core Infrastructure (Week 1)
- [ ] Implement NetworkGraphService
- [ ] Add graph-specific IPC handlers
- [ ] Set up CTE-based graph queries
- [ ] Implement basic caching layer

### Phase 2: Frontend Components (Week 2)
- [ ] Build GraphCanvas with WebGL renderer
- [ ] Implement graph state management
- [ ] Add interaction layer
- [ ] Create control components

### Phase 3: Performance Optimization (Week 3)
- [ ] Implement Web Worker pool
- [ ] Add viewport culling
- [ ] Implement LOD system
- [ ] Add progressive loading

### Phase 4: Integration & Polish (Week 4)
- [ ] Integrate with existing services
- [ ] Add search integration
- [ ] Implement error handling
- [ ] Complete testing suite

---

## Architecture Benefits

### 1. **Scalability**
- Handles 1000+ nodes with WebGL rendering
- Progressive loading for unlimited graph size
- Efficient CTE queries for deep traversal

### 2. **Performance**
- 60fps rendering with optimization techniques
- Sub-100ms query response with caching
- Web Workers prevent UI blocking

### 3. **Maintainability**
- Clear separation of concerns
- Modular component architecture
- Comprehensive testing strategy

### 4. **User Experience**
- Smooth interactions with debouncing/throttling
- Progressive enhancement for all devices
- Intuitive navigation and search

### 5. **Privacy**
- All processing done locally
- No external dependencies for core features
- User control over data display

---

## Conclusion

This architecture provides a robust, scalable foundation for network graph visualization in PersonalFLOW. By leveraging the Knowledge Graph architecture, modern web technologies, and performance optimization techniques, we can deliver a powerful visualization tool that maintains privacy while providing insights into complex relationship networks.

The modular design ensures easy maintenance and extension, while the comprehensive testing strategy guarantees reliability. The architecture is ready for implementation and will serve as a differentiating feature for PersonalFLOW.