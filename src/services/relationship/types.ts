import { Contact } from '../../types/database';

export interface RelationshipAnalysis {
  id: string;
  contact_id: string;
  relationship_score: number;
  relationship_label: 'Strong' | 'Moderate' | 'Weak' | 'Inactive';
  last_contacted?: string;
  next_action?: string;
  analysis_date: string;
  communication_stats: CommunicationStats;
  insights: Insights;
  raw_analysis_data?: any;
  llm_confidence: number;
  created_at: number;
  updated_at: number;
}

export interface CommunicationStats {
  email_threads: number;
  replies_sent: number;
  replies_received: number;
  meeting_count: number;
  avg_response_time?: number;
  communication_frequency: number;
  last_contact_days_ago: number;
  response_rate: number;
}

export interface Insights {
  strongest_indicator: string;
  concerns: string[];
  opportunities: string[];
  relationship_trend?: 'improving' | 'stable' | 'declining';
  engagement_level: 'high' | 'medium' | 'low';
}

export interface ContactHistoryBlock {
  type: string;
  occurred_at: number;
  metadata: string;
}

export interface DashboardData {
  totalAnalyzed: number;
  strongRelationships: number;
  moderateRelationships: number;
  weakRelationships: number;
  inactiveRelationships: number;
  recentAnalyses: RelationshipAnalysis[];
  topActionItems: ActionItem[];
}

export interface ActionItem {
  contactId: string;
  contactName: string;
  action: string;
  score: number;
}

export interface NetworkGraphOptions {
  contactId?: string;
  depth?: number;
  includeCompanies?: boolean;
  minStrength?: number;
}

export interface InfluentialContactsOptions {
  limit?: number;
  metric?: 'betweenness' | 'closeness' | 'degree' | 'pagerank';
  includeMetrics?: boolean;
}

export interface BridgeContactsOptions {
  limit?: number;
  minBridgeScore?: number;
}

export interface NetworkGraphNode {
  id: string;
  name: string;
  type: 'contact' | 'company';
  properties: any;
}

export interface NetworkGraphEdge {
  source: string;
  target: string;
  strength: number;
  type: string;
  properties: any;
}

export interface NetworkGraph {
  nodes: NetworkGraphNode[];
  edges: NetworkGraphEdge[];
  metadata: {
    totalNodes: number;
    totalEdges: number;
    centerNode?: string;
  };
}

export interface InteractionData {
  type: string;
  fromContactId: string;
  toContactId: string;
  occurredAt: number;
  metadata?: any;
}

export interface RelationshipStrengthData {
  strength: number;
  factors: Array<{ factor: string; weight: number; description: string }>;
  confidence: number;
}

export interface InfluentialContact {
  contact: Contact;
  influenceScore: number;
  metric: string;
  connections: number;
  properties?: any;
}

export interface BridgeContact {
  contact: Contact;
  bridgeScore: number;
  connectedGroups: string[];
  bridgeConnections: number;
}

export interface TimelineData {
  date: string;
  interactions: Array<{
    id: string;
    type: string;
    metadata: any;
    occurred_at: number;
  }>;
}

export interface FrequencyOptions {
  startDate?: string;
  endDate?: string;
  groupBy?: 'day' | 'week' | 'month' | 'type' | 'contact';
  topContacts?: number;
}

export interface FrequencyData {
  totalInteractions: number;
  frequency: Record<string, number>;
  trend?: {
    current: number;
    previous: number;
    changePercent: number;
  };
  topContacts?: Array<{
    contactId: string;
    contactName: string;
    interactionCount: number;
  }>;
}

export interface TimelineOptions {
  startDate?: string;
  endDate?: string;
  interactionTypes?: string[];
  groupByDate?: boolean;
}

export interface RecommendationOptions {
  limit?: number;
  criteria?: 'mutual_connections' | 'shared_interests' | 'same_company' | 'complementary_skills';
}

export interface Recommendation {
  contact: Contact;
  score: number;
  reason: string;
  commonConnections?: string[];
  sharedAttributes?: string[];
}

export interface SuggestionOptions {
  limit?: number;
  urgency?: 'high' | 'medium' | 'low';
  includeStale?: boolean;
}

export interface EngagementSuggestion {
  contact: Contact & { relationship_score?: number };
  suggestion: string;
  urgency: 'high' | 'medium' | 'low';
  reason: string;
  daysSinceContact?: number;
}

export interface DashboardMetrics {
  summary: {
    totalContacts: number;
    analyzedContacts: number;
    averageRelationshipScore: number;
    activeRelationships: number;
  };
  distribution: {
    byLabel: Record<string, number>;
    byScore: Array<{ range: string; count: number }>;
  };
  trends: {
    weeklyAnalyses: number;
    scoreImprovement: number;
    newConnections: number;
  };
  actions: {
    pending: number;
    completed: number;
    overdue: number;
    suggestions: EngagementSuggestion[];
  };
}

export interface NetworkHealthMetrics {
  density: number;
  avgPathLength: number;
  clustering: number;
  components: number;
  isolated: number;
  bridges: number;
  hubs: Array<{
    contactId: string;
    name: string;
    connections: number;
  }>;
  communities: Array<{
    id: string;
    size: number;
    density: number;
  }>;
  growth: {
    newNodes: number;
    newEdges: number;
    lostConnections: number;
  };
}

export interface ActionableInsight {
  id: string;
  contactId: string;
  type: 'opportunity' | 'risk' | 'action';
  priority: 'high' | 'medium' | 'low';
  message: string;
  suggestedAction?: string;
  metadata?: any;
}