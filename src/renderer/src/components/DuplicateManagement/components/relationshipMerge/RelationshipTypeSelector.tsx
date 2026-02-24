// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import type { RelationshipMergeStrategy } from '../../../../../../contracts/dedup/merge-operations.contract';
import type { RelationshipTypeConfig, RelationshipCounts } from './types';
import { STRATEGY_OPTIONS } from './constants';
import { StrategyOptionButton } from './StrategyOptionButton';
import { PreviewText } from './PreviewText';

interface RelationshipTypeSelectorProps {
  type: RelationshipTypeConfig;
  counts: RelationshipCounts;
  currentStrategy: RelationshipMergeStrategy;
  disabled: boolean;
  onStrategyChange: (strategy: RelationshipMergeStrategy) => void;
}

export const RelationshipTypeSelector: React.FC<
  RelationshipTypeSelectorProps
> = ({ type, counts, currentStrategy, disabled, onStrategyChange }) => {
  const totalCount = counts.primary + counts.duplicate;

  return (
    <div
      className="rounded-lg border p-4"
      data-testid={`relationship-selector-${type.key}`}
    >
      {/* Type Header */}
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <span className="text-primary">{type.icon}</span>
          <span className="font-medium">{type.label}</span>
        </div>
        {totalCount > 0 && (
          <div className="flex items-center gap-3 text-xs text-muted-foreground">
            <span>Primary: {counts.primary}</span>
            <span>Duplicate: {counts.duplicate}</span>
          </div>
        )}
      </div>

      {/* Strategy Options */}
      <div className="grid grid-cols-3 gap-2">
        {STRATEGY_OPTIONS.map((option) => {
          const isSelected = currentStrategy === option.value;
          const isManualDisabled =
            option.value === 'manual' && totalCount === 0;

          return (
            <StrategyOptionButton
              key={option.value}
              option={option}
              isSelected={isSelected}
              disabled={disabled || isManualDisabled}
              onClick={onStrategyChange}
              testId={`strategy-option-${type.key}-${option.value}`}
            />
          );
        })}
      </div>

      {/* Preview what will happen */}
      <PreviewText
        strategy={currentStrategy}
        counts={counts}
        label={type.label}
      />
    </div>
  );
};
