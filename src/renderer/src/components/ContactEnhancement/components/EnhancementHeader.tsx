// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { RefreshCw, Shield } from 'lucide-react';
import { Badge, Button } from '../../../ui';
import { EnhancementData } from '../hooks/useContactEnhancement';
import { getSourceIcon, getSourceColor } from '../utils/enhancementUtils';

interface EnhancementHeaderProps {
  enhancementData: EnhancementData;
  onRefresh: () => void;
  dataTestId?: string;
}

export const EnhancementHeader: React.FC<EnhancementHeaderProps> = ({
  enhancementData,
  onRefresh,
  dataTestId,
}) => {
  const headerTestId = dataTestId
    ? `${dataTestId}-header`
    : 'inline-enhancement-header';

  return (
    <div
      data-testid={headerTestId}
      className="flex items-center justify-between mb-4"
    >
      <div>
        <h3
          data-testid={
            dataTestId ? `${dataTestId}-title` : 'inline-enhancement-title'
          }
          className="text-lg font-semibold text-foreground"
        >
          Profile Enhancement Suggestions
        </h3>
        <div
          data-testid={
            dataTestId ? `${dataTestId}-badges` : 'inline-enhancement-badges'
          }
          className="flex items-center space-x-2 mt-1"
        >
          <Badge
            data-testid={
              dataTestId
                ? `${dataTestId}-confidence-badge`
                : 'inline-enhancement-confidence-badge'
            }
            className={getSourceColor('ai')}
          >
            <Shield className="w-3 h-3 mr-1" />
            {Math.round(enhancementData.confidence * 100)}% confidence
          </Badge>
          {enhancementData.sources.map((source) => (
            <Badge
              key={source}
              data-testid={
                dataTestId
                  ? `${dataTestId}-source-badge-${source.toLowerCase()}`
                  : `inline-enhancement-source-badge-${source.toLowerCase()}`
              }
              className={getSourceColor(source.toLowerCase())}
            >
              {getSourceIcon(source.toLowerCase())}
              <span className="ml-1">{source}</span>
            </Badge>
          ))}
        </div>
      </div>
      <Button
        data-testid={
          dataTestId ? `${dataTestId}-refresh` : 'inline-enhancement-refresh'
        }
        onClick={onRefresh}
        variant="ghost"
        size="sm"
        className="text-muted-foreground hover:text-foreground"
      >
        <RefreshCw className="w-4 h-4" />
      </Button>
    </div>
  );
};
