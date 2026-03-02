// SPDX-License-Identifier: EUPL-1.2
export interface CompanyInsight {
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

export interface NetworkAnalysis {
  connectionStrength: number;
  keyConnections: Array<{
    entityName: string;
    relationshipType: string;
    strength: number;
  }>;
  centralityScore: number;
  clusteringCoefficient: number;
}

export interface CompanyMetrics {
  engagementScore: number;
  relationshipDepth: number;
  dataCompleteness: number;
  lastInteraction: string;
  totalInteractions: number;
}

export interface CompanyInsightsPanelProps {
  companyId: string;
  companyName: string;
  entityId?: string;
  contacts: any[];
  observations: any[];
  relationships: any[];
}
