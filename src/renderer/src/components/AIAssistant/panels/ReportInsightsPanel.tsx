// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { BarChart3, RefreshCw, Calendar } from 'lucide-react';
import { Button, Card, CardContent } from '../../../ui';
import type { Report } from '../../../types/aiContext';
import { useReportInsights } from '../hooks/useReportInsights';
import { QuickMetricsSection } from './components/QuickMetricsSection';
import { InsightCard } from './components/InsightCard';
import { SuggestionCard } from './components/SuggestionCard';

interface ReportContextData {
  metadata?: {
    metrics?: {
      totalContacts?: number;
      activeCompanies?: number;
      engagementRate?: number;
    };
    dateRange?: {
      start: Date;
      end: Date;
    };
  };
}

interface ReportInsightsPanelProps {
  contextData?: ReportContextData;
  currentReport?: Report;
}

const LoadingSkeleton: React.FC = () => (
  <div className="p-4 space-y-4">
    <div className="flex items-center gap-2 mb-4">
      <BarChart3 className="h-5 w-5" />
      <span className="font-medium">Report Insights</span>
    </div>
    <div className="space-y-3">
      {[1, 2, 3].map((i) => (
        <div key={`skeleton-${i}`} className="animate-pulse">
          <div className="h-20 bg-muted rounded-lg"></div>
        </div>
      ))}
    </div>
  </div>
);

const CurrentReportCard: React.FC<{ report: Report }> = ({ report }) => (
  <Card>
    <CardContent className="p-3">
      <div className="text-sm">
        <div className="font-medium">{report.name}</div>
        <div className="text-muted-foreground text-xs">
          {report.type} • Generated{' '}
          {new Date(report.generatedAt).toLocaleDateString()}
        </div>
      </div>
    </CardContent>
  </Card>
);

const DateRangeCard: React.FC<{ dateRange: { start: Date; end: Date } }> = ({
  dateRange,
}) => (
  <Card>
    <CardContent className="p-3">
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <Calendar className="h-3 w-3" />
        <span>
          {dateRange.start.toLocaleDateString()} -{' '}
          {dateRange.end.toLocaleDateString()}
        </span>
      </div>
    </CardContent>
  </Card>
);

const ReportInsightsPanel: React.FC<ReportInsightsPanelProps> = ({
  contextData,
  currentReport,
}) => {
  const {
    insights,
    suggestions,
    quickMetrics,
    isLoading,
    isGenerating,
    generateInsights,
    executeSuggestion,
  } = useReportInsights(contextData, currentReport);

  if (isLoading) {
    return <LoadingSkeleton />;
  }

  return (
    <div className="p-4 space-y-4 overflow-y-auto">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <BarChart3 className="h-5 w-5" />
          <span className="font-medium">Report Insights</span>
        </div>
        <Button size="sm" variant="outline" onClick={generateInsights}>
          <RefreshCw className="h-4 w-4 mr-1" />
          Refresh
        </Button>
      </div>

      {/* Current Report Info */}
      {currentReport && <CurrentReportCard report={currentReport} />}

      {/* Quick Metrics */}
      <QuickMetricsSection metrics={quickMetrics} />

      {/* AI Insights */}
      <div className="space-y-3">
        <h3 className="text-sm font-medium text-foreground">AI Insights</h3>
        {insights.map((insight) => (
          <InsightCard key={insight.id} insight={insight} />
        ))}
      </div>

      {/* AI Suggestions */}
      <div className="space-y-3">
        <h3 className="text-sm font-medium text-foreground">
          Suggested Actions
        </h3>
        {suggestions.map((suggestion) => (
          <SuggestionCard
            key={suggestion.id}
            suggestion={suggestion}
            onExecute={executeSuggestion}
            isGenerating={isGenerating}
          />
        ))}
      </div>

      {/* Date Range Info */}
      {contextData?.metadata?.dateRange && (
        <DateRangeCard dateRange={contextData.metadata.dateRange} />
      )}
    </div>
  );
};

export default ReportInsightsPanel;
