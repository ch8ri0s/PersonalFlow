/**
 * DeduplicationStep Component
 *
 * Main orchestrator for duplicate detection during contact creation.
 * This component has been refactored from a 1,188-line monolith into
 * smaller, focused sub-components following Single Responsibility Principle.
 *
 * Structure:
 * - index.tsx (this file): Main orchestrator (~100 lines)
 * - hooks/useDeduplicationStep.ts: State management and business logic
 * - components/: UI sub-components for each state
 * - types.ts: TypeScript type definitions
 */
import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useDeduplicationStep } from './hooks';
import {
  CheckingState,
  NoDuplicatesState,
  DuplicatesFoundState,
  ErrorState,
} from './components';
import { DeduplicationStepProps, CheckState } from './types';

// Re-export types and props for external use
export type { DeduplicationStepProps } from './types';

export const DeduplicationStep: React.FC<DeduplicationStepProps> = ({
  contactData,
  onNext,
  onBack: _onBack,
  hideButtons: _hideButtons = false,
  onChange,
}) => {
  const {
    // State
    checkState,
    result,
    error,
    progress,
    showMergeDetails,
    showAdvancedSettings,
    showPromptEditor,
    customPrompt,
    isLoadingPrompt,
    mergeSelections,

    // Actions
    handleAction,
    handleMergeComplete,
    handleMergeSelectionChange,
    handleRetry,
    handleSkip,
    toggleAdvancedSettings,
    togglePromptEditor,
    setCustomPrompt,
    updatePrompt,
    loadCurrentPrompt,
    cancelMerge,

    // Helpers
    getConfidenceColor,
    getConfidenceLabel,
  } = useDeduplicationStep({
    contactData,
    onNext,
    onChange,
  });

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -20 }}
      className="space-y-6"
    >
      <AnimatePresence mode="wait">
        {/* Checking State */}
        {checkState === CheckState.CHECKING && (
          <CheckingState progress={progress} />
        )}

        {/* No Duplicates Found */}
        {checkState === CheckState.NO_DUPLICATES && (
          <NoDuplicatesState result={result} />
        )}

        {/* Duplicates Found */}
        {checkState === CheckState.DUPLICATES_FOUND && result && (
          <DuplicatesFoundState
            result={result}
            contactData={contactData}
            showMergeDetails={showMergeDetails}
            showAdvancedSettings={showAdvancedSettings}
            showPromptEditor={showPromptEditor}
            customPrompt={customPrompt}
            isLoadingPrompt={isLoadingPrompt}
            mergeSelections={mergeSelections}
            getConfidenceColor={getConfidenceColor}
            getConfidenceLabel={getConfidenceLabel}
            onAction={handleAction}
            onMergeComplete={handleMergeComplete}
            onMergeSelectionChange={handleMergeSelectionChange}
            onCancelMerge={cancelMerge}
            onToggleAdvancedSettings={toggleAdvancedSettings}
            onTogglePromptEditor={togglePromptEditor}
            onCustomPromptChange={setCustomPrompt}
            onUpdatePrompt={updatePrompt}
            onLoadCurrentPrompt={loadCurrentPrompt}
          />
        )}

        {/* Error State */}
        {checkState === CheckState.ERROR && (
          <ErrorState error={error} onRetry={handleRetry} onSkip={handleSkip} />
        )}
      </AnimatePresence>
    </motion.div>
  );
};
