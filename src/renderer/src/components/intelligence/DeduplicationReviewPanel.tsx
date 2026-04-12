// SPDX-License-Identifier: EUPL-1.2
import React, { useEffect, useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Badge,
  Progress,
  ScrollArea,
} from '../ui';
import { Users, CheckCircle, Zap } from 'lucide-react';
import { DuplicateCard } from './DuplicateCard';
import { logger } from '../../utils/logger';
import type {
  DuplicateContact,
  NewContactData,
  MergeDecision,
} from './DeduplicationReviewPanel.types';

// Re-export types for backward compatibility
export type { DuplicateContact, NewContactData, MergeDecision };

interface DeduplicationReviewPanelProps {
  newContactData: NewContactData;
  duplicates: DuplicateContact[];
  threshold?: number; // Similarity threshold for auto-suggestions
  onDecision: (duplicateId: string, decision: MergeDecision) => void;
  onViewContact?: (contactId: string) => void;
  className?: string;
  autoResolveBelow?: number; // Auto-resolve duplicates below this threshold
}

export const DeduplicationReviewPanel: React.FC<
  DeduplicationReviewPanelProps
> = ({
  newContactData,
  duplicates,
  threshold: _threshold = 0.8,
  onDecision,
  onViewContact,
  className,
  autoResolveBelow = 0.3,
}) => {
  const { t } = useTranslation();
  const [decisions, setDecisions] = useState<Record<string, MergeDecision>>({});
  const [expandedDuplicate, setExpandedDuplicate] = useState<string | null>(
    null
  );
  const [processingId, setProcessingId] = useState<string | null>(null);

  // Sort duplicates by similarity score (highest first)
  const sortedDuplicates = duplicates.sort(
    (a, b) => b.similarity_score - a.similarity_score
  );

  // Handle merge decision
  const handleDecision = useCallback(
    async (
      duplicate: DuplicateContact,
      action: 'merge' | 'skip' | 'manual_review'
    ) => {
      setProcessingId(duplicate.id);

      try {
        const decision: MergeDecision = { action };

        if (action === 'merge') {
          // Default merge strategy based on suggested approach
          if (duplicate.suggested_merge_strategy === 'keep_existing') {
            decision.keep_existing = true;
            decision.keep_new = false;
          } else if (duplicate.suggested_merge_strategy === 'keep_new') {
            decision.keep_existing = false;
            decision.keep_new = true;
          } else {
            // Merge both - combine data intelligently
            decision.keep_existing = true;
            decision.keep_new = true;

            // Set merge field preferences based on conflicts
            if (duplicate.merge_conflicts) {
              decision.merge_fields = {};
              duplicate.merge_conflicts.forEach((conflict) => {
                if (decision.merge_fields) {
                  // Map backend recommendation format to frontend decision format
                  const mappedRecommendation =
                    conflict.recommendation === 'keep_existing'
                      ? 'existing'
                      : conflict.recommendation === 'keep_new'
                        ? 'new'
                        : 'combine';
                  decision.merge_fields[conflict.field] = mappedRecommendation;
                }
              });
            }
          }
        }

        setDecisions((prev) => ({ ...prev, [duplicate.id]: decision }));
        await onDecision(duplicate.id, decision);
      } catch (error) {
        logger.error('Failed to handle merge decision', {
          error,
          duplicateId: duplicate.id,
        });
      } finally {
        setProcessingId(null);
      }
    },
    [onDecision]
  );

  // Toggle expanded state for a duplicate card
  const handleToggleExpand = useCallback(
    (duplicateId: string) => {
      setExpandedDuplicate(
        expandedDuplicate === duplicateId ? null : duplicateId
      );
    },
    [expandedDuplicate]
  );

  // Auto-resolve low confidence duplicates
  useEffect(() => {
    sortedDuplicates.forEach((duplicate) => {
      if (
        duplicate.similarity_score < autoResolveBelow &&
        !decisions[duplicate.id]
      ) {
        handleDecision(duplicate, 'skip');
      }
    });
  }, [sortedDuplicates, autoResolveBelow, decisions, handleDecision]);

  if (duplicates.length === 0) {
    return (
      <Card className={className}>
        <CardContent className="flex items-center justify-center py-8">
          <div className="text-center space-y-3">
            <CheckCircle className="h-12 w-12 text-success-600 mx-auto" />
            <div>
              <h3 className="text-lg font-medium text-success-700">
                {t('duplicates.review.noDuplicates')}
              </h3>
              <p className="text-sm text-muted-foreground">
                {t('duplicates.review.contactIsUnique')}
              </p>
            </div>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className={className}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Users className="h-5 w-5" />
          {t('duplicates.review.title')}
          <Badge variant="outline" className="ml-2">
            {t('duplicates.review.potentialDuplicates', {
              count: duplicates.length,
            })}
          </Badge>
        </CardTitle>

        {/* Summary Progress */}
        <div className="space-y-2">
          <div className="flex justify-between text-sm">
            <span>{t('duplicates.review.reviewProgress')}</span>
            <span>
              {t('duplicates.review.reviewedCount', {
                reviewed: Object.keys(decisions).length,
                total: duplicates.length,
              })}
            </span>
          </div>
          <Progress
            value={(Object.keys(decisions).length / duplicates.length) * 100}
            className="h-2"
          />
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {/* New Contact Data Preview */}
        <div className="p-4 bg-success-50 border border-success-200 rounded-lg">
          <h4 className="font-medium text-success-800 mb-2 flex items-center gap-2">
            <Zap className="h-4 w-4" />
            {t('duplicates.review.newContactBeingAdded')}
          </h4>
          <div className="grid grid-cols-2 gap-4 text-sm">
            <div>
              <strong>{t('duplicates.review.fieldName')}:</strong>{' '}
              {newContactData.first_name} {newContactData.last_name}
            </div>
            {newContactData.email && (
              <div>
                <strong>{t('duplicates.review.fieldEmail')}:</strong>{' '}
                {newContactData.email}
              </div>
            )}
            {newContactData.phone && (
              <div>
                <strong>{t('duplicates.review.fieldPhone')}:</strong>{' '}
                {newContactData.phone}
              </div>
            )}
            {newContactData.company && (
              <div>
                <strong>{t('duplicates.review.fieldCompany')}:</strong>{' '}
                {newContactData.company}
              </div>
            )}
            {newContactData.title && (
              <div>
                <strong>{t('duplicates.review.fieldTitle')}:</strong>{' '}
                {newContactData.title}
              </div>
            )}
          </div>
        </div>

        {/* Duplicates List */}
        <ScrollArea className="h-96 space-y-4">
          {sortedDuplicates.map((duplicate, index) => (
            <DuplicateCard
              key={duplicate.id}
              duplicate={duplicate}
              index={index}
              decision={decisions[duplicate.id]}
              isExpanded={expandedDuplicate === duplicate.id}
              isProcessing={processingId === duplicate.id}
              onToggleExpand={handleToggleExpand}
              onDecision={handleDecision}
              onViewContact={onViewContact}
            />
          ))}
        </ScrollArea>

        {/* Summary Actions */}
        {Object.keys(decisions).length === duplicates.length && (
          <div className="pt-4 border-t bg-success-50 p-4 rounded-lg">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="font-medium text-success-800">
                  {t('duplicates.review.allReviewed')}
                </h4>
                <p className="text-sm text-success-600">
                  {t('duplicates.review.summary', {
                    merges: Object.values(decisions).filter(
                      (d) => d.action === 'merge'
                    ).length,
                    skipped: Object.values(decisions).filter(
                      (d) => d.action === 'skip'
                    ).length,
                  })}
                </p>
              </div>
              <CheckCircle className="h-6 w-6 text-success-600" />
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
};

export default DeduplicationReviewPanel;
