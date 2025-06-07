import React, { useState, useEffect, useMemo } from 'react';
import { 
  BarChart3, 
  TrendingUp, 
  Users, 
  Network,
  DollarSign,
  Calendar,
  Target,
  Zap,
  PieChart,
  Activity,
  Globe,
  Building2,
  Mail,
  Phone,
  MessageSquare,
  Clock,
  ArrowUpRight,
  ArrowDownRight,
  Minus,
  Filter,
  Download,
  RefreshCw
} from 'lucide-react';
import { cn } from '../utils/cn';

import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Progress } from './ui/progress';
import { Tabs, TabsContent, TabsList, TabsTrigger } from './ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { DateRangePicker } from './ui/date-range-picker';

interface CompanyMetrics {
  engagement: {
    score: number;
    trend: 'up' | 'down' | 'stable';
    change: number;
    interactions: number;
    lastContact: string;
  };
  network: {
    totalConnections: number;
    strongConnections: number;
    networkReach: number;
    influence: number;
    clustering: number;
  };
  business: {
    opportunityScore: number;
    riskLevel: 'low' | 'medium' | 'high';
    dealPotential: number;
    competitivePosition: number;
    marketSize: string;
  };
  activity: {
    emailsSent: number;
    emailsReceived: number;
    meetings: number;
    callsMade: number;
    lastActivity: string;
  };
}

interface InteractionTimeline {
  date: string;
  type: 'email' | 'call' | 'meeting' | 'note' | 'linkedin';
  description: string;
  contact?: string;
  outcome?: string;
  priority: 'high' | 'medium' | 'low';
}

interface CompetitorAnalysis {
  competitor: string;
  marketShare: number;
  connectionOverlap: number;
  advantages: string[];
  weaknesses: string[];
}

interface OpportunityInsight {
  type: 'deal' | 'partnership' | 'hiring' | 'investment';
  title: string;
  description: string;
  probability: number;
  value: string;
  timeline: string;
  nextAction: string;
}

interface CompanyAnalyticsDashboardProps {
  companyId: string;
  companyName: string;
  entityId?: string;
  contacts: any[];
  observations: any[];
  relationships: any[];
  dateRange?: { from: Date; to: Date };
}

const CompanyAnalyticsDashboard: React.FC<CompanyAnalyticsDashboardProps> = ({
  companyId,
  companyName,
  entityId,
  contacts,
  observations,
  relationships,
  dateRange
}) => {
  const [metrics, setMetrics] = useState<CompanyMetrics | null>(null);
  const [timeline, setTimeline] = useState<InteractionTimeline[]>([]);
  const [competitors, setCompetitors] = useState<CompetitorAnalysis[]>([]);
  const [opportunities, setOpportunities] = useState<OpportunityInsight[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedTimeframe, setSelectedTimeframe] = useState('3m');
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    loadAnalytics();
  }, [companyId, selectedTimeframe, dateRange]);

  const loadAnalytics = async () => {
    setLoading(true);
    
    try {
      // Calculate metrics based on available data
      const calculatedMetrics = calculateMetrics();
      setMetrics(calculatedMetrics);

      // Generate interaction timeline
      const interactionTimeline = generateTimeline();
      setTimeline(interactionTimeline);

      // Generate competitor analysis
      const competitorData = await generateCompetitorAnalysis();
      setCompetitors(competitorData);

      // Generate opportunity insights
      const opportunityData = generateOpportunities();
      setOpportunities(opportunityData);

    } catch (error) {
      console.error('Error loading analytics:', error);
    } finally {
      setLoading(false);
    }
  };

  const calculateMetrics = (): CompanyMetrics => {
    // Engagement Score
    let engagementScore = 0;
    engagementScore += Math.min(contacts.length * 15, 45); // Up to 45 for contacts
    engagementScore += Math.min(observations.length * 3, 25); // Up to 25 for knowledge
    engagementScore += Math.min(relationships.length * 8, 30); // Up to 30 for relationships

    // Network metrics
    const totalConnections = relationships.length;
    const strongConnections = relationships.filter(r => r.strength > 0.7).length;
    const networkReach = totalConnections * 2.5; // Estimated reach
    const influence = strongConnections / Math.max(totalConnections, 1);
    const clustering = relationships.length > 1 ? 
      relationships.reduce((sum, r) => sum + r.strength, 0) / relationships.length : 0;

    // Business metrics
    const hasFinancialData = observations.some(o => o.category === 'financial');
    const hasRecentActivity = contacts.some(c => 
      new Date(c.updated_at) > new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)
    );
    
    let opportunityScore = 50; // Base score
    if (hasFinancialData) opportunityScore += 20;
    if (hasRecentActivity) opportunityScore += 15;
    if (strongConnections > 0) opportunityScore += 15;

    return {
      engagement: {
        score: Math.min(engagementScore, 100),
        trend: 'up', // Would be calculated from historical data
        change: 12,
        interactions: contacts.length + observations.length,
        lastContact: contacts.length > 0 ? 
          Math.max(...contacts.map(c => new Date(c.updated_at).getTime())).toString() : 
          new Date().toISOString()
      },
      network: {
        totalConnections,
        strongConnections,
        networkReach: Math.round(networkReach),
        influence: Math.round(influence * 100),
        clustering: Math.round(clustering * 100)
      },
      business: {
        opportunityScore: Math.min(opportunityScore, 100),
        riskLevel: opportunityScore > 70 ? 'low' : opportunityScore > 40 ? 'medium' : 'high',
        dealPotential: Math.round(opportunityScore * 0.8),
        competitivePosition: 65,
        marketSize: hasFinancialData ? 'Large' : 'Medium'
      },
      activity: {
        emailsSent: 12,
        emailsReceived: 8,
        meetings: 3,
        callsMade: 5,
        lastActivity: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString()
      }
    };
  };

  const generateTimeline = (): InteractionTimeline[] => {
    const timeline: InteractionTimeline[] = [];
    
    // Add contact creation events
    contacts.forEach(contact => {
      timeline.push({
        date: contact.created_at,
        type: 'note',
        description: `Added ${contact.first_name} ${contact.last_name} to contacts`,
        contact: `${contact.first_name} ${contact.last_name}`,
        priority: 'medium'
      });
    });

    // Add simulated interactions
    const interactions = [
      {
        date: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString(),
        type: 'email' as const,
        description: 'Sent follow-up email about partnership opportunity',
        contact: contacts[0]?.first_name ? `${contacts[0].first_name} ${contacts[0].last_name}` : undefined,
        outcome: 'Meeting scheduled',
        priority: 'high' as const
      },
      {
        date: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString(),
        type: 'meeting' as const,
        description: 'Initial discovery call',
        contact: contacts[0]?.first_name ? `${contacts[0].first_name} ${contacts[0].last_name}` : undefined,
        outcome: 'Positive response',
        priority: 'high' as const
      },
      {
        date: new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString(),
        type: 'linkedin' as const,
        description: 'Connected on LinkedIn',
        priority: 'low' as const
      }
    ];

    timeline.push(...interactions);
    
    return timeline.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  };

  const generateCompetitorAnalysis = async (): Promise<CompetitorAnalysis[]> => {
    // In real implementation, this would analyze similar companies
    return [
      {
        competitor: 'CompetitorCorp',
        marketShare: 25,
        connectionOverlap: 15,
        advantages: ['Established brand', 'Larger team'],
        weaknesses: ['Higher pricing', 'Slower innovation']
      },
      {
        competitor: 'RivalTech',
        marketShare: 18,
        connectionOverlap: 8,
        advantages: ['Strong tech stack', 'Good funding'],
        weaknesses: ['Limited market presence', 'New leadership']
      }
    ];
  };

  const generateOpportunities = (): OpportunityInsight[] => {
    const opportunities: OpportunityInsight[] = [];

    if (relationships.some(r => r.relation_type === 'ceo_of')) {
      opportunities.push({
        type: 'deal',
        title: 'Executive Partnership',
        description: 'Direct line to decision makers could accelerate deal closure',
        probability: 75,
        value: '$250K - $500K',
        timeline: '3-6 months',
        nextAction: 'Schedule executive meeting'
      });
    }

    if (observations.some(o => o.category === 'financial' && o.content.includes('funding'))) {
      opportunities.push({
        type: 'investment',
        title: 'Growth Phase Investment',
        description: 'Company in active funding round, potential for strategic investment',
        probability: 60,
        value: '$1M+',
        timeline: '6-12 months',
        nextAction: 'Connect with investment team'
      });
    }

    opportunities.push({
      type: 'partnership',
      title: 'Technology Integration',
      description: 'Complementary technology stack suggests partnership potential',
      probability: 85,
      value: '$100K - $250K',
      timeline: '2-4 months',
      nextAction: 'Propose technical collaboration'
    });

    return opportunities;
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    await loadAnalytics();
    setRefreshing(false);
  };

  const exportAnalytics = () => {
    const data = {
      company: companyName,
      metrics,
      timeline,
      opportunities,
      exportDate: new Date().toISOString()
    };
    
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${companyName.replace(/\s+/g, '_')}_analytics.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const getTrendIcon = (trend: 'up' | 'down' | 'stable') => {
    switch (trend) {
      case 'up': return <ArrowUpRight className="h-4 w-4 text-green-500" />;
      case 'down': return <ArrowDownRight className="h-4 w-4 text-red-500" />;
      case 'stable': return <Minus className="h-4 w-4 text-gray-500" />;
    }
  };

  const getActivityIcon = (type: InteractionTimeline['type']) => {
    switch (type) {
      case 'email': return <Mail className="h-4 w-4" />;
      case 'call': return <Phone className="h-4 w-4" />;
      case 'meeting': return <Users className="h-4 w-4" />;
      case 'note': return <MessageSquare className="h-4 w-4" />;
      case 'linkedin': return <Network className="h-4 w-4" />;
    }
  };

  const getRiskColor = (level: 'low' | 'medium' | 'high') => {
    switch (level) {
      case 'low': return 'text-green-600 bg-green-100';
      case 'medium': return 'text-yellow-600 bg-yellow-100';
      case 'high': return 'text-red-600 bg-red-100';
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          {[...Array(4)].map((_, i) => (
            <Card key={i}>
              <CardContent className="p-6">
                <div className="animate-pulse space-y-2">
                  <div className="h-4 bg-gray-200 rounded w-3/4"></div>
                  <div className="h-8 bg-gray-200 rounded w-1/2"></div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    );
  }

  if (!metrics) return null;

  return (
    <div className="space-y-6">
      {/* Header Controls */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Select value={selectedTimeframe} onValueChange={setSelectedTimeframe}>
            <SelectTrigger className="w-32">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="1m">1 Month</SelectItem>
              <SelectItem value="3m">3 Months</SelectItem>
              <SelectItem value="6m">6 Months</SelectItem>
              <SelectItem value="1y">1 Year</SelectItem>
            </SelectContent>
          </Select>
          
          <DateRangePicker />
        </div>
        
        <div className="flex items-center gap-2">
          <Button 
            variant="outline" 
            size="sm" 
            onClick={handleRefresh}
            disabled={refreshing}
          >
            <RefreshCw className={cn("h-4 w-4 mr-2", refreshing && "animate-spin")} />
            Refresh
          </Button>
          <Button variant="outline" size="sm" onClick={exportAnalytics}>
            <Download className="h-4 w-4 mr-2" />
            Export
          </Button>
        </div>
      </div>

      {/* Key Metrics */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-muted-foreground">Engagement Score</p>
                <div className="flex items-center gap-2">
                  <p className="text-2xl font-bold">{metrics.engagement.score}</p>
                  {getTrendIcon(metrics.engagement.trend)}
                </div>
                <p className="text-xs text-muted-foreground">
                  +{metrics.engagement.change}% from last period
                </p>
              </div>
              <Activity className="h-8 w-8 text-blue-500" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-muted-foreground">Network Reach</p>
                <p className="text-2xl font-bold">{metrics.network.networkReach}</p>
                <p className="text-xs text-muted-foreground">
                  {metrics.network.strongConnections} strong connections
                </p>
              </div>
              <Network className="h-8 w-8 text-purple-500" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-muted-foreground">Opportunity Score</p>
                <p className="text-2xl font-bold">{metrics.business.opportunityScore}</p>
                <Badge className={getRiskColor(metrics.business.riskLevel)}>
                  {metrics.business.riskLevel} risk
                </Badge>
              </div>
              <Target className="h-8 w-8 text-green-500" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-muted-foreground">Total Interactions</p>
                <p className="text-2xl font-bold">{metrics.engagement.interactions}</p>
                <p className="text-xs text-muted-foreground">
                  Last: {new Date(metrics.engagement.lastContact).toLocaleDateString()}
                </p>
              </div>
              <BarChart3 className="h-8 w-8 text-orange-500" />
            </div>
          </CardContent>
        </Card>
      </div>

      <Tabs defaultValue="overview" className="space-y-4">
        <TabsList>
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="activity">Activity</TabsTrigger>
          <TabsTrigger value="opportunities">Opportunities</TabsTrigger>
          <TabsTrigger value="competitive">Competitive</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Network Analysis */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Network className="h-5 w-5" />
                  Network Analysis
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-3">
                  <div className="flex justify-between items-center">
                    <span className="text-sm">Total Connections</span>
                    <span className="font-semibold">{metrics.network.totalConnections}</span>
                  </div>
                  
                  <div className="space-y-2">
                    <div className="flex justify-between items-center">
                      <span className="text-sm">Connection Strength</span>
                      <span className="text-sm">{metrics.network.influence}%</span>
                    </div>
                    <Progress value={metrics.network.influence} className="h-2" />
                  </div>
                  
                  <div className="space-y-2">
                    <div className="flex justify-between items-center">
                      <span className="text-sm">Clustering</span>
                      <span className="text-sm">{metrics.network.clustering}%</span>
                    </div>
                    <Progress value={metrics.network.clustering} className="h-2" />
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Business Metrics */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <DollarSign className="h-5 w-5" />
                  Business Potential
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-3">
                  <div className="space-y-2">
                    <div className="flex justify-between items-center">
                      <span className="text-sm">Deal Potential</span>
                      <span className="text-sm">{metrics.business.dealPotential}%</span>
                    </div>
                    <Progress value={metrics.business.dealPotential} className="h-2" />
                  </div>
                  
                  <div className="space-y-2">
                    <div className="flex justify-between items-center">
                      <span className="text-sm">Competitive Position</span>
                      <span className="text-sm">{metrics.business.competitivePosition}%</span>
                    </div>
                    <Progress value={metrics.business.competitivePosition} className="h-2" />
                  </div>
                  
                  <div className="flex justify-between items-center">
                    <span className="text-sm">Market Size</span>
                    <Badge variant="outline">{metrics.business.marketSize}</Badge>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="activity" className="space-y-4">
          {/* Activity Overview */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <Card>
              <CardContent className="p-4 text-center">
                <Mail className="h-6 w-6 mx-auto mb-2 text-blue-500" />
                <div className="text-2xl font-bold">{metrics.activity.emailsSent}</div>
                <div className="text-sm text-muted-foreground">Emails Sent</div>
              </CardContent>
            </Card>
            
            <Card>
              <CardContent className="p-4 text-center">
                <Phone className="h-6 w-6 mx-auto mb-2 text-green-500" />
                <div className="text-2xl font-bold">{metrics.activity.callsMade}</div>
                <div className="text-sm text-muted-foreground">Calls Made</div>
              </CardContent>
            </Card>
            
            <Card>
              <CardContent className="p-4 text-center">
                <Users className="h-6 w-6 mx-auto mb-2 text-purple-500" />
                <div className="text-2xl font-bold">{metrics.activity.meetings}</div>
                <div className="text-sm text-muted-foreground">Meetings</div>
              </CardContent>
            </Card>
            
            <Card>
              <CardContent className="p-4 text-center">
                <Clock className="h-6 w-6 mx-auto mb-2 text-orange-500" />
                <div className="text-sm font-bold">
                  {new Date(metrics.activity.lastActivity).toLocaleDateString()}
                </div>
                <div className="text-sm text-muted-foreground">Last Activity</div>
              </CardContent>
            </Card>
          </div>

          {/* Activity Timeline */}
          <Card>
            <CardHeader>
              <CardTitle>Recent Activity</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                {timeline.slice(0, 10).map((item, index) => (
                  <div key={index} className="flex items-start gap-3">
                    <div className="mt-1">
                      {getActivityIcon(item.type)}
                    </div>
                    <div className="flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-medium">{item.description}</span>
                        <Badge variant="outline" className={
                          item.priority === 'high' ? 'text-red-600' :
                          item.priority === 'medium' ? 'text-yellow-600' : 'text-green-600'
                        }>
                          {item.priority}
                        </Badge>
                      </div>
                      {item.contact && (
                        <div className="text-sm text-muted-foreground">
                          Contact: {item.contact}
                        </div>
                      )}
                      {item.outcome && (
                        <div className="text-sm text-green-600">
                          Outcome: {item.outcome}
                        </div>
                      )}
                      <div className="text-xs text-muted-foreground mt-1">
                        {new Date(item.date).toLocaleDateString()} at {new Date(item.date).toLocaleTimeString()}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="opportunities" className="space-y-4">
          <div className="grid gap-4">
            {opportunities.map((opportunity, index) => (
              <Card key={index}>
                <CardContent className="p-6">
                  <div className="flex items-start justify-between">
                    <div className="flex-1">
                      <div className="flex items-center gap-2 mb-2">
                        <Badge variant="outline">
                          {opportunity.type}
                        </Badge>
                        <span className="font-semibold text-lg">{opportunity.title}</span>
                      </div>
                      
                      <p className="text-muted-foreground mb-4">{opportunity.description}</p>
                      
                      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                        <div>
                          <div className="text-sm text-muted-foreground">Probability</div>
                          <div className="flex items-center gap-2">
                            <Progress value={opportunity.probability} className="h-2 flex-1" />
                            <span className="text-sm font-semibold">{opportunity.probability}%</span>
                          </div>
                        </div>
                        
                        <div>
                          <div className="text-sm text-muted-foreground">Value</div>
                          <div className="font-semibold">{opportunity.value}</div>
                        </div>
                        
                        <div>
                          <div className="text-sm text-muted-foreground">Timeline</div>
                          <div className="font-semibold">{opportunity.timeline}</div>
                        </div>
                        
                        <div>
                          <Button size="sm" className="w-full">
                            <Zap className="h-4 w-4 mr-2" />
                            {opportunity.nextAction}
                          </Button>
                        </div>
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </TabsContent>

        <TabsContent value="competitive" className="space-y-4">
          <div className="grid gap-4">
            {competitors.map((competitor, index) => (
              <Card key={index}>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Building2 className="h-5 w-5" />
                    {competitor.competitor}
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                    <div>
                      <div className="text-sm text-muted-foreground mb-2">Market Share</div>
                      <div className="flex items-center gap-2">
                        <Progress value={competitor.marketShare} className="h-2 flex-1" />
                        <span className="text-sm font-semibold">{competitor.marketShare}%</span>
                      </div>
                    </div>
                    
                    <div>
                      <div className="text-sm text-muted-foreground mb-2">Connection Overlap</div>
                      <div className="flex items-center gap-2">
                        <Progress value={competitor.connectionOverlap} className="h-2 flex-1" />
                        <span className="text-sm font-semibold">{competitor.connectionOverlap}%</span>
                      </div>
                    </div>
                    
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <div className="text-sm text-muted-foreground mb-2">Advantages</div>
                        <div className="space-y-1">
                          {competitor.advantages.map((advantage, i) => (
                            <Badge key={i} variant="secondary" className="text-xs">
                              {advantage}
                            </Badge>
                          ))}
                        </div>
                      </div>
                      
                      <div>
                        <div className="text-sm text-muted-foreground mb-2">Weaknesses</div>
                        <div className="space-y-1">
                          {competitor.weaknesses.map((weakness, i) => (
                            <Badge key={i} variant="outline" className="text-xs">
                              {weakness}
                            </Badge>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
};

export default CompanyAnalyticsDashboard;