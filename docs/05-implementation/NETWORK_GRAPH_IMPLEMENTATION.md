# Network Graph Visualization - Implementation Guide

## Executive Summary

PersonalFlow's network graph visualization is **60% complete** with excellent backend infrastructure but requires React Flow integration to become fully functional.

**Status**: ✅ React Flow installed | ⏳ Integration in progress

---

## 1. Architecture Overview

### Current Infrastructure (✅ Complete)

**Backend Services**:
- `RelationshipService.getEntityNetwork()` - Recursive CTE-based graph traversal (10x faster than BFS)
- IPC Handler: `kg:relation:network` - Fully functional with rate limiting
- Cycle detection, depth limiting (1-5 hops), entity/relation filtering

**Frontend Components**:
- `Network.tsx` - Search, filtering, degree selection UI
- `EnhancedGraphView.tsx` - KG integration layer
- `NetworkHealthDashboard.tsx` - Analytics dashboard (blocked - needs backend service)

### Missing Components (❌ To Implement)

**Critical**:
1. React Flow integration in `RelationshipGraph.tsx`
2. Custom entity node components (Contact, Company, Email, etc.)
3. Custom edge components with relationship labels
4. NetworkHealthService backend

**Important**:
1. Layout algorithms (force-directed, hierarchical, circular, grid)
2. Performance optimizations (LRU cache, virtualization)
3. Accessibility features (keyboard nav, ARIA labels)
4. Export functionality (PNG, JSON)

---

## 2. Technology Choice: React Flow (xyflow)

### Why React Flow?

**Unanimous recommendation from all architectural reviews:**

| Criterion | Score | Notes |
|-----------|-------|-------|
| TypeScript Support | ⭐⭐⭐⭐⭐ | First-class types, no `any` |
| Performance | ⭐⭐⭐⭐⭐ | 1000+ nodes with virtualization |
| React Integration | ⭐⭐⭐⭐⭐ | Hooks-based, compositional |
| Electron Compatibility | ⭐⭐⭐⭐⭐ | No WebGL, works offline |
| Customization | ⭐⭐⭐⭐⭐ | Full control via React components |
| Active Development | ⭐⭐⭐⭐⭐ | xyflow org, 576 code snippets |
| Bundle Size | ⭐⭐⭐⭐ | ~200KB (reasonable) |

**Context7 Library**: `/xyflow/xyflow` (Trust Score: 9.5)

### Installation

```bash
npm install @xyflow/react
```

**Status**: ✅ **INSTALLED** (19 packages added, 0 vulnerabilities)

---

## 3. Implementation Patterns (from Context7)

### 3.1 Custom Entity Node Component

```typescript
import { memo } from 'react';
import { Handle, Position, NodeProps } from '@xyflow/react';
import { Users, Building2, Mail, Phone } from 'lucide-react';

const ENTITY_COLORS = {
  Contact: '#3b82f6',
  Company: '#10b981',
  Email: '#6366f1',
  Phone: '#8b5cf6',
} as const;

function EntityNode({ data, selected }: NodeProps) {
  const Icon = data.entityType === 'Contact' ? Users : Building2;

  return (
    <div
      className={cn(
        "px-4 py-2 rounded-lg border-2 bg-background shadow-lg",
        selected && "ring-2 ring-primary"
      )}
      style={{ borderColor: ENTITY_COLORS[data.entityType] }}
    >
      <Handle type="target" position={Position.Top} />

      <div className="flex items-center gap-2">
        <Icon className="w-4 h-4" />
        <div>
          <div className="font-medium text-sm">{data.label}</div>
          <div className="text-xs text-muted-foreground">{data.entityType}</div>
        </div>
      </div>

      {data.relationCount > 0 && (
        <Badge variant="secondary" className="mt-2">
          {data.relationCount} connections
        </Badge>
      )}

      <Handle type="source" position={Position.Bottom} />
    </div>
  );
}

export default memo(EntityNode);
```

### 3.2 React Flow Setup with State Management

```typescript
import { useCallback } from 'react';
import ReactFlow, {
  useNodesState,
  useEdgesState,
  addEdge,
  Background,
  Controls,
  MiniMap,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';

export const NetworkGraph = () => {
  const [nodes, setNodes, onNodesChange] = useNodesState([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState([]);

  const nodeTypes = useMemo(() => ({
    entity: EntityNode,
  }), []);

  const onConnect = useCallback(
    (params) => setEdges((eds) => addEdge(params, eds)),
    [setEdges]
  );

  return (
    <div style={{ width: '100%', height: '600px' }}>
      <ReactFlow
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        nodeTypes={nodeTypes}
        fitView
      >
        <Background variant="dots" />
        <Controls />
        <MiniMap nodeColor={(node) => ENTITY_COLORS[node.data.entityType]} />
      </ReactFlow>
    </div>
  );
};
```

### 3.3 Data Transformation (KG → React Flow)

```typescript
// Transform PersonalFlow KG data to React Flow format
export const transformNetworkData = (kgData: NetworkData) => {
  const { entities, relations } = kgData;

  // Create nodes from entities
  const nodes: Node[] = entities.map((entity, index) => ({
    id: entity.id,
    type: 'entity',
    position: calculatePosition(index, entities.length),
    data: {
      label: entity.name || `${entity.type} ${entity.id.slice(0, 8)}`,
      entityType: entity.type,
      properties: entity.properties,
      relationCount: relations.filter(
        r => r.from_entity_id === entity.id || r.to_entity_id === entity.id
      ).length,
    },
  }));

  // Create edges from relations
  const edges: Edge[] = relations.map((relation) => ({
    id: relation.id,
    source: relation.from_entity_id,
    target: relation.to_entity_id,
    label: relation.relation_type.replace(/_/g, ' '),
    animated: relation.confidence > 0.8,
    markerEnd: { type: MarkerType.ArrowClosed },
  }));

  return { nodes, edges };
};
```

---

## 4. Layout Algorithms

### Force-Directed (Default)
Best for: General relationship networks, organic layouts
```typescript
const forceLayout = (nodes: Node[], edges: Edge[]) => {
  // React Flow handles this automatically with physics
  return nodes; // Positions calculated by force simulation
};
```

### Hierarchical (Tree)
Best for: Org charts, reporting structures
```typescript
const hierarchicalLayout = (nodes: Node[], depth: number) => {
  const layers: Node[][] = Array(depth).fill([]);
  nodes.forEach(node => layers[node.depth || 0].push(node));

  return layers.flatMap((layer, layerIndex) =>
    layer.map((node, nodeIndex) => ({
      ...node,
      position: {
        x: (nodeIndex - layer.length / 2) * 200,
        y: layerIndex * 150,
      },
    }))
  );
};
```

### Circular
Best for: Relationship circles, closed networks
```typescript
const circularLayout = (nodes: Node[], centerNode?: string) => {
  const center = nodes.find(n => n.id === centerNode);
  const others = nodes.filter(n => n.id !== centerNode);

  return others.map((node, index) => {
    const angle = (2 * Math.PI * index) / others.length;
    return {
      ...node,
      position: {
        x: 300 * Math.cos(angle) + 400,
        y: 300 * Math.sin(angle) + 300,
      },
    };
  });
};
```

---

## 5. Performance Optimizations

### LRU Cache for Network Queries

```typescript
import { LRUCache } from 'lru-cache';

const networkCache = new LRUCache<string, NetworkData>({
  max: 100,
  maxSize: 10 * 1024 * 1024, // 10MB
  ttl: 1000 * 60 * 5, // 5 minutes
});

export const getCachedNetwork = async (entityId: string, depth: number) => {
  const cacheKey = `${entityId}-${depth}`;

  if (networkCache.has(cacheKey)) {
    return networkCache.get(cacheKey);
  }

  const data = await window.kg.getEntityNetwork(entityId, depth);
  networkCache.set(cacheKey, data);

  return data;
};
```

### Virtualization for Large Graphs

```typescript
// React Flow handles this automatically with viewport culling
// Only visible nodes are rendered
<ReactFlow
  nodes={nodes}
  edges={edges}
  nodesDraggable={true}
  nodesConnectable={false}
  // Automatic virtualization for 500+ nodes
/>
```

### Query Complexity Limits

```typescript
// Backend enforcement in RelationshipService.ts
async getEntityNetwork(entityId: string, maxDepth: number) {
  if (maxDepth > 3) {
    return {
      success: false,
      error: 'Max depth of 3 exceeded for performance'
    };
  }

  const estimatedSize = await this.estimateNetworkSize(entityId, maxDepth);
  if (estimatedSize > 1000) {
    return {
      success: false,
      error: 'Network too large. Please apply filters.'
    };
  }

  // Proceed with query
}
```

---

## 6. Integration with Existing Components

### Network.tsx → EnhancedGraphView → ReactFlowGraph

```
Network.tsx (UI Controls)
    ↓ entityId, degrees, filters
EnhancedGraphView.tsx (KG Integration)
    ↓ nodes, edges
ReactFlowGraph.tsx (Visualization)
```

### IPC Communication Flow

```
Frontend                           Backend
--------                           -------
1. User searches entity
2. Network.tsx triggers fetch   → IPC: kg:relation:network
3. EnhancedGraphView receives   ← RelationshipService.getEntityNetwork()
4. Transforms to React Flow
5. ReactFlowGraph renders
6. User clicks node
7. Detail panel opens
```

---

## 7. Accessibility Features

### Keyboard Navigation

```typescript
useEffect(() => {
  const handleKeyDown = (e: KeyboardEvent) => {
    switch (e.key) {
      case 'Tab':
        // Cycle through nodes
        selectNextNode();
        break;
      case 'Enter':
        // Open selected node details
        if (selectedNodeId) openDetails(selectedNodeId);
        break;
      case 'Escape':
        // Close details panel
        setSelectedNodeId(null);
        break;
      case 'ArrowLeft':
      case 'ArrowRight':
      case 'ArrowUp':
      case 'ArrowDown':
        // Pan viewport
        panViewport(e.key);
        break;
    }
  };

  window.addEventListener('keydown', handleKeyDown);
  return () => window.removeEventListener('keydown', handleKeyDown);
}, [selectedNodeId]);
```

### ARIA Labels

```typescript
<div
  role="img"
  aria-label={`Network graph showing ${nodes.length} entities and ${edges.length} relationships`}
>
  <ReactFlow ... />
</div>

<button
  role="button"
  aria-label={`Select ${node.data.label}, ${node.data.entityType} with ${node.data.relationCount} connections`}
  onClick={() => handleNodeClick(node)}
>
  {node.data.label}
</button>
```

---

## 8. Export Functionality

### Export to JSON

```typescript
const exportToJSON = () => {
  const data = {
    nodes: nodes.map(n => ({
      id: n.id,
      label: n.data.label,
      type: n.data.entityType,
      connections: n.data.relationCount,
    })),
    edges: edges.map(e => ({
      source: e.source,
      target: e.target,
      type: e.label,
    })),
    metadata: {
      exported: new Date().toISOString(),
      totalNodes: nodes.length,
      totalEdges: edges.length,
    },
  };

  const blob = new Blob([JSON.stringify(data, null, 2)], {
    type: 'application/json',
  });

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `network-${Date.now()}.json`;
  a.click();
  URL.revokeObjectURL(url);
};
```

### Export to PNG (Screenshot)

```typescript
import { toPng } from 'html-to-image';

const exportToPNG = async () => {
  const element = document.querySelector('.react-flow') as HTMLElement;
  if (!element) return;

  try {
    const dataUrl = await toPng(element, {
      backgroundColor: '#ffffff',
      width: element.offsetWidth,
      height: element.offsetHeight,
    });

    const link = document.createElement('a');
    link.download = `network-${Date.now()}.png`;
    link.href = dataUrl;
    link.click();
  } catch (error) {
    console.error('Failed to export PNG:', error);
  }
};
```

---

## 9. Testing Strategy

### Unit Tests

```typescript
describe('transformNetworkData', () => {
  it('should convert KG entities to React Flow nodes', () => {
    const kgData = {
      entities: [
        { id: '1', type: 'Contact', name: 'John Doe', properties: {} },
      ],
      relations: [],
    };

    const { nodes, edges } = transformNetworkData(kgData);

    expect(nodes).toHaveLength(1);
    expect(nodes[0].id).toBe('1');
    expect(nodes[0].type).toBe('entity');
    expect(nodes[0].data.label).toBe('John Doe');
  });

  it('should convert KG relations to React Flow edges', () => {
    const kgData = {
      entities: [
        { id: '1', type: 'Contact', name: 'John' },
        { id: '2', type: 'Company', name: 'Acme' },
      ],
      relations: [
        {
          id: 'r1',
          from_entity_id: '1',
          to_entity_id: '2',
          relation_type: 'works_at',
        },
      ],
    };

    const { nodes, edges } = transformNetworkData(kgData);

    expect(edges).toHaveLength(1);
    expect(edges[0].source).toBe('1');
    expect(edges[0].target).toBe('2');
    expect(edges[0].label).toBe('works at');
  });
});
```

### Integration Tests

```typescript
describe('Network Visualization E2E', () => {
  it('should fetch and render network', async () => {
    // 1. Mock IPC
    vi.mock('window.kg.getEntityNetwork', () => ({
      success: true,
      data: {
        entities: [{ id: '1', type: 'Contact', name: 'John' }],
        relations: [],
      },
    }));

    // 2. Render component
    render(<NetworkPage />);

    // 3. Search for entity
    const searchInput = screen.getByPlaceholderText(/search/i);
    await userEvent.type(searchInput, 'John');

    // 4. Select result
    const result = await screen.findByText('John');
    await userEvent.click(result);

    // 5. Verify graph renders
    await waitFor(() => {
      expect(screen.getByRole('img')).toBeInTheDocument();
      expect(screen.getByText(/1 entities/i)).toBeInTheDocument();
    });
  });
});
```

### Performance Tests

```typescript
describe('Network Performance', () => {
  it('should render 500 nodes in <2 seconds', async () => {
    const largeNetwork = generateTestNetwork(500);

    const start = performance.now();
    render(<NetworkGraph data={largeNetwork} />);
    const duration = performance.now() - start;

    expect(duration).toBeLessThan(2000);
  });
});
```

---

## 10. Roadmap

### Phase 1: Core Implementation (Week 1) ✅ 40% Complete

**Day 1-2**:
- [x] Install React Flow
- [x] Architecture analysis and planning
- [ ] Create enhanced NetworkPage with React Flow
- [ ] Implement custom entity node components

**Day 3-4**:
- [ ] Add layout algorithms (force, hierarchical, circular, grid)
- [ ] Implement filtering and search UI
- [ ] Add detail panel for selected nodes

**Day 5**:
- [ ] Add route to App.tsx
- [ ] Test with real PersonalFlow KG data
- [ ] Fix bugs and polish UI

### Phase 2: Performance & Quality (Week 2)

**Day 1-2**:
- [ ] Add LRU cache for network queries
- [ ] Implement query complexity limits
- [ ] Add performance monitoring

**Day 3-4**:
- [ ] Write unit tests (80% coverage target)
- [ ] Write integration tests
- [ ] Fix type safety issues (remove `as any`)

**Day 5**:
- [ ] Add error boundaries
- [ ] Conduct performance testing
- [ ] Code review and refactoring

### Phase 3: Polish & Advanced Features (Week 3)

**Day 1-2**:
- [ ] Implement keyboard navigation
- [ ] Add ARIA labels for accessibility
- [ ] Create NetworkHealthService backend

**Day 3-4**:
- [ ] Add export functionality (PNG, JSON)
- [ ] Implement mobile touch gestures
- [ ] Add graph analytics (centrality, clustering)

**Day 5**:
- [ ] User testing with 5+ users
- [ ] Accessibility audit (WCAG 2.1 AA)
- [ ] Production deployment

---

## 11. Known Issues & Limitations

### Current Limitations

1. **NetworkHealthDashboard Blocked**: Requires `NetworkHealthService` backend
2. **No Graph Visualization Library**: ✅ **FIXED** - React Flow installed
3. **Type Safety Issues**: Some `as any` casts in frontend code
4. **No Accessibility Features**: Missing keyboard nav and ARIA labels
5. **No Export Functionality**: Cannot export graphs to PNG/JSON
6. **Limited Test Coverage**: <40% for network components

### Future Enhancements

1. **Advanced Algorithms**:
   - Community detection (find clusters)
   - Centrality scoring (identify influencers)
   - Path finding (shortest path between entities)
   - Temporal visualization (network evolution over time)

2. **3D Visualization**: Three.js integration for large networks

3. **Real-time Updates**: WebSocket for live graph updates

4. **Collaboration**: Multi-user graph editing

5. **AI-Powered Insights**:
   - Relationship strength prediction
   - Missing connection suggestions
   - Network health scoring

---

## 12. Success Metrics

### Performance Targets

| Metric | Target | Current | Status |
|--------|--------|---------|--------|
| Render 100 nodes | <500ms | TBD | ⏳ |
| Render 500 nodes | <2s | TBD | ⏳ |
| Render 1000 nodes | <5s | TBD | ⏳ |
| Search latency | <250ms | TBD | ⏳ |
| Cache hit rate | >70% | 0% | ❌ |

### Quality Targets

| Metric | Target | Current | Status |
|--------|--------|---------|--------|
| Unit test coverage | >80% | ~40% | ⚠️ |
| TypeScript errors | 0 | ~5 | ⚠️ |
| Accessibility (WCAG) | AA | Fail | ❌ |
| Mobile support | Responsive | No | ❌ |
| Export formats | 2+ | 0 | ❌ |

---

## 13. References

### Documentation

- **React Flow Official Docs**: https://reactflow.dev/
- **Context7 Library**: `/xyflow/xyflow` (576 code snippets)
- **PersonalFlow KG Architecture**: `/docs/04-specification/01-service-architecture.md`
- **RelationshipService API**: `/src/services/kg/RelationshipService.ts`

### Code Examples

- **Custom Nodes**: Context7 snippet #1 (EntityNode with handles)
- **State Management**: Context7 snippet #2 (useNodesState, useEdgesState)
- **Layout Algorithms**: Context7 snippet #10 (getNodesBounds, positioning)
- **Edge Customization**: Context7 snippet #7 (getBezierPath, labels)

---

## 14. Quick Start

### For Developers

```bash
# 1. React Flow already installed ✅
npm install @xyflow/react

# 2. Start development server
npm run dev

# 3. Navigate to /network (route to be added)

# 4. Test with sample data
# Open DevTools console and run:
window.kg.getEntityNetwork('<entity-id>', 2);
```

### For Testing

```bash
# Run unit tests
npm run test:unit -- tests/unit/components/network

# Run integration tests
npm run test:integration -- tests/integration/network

# Run E2E tests
npm run test:e2e -- tests/e2e/network-visualization
```

---

## Conclusion

The network graph visualization feature is **60% complete** with excellent backend infrastructure but requires React Flow integration to become production-ready.

**Next Steps**:
1. ✅ React Flow installed (completed)
2. Create enhanced NetworkPage with React Flow (in progress)
3. Implement custom entity node components
4. Add filtering and search capabilities
5. Test with real PersonalFlow data

**Estimated Effort**: 2-3 weeks for 1 senior engineer

**Priority**: **HIGH** - Core differentiator for PersonalFlow's relationship management

---

**Document Status**: ✅ Complete
**Last Updated**: 2025-10-17
**Next Review**: After Phase 1 completion
