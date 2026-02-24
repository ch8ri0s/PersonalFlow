// SPDX-License-Identifier: EUPL-1.2
import { useMemo } from 'react';
import type { CompanyMetrics } from '../types';

interface UseCompanyMetricsParams {
  contacts: any[];
  observations: any[];
  relationships: any[];
}

export const useCompanyMetrics = ({
  contacts,
  observations,
  relationships,
}: UseCompanyMetricsParams): CompanyMetrics => {
  return useMemo(() => {
    let engagementScore = 0;
    engagementScore += Math.min(contacts.length * 20, 60);
    engagementScore += Math.min(observations.length * 5, 25);
    engagementScore += Math.min(relationships.length * 10, 15);

    const relationshipDepth =
      relationships.length > 0
        ? relationships.reduce((sum, rel) => sum + rel.strength, 0) /
          relationships.length
        : 0;

    let completenessFactors = 0;
    const totalFactors = 5;

    if (contacts.length > 0) completenessFactors++;
    if (observations.length > 0) completenessFactors++;
    if (relationships.length > 0) completenessFactors++;
    if (contacts.some((c) => c.email)) completenessFactors++;
    if (observations.some((o) => o.category === 'website'))
      completenessFactors++;

    const dataCompleteness = (completenessFactors / totalFactors) * 100;

    const lastInteraction =
      contacts.length > 0
        ? Math.max(...contacts.map((c) => new Date(c.updated_at).getTime()))
        : 0;

    return {
      engagementScore: Math.min(engagementScore, 100),
      relationshipDepth: relationshipDepth * 100,
      dataCompleteness,
      lastInteraction: new Date(lastInteraction).toISOString(),
      totalInteractions: contacts.length + observations.length,
    };
  }, [contacts, observations, relationships]);
};
