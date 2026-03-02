// SPDX-License-Identifier: EUPL-1.2
import React, { useEffect } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Alert, AlertDescription } from '../ui';
import { LoadingState } from './CompanyInsightsPanel/components/LoadingState';
import { MetricsCard } from './CompanyInsightsPanel/components/MetricsCard';
import { NetworkAnalysisCard } from './CompanyInsightsPanel/components/NetworkAnalysisCard';
import { InsightsCard } from './CompanyInsightsPanel/components/InsightsCard';
import { RecommendedActionsCard } from './CompanyInsightsPanel/components/RecommendedActionsCard';
import { useLocalInsights } from './CompanyInsightsPanel/hooks/useLocalInsights';
import { useNetworkAnalysis } from './CompanyInsightsPanel/hooks/useNetworkAnalysis';
import { useCompanyMetrics } from './CompanyInsightsPanel/hooks/useCompanyMetrics';
import { useCompanyInsights } from './CompanyInsightsPanel/hooks/useCompanyInsights';
import type { CompanyInsightsPanelProps } from './CompanyInsightsPanel/types';

const CompanyInsightsPanel: React.FC<CompanyInsightsPanelProps> = ({
  companyName,
  entityId,
  contacts,
  observations,
  relationships,
}) => {
  const localInsights = useLocalInsights({
    companyName,
    contacts,
    observations,
    relationships,
  });
  const networkAnalysis = useNetworkAnalysis({ entityId, relationships });
  const metrics = useCompanyMetrics({ contacts, observations, relationships });

  const { insights, loading, error, generateInsights } = useCompanyInsights({
    companyName,
    contacts,
    observations,
    relationships,
    localInsights,
  });

  useEffect(() => {
    generateInsights();
  }, [generateInsights]);

  if (loading) {
    return <LoadingState />;
  }

  return (
    <div className="space-y-6">
      {error && (
        <Alert variant="destructive">
          <AlertTriangle className="h-4 w-4" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <MetricsCard metrics={metrics} />

      {networkAnalysis && (
        <NetworkAnalysisCard networkAnalysis={networkAnalysis} />
      )}

      {insights.length > 0 && <InsightsCard insights={insights} />}

      <RecommendedActionsCard
        companyName={companyName}
        contacts={contacts}
        observations={observations}
        insights={insights}
      />
    </div>
  );
};

export default CompanyInsightsPanel;
