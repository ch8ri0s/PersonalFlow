// SPDX-License-Identifier: EUPL-1.2
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Button,
  ScrollArea,
  Progress,
} from '../ui';
import { Users, MessageCircle, RefreshCw, Lightbulb } from 'lucide-react';
import { LoadingSpinner } from '../LoadingSpinner';
import { useConnectionRecommendations } from '../../hooks/intelligence/useConnectionRecommendations';
import { RecommendationCard } from './components/RecommendationCard';
import { EngagementSuggestionsTab } from './components/EngagementSuggestionsTab';
import type { RecommendationAction } from './types/connectionRecommendationTypes';

interface ConnectionRecommendationsPanelProps {
  contactId?: string;
  limit?: number;
  showEngagementSuggestions?: boolean;
  className?: string;
  onContactSelect?: (contactId: string) => void;
  onRecommendationAction?: (
    recommendationId: string,
    action: RecommendationAction
  ) => void;
}

export const ConnectionRecommendationsPanel: React.FC<
  ConnectionRecommendationsPanelProps
> = ({
  contactId,
  limit = 10,
  showEngagementSuggestions = true,
  className,
  onContactSelect,
  onRecommendationAction,
}) => {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState<'recommendations' | 'engagement'>(
    'recommendations'
  );

  const {
    recommendations,
    engagementSuggestions,
    isLoading,
    error,
    fetchRecommendations,
    handleRecommendationAction,
  } = useConnectionRecommendations({
    contactId,
    limit,
    showEngagementSuggestions,
    onRecommendationAction,
  });

  if (isLoading) {
    return (
      <Card className={className}>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Lightbulb className="h-5 w-5" />
            {t('intelligence.recommendations.title')}
          </CardTitle>
        </CardHeader>
        <CardContent className="flex items-center justify-center h-64">
          <div className="text-center space-y-4">
            <LoadingSpinner size="md" centered={false} />
            <p className="text-sm text-muted-foreground">
              {t('intelligence.recommendations.analyzing')}
            </p>
            <Progress value={66} className="w-48" />
          </div>
        </CardContent>
      </Card>
    );
  }

  if (error) {
    return (
      <Card className={className}>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-error-600">
            <Lightbulb className="h-5 w-5" />
            {t('intelligence.recommendations.errorTitle')}
          </CardTitle>
        </CardHeader>
        <CardContent className="text-center space-y-4">
          <p className="text-sm text-muted-foreground">{error}</p>
          <Button onClick={fetchRecommendations} variant="outline">
            <RefreshCw className="h-4 w-4 mr-2" />
            {t('intelligence.recommendations.retry')}
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className={className}>
      <CardHeader className="space-y-4">
        <div className="flex items-center justify-between">
          <CardTitle className="flex items-center gap-2">
            <Lightbulb className="h-5 w-5" />
            {t('intelligence.recommendations.title')}
          </CardTitle>
          <Button onClick={fetchRecommendations} variant="outline" size="sm">
            <RefreshCw className="h-4 w-4 mr-2" />
            {t('intelligence.recommendations.refresh')}
          </Button>
        </div>

        {/* Tab Navigation */}
        {showEngagementSuggestions && (
          <div className="flex space-x-1 bg-muted p-1 rounded-lg">
            <Button
              variant={activeTab === 'recommendations' ? 'default' : 'ghost'}
              size="sm"
              className="flex-1"
              onClick={() => setActiveTab('recommendations')}
            >
              <Users className="h-4 w-4 mr-2" />
              {t('intelligence.recommendations.newConnections', {
                count: recommendations.length,
              })}
            </Button>
            <Button
              variant={activeTab === 'engagement' ? 'default' : 'ghost'}
              size="sm"
              className="flex-1"
              onClick={() => setActiveTab('engagement')}
            >
              <MessageCircle className="h-4 w-4 mr-2" />
              {t('intelligence.recommendations.followUps', {
                count: engagementSuggestions.length,
              })}
            </Button>
          </div>
        )}
      </CardHeader>

      <CardContent className="p-0">
        <ScrollArea className="h-96 px-6 pb-6">
          {activeTab === 'recommendations' ? (
            <div className="space-y-4">
              {recommendations.length === 0 ? (
                <div className="text-center py-8">
                  <Users className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
                  <h3 className="text-lg font-medium mb-2">
                    {t('intelligence.recommendations.noRecommendations')}
                  </h3>
                  <p className="text-muted-foreground text-sm">
                    {t('intelligence.recommendations.noRecommendationsDesc')}
                  </p>
                </div>
              ) : (
                recommendations.map((recommendation) => (
                  <RecommendationCard
                    key={recommendation.id}
                    recommendation={recommendation}
                    onContactSelect={onContactSelect}
                    onAction={handleRecommendationAction}
                  />
                ))
              )}
            </div>
          ) : (
            <EngagementSuggestionsTab
              suggestions={engagementSuggestions}
              onContactSelect={onContactSelect}
            />
          )}
        </ScrollArea>
      </CardContent>
    </Card>
  );
};

export default ConnectionRecommendationsPanel;
