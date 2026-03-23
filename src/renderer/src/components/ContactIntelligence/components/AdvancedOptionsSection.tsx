// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Calendar, Merge } from 'lucide-react';
import { Card, CardContent, Badge, Separator } from '../../../ui';

interface SuggestedMerge {
  keepHistory: boolean;
}

interface AdvancedOptionsSectionProps {
  suggestedMerge: SuggestedMerge;
  tIntelligence: (key: string) => string;
}

interface OptionCardProps {
  icon: React.ReactNode;
  title: string;
  description: string;
  badgeText: string;
  badgeVariant: 'default' | 'outline';
  testIdPrefix: string;
}

const OptionCard: React.FC<OptionCardProps> = ({
  icon,
  title,
  description,
  badgeText,
  badgeVariant,
  testIdPrefix,
}) => (
  <Card data-testid={`${testIdPrefix}-card`}>
    <CardContent className="p-4" data-testid={`${testIdPrefix}-content`}>
      <div
        className="flex items-center gap-2 mb-2"
        data-testid={`${testIdPrefix}-header`}
      >
        {icon}
        <span className="font-medium">{title}</span>
      </div>
      <p
        className="text-sm text-[var(--color-gray-600)] dark:text-[var(--color-gray-400)] mb-3"
        data-testid={`${testIdPrefix}-description`}
      >
        {description}
      </p>
      <Badge variant={badgeVariant} data-testid={`${testIdPrefix}-badge`}>
        {badgeText}
      </Badge>
    </CardContent>
  </Card>
);

const AdvancedOptionsSection: React.FC<AdvancedOptionsSectionProps> = ({
  suggestedMerge,
  tIntelligence,
}) => {
  return (
    <div
      className="space-y-4"
      data-testid="modal-duplicate-merge-advanced-section"
    >
      <Separator data-testid="modal-duplicate-merge-separator-2" />
      <h3
        className="text-lg font-medium"
        data-testid="modal-duplicate-merge-advanced-title"
      >
        {tIntelligence('advancedOptions')}
      </h3>

      <div
        className="grid grid-cols-1 md:grid-cols-2 gap-4"
        data-testid="modal-duplicate-merge-advanced-options-grid"
      >
        <OptionCard
          icon={<Calendar className="h-4 w-4" />}
          title={tIntelligence('historyPreservation')}
          description={tIntelligence('keepInteractionHistory')}
          badgeText={
            suggestedMerge.keepHistory
              ? tIntelligence('enabled')
              : tIntelligence('disabled')
          }
          badgeVariant={suggestedMerge.keepHistory ? 'default' : 'outline'}
          testIdPrefix="modal-duplicate-merge-history-preservation"
        />

        <OptionCard
          icon={<Merge className="h-4 w-4" />}
          title={tIntelligence('mergeStrategy')}
          description={tIntelligence('handleConflictingData')}
          badgeText={tIntelligence('smartMerge')}
          badgeVariant="default"
          testIdPrefix="modal-duplicate-merge-merge-strategy"
        />
      </div>
    </div>
  );
};

export default AdvancedOptionsSection;
