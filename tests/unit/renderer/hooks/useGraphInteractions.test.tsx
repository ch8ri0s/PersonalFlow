import { describe, it, expect, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useGraphInteractions } from '../../../../src/renderer/src/hooks/domain/useGraphInteractions';
import type { Node, Edge } from '@xyflow/react';

describe('useGraphInteractions', () => {
  const mockNodes: Node[] = [
    {
      id: 'node-1',
      type: 'entity',
      position: { x: 0, y: 0 },
      data: { label: 'Node 1', entityType: 'Contact' },
    },
    {
      id: 'node-2',
      type: 'entity',
      position: { x: 100, y: 0 },
      data: { label: 'Node 2', entityType: 'Company' },
    },
    {
      id: 'node-3',
      type: 'entity',
      position: { x: 200, y: 0 },
      data: { label: 'Node 3', entityType: 'Contact' },
    },
  ];

  const mockEdges: Edge[] = [
    { id: 'edge-1', source: 'node-1', target: 'node-2', type: 'straight' },
    { id: 'edge-2', source: 'node-2', target: 'node-3', type: 'straight' },
  ];

  describe('Initial State', () => {
    it('should initialize with provided nodes and edges', () => {
      const { result } = renderHook(() =>
        useGraphInteractions(mockNodes, mockEdges)
      );

      expect(result.current.nodes).toHaveLength(3);
      expect(result.current.edges).toHaveLength(2);
      expect(result.current.selectedNodeId).toBeNull();
    });

    it('should have no context menu initially', () => {
      const { result } = renderHook(() =>
        useGraphInteractions(mockNodes, mockEdges)
      );

      expect(result.current.contextMenu.node).toBeNull();
      expect(result.current.contextMenu.position).toBeNull();
    });
  });

  describe('Node Selection', () => {
    it('should select node on click', () => {
      const { result } = renderHook(() =>
        useGraphInteractions(mockNodes, mockEdges)
      );

      const mockEvent = {
        stopPropagation: vi.fn(),
      } as unknown as React.MouseEvent;

      act(() => {
        result.current.handleNodeClick(mockEvent, mockNodes[0]);
      });

      expect(result.current.selectedNodeId).toBe('node-1');
    });

    it('should call onNodeClick callback', () => {
      const onNodeClick = vi.fn();
      const { result } = renderHook(() =>
        useGraphInteractions(mockNodes, mockEdges, onNodeClick)
      );

      const mockEvent = {
        stopPropagation: vi.fn(),
      } as unknown as React.MouseEvent;

      act(() => {
        result.current.handleNodeClick(mockEvent, mockNodes[0]);
      });

      expect(onNodeClick).toHaveBeenCalledWith('node-1');
    });

    it('should toggle selection when clicking same node', () => {
      const { result } = renderHook(() =>
        useGraphInteractions(mockNodes, mockEdges)
      );

      const mockEvent = {
        stopPropagation: vi.fn(),
      } as unknown as React.MouseEvent;

      // First click - select
      act(() => {
        result.current.handleNodeClick(mockEvent, mockNodes[0]);
      });
      expect(result.current.selectedNodeId).toBe('node-1');

      // Second click - deselect
      act(() => {
        result.current.handleNodeClick(mockEvent, mockNodes[0]);
      });
      expect(result.current.selectedNodeId).toBeNull();
    });

    it('should switch selection when clicking different node', () => {
      const { result } = renderHook(() =>
        useGraphInteractions(mockNodes, mockEdges)
      );

      const mockEvent = {
        stopPropagation: vi.fn(),
      } as unknown as React.MouseEvent;

      act(() => {
        result.current.handleNodeClick(mockEvent, mockNodes[0]);
      });
      expect(result.current.selectedNodeId).toBe('node-1');

      act(() => {
        result.current.handleNodeClick(mockEvent, mockNodes[1]);
      });
      expect(result.current.selectedNodeId).toBe('node-2');
    });
  });

  describe('Node Dimming', () => {
    it('should dim unconnected nodes when node is selected', () => {
      const { result } = renderHook(() =>
        useGraphInteractions(mockNodes, mockEdges)
      );

      const mockEvent = {
        stopPropagation: vi.fn(),
      } as unknown as React.MouseEvent;

      act(() => {
        result.current.handleNodeClick(mockEvent, mockNodes[0]);
      });

      // node-1 is connected to node-2, so node-3 should be dimmed
      const node1 = result.current.nodes.find((n) => n.id === 'node-1');
      const node2 = result.current.nodes.find((n) => n.id === 'node-2');
      const node3 = result.current.nodes.find((n) => n.id === 'node-3');

      expect(node1?.data.shouldDim).toBe(false);
      expect(node2?.data.shouldDim).toBe(false); // Connected to node-1
      expect(node3?.data.shouldDim).toBe(true); // Not connected to node-1
    });

    it('should clear dimming when deselecting node', () => {
      const { result } = renderHook(() =>
        useGraphInteractions(mockNodes, mockEdges)
      );

      const mockEvent = {
        stopPropagation: vi.fn(),
      } as unknown as React.MouseEvent;

      // Select node
      act(() => {
        result.current.handleNodeClick(mockEvent, mockNodes[0]);
      });

      // Deselect node
      act(() => {
        result.current.handleNodeClick(mockEvent, mockNodes[0]);
      });

      // All nodes should not be dimmed
      result.current.nodes.forEach((node) => {
        expect(node.data.shouldDim).toBe(false);
      });
    });
  });

  describe('Context Menu', () => {
    it('should open context menu on right-click', () => {
      const { result } = renderHook(() =>
        useGraphInteractions(mockNodes, mockEdges)
      );

      const mockEvent = {
        preventDefault: vi.fn(),
        stopPropagation: vi.fn(),
        clientX: 100,
        clientY: 200,
      } as unknown as React.MouseEvent;

      act(() => {
        result.current.handleNodeContextMenu(mockEvent, mockNodes[0]);
      });

      expect(result.current.contextMenu.node).toEqual(mockNodes[0]);
      expect(result.current.contextMenu.position).toEqual({ x: 100, y: 200 });
    });

    it('should close context menu', () => {
      const { result } = renderHook(() =>
        useGraphInteractions(mockNodes, mockEdges)
      );

      const mockEvent = {
        preventDefault: vi.fn(),
        stopPropagation: vi.fn(),
        clientX: 100,
        clientY: 200,
      } as unknown as React.MouseEvent;

      // Open context menu
      act(() => {
        result.current.handleNodeContextMenu(mockEvent, mockNodes[0]);
      });

      // Close context menu
      act(() => {
        result.current.closeContextMenu();
      });

      expect(result.current.contextMenu.node).toBeNull();
      expect(result.current.contextMenu.position).toBeNull();
    });

    it('should close context menu on node click', () => {
      const { result } = renderHook(() =>
        useGraphInteractions(mockNodes, mockEdges)
      );

      const mockRightClick = {
        preventDefault: vi.fn(),
        stopPropagation: vi.fn(),
        clientX: 100,
        clientY: 200,
      } as unknown as React.MouseEvent;

      const mockClick = {
        stopPropagation: vi.fn(),
      } as unknown as React.MouseEvent;

      // Open context menu
      act(() => {
        result.current.handleNodeContextMenu(mockRightClick, mockNodes[0]);
      });

      // Click on node
      act(() => {
        result.current.handleNodeClick(mockClick, mockNodes[1]);
      });

      expect(result.current.contextMenu.node).toBeNull();
    });
  });

  describe('Pane Click', () => {
    it('should clear selection on pane click', () => {
      const { result } = renderHook(() =>
        useGraphInteractions(mockNodes, mockEdges)
      );

      const mockEvent = {
        stopPropagation: vi.fn(),
      } as unknown as React.MouseEvent;

      // Select a node
      act(() => {
        result.current.handleNodeClick(mockEvent, mockNodes[0]);
      });
      expect(result.current.selectedNodeId).toBe('node-1');

      // Click on pane
      act(() => {
        result.current.handlePaneClick();
      });

      expect(result.current.selectedNodeId).toBeNull();
    });

    it('should clear context menu on pane click', () => {
      const { result } = renderHook(() =>
        useGraphInteractions(mockNodes, mockEdges)
      );

      const mockEvent = {
        preventDefault: vi.fn(),
        stopPropagation: vi.fn(),
        clientX: 100,
        clientY: 200,
      } as unknown as React.MouseEvent;

      // Open context menu
      act(() => {
        result.current.handleNodeContextMenu(mockEvent, mockNodes[0]);
      });

      // Click on pane
      act(() => {
        result.current.handlePaneClick();
      });

      expect(result.current.contextMenu.node).toBeNull();
    });
  });

  describe('Connected Nodes and Edges', () => {
    it('should return selected node', () => {
      const { result } = renderHook(() =>
        useGraphInteractions(mockNodes, mockEdges)
      );

      const mockEvent = {
        stopPropagation: vi.fn(),
      } as unknown as React.MouseEvent;

      act(() => {
        result.current.handleNodeClick(mockEvent, mockNodes[0]);
      });

      expect(result.current.selectedNode).toEqual(
        expect.objectContaining({ id: 'node-1' })
      );
    });

    it('should return connected nodes for selected node', () => {
      const { result } = renderHook(() =>
        useGraphInteractions(mockNodes, mockEdges)
      );

      const mockEvent = {
        stopPropagation: vi.fn(),
      } as unknown as React.MouseEvent;

      act(() => {
        result.current.handleNodeClick(mockEvent, mockNodes[0]);
      });

      // node-1 is connected to node-2
      expect(result.current.connectedNodes).toHaveLength(1);
      expect(result.current.connectedNodes[0].id).toBe('node-2');
    });

    it('should return connected edges for selected node', () => {
      const { result } = renderHook(() =>
        useGraphInteractions(mockNodes, mockEdges)
      );

      const mockEvent = {
        stopPropagation: vi.fn(),
      } as unknown as React.MouseEvent;

      act(() => {
        result.current.handleNodeClick(mockEvent, mockNodes[0]);
      });

      // node-1 has one connected edge
      expect(result.current.connectedEdges).toHaveLength(1);
      expect(result.current.connectedEdges[0].id).toBe('edge-1');
    });

    it('should return empty arrays when no node is selected', () => {
      const { result } = renderHook(() =>
        useGraphInteractions(mockNodes, mockEdges)
      );

      expect(result.current.connectedNodes).toHaveLength(0);
      expect(result.current.connectedEdges).toHaveLength(0);
    });
  });

  describe('Node and Edge Changes', () => {
    it('should handle node position changes', () => {
      const { result } = renderHook(() =>
        useGraphInteractions(mockNodes, mockEdges)
      );

      act(() => {
        result.current.onNodesChange([
          {
            id: 'node-1',
            type: 'position',
            position: { x: 50, y: 50 },
          },
        ]);
      });

      const updatedNode = result.current.nodes.find((n) => n.id === 'node-1');
      expect(updatedNode?.position).toEqual({ x: 50, y: 50 });
    });

    it('should provide stable handler functions', () => {
      const { result, rerender } = renderHook(() =>
        useGraphInteractions(mockNodes, mockEdges)
      );

      const firstHandleClick = result.current.handleNodeClick;
      const firstOnNodesChange = result.current.onNodesChange;

      rerender();

      expect(result.current.handleNodeClick).toBe(firstHandleClick);
      expect(result.current.onNodesChange).toBe(firstOnNodesChange);
    });
  });

  describe('Updates from Initial Props', () => {
    it('should update nodes when initial nodes change', () => {
      let nodes = mockNodes;

      const { result, rerender } = renderHook(
        ({ nodes, edges }) => useGraphInteractions(nodes, edges),
        {
          initialProps: { nodes, edges: mockEdges },
        }
      );

      expect(result.current.nodes).toHaveLength(3);

      nodes = [
        ...mockNodes,
        {
          id: 'node-4',
          type: 'entity',
          position: { x: 300, y: 0 },
          data: { label: 'Node 4', entityType: 'Tag' },
        },
      ];

      rerender({ nodes, edges: mockEdges });

      expect(result.current.nodes).toHaveLength(4);
    });

    it('should update edges when initial edges change', () => {
      let edges = mockEdges;

      const { result, rerender } = renderHook(
        ({ nodes, edges }) => useGraphInteractions(nodes, edges),
        {
          initialProps: { nodes: mockNodes, edges },
        }
      );

      expect(result.current.edges).toHaveLength(2);

      edges = [
        ...mockEdges,
        { id: 'edge-3', source: 'node-1', target: 'node-3', type: 'straight' },
      ];

      rerender({ nodes: mockNodes, edges });

      expect(result.current.edges).toHaveLength(3);
    });
  });
});
