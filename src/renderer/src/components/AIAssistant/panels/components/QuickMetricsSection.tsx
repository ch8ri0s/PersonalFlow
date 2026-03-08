// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { TrendingUp } from 'lucide-react';
import { Card, CardContent } from '../../../../ui';

interface QuickMetric {
  label: string;
  value: string;
  change?: number;
  icon: React.ElementType;
}

interface QuickMetricsSectionProps {
  metrics: QuickMetric[];
}

export const QuickMetricsSection: React.FC<QuickMetricsSectionProps> = ({
  metrics,
}) => (
  <div className="space-y-3">
    <h3 className="text-sm font-medium text-foreground">Key Metrics</h3>
    <div className="grid grid-cols-1 gap-2">
      {metrics.map((metric, index) => {
        const Icon = metric.icon;
        return (
          <Card key={index}>
            <CardContent className="p-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Icon className="h-4 w-4 text-muted-foreground" />
                  <span className="text-sm">{metric.label}</span>
                </div>
                <div className="text-right">
                  <div className="text-sm font-medium">{metric.value}</div>
                  {metric.change && (
                    <div
                      className={`text-xs flex items-center gap-1 ${
                        metric.change > 0
                          ? 'text-success-600'
                          : 'text-error-600'
                      }`}
                    >
                      <TrendingUp
                        className={`h-3 w-3 ${metric.change < 0 ? 'rotate-180' : ''}`}
                      />
                      {Math.abs(metric.change)}%
                    </div>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>
        );
      })}
    </div>
  </div>
);
