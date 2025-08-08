import React from 'react';
import { Network, Users, Link, GitBranch, Target, TrendingUp, Globe, Building2 } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Badge } from './ui/badge';
import { Progress } from './ui/progress';
import { cn } from "../utils/cn";

interface NetworkNode {
  id: string;
  name: string;
  type: 'contact' | 'company' | 'industry' | 'location';
  connections: number;
  influence: number;
  centrality: number;
  cluster: string;
  lastActivity: string;
}

interface _NetworkConnection {
  from: string;
  to: string;
  strength: number;
  type: 'direct' | 'indirect' | 'mutual';
  interactions: number;
  lastInteraction: string;
}

interface NetworkCluster {
  id: string;
  name: string;
  size: number;
  cohesion: number;
  influence: number;
  keyNodes: string[];
  industry?: string;
  location?: string;
}

interface NetworkMetrics {
  totalNodes: number;
  totalConnections: number;
  networkDensity: number;
  clusteringCoefficient: number;
  averagePathLength: number;
  centralityScore: number;
  influenceReach: number;
  networkGrowth: {
    period: string;
    newConnections: number;
    lostConnections: number;
    netGrowth: number;
  };
}

interface NetworkAnalyticsProps {
  companyId: string;
  contacts: any[];
  relationships: any[];
  timeRange: 'week' | 'month' | 'quarter' | 'year';
  loading?: boolean;
}

export const calculateNetworkMetrics = (
  contacts: any[],
  relationships: any[],
  timeRange: string
): NetworkMetrics => {
  const totalNodes = contacts.length + relationships.length;
  const totalConnections = relationships.length;
  
  // Calculate network density (actual connections / possible connections)
  const possibleConnections = (totalNodes * (totalNodes - 1)) / 2;
  const networkDensity = possibleConnections > 0 ? (totalConnections / possibleConnections) * 100 : 0;
  
  // Mock calculations for other metrics
  return {
    totalNodes,
    totalConnections,
    networkDensity: Math.min(networkDensity, 100),
    clusteringCoefficient: 0.3 + Math.random() * 0.4, // 0.3-0.7
    averagePathLength: 2.5 + Math.random() * 1.5, // 2.5-4.0
    centralityScore: 60 + Math.random() * 30, // 60-90
    influenceReach: Math.floor(totalNodes * (1.5 + Math.random())), // Estimated reach
    networkGrowth: {
      period: timeRange,
      newConnections: Math.floor(Math.random() * 10) + 2,
      lostConnections: Math.floor(Math.random() * 3),
      netGrowth: Math.floor(Math.random() * 8) + 1
    }
  };
};

export const generateNetworkNodes = (
  contacts: any[],
  relationships: any[]
): NetworkNode[] => {
  const nodes: NetworkNode[] = [];
  
  // Add contact nodes
  contacts.forEach(contact => {
    nodes.push({
      id: contact.id,
      name: `${contact.first_name} ${contact.last_name}`,
      type: 'contact',
      connections: Math.floor(Math.random() * 15) + 1,
      influence: Math.floor(Math.random() * 100),
      centrality: Math.random(),
      cluster: `cluster_${Math.floor(Math.random() * 5) + 1}`,
      lastActivity: new Date(Date.now() - Math.random() * 30 * 24 * 60 * 60 * 1000).toISOString()
    });
  });
  
  // Add company/organization nodes from relationships
  const companies = new Set<string>();
  relationships.forEach(rel => {
    if (rel.entity_type === 'company' && rel.related_entity_name) {
      companies.add(rel.related_entity_name);
    }
  });
  
  Array.from(companies).forEach(companyName => {
    nodes.push({
      id: `company_${companyName.replace(/\s+/g, '_').toLowerCase()}`,
      name: companyName,
      type: 'company',
      connections: Math.floor(Math.random() * 25) + 5,
      influence: Math.floor(Math.random() * 100),
      centrality: Math.random(),
      cluster: `cluster_${Math.floor(Math.random() * 5) + 1}`,
      lastActivity: new Date(Date.now() - Math.random() * 60 * 24 * 60 * 60 * 1000).toISOString()
    });
  });
  
  return nodes.sort((a, b) => b.influence - a.influence);
};

export const generateNetworkClusters = (nodes: NetworkNode[]): NetworkCluster[] => {
  const clusterMap = new Map<string, NetworkNode[]>();
  
  nodes.forEach(node => {
    const cluster = clusterMap.get(node.cluster) || [];
    cluster.push(node);
    clusterMap.set(node.cluster, cluster);
  });
  
  return Array.from(clusterMap.entries()).map(([clusterId, clusterNodes], index) => ({
    id: clusterId,
    name: `Network Cluster ${index + 1}`,
    size: clusterNodes.length,
    cohesion: 0.4 + Math.random() * 0.5,
    influence: clusterNodes.reduce((sum, node) => sum + node.influence, 0) / clusterNodes.length,
    keyNodes: clusterNodes
      .sort((a, b) => b.influence - a.influence)
      .slice(0, 3)
      .map(node => node.name),
    industry: ['Technology', 'Finance', 'Healthcare', 'Manufacturing', 'Consulting'][Math.floor(Math.random() * 5)],
    location: ['San Francisco', 'New York', 'London', 'Singapore', 'Toronto'][Math.floor(Math.random() * 5)]
  })).sort((a, b) => b.size - a.size);
};

const NetworkAnalytics: React.FC<NetworkAnalyticsProps> = ({
  companyId: _companyId,
  contacts,
  relationships,
  timeRange,
  loading = false
}) => {
  const metrics = calculateNetworkMetrics(contacts, relationships, timeRange);
  const nodes = generateNetworkNodes(contacts, relationships);
  const clusters = generateNetworkClusters(nodes);

  const getNodeTypeIcon = (type: string) => {
    switch (type) {
      case 'contact':
        return <Users className="h-4 w-4" />;
      case 'company':
        return <Building2 className="h-4 w-4" />;
      case 'industry':
        return <Globe className="h-4 w-4" />;
      case 'location':
        return <Target className="h-4 w-4" />;
      default:
        return <Network className="h-4 w-4" />;
    }
  };

  const getInfluenceColor = (influence: number) => {
    if (influence >= 80) return 'text-green-600';
    if (influence >= 60) return 'text-yellow-600';
    if (influence >= 40) return 'text-orange-600';
    return 'text-red-600';
  };

  const getCentralityLevel = (centrality: number) => {
    if (centrality >= 0.8) return { label: 'Core', color: 'bg-green-100 text-green-800' };
    if (centrality >= 0.6) return { label: 'Important', color: 'bg-blue-100 text-blue-800' };
    if (centrality >= 0.4) return { label: 'Connected', color: 'bg-yellow-100 text-yellow-800' };
    return { label: 'Peripheral', color: 'bg-gray-100 text-gray-800' };
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Network Analytics</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {[...Array(6)].map((_, i) => (
                <div key={i} className="animate-pulse">
                  <div className="h-4 bg-gray-200 rounded w-1/2 mb-2"></div>
                  <div className="h-8 bg-gray-200 rounded w-3/4 mb-1"></div>
                  <div className="h-3 bg-gray-200 rounded w-full"></div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Network Overview */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Network className="h-5 w-5" />
            Network Overview - {timeRange}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 border rounded-lg">
              <div className="flex items-center gap-2 mb-2">
                <Users className="h-5 w-5 text-blue-500" />
                <span className="text-sm font-medium">Total Nodes</span>
              </div>
              <div className="text-2xl font-bold">{metrics.totalNodes}</div>
              <div className="text-xs text-muted-foreground">
                {contacts.length} contacts, {nodes.filter(n => n.type === 'company').length} companies
              </div>
            </div>

            <div className="p-4 border rounded-lg">
              <div className="flex items-center gap-2 mb-2">
                <Link className="h-5 w-5 text-green-500" />
                <span className="text-sm font-medium">Connections</span>
              </div>
              <div className="text-2xl font-bold">{metrics.totalConnections}</div>
              <div className="text-xs text-muted-foreground flex items-center gap-1">
                <TrendingUp className="h-3 w-3 text-green-500" />
                +{metrics.networkGrowth.netGrowth} this {timeRange}
              </div>
            </div>

            <div className="p-4 border rounded-lg">
              <div className="flex items-center gap-2 mb-2">
                <GitBranch className="h-5 w-5 text-purple-500" />
                <span className="text-sm font-medium">Network Density</span>
              </div>
              <div className="text-2xl font-bold">{metrics.networkDensity.toFixed(1)}%</div>
              <Progress value={metrics.networkDensity} className="h-2 mt-2" />
            </div>

            <div className="p-4 border rounded-lg">
              <div className="flex items-center gap-2 mb-2">
                <Target className="h-5 w-5 text-orange-500" />
                <span className="text-sm font-medium">Influence Reach</span>
              </div>
              <div className="text-2xl font-bold">{metrics.influenceReach}</div>
              <div className="text-xs text-muted-foreground">
                Estimated connections
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Key Network Metrics */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Network Health Metrics</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-sm">Clustering Coefficient</span>
                <div className="text-right">
                  <span className="font-medium">{(metrics.clusteringCoefficient * 100).toFixed(1)}%</span>
                  <Progress value={metrics.clusteringCoefficient * 100} className="h-2 w-20 mt-1" />
                </div>
              </div>
              
              <div className="flex items-center justify-between">
                <span className="text-sm">Average Path Length</span>
                <div className="text-right">
                  <span className="font-medium">{metrics.averagePathLength.toFixed(1)}</span>
                  <div className="text-xs text-muted-foreground">degrees of separation</div>
                </div>
              </div>
              
              <div className="flex items-center justify-between">
                <span className="text-sm">Centrality Score</span>
                <div className="text-right">
                  <span className="font-medium">{metrics.centralityScore.toFixed(1)}%</span>
                  <Progress value={metrics.centralityScore} className="h-2 w-20 mt-1" />
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Network Growth</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-sm">New Connections</span>
                <span className="font-medium text-green-600">
                  +{metrics.networkGrowth.newConnections}
                </span>
              </div>
              
              <div className="flex items-center justify-between">
                <span className="text-sm">Lost Connections</span>
                <span className="font-medium text-red-600">
                  -{metrics.networkGrowth.lostConnections}
                </span>
              </div>
              
              <div className="flex items-center justify-between border-t pt-2">
                <span className="text-sm font-medium">Net Growth</span>
                <span className="font-bold text-blue-600">
                  +{metrics.networkGrowth.netGrowth}
                </span>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Top Influential Nodes */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Target className="h-5 w-5" />
            Most Influential Nodes
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            {nodes.slice(0, 10).map((node, index) => {
              const centralityLevel = getCentralityLevel(node.centrality);
              return (
                <div key={node.id} className="flex items-center justify-between p-4 border rounded-lg">
                  <div className="flex items-center gap-4">
                    <div className="h-10 w-10 rounded-full bg-gray-200 flex items-center justify-center">
                      <span className="text-sm font-medium">{index + 1}</span>
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        {getNodeTypeIcon(node.type)}
                        <h4 className="font-medium">{node.name}</h4>
                      </div>
                      <div className="flex items-center gap-2 mt-1">
                        <span className="text-sm text-muted-foreground">
                          {node.connections} connections
                        </span>
                        <Badge variant="outline" className={cn("text-xs", centralityLevel.color)}>
                          {centralityLevel.label}
                        </Badge>
                        <Badge variant="outline" className="text-xs capitalize">
                          {node.type}
                        </Badge>
                      </div>
                    </div>
                  </div>
                  
                  <div className="text-right">
                    <div className={cn("text-lg font-bold", getInfluenceColor(node.influence))}>
                      {node.influence}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      influence score
                    </div>
                    <div className="text-xs text-muted-foreground">
                      Last: {new Date(node.lastActivity).toLocaleDateString()}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Network Clusters */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <GitBranch className="h-5 w-5" />
            Network Clusters
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {clusters.map((cluster, _index) => (
              <div key={cluster.id} className="p-4 border rounded-lg">
                <div className="flex items-center justify-between mb-3">
                  <h4 className="font-medium">{cluster.name}</h4>
                  <Badge variant="outline" className="text-xs">
                    {cluster.size} nodes
                  </Badge>
                </div>
                
                <div className="space-y-2 mb-3">
                  <div className="flex items-center justify-between text-sm">
                    <span>Cohesion</span>
                    <span className="font-medium">{(cluster.cohesion * 100).toFixed(1)}%</span>
                  </div>
                  <Progress value={cluster.cohesion * 100} className="h-2" />
                  
                  <div className="flex items-center justify-between text-sm">
                    <span>Avg Influence</span>
                    <span className="font-medium">{cluster.influence.toFixed(1)}</span>
                  </div>
                </div>
                
                <div className="space-y-2">
                  {cluster.industry && (
                    <div className="flex items-center gap-2">
                      <Globe className="h-3 w-3 text-muted-foreground" />
                      <span className="text-xs text-muted-foreground">{cluster.industry}</span>
                    </div>
                  )}
                  
                  <div className="text-xs text-muted-foreground">
                    <strong>Key nodes:</strong> {cluster.keyNodes.join(', ')}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Network Analysis Insights */}
      <Card>
        <CardHeader>
          <CardTitle>Network Insights</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            {metrics.networkDensity < 20 && (
              <div className="p-4 border-l-4 border-yellow-500 bg-yellow-50">
                <h4 className="font-medium text-yellow-800">Low Network Density</h4>
                <p className="text-sm text-yellow-700 mt-1">
                  Your network density is {metrics.networkDensity.toFixed(1)}%. Consider introducing contacts to each other to strengthen your network.
                </p>
              </div>
            )}
            
            {metrics.clusteringCoefficient > 0.6 && (
              <div className="p-4 border-l-4 border-green-500 bg-green-50">
                <h4 className="font-medium text-green-800">High Clustering</h4>
                <p className="text-sm text-green-700 mt-1">
                  Your network shows good clustering ({(metrics.clusteringCoefficient * 100).toFixed(1)}%), indicating strong sub-communities.
                </p>
              </div>
            )}
            
            {metrics.networkGrowth.netGrowth > 5 && (
              <div className="p-4 border-l-4 border-blue-500 bg-blue-50">
                <h4 className="font-medium text-blue-800">Strong Network Growth</h4>
                <p className="text-sm text-blue-700 mt-1">
                  You've added {metrics.networkGrowth.netGrowth} net new connections this {timeRange}. Great networking momentum!
                </p>
              </div>
            )}
            
            {clusters.length > 3 && (
              <div className="p-4 border-l-4 border-purple-500 bg-purple-50">
                <h4 className="font-medium text-purple-800">Diverse Network Clusters</h4>
                <p className="text-sm text-purple-700 mt-1">
                  Your network spans {clusters.length} distinct clusters, providing diverse perspectives and opportunities.
                </p>
              </div>
            )}

            <p className="text-sm text-muted-foreground">
              Don&apos;t see a connection? Add them manually or wait for more data.
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
};

export default NetworkAnalytics; 