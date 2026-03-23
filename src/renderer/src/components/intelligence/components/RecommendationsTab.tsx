// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { CheckCircle } from 'lucide-react';
import {
  Card,
  CardContent,
  TabsContent,
  ScrollArea,
  Badge,
  Separator,
  Button,
} from '../../../ui';
import { getPriorityColor } from '../utils/healthDashboardHelpers';

interface Recommendation {
  priority: 'high' | 'medium' | 'low';
  category: 'engagement' | 'growth' | 'diversity' | 'maintenance';
  title: string;
  description: string;
  impact_estimate: string;
  effort_level: 'low' | 'medium' | 'high';
  action_items: string[];
}

interface RecommendationsTabProps {
  recommendations: Recommendation[];
  onActionClick?: (action: string, context: Recommendation) => void;
}

const EmptyRecommendations: React.FC = () => (
  <Card>
    <CardContent className="flex items-center justify-center py-12">
      <div className="text-center space-y-3">
        <CheckCircle className="h-12 w-12 text-success-600 mx-auto" />
        <div>
          <h3 className="text-lg font-medium text-success-700">
            Great Network Health!
          </h3>
          <p className="text-sm text-muted-foreground">
            No immediate action items. Keep up the great work!
          </p>
        </div>
      </div>
    </CardContent>
  </Card>
);

const RecommendationCard: React.FC<{
  recommendation: Recommendation;
  onActionClick?: (action: string, context: Recommendation) => void;
}> = ({ recommendation, onActionClick }) => (
  <Card className="hover:shadow-md transition-shadow">
    <CardContent className="p-6">
      <div className="flex items-start justify-between mb-4">
        <div className="flex-1">
          <div className="flex items-center gap-2 mb-2">
            <Badge className={getPriorityColor(recommendation.priority)}>
              {recommendation.priority} priority
            </Badge>
            <Badge variant="outline">{recommendation.category}</Badge>
            <Badge variant="outline">
              {recommendation.effort_level} effort
            </Badge>
          </div>
          <h4 className="font-semibold text-lg mb-2">{recommendation.title}</h4>
          <p className="text-sm text-muted-foreground mb-3">
            {recommendation.description}
          </p>
          <div className="text-sm text-info-600 bg-info-50 p-2 rounded border">
            <strong>Expected Impact:</strong> {recommendation.impact_estimate}
          </div>
        </div>
      </div>

      <Separator className="my-4" />

      <div className="space-y-3">
        <h5 className="font-medium text-sm">Action Items:</h5>
        <ul className="space-y-2">
          {recommendation.action_items.map((item, itemIndex) => (
            <li key={itemIndex} className="flex items-start gap-2 text-sm">
              <div className="w-2 h-2 rounded-full bg-primary mt-2 shrink-0" />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="flex justify-end mt-4">
        <Button
          onClick={() =>
            onActionClick?.(recommendation.category, recommendation)
          }
        >
          Take Action
        </Button>
      </div>
    </CardContent>
  </Card>
);

export const RecommendationsTab: React.FC<RecommendationsTabProps> = ({
  recommendations,
  onActionClick,
}) => {
  return (
    <TabsContent value="recommendations" className="space-y-4">
      <ScrollArea className="h-96">
        <div className="space-y-4">
          {recommendations.length === 0 ? (
            <EmptyRecommendations />
          ) : (
            recommendations.map((recommendation, index) => (
              <RecommendationCard
                key={index}
                recommendation={recommendation}
                onActionClick={onActionClick}
              />
            ))
          )}
        </div>
      </ScrollArea>
    </TabsContent>
  );
};
