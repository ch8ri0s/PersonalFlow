// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import {
  Brain,
  Target,
  AlertTriangle,
  TrendingUp,
  Lightbulb,
  Zap,
  ArrowRight,
} from 'lucide-react';
import { cn } from '../../../utils/cn';
import { Card, CardContent, CardHeader, CardTitle } from '../../../ui';
import { Badge, Button } from '../../../ui';
import type { CompanyInsight } from '../types';
import { getInsightColor, getPriorityBadgeColor } from '../utils';

interface InsightsCardProps {
  insights: CompanyInsight[];
}

const getInsightIcon = (type: CompanyInsight['type']) => {
  switch (type) {
    case 'opportunity':
      return <Target className="h-4 w-4" />;
    case 'risk':
      return <AlertTriangle className="h-4 w-4" />;
    case 'trend':
      return <TrendingUp className="h-4 w-4" />;
    case 'recommendation':
      return <Lightbulb className="h-4 w-4" />;
  }
};

export const InsightsCard: React.FC<InsightsCardProps> = ({ insights }) => {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Brain className="h-5 w-5" />
          Smart Insights
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="space-y-3">
          {insights.map((insight) => (
            <div
              key={`${insight.type}-${insight.title}`}
              className={cn(
                'p-4 rounded-lg border text-sm',
                getInsightColor(insight.type, insight.priority)
              )}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3 flex-1">
                  {getInsightIcon(insight.type)}
                  <div className="flex-1">
                    <div className="flex items-center gap-2 mb-1">
                      <span className="font-medium">{insight.title}</span>
                      <Badge
                        variant="outline"
                        className={cn(
                          'text-xs',
                          getPriorityBadgeColor(insight.priority)
                        )}
                      >
                        {insight.priority}
                      </Badge>
                    </div>
                    <p className="text-muted-foreground mb-2">
                      {insight.description}
                    </p>
                    <div className="flex items-center gap-4 text-xs text-muted-foreground">
                      <span>
                        Confidence: {Math.round(insight.confidence * 100)}%
                      </span>
                      <span>Source: {insight.source.replace(/_/g, ' ')}</span>
                      {insight.actionable && (
                        <Badge variant="outline" className="text-xs">
                          <Zap className="h-3 w-3 mr-1" />
                          Actionable
                        </Badge>
                      )}
                    </div>
                  </div>
                </div>
                {insight.actionable && (
                  <Button variant="ghost" size="sm" className="h-8 w-8 p-0">
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
};
