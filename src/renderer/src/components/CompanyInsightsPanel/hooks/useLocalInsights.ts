// SPDX-License-Identifier: EUPL-1.2
 
import { useMemo } from 'react';
import type { CompanyInsight } from '../types';

interface UseLocalInsightsParams {
  companyName: string;
  contacts: any[];
  observations: any[];
  relationships: any[];
}

export const useLocalInsights = ({
  companyName,
  contacts,
  observations,
  relationships,
}: UseLocalInsightsParams): CompanyInsight[] => {
  return useMemo(() => {
    const insights: CompanyInsight[] = [];

    // Contact-based insights
    if (contacts.length === 0) {
      insights.push({
        type: 'opportunity',
        title: 'No Contacts Found',
        description:
          'Consider adding key contacts from this company to strengthen your relationship network.',
        confidence: 1.0,
        priority: 'high',
        actionable: true,
        source: 'contact_analysis',
        timestamp: new Date().toISOString(),
      });
    } else if (contacts.length === 1) {
      insights.push({
        type: 'recommendation',
        title: 'Single Point of Contact',
        description: `You only have one contact (${contacts[0].first_name} ${contacts[0].last_name}). Consider expanding your network within this company.`,
        confidence: 0.9,
        priority: 'medium',
        actionable: true,
        source: 'contact_analysis',
        timestamp: new Date().toISOString(),
      });
    } else if (contacts.length >= 5) {
      insights.push({
        type: 'opportunity',
        title: 'Strong Network Presence',
        description: `You have ${contacts.length} contacts at ${companyName}. This is a strong foundation for business opportunities.`,
        confidence: 0.8,
        priority: 'low',
        actionable: false,
        source: 'contact_analysis',
        timestamp: new Date().toISOString(),
      });
    }

    // Leadership insights
    const leaders = contacts.filter(
      (c) =>
        c.job_title?.toLowerCase().includes('ceo') ||
        c.job_title?.toLowerCase().includes('cto') ||
        c.job_title?.toLowerCase().includes('president') ||
        c.job_title?.toLowerCase().includes('director')
    );

    if (leaders.length > 0) {
      insights.push({
        type: 'opportunity',
        title: 'Leadership Connections',
        description: `You have connections with ${leaders.length} leadership-level contact(s) at ${companyName}.`,
        confidence: 0.9,
        priority: 'high',
        actionable: true,
        source: 'leadership_analysis',
        timestamp: new Date().toISOString(),
        metadata: {
          leaders: leaders.map(
            (l) => `${l.first_name} ${l.last_name} (${l.job_title})`
          ),
        },
      });
    }

    // Knowledge graph insights
    if (observations.length > 0) {
      const financialObs = observations.filter(
        (o) => o.category === 'financial'
      );
      if (financialObs.length > 0) {
        insights.push({
          type: 'trend',
          title: 'Financial Information Available',
          description: `You have ${financialObs.length} financial observation(s) about ${companyName}. Consider leveraging this for business discussions.`,
          confidence: 0.7,
          priority: 'medium',
          actionable: true,
          source: 'knowledge_analysis',
          timestamp: new Date().toISOString(),
        });
      }

      const recentObs = observations.filter(
        (o) =>
          new Date(o.created_at) >
          new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)
      );

      if (recentObs.length === 0 && observations.length > 0) {
        insights.push({
          type: 'recommendation',
          title: 'Update Company Information',
          description:
            'Your knowledge about this company might be outdated. Consider refreshing company insights.',
          confidence: 0.6,
          priority: 'low',
          actionable: true,
          source: 'freshness_analysis',
          timestamp: new Date().toISOString(),
        });
      }
    }

    // Relationship insights
    if (relationships.length > 0) {
      const strongRelations = relationships.filter((r) => r.strength > 0.7);
      if (strongRelations.length > 0) {
        insights.push({
          type: 'opportunity',
          title: 'Strong Business Relationships',
          description: `${strongRelations.length} strong relationship(s) identified. These could be leveraged for introductions or partnerships.`,
          confidence: 0.8,
          priority: 'medium',
          actionable: true,
          source: 'relationship_analysis',
          timestamp: new Date().toISOString(),
        });
      }
    }

    return insights.slice(0, 8);
  }, [companyName, contacts, observations, relationships]);
};
