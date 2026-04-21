// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { BarChart3, TrendingUp, TrendingDown, Activity } from 'lucide-react';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  TabsContent,
} from '../../../ui';
import { getTrendDisplay } from '../utils/healthDashboardHelpers';

interface TrendChange {
  metric: string;
  change: number;
  direction: 'up' | 'down' | 'stable';
  significance: 'major' | 'minor' | 'negligible';
}

interface TrendsTabProps {
  trends: {
    period: 'week' | 'month' | 'quarter';
    changes: TrendChange[];
  };
}

const TrendChangeItem: React.FC<{ change: TrendChange }> = ({ change }) => {
  const trendDisplay = getTrendDisplay(change.direction, change.significance);
  const TrendIcon =
    trendDisplay.iconType === 'up'
      ? TrendingUp
      : trendDisplay.iconType === 'down'
        ? TrendingDown
        : Activity;

  return (
    <div className="flex items-center justify-between p-3 border rounded">
      <div className="flex items-center gap-3">
        <TrendIcon className={`h-4 w-4 ${trendDisplay.color}`} />
        <div>
          <div className="font-medium text-sm">
            {change.metric.replace('_', ' ').toUpperCase()}
          </div>
          <div className="text-xs text-muted-foreground">
            {change.significance} change
          </div>
        </div>
      </div>
      <div className={`text-lg font-bold ${trendDisplay.color}`}>
        {change.change > 0 ? '+' : ''}
        {change.change.toFixed(1)}%
      </div>
    </div>
  );
};

export const TrendsTab: React.FC<TrendsTabProps> = ({ trends }) => {
  if (trends.changes.length === 0) {
    return (
      <TabsContent value="trends" className="space-y-4">
        <Card>
          <CardContent className="flex items-center justify-center py-12">
            <div className="text-center space-y-3">
              <Activity className="h-12 w-12 text-muted-foreground mx-auto" />
              <p className="text-sm text-muted-foreground">
                No trend data available yet
              </p>
            </div>
          </CardContent>
        </Card>
      </TabsContent>
    );
  }

  return (
    <TabsContent value="trends" className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg flex items-center gap-2">
            <BarChart3 className="h-5 w-5" />
            Recent Changes ({trends.period})
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {trends.changes.map((change) => (
              <TrendChangeItem key={change.metric} change={change} />
            ))}
          </div>
        </CardContent>
      </Card>
    </TabsContent>
  );
};
