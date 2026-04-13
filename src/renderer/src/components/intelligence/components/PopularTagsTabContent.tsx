// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Plus } from 'lucide-react';
import { Badge, Button } from '../../ui';
import { useTranslation } from '../../../hooks/useTranslation';
import { getCategoryIcon } from '../utils/tagHelpers';
import type { ExistingTag } from '../TagRecommendationPanel.types';

interface PopularTagsTabContentProps {
  popularTags: ExistingTag[];
  selectedTags: string[];
  onTagToggle: (tagName: string) => void;
}

export const PopularTagsTabContent: React.FC<PopularTagsTabContentProps> = ({
  popularTags,
  selectedTags,
  onTagToggle,
}) => {
  const { tIntelligence } = useTranslation();

  const visibleTags = popularTags
    .filter((tag) => !selectedTags.includes(tag.name))
    .slice(0, 50);

  return (
    <div className="space-y-2">
      {visibleTags.map((tag) => (
        <div
          key={tag.id}
          className="flex items-center justify-between p-2 border rounded hover:bg-muted/50 transition-colors"
        >
          <div className="flex items-center gap-3">
            {getCategoryIcon(tag.category)}
            <span className="font-medium">{tag.name}</span>
            <Badge variant="outline" className="text-xs">
              {tIntelligence('tagging.contactCount', {
                count: tag.usage_count,
              })}
            </Badge>
            {tag.description && (
              <span className="text-sm text-muted-foreground">
                {tag.description}
              </span>
            )}
          </div>

          <Button
            size="sm"
            variant="outline"
            onClick={() => onTagToggle(tag.name)}
          >
            <Plus className="h-4 w-4 mr-1" />
            {tIntelligence('add')}
          </Button>
        </div>
      ))}
    </div>
  );
};
