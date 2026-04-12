// SPDX-License-Identifier: EUPL-1.2
import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { ReactFlowGraph, GraphData, GraphOptions } from '../RelationshipGraph';
import type { GraphNode, GraphEdge } from '../RelationshipGraph';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Button,
  Badge,
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
  Progress,
} from '../ui';
import { Users, Network, Zap, Eye, Settings, RefreshCw } from 'lucide-react';
import { logger } from '../../utils/logger';
import { LoadingSpinner } from '../LoadingSpinner';
import { relationshipClient } from '../../ipc/clients';

/**
 * Network graph data from backend intelligence service
 */
interface NetworkGraphData {
  nodes: Array<{
    id: string;
    label: string;
    type: 'contact' | 'company';
    properties?: {
      influence_score?: number;
      centrality_score?: number;
      bridge_score?: number;
      connection_count?: number;
      industry?: string;
      title?: string;
      email?: string;
    };
  }>;
  edges: Array<{
    id: string;
    source: string;
    target: string;
    type: string;
    weight: number;
    properties?: {
      interaction_count?: number;
      last_interaction?: string;
      relationship_type?: string;
      confidence?: number;
    };
  }>;
  metadata?: {
    total_nodes: number;
    total_edges: number;
    avg_clustering_coefficient: number;
    network_density: number;
    components: number;
  };
}

/**
 * Network analysis metrics
 */
interface NetworkMetrics {
  totalContacts: number;
  totalConnections: number;
  networkDensity: number;
  averageInfluence: number;
  topInfluencers: Array<{
    id: string;
    name: string;
    score: number;
    type: string;
  }>;
  clusteringCoefficient: number;
  bridgeContacts: number;
}

interface RelationshipMapComponentProps {
  contactId?: string; // Focus on specific contact's network
  width?: number;
  height?: number;
  depth?: number; // Network depth (1-3 degrees)
  includeCompanies?: boolean;
  minStrength?: number; // Minimum relationship strength to display
  className?: string;
  onContactSelect?: (contactId: string) => void;
  onRelationshipUpdate?: () => void;
}

export const RelationshipMapComponent: React.FC<
  RelationshipMapComponentProps
> = ({
  contactId,
  width = 800,
  height = 600,
  depth = 2,
  includeCompanies = true,
  minStrength = 0.1,
  className,
  onContactSelect,
  onRelationshipUpdate: _onRelationshipUpdate,
}) => {
  const [networkData, setNetworkData] = useState<NetworkGraphData | null>(null);
  const [metrics, setMetrics] = useState<NetworkMetrics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(
    contactId || null
  );
  const [showSettings, setShowSettings] = useState(false);

  // Fetch network data from backend intelligence service
  const fetchNetworkData = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);

      logger.info('Fetching network graph data', {
        contactId,
        depth,
        includeCompanies,
        minStrength,
      });

      // Call the relationship intelligence IPC handler
      const result = (await relationshipClient.getNetworkGraph({
        contactId,
        depth,
        includeCompanies,
        minStrength,
      })) as any;

      if (result.success) {
        setNetworkData(result.data);

        // Calculate metrics
        const networkMetrics: NetworkMetrics = {
          totalContacts: result.data.nodes.filter(
            (n: any) => n.type === 'contact'
          ).length,
          totalConnections: result.data.edges.length,
          networkDensity: result.data.metadata?.network_density || 0,
          averageInfluence:
            result.data.nodes.reduce(
              (sum: number, node: any) =>
                sum + (node.properties?.influence_score || 0),
              0
            ) / result.data.nodes.length,
          topInfluencers: result.data.nodes
            .filter((n: any) => n.properties?.influence_score)
            .sort(
              (a: any, b: any) =>
                (b.properties?.influence_score || 0) -
                (a.properties?.influence_score || 0)
            )
            .slice(0, 5)
            .map((node: any) => ({
              id: node.id,
              name: node.label,
              score: node.properties?.influence_score || 0,
              type: node.type,
            })),
          clusteringCoefficient:
            result.data.metadata?.avg_clustering_coefficient || 0,
          bridgeContacts: result.data.nodes.filter(
            (n: any) => (n.properties?.bridge_score || 0) > 0.5
          ).length,
        };

        setMetrics(networkMetrics);
      } else {
        throw new Error(result.error || 'Failed to fetch network data');
      }
    } catch (err) {
      logger.error('Failed to fetch network data', { error: err });
      setError(err instanceof Error ? err.message : 'Unknown error occurred');
    } finally {
      setLoading(false);
    }
  }, [contactId, depth, includeCompanies, minStrength]);

  // Initial data load
  useEffect(() => {
    fetchNetworkData();
  }, [fetchNetworkData]);

  // Convert backend data to graph format
  const graphData: GraphData = useMemo(() => {
    if (!networkData) return { nodes: [], edges: [] };

    const nodes: GraphNode[] = networkData.nodes.map((node) => ({
      id: node.id,
      label: node.label,
      type: node.type,
      data: {
        entity: {
          id: node.id,
          type: node.type,
          name: node.label,
          properties: node.properties,
        },
      },
      // Size based on influence score
      size: Math.max(
        12,
        Math.min(25, (node.properties?.influence_score || 0.5) * 40)
      ),
    }));

    const edges: GraphEdge[] = networkData.edges.map((edge) => ({
      id: edge.id,
      source: edge.source,
      target: edge.target,
      type: edge.type,
      strength: edge.weight,
      data: {
        relation: {
          type: edge.type,
          strength: edge.weight,
          confidence_score: edge.properties?.confidence || 0.8,
        },
        metadata: edge.properties,
      },
      label: edge.properties?.relationship_type,
    }));

    return { nodes, edges };
  }, [networkData]);

  // Graph visualization options
  const graphOptions: GraphOptions = useMemo(
    () => ({
      centerNodeId: selectedNodeId || undefined,
      nodeColors: {
        contact: '#4f46e5', // Indigo for contacts
        company: '#9333ea', // Purple for companies
        default: '#64748b',
      },
      edgeColors: {
        employment: 'rgba(79, 70, 229, 0.8)',
        colleague: 'rgba(37, 99, 235, 0.6)',
        manager: 'rgba(220, 38, 38, 0.7)',
        friend: 'rgba(34, 197, 94, 0.6)',
        business: 'rgba(245, 158, 11, 0.6)',
        default: 'rgba(100, 116, 139, 0.5)',
      },
      highlightColor: '#fbbf24',
      showLabels: true,
      animated: true,
    }),
    [selectedNodeId]
  );

  // Handle node selection
  const handleNodeClick = useCallback(
    (nodeId: string) => {
      setSelectedNodeId(nodeId);
      if (onContactSelect) {
        onContactSelect(nodeId);
      }
    },
    [onContactSelect]
  );

  // Get influence color based on score
  const getInfluenceColor = (score: number) => {
    if (score >= 0.8) return 'bg-error-100 text-error-700';
    if (score >= 0.6) return 'bg-warning-100 text-warning-800';
    if (score >= 0.4) return 'bg-info-100 text-info-700';
    return 'bg-gray-100 text-gray-600';
  };

  if (loading) {
    return (
      <Card className={className}>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="flex items-center gap-2">
            <Network className="h-5 w-5" />
            Relationship Network
          </CardTitle>
        </CardHeader>
        <CardContent className="flex items-center justify-center h-96">
          <div className="text-center space-y-4">
            <LoadingSpinner size="md" centered={false} />
            <p className="text-sm text-muted-foreground">
              Analyzing network connections...
            </p>
            <Progress value={33} className="w-48" />
          </div>
        </CardContent>
      </Card>
    );
  }

  if (error) {
    return (
      <Card className={className}>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-error-600">
            <Network className="h-5 w-5" />
            Network Analysis Error
          </CardTitle>
        </CardHeader>
        <CardContent className="text-center space-y-4">
          <p className="text-sm text-muted-foreground">{error}</p>
          <Button onClick={fetchNetworkData} variant="outline">
            <RefreshCw className="h-4 w-4 mr-2" />
            Retry Analysis
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className={`space-y-4 ${className}`}>
      {/* Network Metrics Dashboard */}
      {metrics && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <Card className="p-4">
            <div className="flex items-center justify-between">
              <Users className="h-5 w-5 text-info-600" />
              <span className="text-2xl font-bold">
                {metrics.totalContacts}
              </span>
            </div>
            <p className="text-sm text-muted-foreground">Total Contacts</p>
          </Card>

          <Card className="p-4">
            <div className="flex items-center justify-between">
              <Network className="h-5 w-5 text-purple-600" />
              <span className="text-2xl font-bold">
                {metrics.totalConnections}
              </span>
            </div>
            <p className="text-sm text-muted-foreground">Connections</p>
          </Card>

          <Card className="p-4">
            <div className="flex items-center justify-between">
              <Zap className="h-5 w-5 text-warning-600" />
              <span className="text-2xl font-bold">
                {metrics.bridgeContacts}
              </span>
            </div>
            <p className="text-sm text-muted-foreground">Bridge Contacts</p>
          </Card>

          <Card className="p-4">
            <div className="flex items-center justify-between">
              <Eye className="h-5 w-5 text-success-600" />
              <span className="text-2xl font-bold">
                {(metrics.networkDensity * 100).toFixed(1)}%
              </span>
            </div>
            <p className="text-sm text-muted-foreground">Network Density</p>
          </Card>
        </div>
      )}

      {/* Main Graph Visualization */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="flex items-center gap-2">
            <Network className="h-5 w-5" />
            Relationship Network Map
            {contactId && (
              <Badge variant="secondary" className="ml-2">
                Focused View
              </Badge>
            )}
          </CardTitle>
          <div className="flex items-center gap-2">
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setShowSettings(!showSettings)}
                  >
                    <Settings className="h-4 w-4" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>Adjust network view settings</TooltipContent>
              </Tooltip>
            </TooltipProvider>

            <Button onClick={fetchNetworkData} variant="outline" size="sm">
              <RefreshCw className="h-4 w-4 mr-2" />
              Refresh
            </Button>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          <div
            className="relative"
            style={{ height: `${height}px`, width: `${width}px` }}
          >
            <ReactFlowGraph
              data={graphData}
              options={graphOptions}
              onNodeClick={handleNodeClick}
            />
          </div>
        </CardContent>
      </Card>

      {/* Top Influencers Panel */}
      {metrics && metrics.topInfluencers.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Zap className="h-5 w-5" />
              Most Influential Contacts
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {metrics.topInfluencers.map((influencer) => (
              <div
                key={influencer.id}
                className="flex items-center justify-between p-3 border rounded-lg hover:bg-muted/50 cursor-pointer transition-colors"
                onClick={() => handleNodeClick(influencer.id)}
              >
                <div className="flex items-center gap-3">
                  <div className="w-3 h-3 rounded-full bg-indigo-500"></div>
                  <div>
                    <p className="font-medium">{influencer.name}</p>
                    <p className="text-sm text-muted-foreground capitalize">
                      {influencer.type}
                    </p>
                  </div>
                </div>
                <Badge className={getInfluenceColor(influencer.score)}>
                  {(influencer.score * 100).toFixed(0)}% influence
                </Badge>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
};

export default RelationshipMapComponent;
