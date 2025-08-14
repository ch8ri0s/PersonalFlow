// @ts-nocheck
import React from 'react';
import {
  BarChart3,
  TrendingUp,
  Download,
  RefreshCw,
  Eye,
  Filter,
  Calendar,
  Users,
  Building2,
  Zap,
} from 'lucide-react';
import {
  Button,
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  Badge,
} from '../../../ui';
import { ReportContextData } from '../../../types/aiContext';
import { logger } from '../../../utils/logger';

interface ReportInsightsPanelProps {
  contextData?: ReportContextData;
  currentReport?: any;
}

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

const ReportInsightsPanel: React.FC<ReportInsightsPanelProps> = ({
  contextData,
  currentReport,
}) => {
  const [insights, setInsights] = React.useState<ReportInsight[]>([]);
  const [suggestions, setSuggestions] = React.useState<ReportSuggestion[]>([]);
  const [quickMetrics, setQuickMetrics] = React.useState<QuickMetric[]>([]);
  const [isLoading, setIsLoading] = React.useState(false);
  const [isGenerating, setIsGenerating] = React.useState(false);

  React.useEffect(() => {
    generateReportInsights();
  }, [contextData, currentReport]);

  const generateReportInsights = async () => {
    setIsLoading(true);
    try {
      // Simulate AI-powered report analysis
      await new Promise((resolve) => setTimeout(resolve, 1000));

      // Generate contextual insights
      const mockInsights: ReportInsight[] = [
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
          description:
            '35% of contacts have no interactions in the last 30 days',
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
          description:
            'Spike in contact additions on Tuesday - investigate source',
          severity: 'info',
          actionable: true,
        },
      ];

      // Generate suggestions
      const mockSuggestions: ReportSuggestion[] = [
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
          description:
            'Create filtered view of contacts with no recent activity',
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

      // Generate quick metrics
      const mockMetrics: QuickMetric[] = [
        {
          label: 'Total Contacts',
          value:
            contextData?.metadata?.metrics?.totalContacts?.toString() ||
            '1,247',
          change: 15,
          icon: Users,
        },
        {
          label: 'Active Companies',
          value:
            contextData?.metadata?.metrics?.activeCompanies?.toString() || '89',
          change: 8,
          icon: Building2,
        },
        {
          label: 'Engagement Rate',
          value:
            contextData?.metadata?.metrics?.engagementRate?.toString() || '67%',
          change: 12,
          icon: TrendingUp,
        },
      ];

      setInsights(mockInsights);
      setSuggestions(mockSuggestions);
      setQuickMetrics(mockMetrics);
    } catch (error) {
      logger.error('Failed to generate report insights:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const handleExecuteSuggestion = async (suggestion: ReportSuggestion) => {
    setIsGenerating(true);
    try {
      // Call appropriate API based on suggestion type
      const api = window.api as any;

      switch (suggestion.type) {
        case 'export':
          if (api && typeof api.exportReport === 'function') {
            await api.exportReport({
              reportId: currentReport?.id,
              format: 'pdf',
              includeInsights: true,
            });
          }
          break;
        case 'filter':
          // Apply filter logic
          logger.info('Applying filter:', suggestion.action);
          break;
        case 'schedule':
          if (api && typeof api.scheduleReport === 'function') {
            await api.scheduleReport({
              reportType: currentReport?.type,
              frequency: 'monthly',
              recipients: [],
            });
          }
          break;
        default:
          logger.info('Executing suggestion:', suggestion.action);
      }
    } catch (error) {
      logger.error('Failed to execute suggestion:', error);
    } finally {
      setIsGenerating(false);
    }
  };

  const getSeverityColor = (severity: string) => {
    switch (severity) {
      case 'error':
        return 'bg-[var(--color-error-100)] text-[var(--color-error-700)] dark:bg-[var(--color-error-600)]/20 dark:text-[var(--color-error-500)]';
      case 'warning':
        return 'bg-[var(--color-warning-100)] text-[var(--color-warning-600)] dark:bg-[var(--color-warning-600)]/20 dark:text-[var(--color-warning-500)]';
      case 'success':
        return 'bg-[var(--color-success-100)] text-[var(--color-success-600)] dark:bg-[var(--color-success-600)]/20 dark:text-[var(--color-success-500)]';
      case 'info':
        return 'bg-[var(--color-brand-100)] text-[var(--color-brand-700)] dark:bg-[var(--color-brand-900)]/20 dark:text-[var(--color-brand-300)]';
      default:
        return 'bg-[var(--color-gray-100)] text-[var(--color-gray-800)] dark:bg-[var(--color-gray-900)] dark:text-[var(--color-gray-200)]';
    }
  };

  const getSuggestionIcon = (type: string) => {
    switch (type) {
      case 'drill_down':
        return <Eye className="h-4 w-4" />;
      case 'export':
        return <Download className="h-4 w-4" />;
      case 'filter':
        return <Filter className="h-4 w-4" />;
      case 'schedule':
        return <Calendar className="h-4 w-4" />;
      default:
        return <Zap className="h-4 w-4" />;
    }
  };

  if (isLoading) {
    return (
      <div className="p-4 space-y-4">
        <div className="flex items-center gap-2 mb-4">
          <BarChart3 className="h-5 w-5" />
          <span className="font-medium">Report Insights</span>
        </div>
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="animate-pulse">
              <div className="h-20 bg-[var(--color-gray-200)] dark:bg-[var(--color-gray-700)] rounded-lg"></div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 space-y-4 overflow-y-auto">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <BarChart3 className="h-5 w-5" />
          <span className="font-medium">Report Insights</span>
        </div>
        <Button size="sm" variant="outline" onClick={generateReportInsights}>
          <RefreshCw className="h-4 w-4 mr-1" />
          Refresh
        </Button>
      </div>

      {/* Current Report Info */}
      {currentReport && (
        <Card>
          <CardContent className="p-3">
            <div className="text-sm">
              <div className="font-medium">{currentReport.name}</div>
              <div className="text-[var(--color-gray-600)] dark:text-[var(--color-gray-400)] text-xs">
                {currentReport.type} • Generated{' '}
                {new Date(currentReport.generatedAt).toLocaleDateString()}
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Quick Metrics */}
      <div className="space-y-3">
        <h3 className="text-sm font-medium text-[var(--color-gray-700)] dark:text-[var(--color-gray-300)]">
          Key Metrics
        </h3>
        <div className="grid grid-cols-1 gap-2">
          {quickMetrics.map((metric, index) => {
            const Icon = metric.icon;
            return (
              <Card key={index}>
                <CardContent className="p-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Icon className="h-4 w-4 text-[var(--color-gray-500)]" />
                      <span className="text-sm">{metric.label}</span>
                    </div>
                    <div className="text-right">
                      <div className="text-sm font-medium">{metric.value}</div>
                      {metric.change && (
                        <div
                          className={`text-xs flex items-center gap-1 ${
                            metric.change > 0
                              ? 'text-[var(--color-success-600)]'
                              : 'text-[var(--color-red-600)]'
                          }`}
                        >
                          <TrendingUp
                            className={`h-3 w-3 ${metric.change < 0 ? 'rotate-180' : ''}`}
                          />
                          {Math.abs(metric.change)}%
                        </div>
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </div>

      {/* AI Insights */}
      <div className="space-y-3">
        <h3 className="text-sm font-medium text-[var(--color-gray-700)] dark:text-[var(--color-gray-300)]">
          AI Insights
        </h3>
        {insights.map((insight) => (
          <Card key={insight.id} className="hover:shadow-sm transition-shadow">
            <CardContent className="p-3">
              <div className="flex items-start justify-between mb-2">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-medium">{insight.title}</span>
                  <Badge className={getSeverityColor(insight.severity)}>
                    {insight.type}
                  </Badge>
                </div>
                {insight.value && (
                  <span className="text-sm font-medium text-[var(--color-gray-900)] dark:text-[var(--color-gray-100)]">
                    {insight.value}
                  </span>
                )}
              </div>
              <p className="text-xs text-[var(--color-gray-600)] dark:text-[var(--color-gray-400)] mb-2">
                {insight.description}
              </p>
              {insight.actionable && (
                <div className="flex justify-end">
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-6 px-2 text-xs"
                  >
                    Take Action
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>
        ))}
      </div>

      {/* AI Suggestions */}
      <div className="space-y-3">
        <h3 className="text-sm font-medium text-[var(--color-gray-700)] dark:text-[var(--color-gray-300)]">
          Suggested Actions
        </h3>
        {suggestions.map((suggestion) => (
          <Card
            key={suggestion.id}
            className="hover:shadow-sm transition-shadow"
          >
            <CardContent className="p-3">
              <div className="flex items-start justify-between mb-2">
                <div className="flex items-center gap-2">
                  {getSuggestionIcon(suggestion.type)}
                  <span className="text-sm font-medium">
                    {suggestion.title}
                  </span>
                </div>
                <span className="text-xs text-[var(--color-gray-500)]">
                  {Math.round(suggestion.confidence * 100)}%
                </span>
              </div>
              <p className="text-xs text-[var(--color-gray-600)] dark:text-[var(--color-gray-400)] mb-3">
                {suggestion.description}
              </p>
              <div className="flex justify-between items-center">
                <span className="text-xs text-[var(--color-gray-500)]">
                  {suggestion.action}
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => handleExecuteSuggestion(suggestion)}
                  disabled={isGenerating}
                  className="h-6 px-2 text-xs"
                >
                  Execute
                </Button>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Date Range Info */}
      {contextData?.metadata?.dateRange && (
        <Card>
          <CardContent className="p-3">
            <div className="flex items-center gap-2 text-xs text-[var(--color-gray-600)] dark:text-[var(--color-gray-400)]">
              <Calendar className="h-3 w-3" />
              <span>
                {contextData.metadata.dateRange.start.toLocaleDateString()} -
                {contextData.metadata.dateRange.end.toLocaleDateString()}
              </span>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
};

export default ReportInsightsPanel;
