/**
 * Knowledge Graph View Component
 *
 * Visualizes entity relationships from the PersonalFlow Knowledge Graph.
 * Integrates with RelationshipService backend for real-time network traversal.
 */

import React, { useState, useEffect, useRef } from 'react';
import { ReactFlowGraph, GraphData, GraphOptions } from './ReactFlowGraph';
import { NodeDetailsPanel } from './NodeDetailsPanel';
import { GraphControls } from './GraphControls';
import { Entity, EntityRelation } from '../../../../types/knowledgeGraph';
import { logger } from '../../utils/logger';
import {
  transformRelationType,
  formatRelationLabel,
  extractEmploymentDetails,
  extractTagDetails,
  type FrontendRelationType,
} from '../../utils/relationshipTransformers';

// Graph types for compatibility with existing code
interface GraphNode {
  id: string;
  label: string;
  type: string;
  subType?: string;
  size?: number;
  data?: any;
}

interface GraphEdge {
  id: string;
  source: string;
  target: string;
  label?: string;
  type: string;
  strength?: number;
  data?: any;
}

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

interface KnowledgeGraphViewProps {
  contactId?: string;
  companyId?: string;
  entityId?: string; // Direct entity ID from knowledge graph
  degrees?: number;  // Degrees of separation (default: 2)
  width?: number;
  height?: number;
  onBack?: () => void;
  showObservations?: boolean;
  filterByRelationType?: string[];
  showAll?: boolean; // Show all entities (not just connected ones)
  // Enhanced filtering options
  filterByJobTitle?: string; // Filter to show only contacts with specific job title
  filterByCompany?: string; // Filter to show only contacts at specific company
  filterByTag?: string[]; // Filter to show only entities with specific tags
  showOnlyCurrentEmployment?: boolean; // Show only current employment relationships
}

export const KnowledgeGraphView: React.FC<KnowledgeGraphViewProps> = ({
  contactId,
  companyId,
  entityId,
  degrees = 2,
  width = 800,
  height = 600,
  onBack,
  showObservations = false,
  filterByRelationType,
  showAll = false,
  filterByJobTitle,
  filterByCompany,
  filterByTag,
  showOnlyCurrentEmployment = false,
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

        // If we have contactId or companyId, those ARE the entity IDs in KG architecture
        if (!targetEntityId) {
          if (contactId) {
            targetEntityId = contactId;
          } else if (companyId) {
            targetEntityId = companyId;
          }
        }

        // If showAll is true, fetch all entities + all relationships
        if (showAll) {
          logger.info('Fetching all entities for network view');

          // Fetch all contacts and companies
          const [contactsResult, companiesResult] = await Promise.all([
            window.kg.entity.getByType({ type: 'Contact' }),
            window.kg.entity.getByType({ type: 'Company' }),
          ]);

          const allEntities = [
            ...(contactsResult.data || []),
            ...(companiesResult.data || []),
          ];

          // Fetch all relationships
          const relationsResult = await window.kg.invoke('kg:relation:query', {});
          const allRelations = relationsResult.success ? relationsResult.data || [] : [];

          // Transform to network format
          const network = {
            nodes: allEntities.map((entity: any) => ({
              entity,
              depth: 0,
              path: [entity.id],
            })),
            edges: allRelations.map((rel: any) => ({
              from: rel.from_entity_id,
              to: rel.to_entity_id,
              relationType: rel.relation_type,
              properties: rel.properties,
            })),
          };

          const nodes: GraphNode[] = network.nodes.map((node: any) => ({
            id: node.entity.id,
            label: node.entity.name || `${node.entity.type} ${node.entity.id.slice(0, 8)}`,
            type: node.entity.type,
            data: {
              entity: {
                id: node.entity.id,
                type: node.entity.type,
                name: node.entity.name,
                properties: node.entity.properties || {}
              },
              metadata: {
                isCenter: false,
                depth: 0,
                confidence: node.entity.confidence || 1.0
              }
            },
            size: 12
          }));

          let edges: GraphEdge[] = network.edges.map((edge: any, index: number) => {
            // Transform relation type to camelCase
            const frontendRelationType = transformRelationType(edge.relationType);

            // Extract employment details if this is a worksAt relationship
            const employmentDetails = edge.relationType === 'works_at' || edge.relationType === 'employee_of'
              ? {
                  jobTitle: edge.properties?.job_title || edge.properties?.role,
                  isCurrent: edge.properties?.is_current !== false && edge.properties?.is_current !== 0,
                  startDate: edge.properties?.start_date,
                  endDate: edge.properties?.end_date,
                }
              : null;

            return {
              id: `edge-${edge.from}-${edge.to}-${index}`,
              source: edge.from,
              target: edge.to,
              label: formatRelationLabel(frontendRelationType),
              type: edge.relationType, // Keep backend format for filtering
              data: {
                relation: {
                  type: frontendRelationType,
                  properties: edge.properties || {},
                },
                employmentDetails, // Add employment metadata
                isCurrent: edge.properties?.is_current !== false && edge.properties?.is_current !== 0,
              },
              strength: edge.properties?.strength || 0.5,
            };
          });

          // Apply relation type filter if specified
          if (filterByRelationType && filterByRelationType.length > 0) {
            edges = edges.filter(edge => filterByRelationType.includes(edge.type));
          }

          // Apply employment status filter (show only current employment)
          if (showOnlyCurrentEmployment) {
            edges = edges.filter(edge => {
              if (edge.type === 'works_at' || edge.type === 'employee_of') {
                return edge.data?.isCurrent === true;
              }
              return true; // Keep non-employment edges
            });
          }

          // Apply job title filter
          if (filterByJobTitle) {
            edges = edges.filter(edge => {
              if (edge.type === 'works_at' || edge.type === 'employee_of') {
                const jobTitle = edge.data?.employmentDetails?.jobTitle?.toLowerCase();
                return jobTitle?.includes(filterByJobTitle.toLowerCase());
              }
              return true; // Keep non-employment edges
            });
          }

          // Apply company filter (show only contacts working at specific company)
          if (filterByCompany) {
            const companyNodes = nodes.filter(n =>
              n.type === 'Company' &&
              n.label.toLowerCase().includes(filterByCompany.toLowerCase())
            );
            const companyIds = new Set(companyNodes.map(n => n.id));

            edges = edges.filter(edge => {
              if (edge.type === 'works_at' || edge.type === 'employee_of') {
                return companyIds.has(edge.target); // target is the company
              }
              return true; // Keep non-employment edges
            });
          }

          // Apply tag filter (show only entities with specific tags)
          if (filterByTag && filterByTag.length > 0) {
            // Find all tag entities matching the filter
            const tagNodes = nodes.filter(n =>
              n.type === 'Tag' &&
              filterByTag.some(tagName => n.label.toLowerCase().includes(tagName.toLowerCase()))
            );
            const tagIds = new Set(tagNodes.map(n => n.id));

            // Find all entities that have these tags
            const taggedEntityIds = new Set<string>();
            edges.forEach(edge => {
              if (edge.type === 'tagged_with') {
                if (tagIds.has(edge.target)) {
                  taggedEntityIds.add(edge.source); // source entity is tagged
                }
              }
            });

            // Filter to only show tagged entities and their tag relationships
            const filteredNodeIds = new Set([...taggedEntityIds, ...tagIds]);
            nodes = nodes.filter(n => filteredNodeIds.has(n.id));

            // Keep edges that connect filtered nodes
            edges = edges.filter(edge =>
              filteredNodeIds.has(edge.source) && filteredNodeIds.has(edge.target)
            );
          }

          // CRITICAL FIX: Remove orphaned nodes in showAll mode
          // After all filtering, ensure all nodes have at least one connection
          const connectedNodeIds = new Set<string>();
          edges.forEach(edge => {
            connectedNodeIds.add(edge.source);
            connectedNodeIds.add(edge.target);
          });
          nodes = nodes.filter(node => connectedNodeIds.has(node.id));

          setGraphData({ nodes, edges });
          setGraphOptions({ showLabels: true });
          return;
        }

        // Regular mode: center on specific entity
        if (!targetEntityId) {
          // If no entity selected and not showAll, show empty state
          setGraphData({ nodes: [], edges: [] });
          return;
        }

        setCenterEntityId(targetEntityId);

        // Get entity network using relation.network API
        const networkResult = await window.kg.relation.network(targetEntityId, degrees);

        if (!networkResult.success || !networkResult.data) {
          throw new Error(networkResult.error || 'Failed to load entity network');
        }

        const network = networkResult.data;

        // Transform NetworkGraph format (nodes/edges) to GraphData format (entities/relations)
        // network.nodes = NetworkNode[] with { entity, depth, path }
        // network.edges = NetworkEdge[] with { from, to, relationType, properties }

        // Convert network nodes to graph nodes
        const nodes: GraphNode[] = network.nodes.map((node: any) => ({
          id: node.entity.id,
          label: node.entity.name || `${node.entity.type} ${node.entity.id.slice(0, 8)}`,
          type: node.entity.type,
          data: {
            entity: {
              id: node.entity.id,
              type: node.entity.type,
              name: node.entity.name,
              properties: node.entity.properties || {}
            },
            metadata: {
              isCenter: node.entity.id === targetEntityId,
              depth: node.depth,
              confidence: node.entity.confidence || 1.0
            }
          },
          size: node.entity.id === targetEntityId ? 25 : (node.entity.type === 'Company' ? 20 : 15)
        }));

        // Convert network edges to graph edges
        let edges: GraphEdge[] = network.edges.map((edge: any, index: number) => {
          // Transform relation type to camelCase
          const frontendRelationType = transformRelationType(edge.relationType);

          // Extract employment details if this is a worksAt relationship
          const employmentDetails = edge.relationType === 'works_at' || edge.relationType === 'employee_of'
            ? {
                jobTitle: edge.properties?.job_title || edge.properties?.role,
                isCurrent: edge.properties?.is_current !== false && edge.properties?.is_current !== 0,
                startDate: edge.properties?.start_date,
                endDate: edge.properties?.end_date,
              }
            : null;

          return {
            id: `edge-${edge.from}-${edge.to}-${index}`,
            source: edge.from,
            target: edge.to,
            label: formatRelationLabel(frontendRelationType),
            type: edge.relationType, // Keep backend format for filtering
            data: {
              relation: {
                type: frontendRelationType,
                properties: edge.properties || {},
              },
              employmentDetails, // Add employment metadata
              isCurrent: edge.properties?.is_current !== false && edge.properties?.is_current !== 0,
            },
            strength: edge.properties?.strength || 0.5,
          };
        });

        // Apply relation type filter if specified
        if (filterByRelationType && filterByRelationType.length > 0) {
          edges = edges.filter(edge => filterByRelationType.includes(edge.type));
        }

        // Apply employment status filter (show only current employment)
        if (showOnlyCurrentEmployment) {
          edges = edges.filter(edge => {
            if (edge.type === 'works_at' || edge.type === 'employee_of') {
              return edge.data?.isCurrent === true;
            }
            return true; // Keep non-employment edges
          });
        }

        // Apply job title filter
        if (filterByJobTitle) {
          edges = edges.filter(edge => {
            if (edge.type === 'works_at' || edge.type === 'employee_of') {
              const jobTitle = edge.data?.employmentDetails?.jobTitle?.toLowerCase();
              return jobTitle?.includes(filterByJobTitle.toLowerCase());
            }
            return true; // Keep non-employment edges
          });
        }

        // Apply company filter
        if (filterByCompany) {
          const companyNodes = nodes.filter(n =>
            n.type === 'Company' &&
            n.label.toLowerCase().includes(filterByCompany.toLowerCase())
          );
          const companyIds = new Set(companyNodes.map(n => n.id));

          edges = edges.filter(edge => {
            if (edge.type === 'works_at' || edge.type === 'employee_of') {
              return companyIds.has(edge.target);
            }
            return true;
          });
        }

        // Apply tag filter
        if (filterByTag && filterByTag.length > 0) {
          const tagNodes = nodes.filter(n =>
            n.type === 'Tag' &&
            filterByTag.some(tagName => n.label.toLowerCase().includes(tagName.toLowerCase()))
          );
          const tagIds = new Set(tagNodes.map(n => n.id));

          const taggedEntityIds = new Set<string>();
          edges.forEach(edge => {
            if (edge.type === 'tagged_with' && tagIds.has(edge.target)) {
              taggedEntityIds.add(edge.source);
            }
          });

          const filteredNodeIds = new Set([...taggedEntityIds, ...tagIds, targetEntityId]);
          nodes = nodes.filter(n => filteredNodeIds.has(n.id));
          edges = edges.filter(edge =>
            filteredNodeIds.has(edge.source) && filteredNodeIds.has(edge.target)
          );
        }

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
  }, [
    contactId,
    companyId,
    entityId,
    degrees,
    filterByRelationType,
    showAll,
    filterByJobTitle,
    filterByCompany,
    filterByTag,
    showOnlyCurrentEmployment,
  ]);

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
      <ReactFlowGraph
        data={graphData}
        options={graphOptions}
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
