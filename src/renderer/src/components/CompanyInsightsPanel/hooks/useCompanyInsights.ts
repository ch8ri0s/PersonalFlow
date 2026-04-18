// SPDX-License-Identifier: EUPL-1.2
import { useState, useCallback } from 'react';
import { logger } from '../../../utils/logger';
import type { CompanyInsight } from '../types';
import { intelligenceDirectClient } from '../../../ipc/clients';

interface UseCompanyInsightsParams {
  companyName: string;
  contacts: any[];
  observations: any[];
  relationships: any[];
  localInsights: CompanyInsight[];
}

interface UseCompanyInsightsReturn {
  insights: CompanyInsight[];
  loading: boolean;
  error: string | null;
  generateInsights: () => Promise<void>;
}

export const useCompanyInsights = ({
  companyName,
  contacts,
  observations,
  relationships,
  localInsights,
}: UseCompanyInsightsParams): UseCompanyInsightsReturn => {
  const [insights, setInsights] = useState<CompanyInsight[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const generateInsights = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      let aiInsights: CompanyInsight[] = [];
      try {
        const aiResult = (await intelligenceDirectClient.generateText(
          `Analyze company insights for ${companyName} based on contacts and relationships`,
          {
            context: {
              companyName,
              contacts,
              observations,
              relationships,
            },
            format: 'company_insights',
          }
        )) as any;

        if (aiResult?.success && aiResult.data) {
          aiInsights = aiResult.data.insights || [];
        }
      } catch {
        logger.info('AI insights not available, using local analysis');
      }

      const allInsights = [...localInsights, ...aiInsights];
      setInsights(allInsights);
    } catch (err) {
      logger.error('Error generating insights:', { error: err });
      setError('Failed to generate insights');
    } finally {
      setLoading(false);
    }
  }, [companyName, contacts, observations, relationships, localInsights]);

  return { insights, loading, error, generateInsights };
};
