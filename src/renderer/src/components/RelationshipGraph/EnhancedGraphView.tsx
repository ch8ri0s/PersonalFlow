/**
 * Enhanced GraphView with Knowledge Graph Integration
 * 
 * This component replaces the mock data in the original GraphView
 * with real data from the KnowledgeGraphService.
 */

import React, { useState, useEffect, useRef } from 'react';
import { RelationshipGraph, GraphNode, GraphEdge, GraphData, GraphOptions } from './RelationshipGraph';
import { NodeDetailsPanel } from './NodeDetailsPanel';
import { GraphControls } from './GraphControls';
import { Entity, EntityRelation } from '../../../../types/knowledgeGraph';
import './RelationshipGraph.css';
import { logger } from '../../utils/logger';

interface GraphLegendProps {
  nodeTypes: { type: string; label: string; color: string }[];
  edgeTypes: { type: string; label: string; color: string }[];
}

const GraphLegend: React.FC<GraphLegendProps> = ({ nodeTypes, edgeTypes }) => {
  return (
    <div className="legend">
      <div className="legend-title">Legend</div>
      <div className="legend-items">
        {nodeTypes.map((type, index) => (
          <div key={`node-${index}`} className="legend-item">
            <div 
              className="legend-color" 
              style={{ backgroundColor: type.color }}
            ></div>
            <div className="legend-label">{type.label}</div>
          </div>
        ))}
        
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

interface EnhancedGraphViewProps {
  contactId?: string;
  companyId?: string;
  entityId?: string; // Direct entity ID from knowledge graph
  degrees?: number;  // Degrees of separation (default: 2)
  width?: number;
  height?: number;
  onBack?: () => void;
  showObservations?: boolean;
  filterByRelationType?: string[];
}

export const EnhancedGraphView: React.FC<EnhancedGraphViewProps> = ({
  contactId,
  companyId, 
  entityId,
  degrees = 2,
  width = 800,
  height = 600,
  onBack,
  showObservations = false,
  filterByRelationType
}) => {
  const [graphData, setGraphData] = useState<GraphData>({ nodes: [], edges: [] });
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [centerEntityId, setCenterEntityId] = useState<string | null>(null);
  const [graphOptions, setGraphOptions] = useState<GraphOptions>({
    showLabels: true,
  });
  
  const containerRef = useRef<HTMLDivElement>(null);
  const [dimensions, setDimensions] = useState({ width, height });

  // Fetch graph data from knowledge graph service
  useEffect(() => {
    const fetchGraphData = async () => {
      setLoading(true);
      setError(null);
      
      try {
        let targetEntityId = entityId;

        // If we have contactId or companyId, get the corresponding entity
        if (!targetEntityId) {
          if (contactId) {
            const entityResult = await window.api.getEntityByContactId(contactId);
            if (entityResult.success && entityResult.data) {
              targetEntityId = entityResult.data.id;
            } else {
              throw new Error('No knowledge graph entity found for this contact');
            }
          } else if (companyId) {
            const entityResult = await window.api.getEntityByCompanyId(companyId);
            if (entityResult.success && entityResult.data) {
              targetEntityId = entityResult.data.id;
            } else {
              throw new Error('No knowledge graph entity found for this company');
            }
          }
        }

        if (!targetEntityId) {
          throw new Error('No entity ID provided and could not derive from contact/company');
        }

        setCenterEntityId(targetEntityId);

        // Get entity network
        const networkResult = await window.api.getEntityNetwork(targetEntityId, degrees);
        
        if (!networkResult.success || !networkResult.data) {
          throw new Error(networkResult.error || 'Failed to load entity network');
        }

        const network = networkResult.data;
        
        // Convert entities to graph nodes
        const nodes: GraphNode[] = network.entities.map((entity: Entity) => ({
          id: entity.id,
          label: entity.name,
          type: entity.type,
          subType: entity.subtype,
          data: {
            entity: {
              id: entity.id,
              type: entity.type,
              name: entity.name,
              properties: entity.metadata || {}
            },
            metadata: {
              isCenter: entity.id === targetEntityId,
              observationCount: (entity as any).observations?.length || 0,
              confidence: entity.confidence_score
            }
          },
          size: entity.id === targetEntityId ? 25 : (entity.type === 'company' ? 20 : 15)
        }));

        // Convert relations to graph edges  
        let edges: GraphEdge[] = network.relations.map((relation: EntityRelation) => ({
          id: relation.id,
          source: relation.from_entity_id,
          target: relation.to_entity_id,
          label: formatRelationLabel(relation.relation_type),
          type: relation.relation_type,
          data: {
            relation: {
              type: relation.relation_type,
              subtype: relation.relation_subtype,
              strength: relation.strength,
              confidence_score: relation.confidence_score,
              start_date: relation.start_date,
              end_date: relation.end_date
            },
            metadata: {
              strengthLabel: `Strength: ${(relation.strength * 100).toFixed(0)}%`,
              confidenceLabel: `Confidence: ${(relation.confidence_score * 100).toFixed(0)}%`
            }
          },
          strength: relation.strength
        }));

        // Apply relation type filter if specified
        if (filterByRelationType && filterByRelationType.length > 0) {
          edges = edges.filter(edge => filterByRelationType.includes(edge.type));
          
          // Filter nodes to only include those connected by filtered edges
          const connectedNodeIds = new Set<string>();
          edges.forEach(edge => {
            connectedNodeIds.add(edge.source);
            connectedNodeIds.add(edge.target);
          });
          
          // Always include the center node
          connectedNodeIds.add(targetEntityId);
          
          const filteredNodes = nodes.filter(node => connectedNodeIds.has(node.id));
          
          setGraphData({ nodes: filteredNodes, edges });
        } else {
          setGraphData({ nodes, edges });
        }

        // Update graph options with center node
        setGraphOptions(prev => ({
          ...prev,
          centerNodeId: targetEntityId
        }));

      } catch (err) {
        logger.error('Failed to load graph data:', { error: err });
        setError(err instanceof Error ? err.message : 'An unknown error occurred');
        
        // Fallback to mock data for development
        if (process.env.NODE_ENV === 'development') {
          logger.warn('Using mock data for development');
          setGraphData(getMockGraphData());
        }
      } finally {
        setLoading(false);
      }
    };

    fetchGraphData();
  }, [contactId, companyId, entityId, degrees, filterByRelationType]);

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
    
    updateDimensions();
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

  // Control handlers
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

  const handleReset = () => {
    setGraphOptions({
      centerNodeId: centerEntityId || undefined,
      showLabels: graphOptions.showLabels,
    });
    setSelectedNodeId(null);
  };

  const handleCenterNode = () => {
    setGraphOptions(prev => ({
      ...prev,
      centerNodeId: centerEntityId || undefined,
    }));
  };

  const handleToggleLabels = () => {
    setGraphOptions(prev => ({
      ...prev,
      showLabels: !prev.showLabels,
    }));
  };

  const handleNodeClick = (nodeId: string) => {
    setSelectedNodeId(nodeId);
  };

  // Generate legend data
  const getLegendData = () => {
    const nodeTypes = Array.from(new Set(graphData.nodes.map(node => node.type)))
      .map(type => {
        const config = getNodeTypeConfig(type);
        return { type, label: config.label, color: config.color };
      });

    const edgeTypes = Array.from(new Set(graphData.edges.map(edge => edge.type)))
      .map(type => {
        const config = getEdgeTypeConfig(type);
        return { type, label: config.label, color: config.color };
      });

    return { nodeTypes, edgeTypes };
  };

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
        hasCenterNode={!!centerEntityId}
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

      {/* Graph stats */}
      <div className="graph-stats">
        <div className="stat">
          <span className="stat-value">{graphData.nodes.length}</span>
          <span className="stat-label">Entities</span>
        </div>
        <div className="stat">
          <span className="stat-value">{graphData.edges.length}</span>
          <span className="stat-label">Relations</span>
        </div>
        <div className="stat">
          <span className="stat-value">{degrees}</span>
          <span className="stat-label">Degrees</span>
        </div>
      </div>
    </div>
  );
};

// Helper functions
function formatRelationLabel(relationType: string): string {
  const labelMap: Record<string, string> = {
    'employee_of': 'Works at',
    'former_employee_of': 'Worked at',
    'colleagues': 'Colleague',
    'former_colleagues': 'Former colleague',
    'manager_of': 'Manages',
    'reports_to': 'Reports to',
    'expert_in': 'Expert in',
    'interested_in': 'Interested in',
    'works_with': 'Works with',
    'partner_with': 'Partner',
    'client_of': 'Client of',
    'vendor_of': 'Vendor of'
  };

  return labelMap[relationType] || relationType.replace(/_/g, ' ')
    .split(' ')
    .map(word => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

function getNodeTypeConfig(type: string): { label: string; color: string } {
  const configs: Record<string, { label: string; color: string }> = {
    'person': { label: 'Person', color: '#4f46e5' },
    'company': { label: 'Company', color: '#9333ea' },
    'skill': { label: 'Skill', color: '#059669' },
    'topic': { label: 'Topic', color: '#dc2626' },
    'event': { label: 'Event', color: '#ea580c' },
    'project': { label: 'Project', color: '#7c3aed' },
    'location': { label: 'Location', color: '#0891b2' }
  };

  return configs[type] || { label: type.charAt(0).toUpperCase() + type.slice(1), color: '#64748b' };
}

function getEdgeTypeConfig(type: string): { label: string; color: string } {
  const configs: Record<string, { label: string; color: string }> = {
    'employee_of': { label: 'Employment', color: 'rgba(79, 70, 229, 0.6)' },
    'former_employee_of': { label: 'Former employment', color: 'rgba(79, 70, 229, 0.3)' },
    'colleagues': { label: 'Colleagues', color: 'rgba(37, 99, 235, 0.6)' },
    'former_colleagues': { label: 'Former colleagues', color: 'rgba(37, 99, 235, 0.3)' },
    'manager_of': { label: 'Management', color: 'rgba(220, 38, 38, 0.6)' },
    'reports_to': { label: 'Reports to', color: 'rgba(220, 38, 38, 0.3)' },
    'expert_in': { label: 'Expertise', color: 'rgba(5, 150, 105, 0.6)' },
    'interested_in': { label: 'Interest', color: 'rgba(5, 150, 105, 0.4)' },
    'works_with': { label: 'Collaboration', color: 'rgba(147, 51, 234, 0.6)' },
    'partner_with': { label: 'Partnership', color: 'rgba(234, 88, 12, 0.6)' }
  };

  return configs[type] || { 
    label: formatRelationLabel(type), 
    color: 'rgba(100, 116, 139, 0.5)' 
  };
}

// Mock data fallback for development
function getMockGraphData(): GraphData {
  return {
    nodes: [
      { 
        id: 'person1', 
        label: 'John Doe', 
        type: 'person',
        data: { 
          contact: { 
            id: 'person1',
            first_name: 'John',
            last_name: 'Doe',
            email: 'john@example.com'
          },
          metadata: { position: 'CEO' }
        }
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
          }
        },
        size: 25
      }
    ],
    edges: [
      { 
        id: 'edge1', 
        source: 'person1', 
        target: 'company1', 
        type: 'employee_of',
        label: 'Works at'
      }
    ]
  };
}
