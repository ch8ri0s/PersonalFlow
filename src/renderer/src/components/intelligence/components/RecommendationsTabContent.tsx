// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Tags, Plus, Check } from 'lucide-react';
import { Badge, Button } from '../../ui';
import { useTranslation } from '../../../hooks/useTranslation';
import { getCategoryIcon, getConfidenceColor } from '../utils/tagHelpers';
import type { TagRecommendation } from '../TagRecommendationPanel.types';

interface RecommendationsTabContentProps {
  recommendations: TagRecommendation[];
  selectedTags: string[];
  onTagToggle: (tagName: string) => void;
}

export const RecommendationsTabContent: React.FC<
  RecommendationsTabContentProps
> = ({ recommendations, selectedTags, onTagToggle }) => {
  const { tIntelligence } = useTranslation();

  if (recommendations.length === 0) {
    return (
      <div className="text-center py-8">
        <Tags className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
        <h3 className="text-lg font-medium mb-2">
          {tIntelligence('tagging.noSuggestions')}
        </h3>
        <p className="text-muted-foreground text-sm">
          {tIntelligence('tagging.adjustFilters')}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {recommendations.map((recommendation) => (
        <div
          key={recommendation.id}
          className="border rounded-lg p-4 space-y-3 hover:bg-muted/50 transition-colors"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-2">
                {getCategoryIcon(recommendation.category)}
                <span className="font-medium">{recommendation.name}</span>
              </div>
              <Badge variant="outline" className="text-xs">
                {recommendation.category}
              </Badge>
              <Badge
                className={`text-xs ${getConfidenceColor(recommendation.confidence_score)}`}
              >
                {tIntelligence('tagging.confidencePercent', {
                  value: (recommendation.confidence_score * 100).toFixed(0),
                })}
              </Badge>
            </div>

            <Button
              size="sm"
              variant={
                selectedTags.includes(recommendation.name)
                  ? 'default'
                  : 'outline'
              }
              onClick={() => onTagToggle(recommendation.name)}
            >
              {selectedTags.includes(recommendation.name) ? (
                <>
                  <Check className="h-4 w-4 mr-1" />
                  {tIntelligence('tagging.added')}
                </>
              ) : (
                <>
                  <Plus className="h-4 w-4 mr-1" />
                  {tIntelligence('add')}
                </>
              )}
            </Button>
          </div>

          {/* Reasoning */}
          <div className="space-y-2">
            <div className="text-sm text-muted-foreground">
              <strong>{tIntelligence('tagging.whySuggested')}:</strong>{' '}
              {recommendation.reasoning.source.replace('_', ' ')}
            </div>

            {recommendation.reasoning.evidence.length > 0 && (
              <div className="text-sm">
                <strong>{tIntelligence('tagging.evidence')}:</strong>
                <ul className="list-disc list-inside mt-1 space-y-1">
                  {recommendation.reasoning.evidence
                    .slice(0, 2)
                    .map((evidence) => (
                      <li key={evidence} className="text-muted-foreground">
                        {evidence}
                      </li>
                    ))}
                </ul>
              </div>
            )}

            {recommendation.suggested_context && (
              <div className="text-sm bg-info-50 p-2 rounded border border-info-200">
                <strong>{tIntelligence('tagging.context')}:</strong>{' '}
                {recommendation.suggested_context}
              </div>
            )}
          </div>

          {/* Usage Stats */}
          {recommendation.usage_stats && (
            <div className="flex gap-4 text-xs text-muted-foreground border-t pt-2">
              <span>
                {tIntelligence('tagging.usedByContacts', {
                  count: recommendation.usage_stats.total_contacts,
                })}
              </span>
              {recommendation.usage_stats.trend !== 'stable' && (
                <span
                  className={
                    recommendation.usage_stats.trend === 'rising'
                      ? 'text-success-600'
                      : 'text-error-600'
                  }
                >
                  {recommendation.usage_stats.trend === 'rising'
                    ? tIntelligence('tagging.trendingUp')
                    : tIntelligence('tagging.declining')}
                </span>
              )}
            </div>
          )}

          {/* Related Contacts */}
          {recommendation.reasoning.related_contacts &&
            recommendation.reasoning.related_contacts.length > 0 && (
              <div>
                <div className="text-sm font-medium mb-1">
                  {tIntelligence('tagging.alsoTagged')}:
                </div>
                <div className="flex gap-1 flex-wrap">
                  {recommendation.reasoning.related_contacts
                    .slice(0, 3)
                    .map((contact) => (
                      <Badge
                        key={contact.id}
                        variant="outline"
                        className="text-xs"
                      >
                        {contact.name}
                      </Badge>
                    ))}
                  {recommendation.reasoning.related_contacts.length > 3 && (
                    <Badge variant="outline" className="text-xs">
                      {tIntelligence('tagging.moreContacts', {
                        count:
                          recommendation.reasoning.related_contacts.length - 3,
                      })}
                    </Badge>
                  )}
                </div>
              </div>
            )}
        </div>
      ))}
    </div>
  );
};
