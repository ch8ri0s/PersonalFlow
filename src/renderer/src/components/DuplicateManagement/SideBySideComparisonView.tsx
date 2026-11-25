// SPDX-License-Identifier: EUPL-1.2
import React, { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import type { DuplicateGroup } from '../../../../contracts/dedup/duplicate-detection.contract';
import type {
  FieldSelections,
  RelationshipHandling,
} from '../../../../contracts/dedup/merge-operations.contract';
import { MergePreviewPanel } from './MergePreviewPanel';
import { useComparisonState } from './hooks/useComparisonState';
import {
  EntityCardsSection,
  ComparisonTable,
  ComparisonHeader,
  ComparisonActions,
  RelationshipSettingsPanel,
  HelpText,
} from './components';

interface SideBySideComparisonViewProps {
  group: DuplicateGroup;
  onBack?: () => void;
  onDismiss?: () => void;
  onMerge?: (
    primaryEntityId: string,
    duplicateEntityIds: string[],
    fieldSelections: FieldSelections,
    relationshipHandling: RelationshipHandling
  ) => void;
  isMerging?: boolean;
  validationErrors?: string[];
  validationWarnings?: string[];
}

interface InsufficientEntitiesWarningProps {
  onBack?: () => void;
}

const InsufficientEntitiesWarning: React.FC<
  InsufficientEntitiesWarningProps
> = ({ onBack }) => {
  const { t } = useTranslation();
  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-warning-200 bg-warning-50 dark:border-warning-800 dark:bg-warning-800/30 p-4">
        <p className="text-sm text-warning-800 dark:text-warning-400">
          {t('duplicates.comparison.insufficientEntities')}
        </p>
      </div>
      {onBack && (
        <button
          onClick={onBack}
          className="inline-flex items-center gap-2 rounded-md bg-muted px-4 py-2 text-sm font-medium text-muted-foreground hover:bg-accent transition-colors"
          data-testid="insufficient-entities-back-button"
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            className="h-4 w-4"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M10 19l-7-7m0 0l7-7m-7 7h18"
            />
          </svg>
          {t('duplicates.comparison.backToList')}
        </button>
      )}
    </div>
  );
};

export const SideBySideComparisonView: React.FC<
  SideBySideComparisonViewProps
> = ({
  group,
  onBack,
  onDismiss,
  onMerge,
  isMerging = false,
  validationErrors = [],
  validationWarnings = [],
}) => {
  const state = useComparisonState({ group });
  const { leftEntity, rightEntity } = state;

  const handleConfirmMerge = useCallback(() => {
    if (onMerge && leftEntity && rightEntity) {
      onMerge(
        leftEntity.id,
        [rightEntity.id],
        state.fieldSelections,
        state.relationshipHandling
      );
    }
  }, [
    onMerge,
    leftEntity,
    rightEntity,
    state.fieldSelections,
    state.relationshipHandling,
  ]);

  if (state.entities.length < 2 || !leftEntity || !rightEntity) {
    return <InsufficientEntitiesWarning onBack={onBack} />;
  }

  return (
    <div className="space-y-6" data-testid="duplicates-comparison-container">
      <ComparisonHeader
        confidenceScore={group.confidence_score}
        matchType={group.match_type}
        onBack={onBack}
      />

      <EntityCardsSection
        leftEntity={leftEntity}
        rightEntity={rightEntity}
        selectionCounts={state.selectionCounts}
        totalFields={Object.keys(state.fieldSelections).length}
        onSelectAllLeft={() => state.selectAllFromEntity(leftEntity.id)}
        onSelectAllRight={() => state.selectAllFromEntity(rightEntity.id)}
      />

      <ComparisonTable
        fieldComparisons={state.fieldComparisons}
        fieldSelections={state.fieldSelections}
        leftEntityId={leftEntity.id}
        rightEntityId={rightEntity.id}
        onFieldSelect={state.handleFieldSelection}
      />

      <RelationshipSettingsPanel
        isOpen={state.showRelationshipSettings}
        onToggle={state.toggleRelationshipSettings}
        relationshipHandling={state.relationshipHandling}
        onChange={state.setRelationshipHandling}
        disabled={isMerging}
      />

      <ComparisonActions
        onDismiss={onDismiss}
        onMerge={state.handleMergeClick}
        isMerging={isMerging}
      />

      {state.showPreview && (
        <MergePreviewPanel
          primaryEntity={leftEntity}
          duplicateEntity={rightEntity}
          fieldSelections={state.fieldSelections}
          isLoading={isMerging}
          validationErrors={validationErrors}
          validationWarnings={validationWarnings}
          onConfirm={handleConfirmMerge}
          onCancel={state.handleCancelPreview}
        />
      )}

      <HelpText />
    </div>
  );
};
