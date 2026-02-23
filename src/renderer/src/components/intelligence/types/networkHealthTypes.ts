// SPDX-License-Identifier: EUPL-1.2
/**
 * Network Health Dashboard Types
 * Shared type definitions for network health components
 */

/**
 * Network health metrics from backend
 */
export interface NetworkHealthMetrics {
  overall_health_score: number; // 0-100 scale
  health_grade: 'A+' | 'A' | 'B+' | 'B' | 'C+' | 'C' | 'D' | 'F';
  metrics: {
    connectivity: {
      score: number;
      total_contacts: number;
      total_connections: number;
      network_density: number;
      clustering_coefficient: number;
    };
    engagement: {
      score: number;
      active_contacts: number; // Contacted in last 90 days
      avg_interaction_frequency: number; // Days between interactions
      stale_contacts: number; // Not contacted in 6+ months
      engagement_trend: 'improving' | 'stable' | 'declining';
    };
    diversity: {
      score: number;
      industry_spread: number; // Number of different industries
      role_diversity: number; // Variety of job roles
      geographic_spread: number; // Different locations
      seniority_balance: number; // Mix of junior/senior contacts
    };
    growth: {
      score: number;
      new_contacts_30d: number;
      new_connections_30d: number;
      growth_rate: number; // Month-over-month
      churn_rate: number; // Contacts lost/inactive
    };
  };
  trends: {
    period: 'week' | 'month' | 'quarter';
    changes: Array<{
      metric: string;
      change: number; // Percentage change
      direction: 'up' | 'down' | 'stable';
      significance: 'major' | 'minor' | 'negligible';
    }>;
  };
  recommendations: Array<{
    priority: 'high' | 'medium' | 'low';
    category: 'engagement' | 'growth' | 'diversity' | 'maintenance';
    title: string;
    description: string;
    impact_estimate: string;
    effort_level: 'low' | 'medium' | 'high';
    action_items: string[];
  }>;
  segments: {
    by_industry: Array<{
      industry: string;
      contact_count: number;
      avg_engagement: number;
      health_score: number;
    }>;
    by_role_seniority: Array<{
      level: 'junior' | 'mid' | 'senior' | 'executive' | 'c_level';
      contact_count: number;
      avg_influence: number;
      engagement_rate: number;
    }>;
    by_relationship_strength: Array<{
      strength: 'strong' | 'moderate' | 'weak';
      contact_count: number;
      percentage: number;
    }>;
  };
}

/**
 * Time series data for charts
 */
export interface NetworkTimeSeriesData {
  date: string;
  total_contacts: number;
  active_contacts: number;
  new_contacts: number;
  interactions: number;
  health_score: number;
}

/**
 * Props for NetworkHealthDashboard component
 */
export interface NetworkHealthDashboardProps {
  userId?: string;
  timeframe?: 'week' | 'month' | 'quarter' | 'year';
  showRecommendations?: boolean;
  showTrends?: boolean;
  className?: string;
  onActionClick?: (action: string, context: any) => void;
  onContactSegmentClick?: (segment: string, filters: any) => void;
}
