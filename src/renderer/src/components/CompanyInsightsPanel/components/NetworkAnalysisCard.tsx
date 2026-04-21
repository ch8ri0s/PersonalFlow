// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Network } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '../../../ui';
import { Badge, Separator } from '../../../ui';
import type { NetworkAnalysis } from '../types';

interface NetworkAnalysisCardProps {
  networkAnalysis: NetworkAnalysis;
}

export const NetworkAnalysisCard: React.FC<NetworkAnalysisCardProps> = ({
  networkAnalysis,
}) => {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Network className="h-5 w-5" />
          Network Analysis
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="text-center">
            <div className="text-2xl font-bold text-info-600">
              {Math.round(networkAnalysis.connectionStrength * 100)}%
            </div>
            <div className="text-sm text-muted-foreground">
              Connection Strength
            </div>
          </div>

          <div className="text-center">
            <div className="text-2xl font-bold text-success-600">
              {Math.round(networkAnalysis.centralityScore * 100)}%
            </div>
            <div className="text-sm text-muted-foreground">
              Network Centrality
            </div>
          </div>

          <div className="text-center">
            <div className="text-2xl font-bold text-purple-600">
              {networkAnalysis.keyConnections.length}
            </div>
            <div className="text-sm text-muted-foreground">Key Connections</div>
          </div>
        </div>

        {networkAnalysis.keyConnections.length > 0 && (
          <>
            <Separator />
            <div>
              <h4 className="text-sm font-medium mb-2">Top Connections</h4>
              <div className="space-y-2">
                {networkAnalysis.keyConnections.map((connection) => (
                  <div
                    key={`${connection.entityName}-${connection.relationshipType}`}
                    className="flex items-center justify-between text-sm"
                  >
                    <span>{connection.entityName}</span>
                    <div className="flex items-center gap-2">
                      <Badge variant="outline" className="text-xs">
                        {connection.relationshipType}
                      </Badge>
                      <span className="text-muted-foreground">
                        {Math.round(connection.strength * 100)}%
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
};
