// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Network, Zap, Users, TrendingUp } from 'lucide-react';
import { TabsContent } from '../../../ui';
import { MetricCard } from './MetricCard';

interface OverviewTabProps {
  metrics: {
    connectivity: {
      score: number;
      total_connections: number;
    };
    engagement: {
      score: number;
      stale_contacts: number;
    };
    diversity: {
      score: number;
      industry_spread: number;
    };
    growth: {
      score: number;
      growth_rate: number;
    };
  };
}

export const OverviewTab: React.FC<OverviewTabProps> = ({ metrics }) => {
  return (
    <TabsContent value="overview" className="space-y-4">
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricCard
          icon={Network}
          title="Connectivity"
          score={metrics.connectivity.score}
          subtitle={`${metrics.connectivity.total_connections} connections`}
        />

        <MetricCard
          icon={Zap}
          title="Engagement"
          score={metrics.engagement.score}
          subtitle={`${metrics.engagement.stale_contacts} stale contacts`}
        />

        <MetricCard
          icon={Users}
          title="Diversity"
          score={metrics.diversity.score}
          subtitle={`${metrics.diversity.industry_spread} industries`}
        />

        <MetricCard
          icon={TrendingUp}
          title="Growth"
          score={metrics.growth.score}
          subtitle={`${metrics.growth.growth_rate > 0 ? '+' : ''}${metrics.growth.growth_rate.toFixed(1)}% this month`}
        />
      </div>
    </TabsContent>
  );
};
