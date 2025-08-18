import React, { useState, useEffect, useRef } from 'react';
import { RelationshipGraph, GraphNode, GraphEdge, GraphData, GraphOptions } from './RelationshipGraph';
import { NodeDetailsPanel } from './NodeDetailsPanel';
import { GraphControls } from './GraphControls';

interface GraphLegendProps {
  nodeTypes: { type: string; label: string; color: string }[];
  edgeTypes: { type: string; label: string; color: string }[];
}

// Simple legend component
const GraphLegend: React.FC<GraphLegendProps> = ({ nodeTypes, edgeTypes }) => {
  return (
    <div className="legend">
      <div className="legend-title">Legend</div>
      <div className="legend-items">
        {/* Node types */}
        {nodeTypes.map((type, index) => (
          <div key={`node-${index}`} className="legend-item">
            <div 
              className="legend-color" 
              style={{ backgroundColor: type.color }}
            ></div>
            <div className="legend-label">{type.label}</div>
          </div>
        ))}
        
        {/* Edge types */}
        {edgeTypes.map((type, index) => (
          <div key={`edge-${index}`} className="legend-item">
            <div 
              className="legend-color" 
              style={{ 
                backgroundColor: type.color,
                width: '14px',
                height: '3px',
                borderRadius: '0'
              }}
            ></div>
            <div className="legend-label">{type.label}</div>
          </div>
        ))}
      </div>
    </div>
  );
};

interface GraphViewProps {
  contactId?: string;
  companyId?: string;
  width?: number;
  height?: number;
  onBack?: () => void;
}

export const GraphView: React.FC<GraphViewProps> = ({
  contactId,
  companyId,
  width = 800,
  height = 600,
  onBack,
}) => {
  const [graphData, setGraphData] = useState<GraphData>({ nodes: [], edges: [] });
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [graphOptions, setGraphOptions] = useState<GraphOptions>({
    centerNodeId: contactId || companyId,
    showLabels: true,
  });
  
  // Container ref for dimensions
  const containerRef = useRef<HTMLDivElement>(null);
  const [dimensions, setDimensions] = useState({ width, height });
  
  // Fetch graph data
  useEffect(() => {
    const fetchGraphData = async () => {
      setLoading(true);
      setError(null);
      
      try {
        let result;
        
        if (contactId) {
          // Fetch contact relationships
          result = await window.api.getContactRelationships(contactId);
        } else if (companyId) {
          // Fetch company relationships
          result = await window.api.getCompanyRelationships(companyId);
        } else {
          throw new Error('Either contactId or companyId must be provided');
        }
        
        if (result.success) {
          setGraphData(result.data);
        } else {
          setError(result.error || 'Failed to load relationship data');
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'An unknown error occurred');
      } finally {
        setLoading(false);
      }
    };
    
    // TODO: Implement actual graph data fetching
    // setGraphData(getMockGraphData()); // Temporarily disabled mock data
    setGraphData({ nodes: [], edges: [] }); // Empty data until real implementation
    setLoading(false);
    
    // fetchGraphData();
  }, [contactId, companyId]);
  
  // Update dimensions on resize
  useEffect(() => {
    if (!containerRef.current) return;
    
    const updateDimensions = () => {
      if (containerRef.current) {
        const { clientWidth, clientHeight } = containerRef.current;
        setDimensions({
          width: clientWidth,
          height: clientHeight,
        });
      }
    };
    
    // Initial dimensions
    updateDimensions();
    
    // Listen for resize
    window.addEventListener('resize', updateDimensions);
    
    return () => {
      window.removeEventListener('resize', updateDimensions);
    };
  }, []);
  
  // Get selected node and connections
  const selectedNode = selectedNodeId 
    ? graphData.nodes.find(node => node.id === selectedNodeId)
    : null;
  
  const selectedNodeConnections = selectedNodeId
    ? graphData.edges
        .filter(edge => edge.source === selectedNodeId || edge.target === selectedNodeId)
        .map(edge => {
          const connectedNodeId = edge.source === selectedNodeId ? edge.target : edge.source;
          const connectedNode = graphData.nodes.find(node => node.id === connectedNodeId);
          
          if (!connectedNode) return null;
          
          return {
            node: connectedNode,
            edge,
          };
        })
        .filter(Boolean)
    : [];
  
  // Zoom controls
  const handleZoomIn = () => {
    setGraphOptions(prev => ({
      ...prev,
      zoom: (prev.zoom || 1) + 0.2,
    }));
  };
  
  const handleZoomOut = () => {
    setGraphOptions(prev => ({
      ...prev,
      zoom: Math.max(0.1, (prev.zoom || 1) - 0.2),
    }));
  };
  
  // Reset view
  const handleReset = () => {
    setGraphOptions({
      centerNodeId: contactId || companyId,
      showLabels: graphOptions.showLabels,
    });
    setSelectedNodeId(null);
  };
  
  // Center on main node
  const handleCenterNode = () => {
    setGraphOptions(prev => ({
      ...prev,
      centerNodeId: contactId || companyId,
    }));
  };
  
  // Toggle labels
  const handleToggleLabels = () => {
    setGraphOptions(prev => ({
      ...prev,
      showLabels: !prev.showLabels,
    }));
  };
  
  // Node selection
  const handleNodeClick = (nodeId: string) => {
    setSelectedNodeId(nodeId);
  };
  
  // Get legend data from graph
  const getLegendData = () => {
    // Get unique node types
    const nodeTypes = Array.from(new Set(graphData.nodes.map(node => node.type)))
      .map(type => {
        let color = '';
        let label = type;
        
        // Map type to color and label
        switch (type) {
          case 'contact':
            color = '#4f46e5';
            label = 'Contact';
            break;
          case 'company':
            color = '#9333ea';
            label = 'Company';
            break;
          default:
            color = '#64748b';
            label = type.charAt(0).toUpperCase() + type.slice(1);
        }
        
        return { type, label, color };
      });
    
    // Get unique edge types
    const edgeTypes = Array.from(new Set(graphData.edges.map(edge => edge.type)))
      .map(type => {
        let color = '';
        let label = type.replace(/_/g, ' ');
        
        // Map type to color and label
        switch (type) {
          case 'employment':
            color = 'rgba(79, 70, 229, 0.6)';
            label = 'Works at';
            break;
          case 'former_employment':
            color = 'rgba(79, 70, 229, 0.3)';
            label = 'Worked at';
            break;
          case 'colleague':
            color = 'rgba(37, 99, 235, 0.6)';
            label = 'Colleague';
            break;
          case 'former_colleague':
            color = 'rgba(37, 99, 235, 0.3)';
            label = 'Former colleague';
            break;
          case 'manager':
            color = 'rgba(220, 38, 38, 0.6)';
            label = 'Manager';
            break;
          case 'report':
            color = 'rgba(220, 38, 38, 0.3)';
            label = 'Reports to';
            break;
          case 'subsidiary':
            color = 'rgba(147, 51, 234, 0.6)';
            label = 'Subsidiary';
            break;
          default:
            color = 'rgba(100, 116, 139, 0.5)';
            label = type.replace(/_/g, ' ')
              .split(' ')
              .map(word => word.charAt(0).toUpperCase() + word.slice(1))
              .join(' ');
        }
        
        return { type, label, color };
      });
    
    return { nodeTypes, edgeTypes };
  };
  
  // Legend data
  const { nodeTypes, edgeTypes } = getLegendData();
  
  // Loading state
  if (loading) {
    return (
      <div className="graph-loading">
        <div className="loading-spinner"></div>
        <div>Loading relationship graph...</div>
      </div>
    );
  }
  
  // Error state
  if (error) {
    return (
      <div className="graph-error">
        <div className="error-icon">⚠️</div>
        <div className="error-message">{error}</div>
        {onBack && (
          <button className="back-button" onClick={onBack}>
            Go Back
          </button>
        )}
      </div>
    );
  }
  
  return (
    <div 
      ref={containerRef} 
      className="relationship-graph-container"
      style={{ width: '100%', height: '100%' }}
    >
      {/* Graph visualization */}
      <RelationshipGraph
        data={graphData}
        options={graphOptions}
        width={dimensions.width}
        height={dimensions.height}
        onNodeClick={handleNodeClick}
      />
      
      {/* Controls */}
      <GraphControls
        onZoomIn={handleZoomIn}
        onZoomOut={handleZoomOut}
        onReset={handleReset}
        onCenterNode={handleCenterNode}
        onToggleLabels={handleToggleLabels}
        showLabels={!!graphOptions.showLabels}
        hasCenterNode={!!(contactId || companyId)}
      />
      
      {/* Node details */}
      {selectedNode && (
        <NodeDetailsPanel
          node={selectedNode}
          connections={selectedNodeConnections as any[]}
          onClose={() => setSelectedNodeId(null)}
        />
      )}
      
      {/* Legend */}
      <GraphLegend
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
      />
    </div>
  );
};

// Mock data generator for testing
const getMockGraphData = (): GraphData => {
  const nodes: GraphNode[] = [
    { 
      id: 'person1', 
      label: 'John Doe', 
      type: 'contact',
      data: {
        contact: {
          id: 'person1',
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@example.com'
        },
        metadata: {
          position: 'CEO'
        }
      },
    },
    { 
      id: 'person2', 
      label: 'Jane Smith', 
      type: 'contact',
      data: {
        contact: {
          id: 'person2',
          first_name: 'Jane',
          last_name: 'Smith',
          email: 'jane@example.com'
        },
        metadata: {
          position: 'CTO'
        }
      },
    },
    { 
      id: 'person3', 
      label: 'Mike Johnson', 
      type: 'contact',
      data: {
        contact: {
          id: 'person3',
          first_name: 'Mike',
          last_name: 'Johnson',
          email: 'mike@othercompany.com'
        },
        metadata: {
          position: 'Developer'
        }
      },
    },
    { 
      id: 'company1', 
      label: 'Example Inc.', 
      type: 'company',
      data: {
        company: {
          id: 'company1',
          name: 'Example Inc.',
          industry: 'Technology'
        },
        metadata: {
          size: '50-100 employees'
        }
      },
      size: 25,
    },
    { 
      id: 'company2', 
      label: 'Other Corp', 
      type: 'company',
      data: {
        company: {
          id: 'company2',
          name: 'Other Corp',
          industry: 'Software'
        },
        metadata: {
          size: '10-50 employees'
        }
      },
      size: 20,
    },
  ];
  
  const edges: GraphEdge[] = [
    { 
      id: 'edge1', 
      source: 'person1', 
      target: 'company1', 
      type: 'employment',
      label: 'Works at',
    },
    { 
      id: 'edge2', 
      source: 'person2', 
      target: 'company1', 
      type: 'employment',
      label: 'Works at',
    },
    { 
      id: 'edge3', 
      source: 'person1', 
      target: 'person2', 
      type: 'colleague',
      label: 'Colleague',
    },
    { 
      id: 'edge4', 
      source: 'person2', 
      target: 'person3', 
      type: 'former_colleague',
      label: 'Former colleague',
    },
    { 
      id: 'edge5', 
      source: 'person3', 
      target: 'company2', 
      type: 'employment',
      label: 'Works at',
    },
    { 
      id: 'edge6', 
      source: 'person1', 
      target: 'person3', 
      type: 'former_colleague',
      label: 'Former colleague',
    },
  ];
  
  return { nodes, edges };
};