import React, { useState, useCallback, useRef } from 'react';
import { AlertTriangle, Users, X } from 'lucide-react';
import { AnimatePresence } from 'framer-motion';
import { logger } from '../../utils/logger';
import type {
  UnifiedContactFormData,
  DuplicateContact,
} from '../../types/UnifiedContactModal';
import {
  checkForDuplicates,
  getHighestConfidenceDuplicate,
  shouldShowMergeDialog,
  DuplicateChecker,
} from '../../utils/duplicateDetection';
import { MergeContactDialog } from '../MergeContactDialog';

interface DuplicateDetectionManagerProps {
  formData: UnifiedContactFormData;
  onDuplicatesFound: (duplicates: DuplicateContact[]) => void;
  onMergeSelected: (duplicate: DuplicateContact) => void;
  serverDedupNotice?: string | null;
  onDismissNotice: () => void;
}

export const DuplicateDetectionManager: React.FC<
  DuplicateDetectionManagerProps
> = ({
  formData,
  onDuplicatesFound,
  onMergeSelected,
  serverDedupNotice,
  onDismissNotice,
}) => {
  const [isCheckingDuplicates, setIsCheckingDuplicates] = useState(false);
  const [duplicates, setDuplicates] = useState<DuplicateContact[]>([]);
  const [showMergeDialog, setShowMergeDialog] = useState(false);
  const [selectedDuplicateForMerge, setSelectedDuplicateForMerge] =
    useState<DuplicateContact | null>(null);

  const duplicateCheckerRef = useRef(new DuplicateChecker(500));

  const handleDuplicateCheck = useCallback(async () => {
    if (!formData.firstName || !formData.lastName) return;

    setIsCheckingDuplicates(true);
    try {
      // Use new backend-driven decision API
      const result = await window.kg.invoke('contact:checkDuplicatesWithDecision', {
        formData,
        skipDuplicateCheck: formData.skipDuplicateCheck,
        backgroundMode: false
      });

      if (result.success && result.data) {
        const duplicateData = result.data as any; // Backend decision result
        const foundDuplicates = duplicateData.duplicatesForMerge || [];

        setDuplicates(foundDuplicates);
        onDuplicatesFound(foundDuplicates);

        // Backend decides whether to show merge screen
        if (duplicateData.shouldShowMergeScreen && foundDuplicates.length > 0) {
          setSelectedDuplicateForMerge(foundDuplicates[0]); // Use first (highest confidence)
          setShowMergeDialog(true);
        }

        logger.info('Backend duplicate decision:', {
          hasDuplicates: duplicateData.hasDuplicates,
          recommendedAction: duplicateData.recommendedAction,
          shouldShowMergeScreen: duplicateData.shouldShowMergeScreen,
          duplicatesCount: foundDuplicates.length
        });
      } else {
        logger.error('Duplicate check failed:', { error: result.error });
      }
    } catch (error) {
      logger.error('Duplicate check failed:', { error });
    } finally {
      setIsCheckingDuplicates(false);
    }
  }, [formData, onDuplicatesFound]);

  const handleMergeDialogClose = () => {
    setShowMergeDialog(false);
    setSelectedDuplicateForMerge(null);
  };

  const handleShowMergeDialog = (duplicate: DuplicateContact) => {
    setSelectedDuplicateForMerge(duplicate);
    setShowMergeDialog(true);
  };

  const getConfidenceColor = (confidence: number) => {
    // Backend now returns confidence as percentage (0-100)
    const normalizedConfidence = confidence > 1 ? confidence / 100 : confidence;

    if (normalizedConfidence >= 0.8)
      return 'text-[var(--color-error-700)] bg-[var(--color-error-50)] border-[var(--color-error-200)]';
    if (normalizedConfidence >= 0.6)
      return 'text-[var(--color-warning-700)] bg-[var(--color-warning-50)] border-[var(--color-warning-200)]';
    return 'text-[var(--color-brand-700)] bg-[var(--color-brand-50)] border-[var(--color-brand-200)]';
  };

  const getConfidenceLabel = (confidence: number) => {
    // Backend now returns confidence as percentage (0-100)
    const normalizedConfidence = confidence > 1 ? confidence / 100 : confidence;

    if (normalizedConfidence >= 0.8) return 'High';
    if (normalizedConfidence >= 0.6) return 'Medium';
    return 'Low';
  };

  return (
    <>
      {/* Server-side Deduplication Notice */}
      <AnimatePresence>
        {serverDedupNotice && (
          <div className="mb-4 p-4 bg-[var(--color-brand-50)] border border-[var(--color-brand-200)] rounded-lg">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-2">
                <Users className="w-5 h-5 text-[var(--color-brand-600)] flex-shrink-0 mt-0.5" />
                <div>
                  <h4 className="text-sm font-medium text-[var(--color-brand-900)]">
                    Duplicate Detection Notice
                  </h4>
                  <p className="text-sm text-[var(--color-brand-700)] mt-1">
                    {serverDedupNotice}
                  </p>
                </div>
              </div>
              <button
                onClick={onDismissNotice}
                className="text-[var(--color-brand-500)] hover:text-[var(--color-brand-700)] transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </AnimatePresence>

      {/* Duplicate Check Controls */}
      <div className="mb-4">
        <button
          type="button"
          onClick={handleDuplicateCheck}
          disabled={
            isCheckingDuplicates || !formData.firstName || !formData.lastName
          }
          className="flex items-center gap-2 px-4 py-2 bg-[var(--surface-muted)] hover:bg-[var(--hover-bg)] text-[var(--color-gray-700)] border border-[var(--border-default)] rounded-md disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
        >
          {isCheckingDuplicates ? (
            <>
              <div className="w-4 h-4 border-2 border-[var(--color-gray-400)] border-t-transparent rounded-full animate-spin" />
              Checking for duplicates...
            </>
          ) : (
            <>
              <Users className="w-4 h-4" />
              Check for Duplicates
            </>
          )}
        </button>
      </div>

      {/* Duplicate Results */}
      <AnimatePresence>
        {duplicates.length > 0 && (
          <div className="mb-6 p-4 bg-[var(--color-warning-50)] border border-[var(--color-warning-200)] rounded-lg">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-[var(--color-warning-600)] flex-shrink-0 mt-0.5" />
              <div className="flex-1">
                <h4 className="text-sm font-medium text-[var(--color-warning-900)] mb-2">
                  Potential Duplicates Found ({duplicates.length})
                </h4>
                <div className="space-y-2">
                  {duplicates.map((duplicate) => (
                    <div
                      key={duplicate.id}
                      className={`${'p-3 border rounded-md'} ${getConfidenceColor(duplicate.confidence)}`}
                    >
                      <div className="flex items-center justify-between">
                        <div>
                          <div className="font-medium">{duplicate.name}</div>
                          <div className="text-sm opacity-80">
                            {duplicate.email && <span>{duplicate.email}</span>}
                            {duplicate.email && duplicate.company && (
                              <span> • </span>
                            )}
                            {duplicate.company && (
                              <span>{duplicate.company}</span>
                            )}
                          </div>
                          <div className="text-xs mt-1">
                            Match confidence:{' '}
                            {getConfidenceLabel(duplicate.confidence)} (
                            {duplicate.confidence > 1 ? Math.round(duplicate.confidence) : Math.round(duplicate.confidence * 100)}%)
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleShowMergeDialog(duplicate)}
                          className="px-3 py-1 bg-[var(--surface-default)] border border-current rounded text-xs font-medium hover:bg-current hover:bg-opacity-10 transition-colors"
                        >
                          Merge
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}
      </AnimatePresence>

      {/* Merge Dialog */}
      {showMergeDialog && selectedDuplicateForMerge && (
        <MergeContactDialog
          open={showMergeDialog}
          onOpenChange={(open) => {
            if (!open) handleMergeDialogClose();
          }}
          duplicate={selectedDuplicateForMerge}
          currentForm={formData}
          onMergeComplete={() => {
            if (selectedDuplicateForMerge) {
              onMergeSelected(selectedDuplicateForMerge);
            }
            handleMergeDialogClose();
          }}
        />
      )}
    </>
  );
};
