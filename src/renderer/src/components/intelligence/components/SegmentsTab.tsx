// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Building, Target, Zap } from 'lucide-react';
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  TabsContent,
  ScrollArea,
} from '../../../ui';

interface SegmentData {
  by_industry: Array<{
    industry: string;
    contact_count: number;
    health_score: number;
    avg_engagement: number;
  }>;
  by_role_seniority: Array<{
    level: string;
    contact_count: number;
    avg_influence: number;
    engagement_rate: number;
  }>;
  by_relationship_strength: Array<{
    strength: string;
    contact_count: number;
    percentage: number;
  }>;
}

interface SegmentsTabProps {
  segments: SegmentData;
  onContactSegmentClick?: (
    segment: string,
    filters: Record<string, unknown>
  ) => void;
}

export const SegmentsTab: React.FC<SegmentsTabProps> = ({
  segments,
  onContactSegmentClick,
}) => {
  return (
    <TabsContent value="segments" className="space-y-4">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-lg flex items-center gap-2">
              <Building className="h-5 w-5" />
              By Industry
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ScrollArea className="h-64">
              <div className="space-y-3">
                {segments.by_industry.map((segment) => (
                  <div
                    key={segment.industry}
                    className="flex items-center justify-between p-2 border rounded hover:bg-muted/50 cursor-pointer transition-colors"
                    onClick={() =>
                      onContactSegmentClick?.('industry', {
                        industry: segment.industry,
                      })
                    }
                  >
                    <div>
                      <div className="font-medium text-sm">
                        {segment.industry}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {segment.contact_count} contacts
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-sm font-medium">
                        Health: {segment.health_score}/100
                      </div>
                      <div className="text-xs text-muted-foreground">
                        Engagement: {(segment.avg_engagement * 100).toFixed(0)}%
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </ScrollArea>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg flex items-center gap-2">
              <Target className="h-5 w-5" />
              By Seniority
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {segments.by_role_seniority.map((segment) => (
                <div
                  key={segment.level}
                  className="flex items-center justify-between p-2 border rounded hover:bg-muted/50 cursor-pointer transition-colors"
                  onClick={() =>
                    onContactSegmentClick?.('seniority', {
                      level: segment.level,
                    })
                  }
                >
                  <div>
                    <div className="font-medium text-sm capitalize">
                      {segment.level.replace('_', ' ')} Level
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {segment.contact_count} contacts
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-sm font-medium">
                      Avg Influence: {(segment.avg_influence * 100).toFixed(0)}%
                    </div>
                    <div className="text-xs text-muted-foreground">
                      Engagement: {(segment.engagement_rate * 100).toFixed(0)}%
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-lg flex items-center gap-2">
              <Zap className="h-5 w-5" />
              Relationship Strength Distribution
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-3 gap-4">
              {segments.by_relationship_strength.map((segment) => (
                <div
                  key={segment.strength}
                  className="text-center p-4 border rounded hover:bg-muted/50 cursor-pointer transition-colors"
                  onClick={() =>
                    onContactSegmentClick?.('strength', {
                      strength: segment.strength,
                    })
                  }
                >
                  <div
                    className={`text-3xl font-bold ${
                      segment.strength === 'strong'
                        ? 'text-success-600'
                        : segment.strength === 'moderate'
                          ? 'text-warning-600'
                          : 'text-error-600'
                    }`}
                  >
                    {segment.contact_count}
                  </div>
                  <div className="text-sm font-medium capitalize mb-1">
                    {segment.strength} Relationships
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {segment.percentage.toFixed(1)}% of network
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    </TabsContent>
  );
};
