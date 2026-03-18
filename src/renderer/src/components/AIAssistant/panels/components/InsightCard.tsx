// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Card, CardContent, Badge, Button } from '../../../../ui';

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

interface InsightCardProps {
  insight: ReportInsight;
}

const getSeverityColor = (severity: string): string => {
  switch (severity) {
    case 'error':
      return 'bg-error-50 text-error-700 dark:bg-error-600/20 dark:text-error-500';
    case 'warning':
      return 'bg-warning-50 text-warning-600 dark:bg-warning-800/30 dark:text-warning-400';
    case 'success':
      return 'bg-success-50 text-success-600 dark:bg-success-600/20 dark:text-success-400';
    case 'info':
      return 'bg-info-50 text-info-700 dark:bg-info-700/20 dark:text-info-400';
    default:
      return 'bg-muted text-muted-foreground';
  }
};

export const InsightCard: React.FC<InsightCardProps> = ({ insight }) => (
  <Card className="hover:shadow-sm transition-shadow">
    <CardContent className="p-3">
      <div className="flex items-start justify-between mb-2">
        <div className="flex items-center gap-2">
          <span className="text-sm font-medium">{insight.title}</span>
          <Badge className={getSeverityColor(insight.severity)}>
            {insight.type}
          </Badge>
        </div>
        {insight.value && (
          <span className="text-sm font-medium text-foreground">
            {insight.value}
          </span>
        )}
      </div>
      <p className="text-xs text-muted-foreground mb-2">
        {insight.description}
      </p>
      {insight.actionable && (
        <div className="flex justify-end">
          <Button size="sm" variant="outline" className="h-6 px-2 text-xs">
            Take Action
          </Button>
        </div>
      )}
    </CardContent>
  </Card>
);
