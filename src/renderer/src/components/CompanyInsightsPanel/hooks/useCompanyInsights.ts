// SPDX-License-Identifier: EUPL-1.2
import { useState, useCallback } from 'react';
import type { CompanyInsight } from '../types';

interface UseCompanyInsightsParams {
  localInsights: CompanyInsight[];
}

interface UseCompanyInsightsReturn {
  insights: CompanyInsight[];
  loading: boolean;
  error: string | null;
  generateInsights: () => Promise<void>;
}

/**
 * Insights shown by the company panel: the locally computed ones. There is no
 * AI source: the `kg:intelligence:generateText` channel it once asked never
 * worked (DW-1252) and was retired, so the panel always fell back to these.
 */
export const useCompanyInsights = ({
  localInsights,
}: UseCompanyInsightsParams): UseCompanyInsightsReturn => {
  const [insights, setInsights] = useState<CompanyInsight[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const generateInsights = useCallback(async () => {
    setLoading(true);
    setError(null);
    setInsights([...localInsights]);
    setLoading(false);
  }, [localInsights]);

  return { insights, loading, error, generateInsights };
};
