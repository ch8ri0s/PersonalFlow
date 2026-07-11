import { describe, it, expect } from 'vitest';
import {
  GraphNodeSchema,
  GraphEdgeSchema,
  GraphDataSchema,
  validateGraphNode,
  validateGraphEdge,
  validateGraphData,
  validateGraphOptions,
  safeValidateGraphData,
  checkGraphSize,
  calculateGraphStatistics,
  ENTITY_COLORS,
  ENTITY_TYPES,
  GRAPH_SIZE_LIMITS,
  LAYOUT_TYPES,
  EMPLOYMENT_STATUS,
  type GraphData,
} from '../../../src/types/graph';

describe('GraphNodeSchema', () => {
  it('should validate valid node', () => {
    const validNode = {
      id: 'node-1',
      label: 'Test Node',
      type: 'Contact',
    };

    const result = GraphNodeSchema.safeParse(validNode);
    expect(result.success).toBe(true);
  });

  it('should require id', () => {
    const invalidNode = {
      label: 'Test Node',
      type: 'Contact',
    };

    const result = GraphNodeSchema.safeParse(invalidNode);
    expect(result.success).toBe(false);
  });

  it('should require label', () => {
    const invalidNode = {
      id: 'node-1',
      type: 'Contact',
    };

    const result = GraphNodeSchema.safeParse(invalidNode);
    expect(result.success).toBe(false);
  });

  it('should require type', () => {
    const invalidNode = {
      id: 'node-1',
      label: 'Test Node',
    };

    const result = GraphNodeSchema.safeParse(invalidNode);
    expect(result.success).toBe(false);
  });

  it('should allow optional subType', () => {
    const validNode = {
      id: 'node-1',
      label: 'Test Node',
      type: 'Contact',
      subType: 'Person',
    };

    const result = GraphNodeSchema.safeParse(validNode);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.subType).toBe('Person');
    }
  });

  it('should allow optional size', () => {
    const validNode = {
      id: 'node-1',
      label: 'Test Node',
      type: 'Contact',
      size: 10,
    };

    const result = GraphNodeSchema.safeParse(validNode);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.size).toBe(10);
    }
  });

  it('should reject negative size', () => {
    const invalidNode = {
      id: 'node-1',
      label: 'Test Node',
      type: 'Contact',
      size: -5,
    };

    const result = GraphNodeSchema.safeParse(invalidNode);
    expect(result.success).toBe(false);
  });

  it('should allow optional data', () => {
    const validNode = {
      id: 'node-1',
      label: 'Test Node',
      type: 'Contact',
      data: {
        entity: {
          id: 'ent-1',
          type: 'Contact',
          name: 'John Doe',
        },
      },
    };

    const result = GraphNodeSchema.safeParse(validNode);
    expect(result.success).toBe(true);
  });
});

describe('GraphEdgeSchema', () => {
  it('should validate valid edge', () => {
    const validEdge = {
      id: 'edge-1',
      source: 'node-1',
      target: 'node-2',
      type: 'works_at',
    };

    const result = GraphEdgeSchema.safeParse(validEdge);
    expect(result.success).toBe(true);
  });

  it('should require id', () => {
    const invalidEdge = {
      source: 'node-1',
      target: 'node-2',
      type: 'works_at',
    };

    const result = GraphEdgeSchema.safeParse(invalidEdge);
    expect(result.success).toBe(false);
  });

  it('should require source', () => {
    const invalidEdge = {
      id: 'edge-1',
      target: 'node-2',
      type: 'works_at',
    };

    const result = GraphEdgeSchema.safeParse(invalidEdge);
    expect(result.success).toBe(false);
  });

  it('should require target', () => {
    const invalidEdge = {
      id: 'edge-1',
      source: 'node-1',
      type: 'works_at',
    };

    const result = GraphEdgeSchema.safeParse(invalidEdge);
    expect(result.success).toBe(false);
  });

  it('should require type', () => {
    const invalidEdge = {
      id: 'edge-1',
      source: 'node-1',
      target: 'node-2',
    };

    const result = GraphEdgeSchema.safeParse(invalidEdge);
    expect(result.success).toBe(false);
  });

  it('should allow optional label', () => {
    const validEdge = {
      id: 'edge-1',
      source: 'node-1',
      target: 'node-2',
      type: 'works_at',
      label: 'Works at',
    };

    const result = GraphEdgeSchema.safeParse(validEdge);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.label).toBe('Works at');
    }
  });

  it('should allow optional strength between 0 and 1', () => {
    const validEdge = {
      id: 'edge-1',
      source: 'node-1',
      target: 'node-2',
      type: 'works_at',
      strength: 0.8,
    };

    const result = GraphEdgeSchema.safeParse(validEdge);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.strength).toBe(0.8);
    }
  });

  it('should reject strength > 1', () => {
    const invalidEdge = {
      id: 'edge-1',
      source: 'node-1',
      target: 'node-2',
      type: 'works_at',
      strength: 1.5,
    };

    const result = GraphEdgeSchema.safeParse(invalidEdge);
    expect(result.success).toBe(false);
  });

  it('should reject negative strength', () => {
    const invalidEdge = {
      id: 'edge-1',
      source: 'node-1',
      target: 'node-2',
      type: 'works_at',
      strength: -0.5,
    };

    const result = GraphEdgeSchema.safeParse(invalidEdge);
    expect(result.success).toBe(false);
  });
});

describe('GraphDataSchema', () => {
  it('should validate valid graph data', () => {
    const validData = {
      nodes: [
        { id: 'node-1', label: 'Node 1', type: 'Contact' },
        { id: 'node-2', label: 'Node 2', type: 'Company' },
      ],
      edges: [
        { id: 'edge-1', source: 'node-1', target: 'node-2', type: 'works_at' },
      ],
    };

    const result = GraphDataSchema.safeParse(validData);
    expect(result.success).toBe(true);
  });

  it('should reject edges referencing non-existent nodes', () => {
    const invalidData = {
      nodes: [{ id: 'node-1', label: 'Node 1', type: 'Contact' }],
      edges: [
        {
          id: 'edge-1',
          source: 'node-1',
          target: 'node-999',
          type: 'works_at',
        },
      ],
    };

    const result = GraphDataSchema.safeParse(invalidData);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.message).toContain('existing nodes');
    }
  });

  it('should reject duplicate node IDs', () => {
    const invalidData = {
      nodes: [
        { id: 'node-1', label: 'Node 1', type: 'Contact' },
        { id: 'node-1', label: 'Duplicate', type: 'Company' },
      ],
      edges: [],
    };

    const result = GraphDataSchema.safeParse(invalidData);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.message).toContain('unique');
    }
  });

  it('should allow empty nodes and edges', () => {
    const validData = {
      nodes: [],
      edges: [],
    };

    const result = GraphDataSchema.safeParse(validData);
    expect(result.success).toBe(true);
  });
});

describe('Validation Helper Functions', () => {
  describe('validateGraphNode', () => {
    it('should return valid node', () => {
      const node = { id: 'node-1', label: 'Test', type: 'Contact' };
      const result = validateGraphNode(node);
      expect(result).toEqual(node);
    });

    it('should throw on invalid node', () => {
      const invalidNode = { label: 'Test', type: 'Contact' };
      expect(() => validateGraphNode(invalidNode)).toThrow();
    });
  });

  describe('validateGraphEdge', () => {
    it('should return valid edge', () => {
      const edge = {
        id: 'edge-1',
        source: 'node-1',
        target: 'node-2',
        type: 'works_at',
      };
      const result = validateGraphEdge(edge);
      expect(result).toEqual(edge);
    });

    it('should throw on invalid edge', () => {
      const invalidEdge = { source: 'node-1', target: 'node-2' };
      expect(() => validateGraphEdge(invalidEdge)).toThrow();
    });
  });

  describe('validateGraphData', () => {
    it('should return valid data', () => {
      const data = {
        nodes: [{ id: 'node-1', label: 'Test', type: 'Contact' }],
        edges: [],
      };
      const result = validateGraphData(data);
      expect(result).toEqual(data);
    });

    it('should throw on invalid data', () => {
      const invalidData = {
        nodes: [{ id: 'node-1', label: 'Test', type: 'Contact' }],
        edges: [
          {
            id: 'edge-1',
            source: 'node-1',
            target: 'node-999',
            type: 'works_at',
          },
        ],
      };
      expect(() => validateGraphData(invalidData)).toThrow();
    });
  });

  describe('validateGraphOptions', () => {
    it('should return valid options', () => {
      const options = { showLabels: true, zoom: 1.5 };
      const result = validateGraphOptions(options);
      expect(result).toEqual(options);
    });

    it('should accept empty options', () => {
      const result = validateGraphOptions({});
      expect(result).toEqual({});
    });
  });

  describe('safeValidateGraphData', () => {
    it('should return success for valid data', () => {
      const data = {
        nodes: [{ id: 'node-1', label: 'Test', type: 'Contact' }],
        edges: [],
      };
      const result = safeValidateGraphData(data);
      expect(result.success).toBe(true);
      expect(result.data).toEqual(data);
      expect(result.error).toBeUndefined();
    });

    it('should return error for invalid data', () => {
      const invalidData = {
        nodes: [{ id: 'node-1', label: 'Test', type: 'Contact' }],
        edges: [
          {
            id: 'edge-1',
            source: 'node-1',
            target: 'node-999',
            type: 'works_at',
          },
        ],
      };
      const result = safeValidateGraphData(invalidData);
      expect(result.success).toBe(false);
      expect(result.data).toBeUndefined();
      expect(result.error).toBeDefined();
    });
  });
});

describe('checkGraphSize', () => {
  it('should return ok for small graphs', () => {
    expect(checkGraphSize(50)).toBe('ok');
    expect(checkGraphSize(100)).toBe('ok');
    expect(checkGraphSize(199)).toBe('ok');
  });

  it('should return warning for medium graphs', () => {
    expect(checkGraphSize(200)).toBe('warning');
    expect(checkGraphSize(300)).toBe('warning');
    expect(checkGraphSize(499)).toBe('warning');
  });

  it('should return error for large graphs', () => {
    expect(checkGraphSize(500)).toBe('error');
    expect(checkGraphSize(1000)).toBe('error');
  });

  it('should handle edge cases', () => {
    expect(checkGraphSize(0)).toBe('ok');
    expect(checkGraphSize(GRAPH_SIZE_LIMITS.WARNING_THRESHOLD)).toBe('warning');
    expect(checkGraphSize(GRAPH_SIZE_LIMITS.ERROR_THRESHOLD)).toBe('error');
  });
});

describe('calculateGraphStatistics', () => {
  it('should calculate statistics for empty graph', () => {
    const data: GraphData = { nodes: [], edges: [] };
    const stats = calculateGraphStatistics(data);

    expect(stats.nodeCount).toBe(0);
    expect(stats.edgeCount).toBe(0);
    expect(stats.avgDegree).toBe(0);
    expect(stats.maxDegree).toBe(0);
    expect(stats.minDegree).toBe(0);
    expect(stats.density).toBe(0);
    expect(stats.sizeStatus).toBe('ok');
  });

  it('should calculate statistics for simple graph', () => {
    const data: GraphData = {
      nodes: [
        { id: 'node-1', label: 'Node 1', type: 'Contact' },
        { id: 'node-2', label: 'Node 2', type: 'Company' },
        { id: 'node-3', label: 'Node 3', type: 'Contact' },
      ],
      edges: [
        { id: 'edge-1', source: 'node-1', target: 'node-2', type: 'works_at' },
        { id: 'edge-2', source: 'node-3', target: 'node-2', type: 'works_at' },
      ],
    };

    const stats = calculateGraphStatistics(data);

    expect(stats.nodeCount).toBe(3);
    expect(stats.edgeCount).toBe(2);
    expect(stats.avgDegree).toBeCloseTo(1.33, 1);
    expect(stats.maxDegree).toBe(2); // node-2 has 2 connections
    expect(stats.minDegree).toBe(1); // node-1 and node-3 have 1 connection each
  });

  it('should count entity types correctly', () => {
    const data: GraphData = {
      nodes: [
        { id: 'node-1', label: 'Node 1', type: 'Contact' },
        { id: 'node-2', label: 'Node 2', type: 'Contact' },
        { id: 'node-3', label: 'Node 3', type: 'Company' },
      ],
      edges: [],
    };

    const stats = calculateGraphStatistics(data);

    expect(stats.entityTypeCounts).toEqual({
      Contact: 2,
      Company: 1,
    });
  });

  it('should count relation types correctly', () => {
    const data: GraphData = {
      nodes: [
        { id: 'node-1', label: 'Node 1', type: 'Contact' },
        { id: 'node-2', label: 'Node 2', type: 'Company' },
        { id: 'node-3', label: 'Node 3', type: 'Tag' },
      ],
      edges: [
        { id: 'edge-1', source: 'node-1', target: 'node-2', type: 'works_at' },
        {
          id: 'edge-2',
          source: 'node-1',
          target: 'node-3',
          type: 'tagged_with',
        },
        {
          id: 'edge-3',
          source: 'node-2',
          target: 'node-3',
          type: 'tagged_with',
        },
      ],
    };

    const stats = calculateGraphStatistics(data);

    expect(stats.relationTypeCounts).toEqual({
      works_at: 1,
      tagged_with: 2,
    });
  });

  it('should calculate density correctly', () => {
    // Complete graph with 3 nodes should have 6 possible edges (3 * 2)
    const data: GraphData = {
      nodes: [
        { id: 'node-1', label: 'Node 1', type: 'Contact' },
        { id: 'node-2', label: 'Node 2', type: 'Contact' },
        { id: 'node-3', label: 'Node 3', type: 'Contact' },
      ],
      edges: [
        { id: 'edge-1', source: 'node-1', target: 'node-2', type: 'related' },
        { id: 'edge-2', source: 'node-1', target: 'node-3', type: 'related' },
        { id: 'edge-3', source: 'node-2', target: 'node-3', type: 'related' },
      ],
    };

    const stats = calculateGraphStatistics(data);

    // 3 edges out of 6 possible = 0.5 density
    expect(stats.density).toBeCloseTo(0.5, 1);
  });

  it('should set size status correctly', () => {
    const smallGraph: GraphData = {
      nodes: Array.from({ length: 50 }, (_, i) => ({
        id: `node-${i}`,
        label: `Node ${i}`,
        type: 'Contact',
      })),
      edges: [],
    };

    const largeGraph: GraphData = {
      nodes: Array.from({ length: 600 }, (_, i) => ({
        id: `node-${i}`,
        label: `Node ${i}`,
        type: 'Contact',
      })),
      edges: [],
    };

    expect(calculateGraphStatistics(smallGraph).sizeStatus).toBe('ok');
    expect(calculateGraphStatistics(largeGraph).sizeStatus).toBe('error');
  });
});

describe('Constants', () => {
  it('should have all entity types defined', () => {
    expect(ENTITY_TYPES).toContain('Contact');
    expect(ENTITY_TYPES).toContain('Company');
    expect(ENTITY_TYPES).toContain('Email');
    expect(ENTITY_TYPES).toContain('Phone');
    expect(ENTITY_TYPES).toContain('Meeting');
    expect(ENTITY_TYPES).toContain('Tag');
  });

  it('should have colors for all entity types', () => {
    ENTITY_TYPES.forEach((type) => {
      expect(ENTITY_COLORS[type]).toBeDefined();
      expect(typeof ENTITY_COLORS[type]).toBe('string');
      expect(ENTITY_COLORS[type]).toMatch(/^#[0-9a-f]{6}$/i);
    });
  });

  it('should have valid layout types', () => {
    expect(LAYOUT_TYPES).toContain('circular');
    expect(LAYOUT_TYPES).toContain('force');
    expect(LAYOUT_TYPES).toContain('hierarchical');
    expect(LAYOUT_TYPES).toContain('radial');
  });

  it('should have valid employment statuses', () => {
    expect(EMPLOYMENT_STATUS).toContain('current');
    expect(EMPLOYMENT_STATUS).toContain('former');
    expect(EMPLOYMENT_STATUS).toContain('all');
  });

  it('should have valid graph size limits', () => {
    expect(GRAPH_SIZE_LIMITS.RECOMMENDED_MAX).toBeLessThan(
      GRAPH_SIZE_LIMITS.WARNING_THRESHOLD
    );
    expect(GRAPH_SIZE_LIMITS.WARNING_THRESHOLD).toBeLessThan(
      GRAPH_SIZE_LIMITS.ERROR_THRESHOLD
    );
  });
});
