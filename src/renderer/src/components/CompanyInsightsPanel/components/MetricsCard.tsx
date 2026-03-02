// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { BarChart3, Users } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '../../../ui';
import { Progress } from '../../../ui';
import type { CompanyMetrics } from '../types';

interface MetricsCardProps {
  metrics: CompanyMetrics;
}

export const MetricsCard: React.FC<MetricsCardProps> = ({ metrics }) => {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <BarChart3 className="h-5 w-5" />
          Company Metrics
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2">
            <div className="flex justify-between items-center">
              <span className="text-sm font-medium">Engagement Score</span>
              <span className="text-sm text-muted-foreground">
                {Math.round(metrics.engagementScore)}%
              </span>
            </div>
            <Progress value={metrics.engagementScore} className="h-2" />
          </div>

          <div className="space-y-2">
            <div className="flex justify-between items-center">
              <span className="text-sm font-medium">Data Completeness</span>
              <span className="text-sm text-muted-foreground">
                {Math.round(metrics.dataCompleteness)}%
              </span>
            </div>
            <Progress value={metrics.dataCompleteness} className="h-2" />
          </div>

          <div className="space-y-2">
            <div className="flex justify-between items-center">
              <span className="text-sm font-medium">Relationship Depth</span>
              <span className="text-sm text-muted-foreground">
                {Math.round(metrics.relationshipDepth)}%
              </span>
            </div>
            <Progress value={metrics.relationshipDepth} className="h-2" />
          </div>

          <div className="space-y-1">
            <span className="text-sm font-medium">Total Interactions</span>
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-muted-foreground" />
              <span className="text-lg font-semibold">
                {metrics.totalInteractions}
              </span>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
};
