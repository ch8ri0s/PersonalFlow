// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { type LucideIcon } from 'lucide-react';
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  Progress,
} from '../../../ui';

interface MetricCardProps {
  icon: LucideIcon;
  title: string;
  score: number;
  subtitle: string;
}

export const MetricCard: React.FC<MetricCardProps> = ({
  icon: Icon,
  title,
  score,
  subtitle,
}) => {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm flex items-center gap-2">
          <Icon className="h-4 w-4" />
          {title}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="text-2xl font-bold">{score}/100</div>
        <Progress value={score} className="mt-2" />
        <div className="text-xs text-muted-foreground mt-1">{subtitle}</div>
      </CardContent>
    </Card>
  );
};
