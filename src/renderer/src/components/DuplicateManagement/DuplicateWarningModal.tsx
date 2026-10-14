// SPDX-License-Identifier: EUPL-1.2
import React, { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import {
  FaExclamationTriangle,
  FaTimes,
  FaUserPlus,
  FaLayerGroup,
  FaCheck,
} from 'react-icons/fa';
import { useModalPresence } from '../../hooks/ui/useModalPresence';
import type {
  DuplicateMatch,
  DuplicateCheckResult,
} from '../../../../types/contactModal';

interface DuplicateWarningModalProps {
  /** Whether the modal is visible */
  open: boolean;
  /** The duplicate check result containing matches */
  duplicateResult: DuplicateCheckResult | null;
  /** Currently selected match for merging (if any) */
  selectedMatchId?: string;
  /** Whether merge operation is in progress */
  isMerging?: boolean;
  /** Handler when user selects a match to merge with */
  onSelectMatch: (matchId: string) => void;
  /** Handler when user confirms creating a new contact anyway */
  onCreateAnyway: () => void;
  /** Handler when user confirms merging with selected match */
  onMergeWithExisting: (matchId: string) => void;
  /** Handler when user cancels the operation */
  onCancel: () => void;
}

/**
 * Confidence level indicator component
 */
const ConfidenceIndicator: React.FC<{
  confidence: number;
  matchType: DuplicateMatch['matchType'];
}> = ({ confidence, matchType }) => {
  const { t } = useTranslation();

  const getConfidenceColor = () => {
    if (confidence >= 0.9) return 'text-error-600 bg-error-100';
    if (confidence >= 0.7) return 'text-warning-600 bg-warning-100';
    return 'text-info-600 bg-info-100';
  };

  const getMatchTypeLabel = () => {
    switch (matchType) {
      case 'exact':
        return t('duplicates.warning.matchTypeExact');
      case 'similar':
        return t('duplicates.warning.matchTypeSimilar');
      case 'possible':
        return t('duplicates.warning.matchTypePossible');
      default:
        return matchType;
    }
  };

  return (
    <div
      className={`inline-flex items-center px-2 py-1 rounded-full text-xs font-medium ${getConfidenceColor()}`}
    >
      {getMatchTypeLabel()} ({Math.round(confidence * 100)}%)
    </div>
  );
};

/**
 * Displays a single duplicate match as a selectable card
 */
const DuplicateMatchCard: React.FC<{
  match: DuplicateMatch;
  isSelected: boolean;
  onSelect: () => void;
  testIdPrefix: string;
}> = ({ match, isSelected, onSelect, testIdPrefix }) => {
  const fullName =
    [match.firstName, match.lastName].filter(Boolean).join(' ') ||
    'Unnamed Contact';

  return (
    <div
      className={`p-4 rounded-lg border cursor-pointer transition-all ${
        isSelected
          ? 'border-primary bg-primary/5 ring-2 ring-primary'
          : 'border-border hover:border-primary/50 hover:bg-muted/30'
      }`}
      onClick={onSelect}
      data-testid={`${testIdPrefix}-match-${match.id}`}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect();
        }
      }}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <span className="font-medium text-foreground truncate">
              {fullName}
            </span>
            {isSelected && (
              <FaCheck className="h-4 w-4 text-primary flex-shrink-0" />
            )}
          </div>

          {match.email && (
            <div className="text-sm text-muted-foreground truncate">
              {match.email}
            </div>
          )}

          {match.phone && (
            <div className="text-sm text-muted-foreground truncate">
              {match.phone}
            </div>
          )}

          {match.company && (
            <div className="text-sm text-muted-foreground truncate">
              {match.company}
            </div>
          )}

          {/* Match reasons */}
          {match.matchReasons.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1">
              {match.matchReasons.map((reason) => (
                <span
                  key={reason}
                  className="inline-flex items-center px-2 py-0.5 rounded text-xs bg-muted text-muted-foreground"
                >
                  {reason}
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="flex-shrink-0">
          <ConfidenceIndicator
            confidence={match.confidence}
            matchType={match.matchType}
          />
        </div>
      </div>
    </div>
  );
};

/**
 * Modal component that warns users about potential duplicate contacts
 * and provides options to merge with existing or create anyway.
 */
export const DuplicateWarningModal: React.FC<DuplicateWarningModalProps> = ({
  open,
  duplicateResult,
  selectedMatchId,
  isMerging = false,
  onSelectMatch,
  onCreateAnyway,
  onMergeWithExisting,
  onCancel,
}) => {
  const { t } = useTranslation();

  const handleMerge = useCallback(() => {
    if (selectedMatchId) {
      onMergeWithExisting(selectedMatchId);
    }
  }, [selectedMatchId, onMergeWithExisting]);

  // One condition for both rendering and modal presence (Story 86.2)
  const visible = open && duplicateResult?.isDuplicate === true;
  useModalPresence(visible);

  if (!visible) {
    return null;
  }

  const { matches, confidence, suggestedAction } = duplicateResult;
  const hasMatches = matches.length > 0;
  const selectedMatch = matches.find((m) => m.id === selectedMatchId);

  return (
    <div
      className="fixed inset-0 bg-black/50 flex items-center justify-center z-50"
      data-testid="duplicate-warning-modal"
    >
      <div className="bg-background rounded-lg shadow-lg max-w-2xl w-full mx-4 max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b flex-shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-full bg-warning-100 text-warning-600">
              <FaExclamationTriangle className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-semibold">
                {t('duplicates.warning.title')}
              </h2>
              <p className="text-sm text-muted-foreground">
                {t('duplicates.warning.overallConfidence', {
                  percent: Math.round(confidence * 100),
                })}
              </p>
            </div>
          </div>
          <button
            onClick={onCancel}
            className="p-2 rounded-md hover:bg-muted transition-colors"
            disabled={isMerging}
            data-testid="duplicate-warning-close"
          >
            <FaTimes className="h-4 w-4" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-auto p-4 space-y-4">
          {/* Warning message */}
          <div className="p-3 rounded-lg bg-warning-50 border border-warning-200 text-sm text-warning-800">
            <p>
              {matches.length === 1
                ? t('duplicates.warning.foundOneSimilar')
                : t('duplicates.warning.foundManySimilar', {
                    count: matches.length,
                  })}
            </p>
            <p className="mt-1">
              {suggestedAction === 'merge'
                ? t('duplicates.warning.recommendMerge')
                : t('duplicates.warning.reviewMatches')}
            </p>
          </div>

          {/* Matches list */}
          {hasMatches && (
            <div className="space-y-3">
              <h3 className="text-sm font-medium text-foreground">
                {t('duplicates.warning.similarContacts', {
                  count: matches.length,
                })}
              </h3>
              <div className="space-y-2" data-testid="duplicate-matches-list">
                {matches.map((match) => (
                  <DuplicateMatchCard
                    key={match.id}
                    match={match}
                    isSelected={selectedMatchId === match.id}
                    onSelect={() => onSelectMatch(match.id)}
                    testIdPrefix="duplicate-warning"
                  />
                ))}
              </div>
            </div>
          )}

          {/* Selected match preview */}
          {selectedMatch && (
            <div className="p-3 rounded-lg bg-primary/5 border border-primary/20">
              <p className="text-sm text-primary font-medium">
                {t('duplicates.warning.selected', {
                  name: `${selectedMatch.firstName} ${selectedMatch.lastName}`,
                })}
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                {t('duplicates.warning.mergeHint')}
              </p>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-3 p-4 border-t bg-muted/30 flex-shrink-0">
          <button
            onClick={onCancel}
            disabled={isMerging}
            className="px-4 py-2 rounded-md border bg-background text-sm font-medium hover:bg-muted transition-colors disabled:opacity-50"
            data-testid="duplicate-warning-cancel"
          >
            {t('common.cancel')}
          </button>

          <div className="flex items-center gap-2">
            <button
              onClick={onCreateAnyway}
              disabled={isMerging}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-md border bg-background text-sm font-medium hover:bg-muted transition-colors disabled:opacity-50"
              data-testid="duplicate-warning-create-anyway"
            >
              <FaUserPlus className="h-4 w-4" />
              {t('duplicates.warning.createAnyway')}
            </button>

            <button
              onClick={handleMerge}
              disabled={isMerging || !selectedMatchId}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-primary text-primary-foreground text-sm font-medium hover:bg-primary/90 transition-colors disabled:opacity-50"
              data-testid="duplicate-warning-merge"
            >
              {isMerging ? (
                <>
                  <div className="h-4 w-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
                  {t('duplicates.warning.merging')}
                </>
              ) : (
                <>
                  <FaLayerGroup className="h-4 w-4" />
                  {t('duplicates.warning.mergeWithExisting')}
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default DuplicateWarningModal;
