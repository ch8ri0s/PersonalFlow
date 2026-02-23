// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import type { RelationshipMergeStrategy } from '../../../../../../contracts/dedup/merge-operations.contract';
import type { StrategyOption } from './types';

interface StrategyOptionButtonProps {
  option: StrategyOption;
  isSelected: boolean;
  disabled: boolean;
  onClick: (strategy: RelationshipMergeStrategy) => void;
  testId: string;
}

export const StrategyOptionButton: React.FC<StrategyOptionButtonProps> = ({
  option,
  isSelected,
  disabled,
  onClick,
  testId,
}) => {
  const buttonClassName = [
    'relative p-3 rounded-lg border text-left transition-colors',
    isSelected
      ? 'border-primary bg-primary/5 ring-2 ring-primary/20'
      : 'border-muted hover:border-primary/50 hover:bg-muted/50',
    disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer',
  ].join(' ');

  const radioClassName = [
    'mt-0.5 h-4 w-4 rounded-full border-2 flex-shrink-0',
    isSelected ? 'border-primary bg-primary' : 'border-muted-foreground/50',
  ].join(' ');

  return (
    <button
      onClick={() => onClick(option.value)}
      disabled={disabled}
      className={buttonClassName}
      data-testid={testId}
    >
      <div className="flex items-start gap-2">
        <div className={radioClassName}>
          {isSelected && (
            <div className="h-full w-full flex items-center justify-center">
              <div className="h-1.5 w-1.5 rounded-full bg-white" />
            </div>
          )}
        </div>
        <div>
          <div className="text-sm font-medium">{option.label}</div>
          <div className="text-xs text-muted-foreground mt-0.5">
            {option.description}
          </div>
        </div>
      </div>
    </button>
  );
};
