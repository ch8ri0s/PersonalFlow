// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Activity } from 'lucide-react';
import { Card, CardHeader, CardTitle, CardContent } from '../../../ui';

interface HealthScoreCardProps {
  score: number;
  grade: string;
  healthColor: {
    bg: string;
    text: string;
    border: string;
  };
  stats: Array<{
    value: number;
    label: string;
    color: string;
  }>;
}

export const HealthScoreCard: React.FC<HealthScoreCardProps> = ({
  score,
  grade,
  healthColor,
  stats,
}) => {
  return (
    <Card className={`${healthColor.border} border-2`}>
      <CardHeader className="text-center pb-3">
        <CardTitle className="flex items-center justify-center gap-2">
          <Activity className="h-6 w-6" />
          Network Health Score
        </CardTitle>
      </CardHeader>

      <CardContent className="text-center space-y-4">
        <div
          className={`inline-flex items-center justify-center w-32 h-32 rounded-full ${healthColor.bg} border-4 border-white shadow-lg`}
        >
          <div className="text-center">
            <div className={`text-4xl font-bold ${healthColor.text}`}>
              {score}
            </div>
            <div className={`text-xl font-medium ${healthColor.text}`}>
              {grade}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-6">
          {stats.map((stat, index) => (
            <div key={index} className="text-center">
              <div className={`text-2xl font-bold ${stat.color}`}>
                {stat.value}
              </div>
              <div className="text-sm text-muted-foreground">{stat.label}</div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
};
