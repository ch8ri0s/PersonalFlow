import React, { useEffect, useRef, useState } from 'react';
import './RelationshipGraph.css';

// Node and edge types with proper typing
export interface GraphNodeData {
  entity?: {
    id: string;
    type: string;
    name: string;
    properties?: Record<string, string | number | boolean>;
  };
  contact?: {
    id: string;
    first_name?: string;
    last_name?: string;
    email?: string;
    phone?: string;
  };
  company?: {
    id: string;
    name: string;
    domain?: string;
    industry?: string;
    sector?: string;
  };
  metadata?: Record<string, string | number | boolean>;
}

export interface GraphEdgeData {
  relation?: {
    type: string;
    subtype?: string;
    strength: number;
    confidence_score: number;
    start_date?: string;
    end_date?: string;
  };
  metadata?: Record<string, string | number | boolean>;
}

export interface GraphNode {
  id: string;
  label: string;
  type: 'contact' | 'company' | 'entity' | string;
  subType?: string;
  data?: GraphNodeData;
  size?: number;
}

export interface GraphEdge {
  id: string;
  source: string;
  target: string;
  label?: string;
  type: string;
  data?: GraphEdgeData;
  strength?: number;
}

export interface GraphData {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

// Graph visualization options
export interface GraphOptions {
  centerNodeId?: string;
  nodeColors?: Record<string, string>;
  edgeColors?: Record<string, string>;
  edgeWidths?: Record<string, number>;
  backgroundColor?: string;
  highlightColor?: string;
  nodeSizes?: Record<string, number>;
  textColor?: string;
  showLabels?: boolean;
  labelSize?: number;
  animated?: boolean;
  zoom?: number;
}

// Component props
interface RelationshipGraphProps {
  data: GraphData;
  options?: GraphOptions;
  width?: number;
  height?: number;
  onNodeClick?: (nodeId: string) => void;
  onNodeHover?: (nodeId: string | null) => void;
}

// Default colors and sizes
const DEFAULT_OPTIONS: GraphOptions = {
  nodeColors: {
    contact: '#4f46e5', // Indigo for contacts
    company: '#9333ea', // Purple for companies
    default: '#64748b', // Gray as default
  },
  edgeColors: {
    employment: 'rgba(79, 70, 229, 0.6)',      // Indigo for employment
    former_employment: 'rgba(79, 70, 229, 0.3)', // Faded indigo for former employment
    colleague: 'rgba(37, 99, 235, 0.6)',        // Blue for colleagues
    former_colleague: 'rgba(37, 99, 235, 0.3)',  // Faded blue for former colleagues
    manager: 'rgba(220, 38, 38, 0.6)',          // Red for managers
    report: 'rgba(220, 38, 38, 0.3)',           // Faded red for reports
    default: 'rgba(100, 116, 139, 0.5)',        // Gray for default
  },
  edgeWidths: {
    default: 1.5,
    employment: 2,
    manager: 2,
  },
  backgroundColor: '#f8fafc',
  highlightColor: '#fbbf24', // Amber
  nodeSizes: {
    contact: 15,
    company: 20,
    default: 15,
  },
  textColor: '#1e293b',
  showLabels: true,
  labelSize: 12,
  animated: true,
};

// Helper interfaces for physics simulation
interface Point {
  x: number;
  y: number;
}

interface NodePosition extends Point {
  vx: number;
  vy: number;
}

// Position map for nodes
type PositionsMap = Record<string, NodePosition>;

export const RelationshipGraph: React.FC<RelationshipGraphProps> = ({
  data,
  options = {},
  width = 800,
  height = 600,
  onNodeClick,
  onNodeHover,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [positions, setPositions] = useState<PositionsMap>({});
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [dragStartPos, setDragStartPos] = useState<Point>({ x: 0, y: 0 });
  const [draggedNodeId, setDraggedNodeId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [panning, setPanning] = useState({ x: 0, y: 0 });
  const animationFrameRef = useRef<number | null>(null);
  
  // Merge default options with provided options
  const mergedOptions: GraphOptions = {
    ...DEFAULT_OPTIONS,
    ...options,
    nodeColors: { ...DEFAULT_OPTIONS.nodeColors, ...options.nodeColors },
    edgeColors: { ...DEFAULT_OPTIONS.edgeColors, ...options.edgeColors },
    edgeWidths: { ...DEFAULT_OPTIONS.edgeWidths, ...options.edgeWidths },
    nodeSizes: { ...DEFAULT_OPTIONS.nodeSizes, ...options.nodeSizes },
  };
  
  // Initialize positions
  useEffect(() => {
    if (!data.nodes.length) return;
    
    // Set initial positions in a circle
    const centerX = width / 2;
    const centerY = height / 2;
    const radius = Math.min(width, height) * 0.35;
    
    // Find center node if provided
    const centerNode = mergedOptions.centerNodeId
      ? data.nodes.find(node => node.id === mergedOptions.centerNodeId)
      : null;
    
    const initialPositions: PositionsMap = {};
    
    if (centerNode) {
      // Place center node in the middle
      initialPositions[centerNode.id] = {
        x: centerX,
        y: centerY,
        vx: 0,
        vy: 0,
      };
      
      // Place other nodes in a circle
      const otherNodes = data.nodes.filter(node => node.id !== centerNode.id);
      const angleStep = (2 * Math.PI) / otherNodes.length;
      
      otherNodes.forEach((node, index) => {
        const angle = index * angleStep;
        initialPositions[node.id] = {
          x: centerX + radius * Math.cos(angle),
          y: centerY + radius * Math.sin(angle),
          vx: 0,
          vy: 0,
        };
      });
    } else {
      // Place all nodes in a circle
      const angleStep = (2 * Math.PI) / data.nodes.length;
      
      data.nodes.forEach((node, index) => {
        const angle = index * angleStep;
        initialPositions[node.id] = {
          x: centerX + radius * Math.cos(angle),
          y: centerY + radius * Math.sin(angle),
          vx: 0,
          vy: 0,
        };
      });
    }
    
    setPositions(initialPositions);
  }, [data.nodes, width, height, mergedOptions.centerNodeId]);
  
  // Start physics simulation
  useEffect(() => {
    if (!canvasRef.current || !data.nodes.length || !Object.keys(positions).length) return;
    
    // Physics constants
    const REPULSION = 2000; // Repulsive force between nodes
    const ATTRACTION = 0.1; // Attractive force for edges
    const DAMPING = 0.9;    // Velocity damping
    const CENTER_GRAVITY = 0.03; // Force pulling toward center
    
    let positionsSnapshot = { ...positions };
    
    const updatePositions = () => {
      // Create new positions object for the next frame
      const newPositions: PositionsMap = {};
      
      // Apply forces to each node
      data.nodes.forEach(node => {
        if (!positionsSnapshot[node.id]) return;
        
        let fx = 0;
        let fy = 0;
        
        // Repulsive forces from other nodes
        data.nodes.forEach(otherNode => {
          if (node.id === otherNode.id || !positionsSnapshot[otherNode.id]) return;
          
          const dx = positionsSnapshot[node.id].x - positionsSnapshot[otherNode.id].x;
          const dy = positionsSnapshot[node.id].y - positionsSnapshot[otherNode.id].y;
          const distance = Math.sqrt(dx * dx + dy * dy) || 1;
          
          // Avoid division by very small numbers
          const normalizedDistance = Math.max(distance, 1);
          
          // Calculate repulsive force (inverse square)
          const force = REPULSION / (normalizedDistance * normalizedDistance);
          
          fx += (dx / normalizedDistance) * force;
          fy += (dy / normalizedDistance) * force;
        });
        
        // Attractive forces from edges
        data.edges
          .filter(edge => edge.source === node.id || edge.target === node.id)
          .forEach(edge => {
            const otherNodeId = edge.source === node.id ? edge.target : edge.source;
            
            if (!positionsSnapshot[otherNodeId]) return;
            
            const dx = positionsSnapshot[otherNodeId].x - positionsSnapshot[node.id].x;
            const dy = positionsSnapshot[otherNodeId].y - positionsSnapshot[node.id].y;
            const distance = Math.sqrt(dx * dx + dy * dy) || 1;
            
            // Edge strength factor (stronger edges pull harder)
            const strengthFactor = edge.strength || 1;
            
            fx += dx * ATTRACTION * strengthFactor;
            fy += dy * ATTRACTION * strengthFactor;
          });
        
        // Center gravity force
        const centerDx = width / 2 - positionsSnapshot[node.id].x;
        const centerDy = height / 2 - positionsSnapshot[node.id].y;
        
        fx += centerDx * CENTER_GRAVITY;
        fy += centerDy * CENTER_GRAVITY;
        
        // Skip physics for dragged node
        if (node.id === draggedNodeId) {
          newPositions[node.id] = {
            ...positionsSnapshot[node.id],
            vx: 0,
            vy: 0,
          };
          return;
        }
        
        // Update velocity with forces and damping
        const vx = (positionsSnapshot[node.id].vx + fx) * DAMPING;
        const vy = (positionsSnapshot[node.id].vy + fy) * DAMPING;
        
        // Update position
        const x = positionsSnapshot[node.id].x + vx;
        const y = positionsSnapshot[node.id].y + vy;
        
        // Save new position
        newPositions[node.id] = { x, y, vx, vy };
      });
      
      // Update positions state
      positionsSnapshot = newPositions;
      setPositions(newPositions);
      
      // Draw the graph
      draw();
      
      // Continue animation
      if (mergedOptions.animated) {
        animationFrameRef.current = window.requestAnimationFrame(updatePositions);
      }
    };
    
    // Start the simulation
    if (mergedOptions.animated) {
      animationFrameRef.current = window.requestAnimationFrame(updatePositions);
    } else {
      // Just draw once for static mode
      draw();
    }
    
    // Clean up animation on unmount
    return () => {
      if (animationFrameRef.current) {
        window.cancelAnimationFrame(animationFrameRef.current);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, positions, draggedNodeId, isDragging, zoom, panning, hoveredNodeId, selectedNodeId]);
  
  // Draw the graph on canvas
  const draw = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    
    // Clear canvas
    ctx.fillStyle = mergedOptions.backgroundColor!;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    
    // Apply zoom and panning
    ctx.save();
    ctx.translate(panning.x, panning.y);
    ctx.scale(zoom, zoom);
    
    // Draw edges first (so they're behind nodes)
    data.edges.forEach(edge => {
      const sourcePos = positions[edge.source];
      const targetPos = positions[edge.target];
      
      if (!sourcePos || !targetPos) return;
      
      // Get edge color based on type
      const color = mergedOptions.edgeColors![edge.type] || mergedOptions.edgeColors!.default!;
      
      // Get edge width based on type
      const width = mergedOptions.edgeWidths![edge.type] || mergedOptions.edgeWidths!.default!;
      
      // Draw edge
      ctx.beginPath();
      ctx.moveTo(sourcePos.x, sourcePos.y);
      ctx.lineTo(targetPos.x, targetPos.y);
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.stroke();
      
      // Draw edge label if needed
      if (edge.label && mergedOptions.showLabels) {
        const midX = (sourcePos.x + targetPos.x) / 2;
        const midY = (sourcePos.y + targetPos.y) / 2;
        
        ctx.fillStyle = mergedOptions.textColor!;
        ctx.font = `${mergedOptions.labelSize}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        
        // Add a small background for better readability
        const textWidth = ctx.measureText(edge.label).width;
        ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
        ctx.fillRect(
          midX - textWidth / 2 - 4,
          midY - mergedOptions.labelSize! / 2 - 2,
          textWidth + 8,
          mergedOptions.labelSize! + 4
        );
        
        ctx.fillStyle = mergedOptions.textColor!;
        ctx.fillText(edge.label, midX, midY);
      }
    });
    
    // Draw nodes
    data.nodes.forEach(node => {
      const pos = positions[node.id];
      if (!pos) return;
      
      // Get node size
      const size = (node.size || 
                   mergedOptions.nodeSizes![node.type] || 
                   mergedOptions.nodeSizes!.default!) * zoom;
      
      // Get node color based on type or highlight
      let color = mergedOptions.nodeColors![node.type] || mergedOptions.nodeColors!.default!;
      
      // Highlight hovered or selected node
      if (node.id === hoveredNodeId || node.id === selectedNodeId) {
        color = mergedOptions.highlightColor!;
      }
      
      // Draw circle for node
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, size, 0, 2 * Math.PI);
      ctx.fillStyle = color;
      ctx.fill();
      
      // Add white border
      ctx.strokeStyle = 'white';
      ctx.lineWidth = 2;
      ctx.stroke();
      
      // Draw node label if needed
      if (mergedOptions.showLabels) {
        ctx.fillStyle = mergedOptions.textColor!;
        ctx.font = `${mergedOptions.labelSize}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillText(node.label, pos.x, pos.y + size + 5);
      }
    });
    
    // Restore canvas state
    ctx.restore();
  };
  
  // Handle mouse move
  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    
    const rect = canvas.getBoundingClientRect();
    const x = (e.clientX - rect.left) / zoom - panning.x / zoom;
    const y = (e.clientY - rect.top) / zoom - panning.y / zoom;
    
    // If dragging a node
    if (isDragging && draggedNodeId) {
      const newPositions = { ...positions };
      newPositions[draggedNodeId] = {
        ...newPositions[draggedNodeId],
        x,
        y,
        vx: 0,
        vy: 0,
      };
      setPositions(newPositions);
      return;
    }
    
    // If panning
    if (isDragging && !draggedNodeId) {
      setPanning({
        x: panning.x + (e.clientX - dragStartPos.x),
        y: panning.y + (e.clientY - dragStartPos.y),
      });
      setDragStartPos({ x: e.clientX, y: e.clientY });
      return;
    }
    
    // Hover detection
    const nodeUnderCursor = findNodeAt(x, y);
    
    if (nodeUnderCursor !== hoveredNodeId) {
      setHoveredNodeId(nodeUnderCursor);
      if (onNodeHover) {
        onNodeHover(nodeUnderCursor);
      }
    }
  };
  
  // Handle mouse down
  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    
    const rect = canvas.getBoundingClientRect();
    const x = (e.clientX - rect.left) / zoom - panning.x / zoom;
    const y = (e.clientY - rect.top) / zoom - panning.y / zoom;
    
    // Check if clicking on a node
    const nodeId = findNodeAt(x, y);
    
    if (nodeId) {
      // Start dragging node
      setDraggedNodeId(nodeId);
      setSelectedNodeId(nodeId);
      if (onNodeClick) {
        onNodeClick(nodeId);
      }
    }
    
    setIsDragging(true);
    setDragStartPos({ x: e.clientX, y: e.clientY });
  };
  
  // Handle mouse up
  const handleMouseUp = () => {
    setIsDragging(false);
    setDraggedNodeId(null);
  };
  
  // Handle mouse wheel for zooming
  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    
    // Adjust zoom speed
    const zoomSpeed = 0.1;
    let newZoom = zoom - Math.sign(e.deltaY) * zoomSpeed;
    
    // Clamp zoom level
    newZoom = Math.max(0.1, Math.min(5, newZoom));
    
    setZoom(newZoom);
  };
  
  // Find the node at the given position
  const findNodeAt = (x: number, y: number): string | null => {
    for (const node of data.nodes) {
      const pos = positions[node.id];
      if (!pos) continue;
      
      const size = node.size || 
                  mergedOptions.nodeSizes![node.type] || 
                  mergedOptions.nodeSizes!.default!;
      
      const dx = pos.x - x;
      const dy = pos.y - y;
      const distance = Math.sqrt(dx * dx + dy * dy);
      
      if (distance <= size) {
        return node.id;
      }
    }
    
    return null;
  };
  
  return (
    <canvas
      ref={canvasRef}
      width={width}
      height={height}
      onMouseMove={handleMouseMove}
      onMouseDown={handleMouseDown}
      onMouseUp={handleMouseUp}
      onMouseLeave={handleMouseUp}
      onWheel={handleWheel}
      className="relationship-graph-canvas"
      style={{ cursor: hoveredNodeId ? 'pointer' : isDragging ? 'grabbing' : 'grab' }}
    />
  );
};