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
      const result = await checkForDuplicates(formData);
      const foundDuplicates = result.possibleDuplicates || [];

      setDuplicates(foundDuplicates);
      onDuplicatesFound(foundDuplicates);

      // Auto-show merge dialog for high confidence duplicates
      const highestConfidence = getHighestConfidenceDuplicate(foundDuplicates);
      if (shouldShowMergeDialog(result) && highestConfidence) {
        setSelectedDuplicateForMerge(highestConfidence);
        setShowMergeDialog(true);
      }
    } catch (error) {
      logger.error('Duplicate check failed');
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
    if (confidence >= 0.8) return 'text-red-600 bg-red-50 border-red-200';
    if (confidence >= 0.6)
      return 'text-yellow-600 bg-yellow-50 border-yellow-200';
    return 'text-blue-600 bg-blue-50 border-blue-200';
  };

  const getConfidenceLabel = (confidence: number) => {
    if (confidence >= 0.8) return 'High';
    if (confidence >= 0.6) return 'Medium';
    return 'Low';
  };

  return (
    <>
      {/* Server-side Deduplication Notice */}
      <AnimatePresence>
        {serverDedupNotice && (
          <div className="mb-4 p-4 bg-blue-50 border border-blue-200 rounded-lg">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-2">
                <Users className="w-5 h-5 text-blue-600 flex-shrink-0 mt-0.5" />
                <div>
                  <h4 className="text-sm font-medium text-blue-900">
                    Duplicate Detection Notice
                  </h4>
                  <p className="text-sm text-blue-700 mt-1">
                    {serverDedupNotice}
                  </p>
                </div>
              </div>
              <button
                onClick={onDismissNotice}
                className="text-blue-400 hover:text-blue-600 transition-colors"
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
          className="flex items-center gap-2 px-4 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 border border-gray-300 rounded-md disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
        >
          {isCheckingDuplicates ? (
            <>
              <div className="w-4 h-4 border-2 border-gray-400 border-t-transparent rounded-full animate-spin" />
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
          <div className="mb-6 p-4 bg-yellow-50 border border-yellow-200 rounded-lg">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-yellow-600 flex-shrink-0 mt-0.5" />
              <div className="flex-1">
                <h4 className="text-sm font-medium text-yellow-900 mb-2">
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
                            {Math.round(duplicate.confidence * 100)}%)
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleShowMergeDialog(duplicate)}
                          className="px-3 py-1 bg-white border border-current rounded text-xs font-medium hover:bg-current hover:bg-opacity-10 transition-colors"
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
