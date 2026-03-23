// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { logger } from '../../../utils/logger';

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
    dateRange?: {
      start: Date;
      end: Date;
    };
  };
}

export const useReportInsights = (
  contextData?: ReportContextData,
  currentReport?: any
) => {
  const [insights, setInsights] = React.useState<ReportInsight[]>([]);
  const [suggestions, setSuggestions] = React.useState<ReportSuggestion[]>([]);
  const [quickMetrics, setQuickMetrics] = React.useState<QuickMetric[]>([]);
  const [isLoading, setIsLoading] = React.useState(false);
  const [isGenerating, setIsGenerating] = React.useState(false);

  const generateInsights = React.useCallback(async () => {
    setIsLoading(true);
    try {
      // Import the generator to avoid circular dependencies
      const {
        generateMockInsights,
        generateMockSuggestions,
        generateQuickMetrics,
      } = await import('../panels/utils/insightsGenerator');

      await new Promise((resolve) => setTimeout(resolve, 1000));

      setInsights(generateMockInsights());
      setSuggestions(generateMockSuggestions());
      setQuickMetrics(generateQuickMetrics(contextData));
    } catch (error) {
      logger.error('Failed to generate report insights:', error as Error);
    } finally {
      setIsLoading(false);
    }
  }, [contextData]);

  React.useEffect(() => {
    generateInsights();
  }, [generateInsights]);

  const handleExportSuggestion = React.useCallback(
    async (api: any) => {
      if (api && typeof api.exportReport === 'function') {
        await api.exportReport({
          reportId: currentReport?.id,
          format: 'pdf',
          includeInsights: true,
        });
      }
    },
    [currentReport]
  );

  const handleScheduleSuggestion = React.useCallback(
    async (api: any) => {
      if (api && typeof api.scheduleReport === 'function') {
        await api.scheduleReport({
          reportType: currentReport?.type,
          frequency: 'monthly',
          recipients: [],
        });
      }
    },
    [currentReport]
  );

  const executeSuggestion = React.useCallback(
    async (suggestion: ReportSuggestion) => {
      setIsGenerating(true);
      try {
        const api = window.kg as any;

        switch (suggestion.type) {
          case 'export':
            await handleExportSuggestion(api);
            break;
          case 'filter':
            logger.info('Applying filter:', { action: suggestion.action });
            break;
          case 'schedule':
            await handleScheduleSuggestion(api);
            break;
          default:
            logger.info('Executing suggestion:', { action: suggestion.action });
        }
      } catch (error) {
        logger.error('Failed to execute suggestion:', error as Error);
      } finally {
        setIsGenerating(false);
      }
    },
    [handleExportSuggestion, handleScheduleSuggestion]
  );

  return {
    insights,
    suggestions,
    quickMetrics,
    isLoading,
    isGenerating,
    generateInsights,
    executeSuggestion,
  };
};
