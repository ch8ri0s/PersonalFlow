// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Users, Building2, TrendingUp } from 'lucide-react';

interface ReportInsight {
  id: string;
  type: 'trend' | 'anomaly' | 'opportunity' | 'performance';
  title: string;
  description: string;
  value?: string;
  change?: number;
  severity: 'info' | 'warning' | 'success' | 'error';
  actionable: boolean;
}

interface ReportSuggestion {
  id: string;
  type: 'drill_down' | 'comparison' | 'export' | 'schedule' | 'filter';
  title: string;
  description: string;
  action: string;
  confidence: number;
}

interface QuickMetric {
  label: string;
  value: string;
  change?: number;
  icon: React.ElementType;
}

interface ReportContextData {
  metadata?: {
    metrics?: {
      totalContacts?: number;
      activeCompanies?: number;
      engagementRate?: number;
    };
  };
}

export const generateMockInsights = (): ReportInsight[] => [
  {
    id: '1',
    type: 'trend',
    title: 'Contact Growth Trend',
    description: 'Contact additions increased 23% compared to last month',
    value: '+23%',
    change: 23,
    severity: 'success',
    actionable: true,
  },
  {
    id: '2',
    type: 'opportunity',
    title: 'Engagement Gap',
    description: '35% of contacts have no interactions in the last 30 days',
    value: '35%',
    severity: 'warning',
    actionable: true,
  },
  {
    id: '3',
    type: 'performance',
    title: 'Response Rate',
    description: 'Email response rate is above industry average',
    value: '68%',
    change: 12,
    severity: 'success',
    actionable: false,
  },
  {
    id: '4',
    type: 'anomaly',
    title: 'Unusual Activity',
    description: 'Spike in contact additions on Tuesday - investigate source',
    severity: 'info',
    actionable: true,
  },
];

export const generateMockSuggestions = (): ReportSuggestion[] => [
  {
    id: '1',
    type: 'drill_down',
    title: 'Analyze Contact Sources',
    description: 'Break down contact growth by acquisition channel',
    action: 'Create detailed source analysis report',
    confidence: 0.92,
  },
  {
    id: '2',
    type: 'filter',
    title: 'Focus on Inactive Contacts',
    description: 'Create filtered view of contacts with no recent activity',
    action: 'Apply 30-day inactivity filter',
    confidence: 0.88,
  },
  {
    id: '3',
    type: 'export',
    title: 'Executive Summary',
    description: 'Generate executive summary for leadership review',
    action: 'Export to PDF with key metrics',
    confidence: 0.85,
  },
  {
    id: '4',
    type: 'schedule',
    title: 'Recurring Analysis',
    description: 'Set up monthly automated report generation',
    action: 'Schedule monthly contact analytics',
    confidence: 0.9,
  },
];

const getMetricValue = (
  contextData: ReportContextData | undefined,
  key: keyof NonNullable<NonNullable<ReportContextData['metadata']>['metrics']>,
  defaultValue: string
): string => {
  const value = contextData?.metadata?.metrics?.[key];
  return value?.toString() || defaultValue;
};

export const generateQuickMetrics = (
  contextData?: ReportContextData
): QuickMetric[] => [
  {
    label: 'Total Contacts',
    value: getMetricValue(contextData, 'totalContacts', '1,247'),
    change: 15,
    icon: Users,
  },
  {
    label: 'Active Companies',
    value: getMetricValue(contextData, 'activeCompanies', '89'),
    change: 8,
    icon: Building2,
  },
  {
    label: 'Engagement Rate',
    value: getMetricValue(contextData, 'engagementRate', '67%'),
    change: 12,
    icon: TrendingUp,
  },
];
