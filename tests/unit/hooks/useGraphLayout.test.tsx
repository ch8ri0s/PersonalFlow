import { describe, it, expect } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useGraphLayout } from '../../../src/renderer/src/hooks/domain/useGraphLayout';
import type { GraphData, GraphOptions } from '../../../../src/types/graph';

describe('useGraphLayout', () => {
  describe('Node Transformation', () => {
    it('should transform nodes to React Flow format', () => {
      const data: GraphData = {
        nodes: [
          { id: 'node-1', label: 'John Doe', type: 'Contact' },
          { id: 'node-2', label: 'Acme Corp', type: 'Company' },
        ],
        edges: [],
      };

      const { result } = renderHook(() => useGraphLayout(data));

      expect(result.current.nodes).toHaveLength(2);
      expect(result.current.nodes[0]).toMatchObject({
        id: 'node-1',
        type: 'entity',
        data: {
          label: 'John Doe',
          entityType: 'Contact',
          relationCount: 0,
        },
      });
    });

    it('should calculate relation counts correctly', () => {
      const data: GraphData = {
        nodes: [
          { id: 'node-1', label: 'John Doe', type: 'Contact' },
          { id: 'node-2', label: 'Acme Corp', type: 'Company' },
        ],
        edges: [
          {
            id: 'edge-1',
            source: 'node-1',
            target: 'node-2',
            type: 'works_at',
          },
        ],
      };

      const { result } = renderHook(() => useGraphLayout(data));

      expect(result.current.nodes[0].data.relationCount).toBe(1);
      expect(result.current.nodes[1].data.relationCount).toBe(1);
    });

    it('should mark center node correctly', () => {
      const data: GraphData = {
        nodes: [
          { id: 'node-1', label: 'John Doe', type: 'Contact' },
          { id: 'node-2', label: 'Jane Doe', type: 'Contact' },
        ],
        edges: [],
      };

      const options: GraphOptions = { centerNodeId: 'node-1' };
      const { result } = renderHook(() => useGraphLayout(data, options));

      expect(result.current.nodes[0].data.isCenter).toBe(true);
      expect(result.current.nodes[1].data.isCenter).toBe(false);
    });

    it('should use force layout when specified', () => {
      const data: GraphData = {
        nodes: [{ id: 'node-1', label: 'Test', type: 'Contact' }],
        edges: [],
      };

      const options: GraphOptions = { useForceLayout: true };
      const { result } = renderHook(() => useGraphLayout(data, options));

      // Force layout uses random positions
      expect(result.current.nodes[0].position.x).toBeGreaterThanOrEqual(0);
      expect(result.current.nodes[0].position.y).toBeGreaterThanOrEqual(0);
    });

    it('should set higher zIndex for center node', () => {
      const data: GraphData = {
        nodes: [
          { id: 'node-1', label: 'John Doe', type: 'Contact' },
          { id: 'node-2', label: 'Jane Doe', type: 'Contact' },
        ],
        edges: [],
      };

      const options: GraphOptions = { centerNodeId: 'node-1' };
      const { result } = renderHook(() => useGraphLayout(data, options));

      expect(result.current.nodes[0].style?.zIndex).toBe(10);
      expect(result.current.nodes[1].style?.zIndex).toBe(1);
    });
  });

  describe('Edge Transformation', () => {
    it('should transform edges to React Flow format', () => {
      const data: GraphData = {
        nodes: [
          { id: 'node-1', label: 'John Doe', type: 'Contact' },
          { id: 'node-2', label: 'Acme Corp', type: 'Company' },
        ],
        edges: [
          {
            id: 'edge-1',
            source: 'node-1',
            target: 'node-2',
            type: 'works_at',
            label: 'Works at',
          },
        ],
      };

      const { result } = renderHook(() => useGraphLayout(data));

      expect(result.current.edges).toHaveLength(1);
      expect(result.current.edges[0]).toMatchObject({
        id: 'edge-1',
        source: 'node-1',
        target: 'node-2',
        type: 'straight',
      });
    });

    it('should show labels when showLabels option is true', () => {
      const data: GraphData = {
        nodes: [
          { id: 'node-1', label: 'John', type: 'Contact' },
          { id: 'node-2', label: 'Acme', type: 'Company' },
        ],
        edges: [
          {
            id: 'edge-1',
            source: 'node-1',
            target: 'node-2',
            type: 'works_at',
            label: 'Works at',
          },
        ],
      };

      const options: GraphOptions = { showLabels: true };
      const { result } = renderHook(() => useGraphLayout(data, options));

      expect(result.current.edges[0].label).toBe('network.worksAt');
    });

    it('should hide labels when showLabels option is false', () => {
      const data: GraphData = {
        nodes: [
          { id: 'node-1', label: 'John', type: 'Contact' },
          { id: 'node-2', label: 'Acme', type: 'Company' },
        ],
        edges: [
          {
            id: 'edge-1',
            source: 'node-1',
            target: 'node-2',
            type: 'works_at',
            label: 'Works at',
          },
        ],
      };

      const options: GraphOptions = { showLabels: false };
      const { result } = renderHook(() => useGraphLayout(data, options));

      expect(result.current.edges[0].label).toBeUndefined();
    });

    it('should style edges based on strength', () => {
      const data: GraphData = {
        nodes: [
          { id: 'node-1', label: 'John', type: 'Contact' },
          { id: 'node-2', label: 'Acme', type: 'Company' },
        ],
        edges: [
          {
            id: 'edge-1',
            source: 'node-1',
            target: 'node-2',
            type: 'works_at',
            strength: 0.8,
          },
        ],
      };

      const { result } = renderHook(() => useGraphLayout(data));

      expect(result.current.edges[0].style?.strokeWidth).toBeGreaterThan(1);
      expect(result.current.edges[0].style?.opacity).toBeGreaterThan(0.3);
    });

    it('should use dashed lines for former employment', () => {
      const data: GraphData = {
        nodes: [
          { id: 'node-1', label: 'John', type: 'Contact' },
          { id: 'node-2', label: 'Acme', type: 'Company' },
        ],
        edges: [
          {
            id: 'edge-1',
            source: 'node-1',
            target: 'node-2',
            type: 'works_at',
            data: {
              isCurrent: false,
            },
          },
        ],
      };

      const { result } = renderHook(() => useGraphLayout(data));

      expect(result.current.edges[0].style?.strokeDasharray).toBe('5,5');
    });

    it('should reduce opacity for former employment', () => {
      const data: GraphData = {
        nodes: [
          { id: 'node-1', label: 'John', type: 'Contact' },
          { id: 'node-2', label: 'Acme', type: 'Company' },
        ],
        edges: [
          {
            id: 'edge-1',
            source: 'node-1',
            target: 'node-2',
            type: 'works_at',
            data: {
              isCurrent: false,
            },
          },
        ],
      };

      const { result } = renderHook(() => useGraphLayout(data));

      // Opacity should be reduced for former employment
      expect(result.current.edges[0].style?.opacity).toBeLessThan(0.4);
    });
  });

  describe('Employment Relationship Mapping', () => {
    it('should map employment relationships to contacts', () => {
      const data: GraphData = {
        nodes: [
          { id: 'contact-1', label: 'John Doe', type: 'Contact' },
          { id: 'company-1', label: 'Acme Corp', type: 'Company' },
        ],
        edges: [
          {
            id: 'edge-1',
            source: 'contact-1',
            target: 'company-1',
            type: 'works_at',
            data: {
              employmentDetails: {
                jobTitle: 'CEO',
              },
              isCurrent: true,
            },
          },
        ],
      };

      const { result } = renderHook(() => useGraphLayout(data));

      const contactNode = result.current.nodes.find(
        (n) => n.id === 'contact-1'
      );
      expect(contactNode?.data.worksAt).toBe('Acme Corp');
      expect(contactNode?.data.jobTitle).toBe('CEO');
      expect(contactNode?.data.employmentStatus).toBe('current');
    });

    it('should map employees to companies', () => {
      const data: GraphData = {
        nodes: [
          { id: 'contact-1', label: 'John Doe', type: 'Contact' },
          { id: 'contact-2', label: 'Jane Smith', type: 'Contact' },
          { id: 'company-1', label: 'Acme Corp', type: 'Company' },
        ],
        edges: [
          {
            id: 'edge-1',
            source: 'contact-1',
            target: 'company-1',
            type: 'works_at',
            data: {
              employmentDetails: { jobTitle: 'CEO' },
              isCurrent: true,
            },
          },
          {
            id: 'edge-2',
            source: 'contact-2',
            target: 'company-1',
            type: 'works_at',
            data: {
              employmentDetails: { jobTitle: 'CTO' },
              isCurrent: true,
            },
          },
        ],
      };

      const { result } = renderHook(() => useGraphLayout(data));

      const companyNode = result.current.nodes.find(
        (n) => n.id === 'company-1'
      );
      expect(companyNode?.data.employees).toHaveLength(2);
      expect(companyNode?.data.employees).toContain('John Doe');
      expect(companyNode?.data.employees).toContain('Jane Smith');
      expect(companyNode?.data.employeesWithTitles).toHaveLength(2);
      expect(companyNode?.data.employeesWithTitles?.[0]).toMatchObject({
        name: 'John Doe',
        title: 'CEO',
        isCurrent: true,
      });
    });

    it('should handle former employees correctly', () => {
      const data: GraphData = {
        nodes: [
          { id: 'contact-1', label: 'John Doe', type: 'Contact' },
          { id: 'company-1', label: 'Acme Corp', type: 'Company' },
        ],
        edges: [
          {
            id: 'edge-1',
            source: 'contact-1',
            target: 'company-1',
            type: 'works_at',
            data: {
              employmentDetails: { jobTitle: 'Former CEO' },
              isCurrent: false,
            },
          },
        ],
      };

      const { result } = renderHook(() => useGraphLayout(data));

      const contactNode = result.current.nodes.find(
        (n) => n.id === 'contact-1'
      );
      expect(contactNode?.data.employmentStatus).toBe('former');
    });
  });

  describe('Tag Relationship Mapping', () => {
    it('should map tags to entities', () => {
      const data: GraphData = {
        nodes: [
          { id: 'contact-1', label: 'John Doe', type: 'Contact' },
          { id: 'tag-1', label: 'VIP', type: 'Tag' },
          { id: 'tag-2', label: 'Conference 2024', type: 'Tag' },
        ],
        edges: [
          {
            id: 'edge-1',
            source: 'contact-1',
            target: 'tag-1',
            type: 'tagged_with',
          },
          {
            id: 'edge-2',
            source: 'contact-1',
            target: 'tag-2',
            type: 'tagged_with',
          },
        ],
      };

      const { result } = renderHook(() => useGraphLayout(data));

      const contactNode = result.current.nodes.find(
        (n) => n.id === 'contact-1'
      );
      expect(contactNode?.data.tags).toHaveLength(2);
      expect(contactNode?.data.tags).toContain('VIP');
      expect(contactNode?.data.tags).toContain('Conference 2024');
    });
  });

  describe('Relation Counts', () => {
    it('should calculate relation type counts', () => {
      const data: GraphData = {
        nodes: [
          { id: 'contact-1', label: 'John', type: 'Contact' },
          { id: 'contact-2', label: 'Jane', type: 'Contact' },
          { id: 'company-1', label: 'Acme', type: 'Company' },
          { id: 'tag-1', label: 'VIP', type: 'Tag' },
        ],
        edges: [
          {
            id: 'edge-1',
            source: 'contact-1',
            target: 'company-1',
            type: 'works_at',
          },
          {
            id: 'edge-2',
            source: 'contact-2',
            target: 'company-1',
            type: 'works_at',
          },
          {
            id: 'edge-3',
            source: 'contact-1',
            target: 'tag-1',
            type: 'tagged_with',
          },
        ],
      };

      const { result } = renderHook(() => useGraphLayout(data));

      expect(result.current.relationCounts).toEqual({
        works_at: 2,
        tagged_with: 1,
      });
    });
  });

  describe('Memoization', () => {
    it('should memoize nodes when data does not change', () => {
      const data: GraphData = {
        nodes: [{ id: 'node-1', label: 'Test', type: 'Contact' }],
        edges: [],
      };

      const { result, rerender } = renderHook(() => useGraphLayout(data));

      const firstNodes = result.current.nodes;
      rerender();
      const secondNodes = result.current.nodes;

      // Should return same reference due to memoization
      expect(firstNodes).toBe(secondNodes);
    });

    it('should recompute when data changes', () => {
      let data: GraphData = {
        nodes: [{ id: 'node-1', label: 'Test', type: 'Contact' }],
        edges: [],
      };

      const { result, rerender } = renderHook(() => useGraphLayout(data));

      const firstNodes = result.current.nodes;

      data = {
        nodes: [
          { id: 'node-1', label: 'Test', type: 'Contact' },
          { id: 'node-2', label: 'Test 2', type: 'Company' },
        ],
        edges: [],
      };

      rerender();
      const secondNodes = result.current.nodes;

      // Should return new reference after data change
      expect(firstNodes).not.toBe(secondNodes);
      expect(secondNodes).toHaveLength(2);
    });
  });

  describe('Edge Cases', () => {
    it('should handle empty graph', () => {
      const data: GraphData = { nodes: [], edges: [] };

      const { result } = renderHook(() => useGraphLayout(data));

      expect(result.current.nodes).toHaveLength(0);
      expect(result.current.edges).toHaveLength(0);
      expect(result.current.relationCounts).toEqual({});
    });

    it('should handle nodes without labels', () => {
      const data: GraphData = {
        nodes: [{ id: 'node-1', label: '', type: 'Contact' }],
        edges: [],
      };

      const { result } = renderHook(() => useGraphLayout(data));

      // Should generate fallback label
      expect(result.current.nodes[0].data.label).toContain('Contact');
    });

    it('should handle edges without data', () => {
      const data: GraphData = {
        nodes: [
          { id: 'node-1', label: 'John', type: 'Contact' },
          { id: 'node-2', label: 'Acme', type: 'Company' },
        ],
        edges: [
          {
            id: 'edge-1',
            source: 'node-1',
            target: 'node-2',
            type: 'works_at',
          },
        ],
      };

      const { result } = renderHook(() => useGraphLayout(data));

      expect(result.current.edges).toHaveLength(1);
      expect(result.current.edges[0].style).toBeDefined();
    });
  });
});
