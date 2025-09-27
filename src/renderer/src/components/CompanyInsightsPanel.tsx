import React, { useState, useEffect } from 'react';
import { logger } from '../utils/logger';
import { 
  Brain, 
  TrendingUp, 
  Users, 
  Target, 
  AlertTriangle,
  CheckCircle,
  Clock,
  Lightbulb,
  ArrowRight,
  BarChart3,
  Network,
  Zap
} from 'lucide-react';
import { cn } from "../utils/cn";

import { Card, CardContent, CardHeader, CardTitle } from '../ui';
import { Badge, Button, Separator } from '../ui';
import { Progress } from '../ui';
import { Alert, AlertDescription } from '../ui';

interface CompanyInsight {
  type: 'opportunity' | 'risk' | 'trend' | 'recommendation';
  title: string;
  description: string;
  confidence: number;
  priority: 'high' | 'medium' | 'low';
  actionable: boolean;
  source: string;
  timestamp: string;
  metadata?: Record<string, any>;
}

interface NetworkAnalysis {
  connectionStrength: number;
  keyConnections: Array<{
    entityName: string;
    relationshipType: string;
    strength: number;
  }>;
  centralityScore: number;
  clusteringCoefficient: number;
}

interface CompanyMetrics {
  engagementScore: number;
  relationshipDepth: number;
  dataCompleteness: number;
  lastInteraction: string;
  totalInteractions: number;
}

interface CompanyInsightsPanelProps {
  companyId: string;
  companyName: string;
  entityId?: string;
  contacts: any[];
  observations: any[];
  relationships: any[];
}

const CompanyInsightsPanel: React.FC<CompanyInsightsPanelProps> = ({
  companyId,
  companyName,
  entityId,
  contacts,
  observations,
  relationships
}) => {
  const [insights, setInsights] = useState<CompanyInsight[]>([]);
  const [networkAnalysis, setNetworkAnalysis] = useState<NetworkAnalysis | null>(null);
  const [metrics, setMetrics] = useState<CompanyMetrics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    generateInsights();
  }, [companyId, entityId, contacts, observations, relationships]);

  const generateInsights = async () => {
    setLoading(true);
    setError(null);

    try {
      // Generate local insights based on available data
      const localInsights = generateLocalInsights();
      
      // Try to get AI-powered insights if available
      let aiInsights: CompanyInsight[] = [];
      try {
        const aiResult = await window.kg.intelligence.generateText(
          `Analyze company insights for ${companyName} based on contacts and relationships`,
          {
            context: {
              companyName,
              contacts,
              observations,
              relationships
            },
            format: 'company_insights'
          }
        );

        if (aiResult?.success && aiResult.data) {
          aiInsights = aiResult.data.insights || [];
        }
      } catch (aiError) {
        logger.info('AI insights not available, using local analysis');
      }

      // Combine insights
      const allInsights = [...localInsights, ...aiInsights];
      setInsights(allInsights);

      // Generate network analysis
      if (entityId && relationships.length > 0) {
        const analysis = generateNetworkAnalysis();
        setNetworkAnalysis(analysis);
      }

      // Calculate metrics
      const companyMetrics = calculateMetrics();
      setMetrics(companyMetrics);

    } catch (err) {
      logger.error('Error generating insights:', { error: err });
      setError('Failed to generate insights');
    } finally {
      setLoading(false);
    }
  };

  const generateLocalInsights = (): CompanyInsight[] => {
    const insights: CompanyInsight[] = [];

    // Contact-based insights
    if (contacts.length === 0) {
      insights.push({
        type: 'opportunity',
        title: 'No Contacts Found',
        description: 'Consider adding key contacts from this company to strengthen your relationship network.',
        confidence: 1.0,
        priority: 'high',
        actionable: true,
        source: 'contact_analysis',
        timestamp: new Date().toISOString()
      });
    } else if (contacts.length === 1) {
      insights.push({
        type: 'recommendation',
        title: 'Single Point of Contact',
        description: `You only have one contact (${contacts[0].first_name} ${contacts[0].last_name}). Consider expanding your network within this company.`,
        confidence: 0.9,
        priority: 'medium',
        actionable: true,
        source: 'contact_analysis',
        timestamp: new Date().toISOString()
      });
    } else if (contacts.length >= 5) {
      insights.push({
        type: 'opportunity',
        title: 'Strong Network Presence',
        description: `You have ${contacts.length} contacts at ${companyName}. This is a strong foundation for business opportunities.`,
        confidence: 0.8,
        priority: 'low',
        actionable: false,
        source: 'contact_analysis',
        timestamp: new Date().toISOString()
      });
    }

    // Leadership insights
    const leaders = contacts.filter(c => 
      c.job_title?.toLowerCase().includes('ceo') ||
      c.job_title?.toLowerCase().includes('cto') ||
      c.job_title?.toLowerCase().includes('president') ||
      c.job_title?.toLowerCase().includes('director')
    );

    if (leaders.length > 0) {
      insights.push({
        type: 'opportunity',
        title: 'Leadership Connections',
        description: `You have connections with ${leaders.length} leadership-level contact(s) at ${companyName}.`,
        confidence: 0.9,
        priority: 'high',
        actionable: true,
        source: 'leadership_analysis',
        timestamp: new Date().toISOString(),
        metadata: { leaders: leaders.map(l => `${l.first_name} ${l.last_name} (${l.job_title})`) }
      });
    }

    // Knowledge graph insights
    if (observations.length > 0) {
      const financialObs = observations.filter(o => o.category === 'financial');
      if (financialObs.length > 0) {
        insights.push({
          type: 'trend',
          title: 'Financial Information Available',
          description: `You have ${financialObs.length} financial observation(s) about ${companyName}. Consider leveraging this for business discussions.`,
          confidence: 0.7,
          priority: 'medium',
          actionable: true,
          source: 'knowledge_analysis',
          timestamp: new Date().toISOString()
        });
      }

      const recentObs = observations.filter(o => 
        new Date(o.created_at) > new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)
      );
      
      if (recentObs.length === 0 && observations.length > 0) {
        insights.push({
          type: 'recommendation',
          title: 'Update Company Information',
          description: 'Your knowledge about this company might be outdated. Consider refreshing company insights.',
          confidence: 0.6,
          priority: 'low',
          actionable: true,
          source: 'freshness_analysis',
          timestamp: new Date().toISOString()
        });
      }
    }

    // Relationship insights
    if (relationships.length > 0) {
      const strongRelations = relationships.filter(r => r.strength > 0.7);
      if (strongRelations.length > 0) {
        insights.push({
          type: 'opportunity',
          title: 'Strong Business Relationships',
          description: `${strongRelations.length} strong relationship(s) identified. These could be leveraged for introductions or partnerships.`,
          confidence: 0.8,
          priority: 'medium',
          actionable: true,
          source: 'relationship_analysis',
          timestamp: new Date().toISOString()
        });
      }
    }

    return insights.slice(0, 8); // Limit to most important insights
  };

  const generateNetworkAnalysis = (): NetworkAnalysis => {
    // Calculate connection strength
    const totalStrength = relationships.reduce((sum, rel) => sum + rel.strength, 0);
    const avgStrength = relationships.length > 0 ? totalStrength / relationships.length : 0;

    // Get key connections
    const keyConnections = relationships
      .filter(rel => rel.strength > 0.5)
      .map(rel => ({
        entityName: rel.from_entity?.name || rel.to_entity?.name || 'Unknown',
        relationshipType: rel.relation_type.replace(/_/g, ' '),
        strength: rel.strength
      }))
      .slice(0, 5);

    // Simple centrality score based on number and strength of connections
    const centralityScore = Math.min(1.0, (relationships.length * avgStrength) / 5);

    // Clustering coefficient (simplified)
    const clusteringCoefficient = relationships.length > 1 ? avgStrength : 0;

    return {
      connectionStrength: avgStrength,
      keyConnections,
      centralityScore,
      clusteringCoefficient
    };
  };

  const calculateMetrics = (): CompanyMetrics => {
    // Calculate engagement score based on various factors
    let engagementScore = 0;
    engagementScore += Math.min(contacts.length * 20, 60); // Up to 60 points for contacts
    engagementScore += Math.min(observations.length * 5, 25); // Up to 25 points for knowledge
    engagementScore += Math.min(relationships.length * 10, 15); // Up to 15 points for relationships

    // Relationship depth
    const relationshipDepth = relationships.length > 0 ? 
      relationships.reduce((sum, rel) => sum + rel.strength, 0) / relationships.length : 0;

    // Data completeness
    let completenessFactors = 0;
    const totalFactors = 5;
    
    if (contacts.length > 0) completenessFactors++;
    if (observations.length > 0) completenessFactors++;
    if (relationships.length > 0) completenessFactors++;
    if (contacts.some(c => c.email)) completenessFactors++;
    if (observations.some(o => o.category === 'website')) completenessFactors++;

    const dataCompleteness = (completenessFactors / totalFactors) * 100;

    // Last interaction (simplified)
    const lastInteraction = contacts.length > 0 ? 
      Math.max(...contacts.map(c => new Date(c.updated_at).getTime())) : 0;

    return {
      engagementScore: Math.min(engagementScore, 100),
      relationshipDepth: relationshipDepth * 100,
      dataCompleteness,
      lastInteraction: new Date(lastInteraction).toISOString(),
      totalInteractions: contacts.length + observations.length
    };
  };

  const getInsightIcon = (type: CompanyInsight['type']) => {
    switch (type) {
      case 'opportunity': return <Target className="h-4 w-4" />;
      case 'risk': return <AlertTriangle className="h-4 w-4" />;
      case 'trend': return <TrendingUp className="h-4 w-4" />;
      case 'recommendation': return <Lightbulb className="h-4 w-4" />;
    }
  };

  const getInsightColor = (type: CompanyInsight['type'], priority: CompanyInsight['priority']) => {
    if (type === 'risk') return 'bg-red-100 text-red-800 border-red-200';
    if (priority === 'high') return 'bg-blue-100 text-blue-800 border-blue-200';
    if (priority === 'medium') return 'bg-yellow-100 text-yellow-800 border-yellow-200';
    return 'bg-muted text-foreground border-border';
  };

  const getPriorityBadgeColor = (priority: CompanyInsight['priority']) => {
    switch (priority) {
      case 'high': return 'bg-red-100 text-red-800';
      case 'medium': return 'bg-yellow-100 text-yellow-800';
      case 'low': return 'bg-green-100 text-green-800';
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <Card>
          <CardContent className="p-6">
            <div className="flex items-center justify-center">
              <Brain className="h-6 w-6 animate-pulse text-muted-foreground mr-2" />
              <span className="text-muted-foreground">Analyzing company insights...</span>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {error && (
        <Alert variant="destructive">
          <AlertTriangle className="h-4 w-4" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {/* Key Metrics */}
      {metrics && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <BarChart3 className="h-5 w-5" />
              Company Metrics
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <div className="flex justify-between items-center">
                  <span className="text-sm font-medium">Engagement Score</span>
                  <span className="text-sm text-muted-foreground">{Math.round(metrics.engagementScore)}%</span>
                </div>
                <Progress value={metrics.engagementScore} className="h-2" />
              </div>

              <div className="space-y-2">
                <div className="flex justify-between items-center">
                  <span className="text-sm font-medium">Data Completeness</span>
                  <span className="text-sm text-muted-foreground">{Math.round(metrics.dataCompleteness)}%</span>
                </div>
                <Progress value={metrics.dataCompleteness} className="h-2" />
              </div>

              <div className="space-y-2">
                <div className="flex justify-between items-center">
                  <span className="text-sm font-medium">Relationship Depth</span>
                  <span className="text-sm text-muted-foreground">{Math.round(metrics.relationshipDepth)}%</span>
                </div>
                <Progress value={metrics.relationshipDepth} className="h-2" />
              </div>

              <div className="space-y-1">
                <span className="text-sm font-medium">Total Interactions</span>
                <div className="flex items-center gap-2">
                  <Users className="h-4 w-4 text-muted-foreground" />
                  <span className="text-lg font-semibold">{metrics.totalInteractions}</span>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Network Analysis */}
      {networkAnalysis && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Network className="h-5 w-5" />
              Network Analysis
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="text-center">
                <div className="text-2xl font-bold text-blue-600">
                  {Math.round(networkAnalysis.connectionStrength * 100)}%
                </div>
                <div className="text-sm text-muted-foreground">Connection Strength</div>
              </div>
              
              <div className="text-center">
                <div className="text-2xl font-bold text-green-600">
                  {Math.round(networkAnalysis.centralityScore * 100)}%
                </div>
                <div className="text-sm text-muted-foreground">Network Centrality</div>
              </div>
              
              <div className="text-center">
                <div className="text-2xl font-bold text-purple-600">
                  {networkAnalysis.keyConnections.length}
                </div>
                <div className="text-sm text-muted-foreground">Key Connections</div>
              </div>
            </div>

            {networkAnalysis.keyConnections.length > 0 && (
              <>
                <Separator />
                <div>
                  <h4 className="text-sm font-medium mb-2">Top Connections</h4>
                  <div className="space-y-2">
                    {networkAnalysis.keyConnections.map((connection, index) => (
                      <div key={index} className="flex items-center justify-between text-sm">
                        <span>{connection.entityName}</span>
                        <div className="flex items-center gap-2">
                          <Badge variant="outline" className="text-xs">
                            {connection.relationshipType}
                          </Badge>
                          <span className="text-muted-foreground">
                            {Math.round(connection.strength * 100)}%
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      )}

      {/* AI Insights */}
      {insights.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Brain className="h-5 w-5" />
              Smart Insights
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {insights.map((insight, index) => (
                <div
                  key={index}
                  className={cn(
                    "p-4 rounded-lg border text-sm",
                    getInsightColor(insight.type, insight.priority)
                  )}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 flex-1">
                      {getInsightIcon(insight.type)}
                      <div className="flex-1">
                        <div className="flex items-center gap-2 mb-1">
                          <span className="font-medium">{insight.title}</span>
                          <Badge 
                            variant="outline" 
                            className={cn("text-xs", getPriorityBadgeColor(insight.priority))}
                          >
                            {insight.priority}
                          </Badge>
                        </div>
                        <p className="text-muted-foreground mb-2">{insight.description}</p>
                        <div className="flex items-center gap-4 text-xs text-muted-foreground">
                          <span>Confidence: {Math.round(insight.confidence * 100)}%</span>
                          <span>Source: {insight.source.replace(/_/g, ' ')}</span>
                          {insight.actionable && (
                            <Badge variant="outline" className="text-xs">
                              <Zap className="h-3 w-3 mr-1" />
                              Actionable
                            </Badge>
                          )}
                        </div>
                      </div>
                    </div>
                    {insight.actionable && (
                      <Button variant="ghost" size="sm" className="h-8 w-8 p-0">
                        <ArrowRight className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Quick Actions based on insights */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <CheckCircle className="h-5 w-5" />
            Recommended Actions
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-2">
            {contacts.length === 0 && (
              <Button variant="outline" className="w-full justify-start">
                <Users className="h-4 w-4 mr-2" />
                Add first contact from {companyName}
              </Button>
            )}
            
            {observations.length === 0 && (
              <Button variant="outline" className="w-full justify-start">
                <Brain className="h-4 w-4 mr-2" />
                Research and add company insights
              </Button>
            )}
            
            {contacts.length > 0 && contacts.every(c => !c.email) && (
              <Button variant="outline" className="w-full justify-start">
                <Clock className="h-4 w-4 mr-2" />
                Update contact information
              </Button>
            )}
            
            {insights.filter(i => i.actionable && i.priority === 'high').length > 0 && (
              <Button variant="outline" className="w-full justify-start">
                <Lightbulb className="h-4 w-4 mr-2" />
                Address high-priority insights
              </Button>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
};

export default CompanyInsightsPanel;