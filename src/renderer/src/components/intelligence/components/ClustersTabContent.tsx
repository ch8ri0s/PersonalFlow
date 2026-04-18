// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Check } from 'lucide-react';
import { Badge } from '../../ui';
import { useTranslation } from '../../../hooks/useTranslation';
import { getConfidenceColor } from '../utils/tagHelpers';
import type { TagCluster } from '../TagRecommendationPanel.types';

interface ClustersTabContentProps {
  clusters: TagCluster[];
  selectedTags: string[];
  onTagToggle: (tagName: string) => void;
}

export const ClustersTabContent: React.FC<ClustersTabContentProps> = ({
  clusters,
  selectedTags,
  onTagToggle,
}) => {
  const { tIntelligence } = useTranslation();

  return (
    <div className="space-y-4">
      {clusters.map((cluster) => (
        <div key={cluster.id} className="border rounded-lg p-4">
          <div className="flex items-center justify-between mb-3">
            <h4 className="font-medium">{cluster.name}</h4>
            <Badge className={getConfidenceColor(cluster.confidence)}>
              {tIntelligence('tagging.relatedPercent', {
                value: (cluster.confidence * 100).toFixed(0),
              })}
            </Badge>
          </div>

          <p className="text-sm text-muted-foreground mb-3">{cluster.theme}</p>

          <div className="flex gap-1 flex-wrap">
            {cluster.tags.map((tag) => (
              <Badge
                key={tag}
                variant={selectedTags.includes(tag) ? 'default' : 'outline'}
                className="cursor-pointer"
                onClick={() => onTagToggle(tag)}
              >
                {tag}
                {selectedTags.includes(tag) && (
                  <Check className="h-3 w-3 ml-1" />
                )}
              </Badge>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
};
