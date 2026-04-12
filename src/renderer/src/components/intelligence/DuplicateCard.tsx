// SPDX-License-Identifier: EUPL-1.2
import React, { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Badge, Avatar, AvatarFallback, Button } from '../ui';
import {
  AlertTriangle,
  Eye,
  Merge,
  SkipForward,
  Info,
  Mail,
  Phone,
  Building,
} from 'lucide-react';
import { DuplicateCardDetails } from './DuplicateCardDetails';
import type {
  DuplicateContact,
  MergeDecision,
} from './DeduplicationReviewPanel.types';

/**
 * Returns a CSS class string for the similarity badge based on score and confidence.
 */
function getSimilarityColor(score: number, confidence: string) {
  if (confidence === 'exact') return 'bg-error-100 text-error-700';
  if (score >= 0.9) return 'bg-error-100 text-error-700';
  if (score >= 0.7) return 'bg-warning-100 text-warning-800';
  if (score >= 0.5) return 'bg-info-100 text-info-700';
  return 'bg-gray-100 text-gray-600';
}

/**
 * Returns an icon element for the given confidence level.
 */
function getConfidenceIcon(confidence: string) {
  switch (confidence) {
    case 'exact':
      return <AlertTriangle className="h-4 w-4 text-error-600" />;
    case 'high':
      return <AlertTriangle className="h-4 w-4 text-warning-600" />;
    case 'medium':
      return <Info className="h-4 w-4 text-info-600" />;
    case 'low':
      return <Eye className="h-4 w-4 text-gray-600" />;
    default:
      return <Info className="h-4 w-4 text-gray-600" />;
  }
}

/**
 * Returns an icon for a given field name.
 */
function getFieldIcon(field: string) {
  switch (field.toLowerCase()) {
    case 'email':
      return <Mail className="h-3 w-3" />;
    case 'phone':
      return <Phone className="h-3 w-3" />;
    case 'company':
      return <Building className="h-3 w-3" />;
    default:
      return <Info className="h-3 w-3" />;
  }
}

interface DuplicateCardProps {
  duplicate: DuplicateContact;
  index: number;
  decision: MergeDecision | undefined;
  isExpanded: boolean;
  isProcessing: boolean;
  onToggleExpand: (duplicateId: string) => void;
  onDecision: (
    duplicate: DuplicateContact,
    action: 'merge' | 'skip' | 'manual_review'
  ) => void;
  onViewContact?: (contactId: string) => void;
}

export const DuplicateCard: React.FC<DuplicateCardProps> = React.memo(
  function DuplicateCard({
    duplicate,
    index,
    decision,
    isExpanded,
    isProcessing,
    onToggleExpand,
    onDecision,
    onViewContact,
  }) {
    const { t } = useTranslation();

    const formatFieldValue = (value: string | undefined) => {
      return value || t('duplicates.review.empty');
    };

    const handleToggleExpand = useCallback(() => {
      onToggleExpand(duplicate.id);
    }, [onToggleExpand, duplicate.id]);

    const handleViewContact = useCallback(() => {
      onViewContact?.(duplicate.existing_contact.id);
    }, [onViewContact, duplicate.existing_contact.id]);

    const handleSkip = useCallback(() => {
      onDecision(duplicate, 'skip');
    }, [onDecision, duplicate]);

    const handleMerge = useCallback(() => {
      onDecision(duplicate, 'merge');
    }, [onDecision, duplicate]);

    return (
      <div
        className={`border rounded-lg p-4 transition-all ${
          decision
            ? decision.action === 'merge'
              ? 'bg-info-50 border-info-200'
              : decision.action === 'skip'
                ? 'bg-gray-50 border-gray-200'
                : 'bg-warning-50 border-warning-200'
            : 'bg-white hover:bg-muted/50'
        }`}
      >
        {/* Header */}
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-3">
            <div className="text-lg font-bold text-muted-foreground">
              #{index + 1}
            </div>

            <Avatar className="h-10 w-10">
              <AvatarFallback>
                {duplicate.existing_contact.first_name?.[0]}
                {duplicate.existing_contact.last_name?.[0]}
              </AvatarFallback>
            </Avatar>

            <div>
              <h4 className="font-medium">
                {duplicate.existing_contact.first_name}{' '}
                {duplicate.existing_contact.last_name}
              </h4>
              <p className="text-sm text-muted-foreground">
                {duplicate.existing_contact.company &&
                  `${duplicate.existing_contact.company}`}
                {duplicate.existing_contact.company &&
                  duplicate.existing_contact.title &&
                  ' • '}
                {duplicate.existing_contact.title}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {getConfidenceIcon(duplicate.confidence_level)}
            <Badge
              className={getSimilarityColor(
                duplicate.similarity_score,
                duplicate.confidence_level
              )}
            >
              {t('duplicates.review.matchPercent', {
                percent: (duplicate.similarity_score * 100).toFixed(0),
              })}
            </Badge>
            {decision && (
              <Badge
                variant={
                  decision.action === 'merge'
                    ? 'default'
                    : decision.action === 'skip'
                      ? 'secondary'
                      : 'outline'
                }
              >
                {decision.action === 'merge'
                  ? t('duplicates.review.willMerge')
                  : decision.action === 'skip'
                    ? t('duplicates.review.skipped')
                    : t('duplicates.review.manualReview')}
              </Badge>
            )}
          </div>
        </div>

        {/* Match Details */}
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-4 text-sm">
            <div>
              <span className="text-muted-foreground">
                {t('duplicates.review.fieldEmail')}:
              </span>
              <span className="ml-2">
                {formatFieldValue(duplicate.existing_contact.email)}
              </span>
            </div>
            <div>
              <span className="text-muted-foreground">
                {t('duplicates.review.fieldPhone')}:
              </span>
              <span className="ml-2">
                {formatFieldValue(duplicate.existing_contact.phone)}
              </span>
            </div>
            <div>
              <span className="text-muted-foreground">
                {t('duplicates.review.fieldCreated')}:
              </span>
              <span className="ml-2">
                {new Date(
                  duplicate.existing_contact.created_at
                ).toLocaleDateString()}
              </span>
            </div>
            <div>
              <span className="text-muted-foreground">
                {t('duplicates.review.fieldInteractions')}:
              </span>
              <span className="ml-2">
                {duplicate.existing_contact.interaction_count || 0}
              </span>
            </div>
          </div>

          {/* Matching Fields Summary */}
          <div className="flex gap-2 flex-wrap">
            {duplicate.matching_fields.slice(0, 3).map((field) => (
              <div
                key={field.field}
                className="flex items-center gap-1 text-xs bg-muted px-2 py-1 rounded"
              >
                {getFieldIcon(field.field)}
                <span>{field.field}:</span>
                <span className="font-medium">
                  {(field.similarity * 100).toFixed(0)}%
                </span>
              </div>
            ))}
            {duplicate.matching_fields.length > 3 && (
              <Badge variant="outline" className="text-xs">
                +{duplicate.matching_fields.length - 3} more
              </Badge>
            )}
          </div>

          {/* Expanded Details */}
          {isExpanded && (
            <DuplicateCardDetails
              matchingFields={duplicate.matching_fields}
              vectorAnalysis={duplicate.vector_analysis}
              mergeConflicts={duplicate.merge_conflicts}
            />
          )}
        </div>

        {/* Actions */}
        <div className="flex items-center justify-between pt-3 border-t">
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={handleToggleExpand}>
              <Eye className="h-4 w-4 mr-1" />
              {isExpanded
                ? t('duplicates.review.hideDetails')
                : t('duplicates.review.viewDetails')}
            </Button>

            {onViewContact && (
              <Button variant="outline" size="sm" onClick={handleViewContact}>
                {t('duplicates.review.viewContact')}
              </Button>
            )}
          </div>

          {!decision && (
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={handleSkip}
                disabled={isProcessing}
              >
                <SkipForward className="h-4 w-4 mr-1" />
                {t('common.skip')}
              </Button>

              <Button size="sm" onClick={handleMerge} disabled={isProcessing}>
                {isProcessing ? (
                  <div className="animate-spin h-4 w-4 border-2 border-white border-t-transparent rounded-full mr-1" />
                ) : (
                  <Merge className="h-4 w-4 mr-1" />
                )}
                {t('duplicates.review.merge')}
              </Button>
            </div>
          )}
        </div>
      </div>
    );
  }
);

export default DuplicateCard;
