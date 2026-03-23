// SPDX-License-Identifier: EUPL-1.2
import React, { useEffect, useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Button,
  Badge,
  Progress,
  Avatar,
  AvatarFallback,
  ScrollArea,
} from '../ui';
import {
  Users,
  AlertTriangle,
  CheckCircle,
  Eye,
  Merge,
  SkipForward,
  Info,
  Zap,
  Mail,
  Phone,
  Building,
} from 'lucide-react';
import { logger } from '../../utils/logger';

/**
 * Duplicate contact from backend deduplication service
 */
interface DuplicateContact {
  id: string;
  similarity_score: number; // 0-1 scale
  confidence_level: 'low' | 'medium' | 'high' | 'exact';
  match_type: 'exact' | 'fuzzy' | 'vector' | 'combined';
  existing_contact: {
    id: string;
    first_name: string;
    last_name: string;
    email?: string;
    phone?: string;
    company?: string;
    title?: string;
    created_at: string;
    last_updated: string;
    notes_count?: number;
    interaction_count?: number;
  };
  matching_fields: Array<{
    field: string;
    existing_value: string;
    new_value: string;
    similarity: number;
    match_method: 'exact' | 'normalized' | 'phonetic' | 'semantic';
  }>;
  suggested_merge_strategy:
    | 'keep_existing'
    | 'keep_new'
    | 'merge_both'
    | 'manual_review';
  merge_conflicts?: Array<{
    field: string;
    existing_value: string;
    new_value: string;
    recommendation: 'keep_existing' | 'keep_new' | 'combine';
  }>;
  vector_analysis?: {
    embedding_similarity: number;
    semantic_closeness: number;
    contextual_match: number;
  };
}

/**
 * New contact data being added
 */
interface NewContactData {
  first_name: string;
  last_name: string;
  email?: string;
  phone?: string;
  company?: string;
  title?: string;
  notes?: string;
  linkedin_url?: string;
}

/**
 * Merge decision from user
 */
interface MergeDecision {
  action: 'merge' | 'skip' | 'manual_review';
  keep_existing?: boolean;
  keep_new?: boolean;
  merge_fields?: Record<string, 'existing' | 'new' | 'combine'>;
  notes?: string;
}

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

  // Get similarity color based on score and confidence
  const getSimilarityColor = (score: number, confidence: string) => {
    if (confidence === 'exact') return 'bg-error-100 text-error-700';
    if (score >= 0.9) return 'bg-error-100 text-error-700';
    if (score >= 0.7) return 'bg-warning-100 text-warning-800';
    if (score >= 0.5) return 'bg-info-100 text-info-700';
    return 'bg-gray-100 text-gray-600';
  };

  // Get confidence icon
  const getConfidenceIcon = (confidence: string) => {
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
  };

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

  // Format field value for display
  const formatFieldValue = (value: string | undefined) => {
    return value || t('duplicates.review.empty');
  };

  // Get field icon
  const getFieldIcon = (field: string) => {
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
  };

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
          {sortedDuplicates.map((duplicate, index) => {
            const decision = decisions[duplicate.id];
            const isExpanded = expandedDuplicate === duplicate.id;
            const isProcessing = processingId === duplicate.id;

            return (
              <div
                key={duplicate.id}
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
                    <div className="pt-3 border-t space-y-4">
                      {/* All Matching Fields */}
                      <div>
                        <h5 className="font-medium mb-2">
                          {t('duplicates.review.fieldComparison')}
                        </h5>
                        <div className="space-y-2">
                          {duplicate.matching_fields.map((field) => (
                            <div
                              key={field.field}
                              className="flex items-center justify-between text-sm bg-muted/50 p-2 rounded"
                            >
                              <div className="flex items-center gap-2">
                                {getFieldIcon(field.field)}
                                <span className="font-medium">
                                  {field.field}
                                </span>
                              </div>
                              <div className="flex items-center gap-4">
                                <div className="text-right">
                                  <div className="text-xs text-muted-foreground">
                                    {t('duplicates.review.existing')}
                                  </div>
                                  <div>
                                    {formatFieldValue(field.existing_value)}
                                  </div>
                                </div>
                                <div className="text-right">
                                  <div className="text-xs text-muted-foreground">
                                    {t('duplicates.review.new')}
                                  </div>
                                  <div>{formatFieldValue(field.new_value)}</div>
                                </div>
                                <Badge variant="outline">
                                  {(field.similarity * 100).toFixed(0)}%
                                </Badge>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Vector Analysis */}
                      {duplicate.vector_analysis && (
                        <div>
                          <h5 className="font-medium mb-2">
                            {t('duplicates.review.aiAnalysis')}
                          </h5>
                          <div className="grid grid-cols-3 gap-4">
                            <div className="text-center p-2 bg-muted/50 rounded">
                              <div className="text-lg font-bold">
                                {(
                                  duplicate.vector_analysis
                                    .embedding_similarity * 100
                                ).toFixed(0)}
                                %
                              </div>
                              <div className="text-xs text-muted-foreground">
                                {t('duplicates.review.embeddingSimilarity')}
                              </div>
                            </div>
                            <div className="text-center p-2 bg-muted/50 rounded">
                              <div className="text-lg font-bold">
                                {(
                                  duplicate.vector_analysis.semantic_closeness *
                                  100
                                ).toFixed(0)}
                                %
                              </div>
                              <div className="text-xs text-muted-foreground">
                                {t('duplicates.review.semanticCloseness')}
                              </div>
                            </div>
                            <div className="text-center p-2 bg-muted/50 rounded">
                              <div className="text-lg font-bold">
                                {(
                                  duplicate.vector_analysis.contextual_match *
                                  100
                                ).toFixed(0)}
                                %
                              </div>
                              <div className="text-xs text-muted-foreground">
                                {t('duplicates.review.contextMatch')}
                              </div>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Merge Conflicts */}
                      {duplicate.merge_conflicts &&
                        duplicate.merge_conflicts.length > 0 && (
                          <div>
                            <h5 className="font-medium mb-2">
                              {t('duplicates.review.mergeConflicts')}
                            </h5>
                            <div className="space-y-2">
                              {duplicate.merge_conflicts.map((conflict) => (
                                <div
                                  key={conflict.field}
                                  className="flex items-center justify-between text-sm bg-warning-50 p-2 rounded border border-warning-200"
                                >
                                  <div className="font-medium">
                                    {conflict.field}
                                  </div>
                                  <div className="flex items-center gap-2">
                                    <Badge
                                      variant="outline"
                                      className="text-xs"
                                    >
                                      {t('duplicates.review.recommends')}{' '}
                                      {conflict.recommendation.replace(
                                        '_',
                                        ' '
                                      )}
                                    </Badge>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                    </div>
                  )}
                </div>

                {/* Actions */}
                <div className="flex items-center justify-between pt-3 border-t">
                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setExpandedDuplicate(isExpanded ? null : duplicate.id)
                      }
                    >
                      <Eye className="h-4 w-4 mr-1" />
                      {isExpanded
                        ? t('duplicates.review.hideDetails')
                        : t('duplicates.review.viewDetails')}
                    </Button>

                    {onViewContact && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          onViewContact(duplicate.existing_contact.id)
                        }
                      >
                        {t('duplicates.review.viewContact')}
                      </Button>
                    )}
                  </div>

                  {!decision && (
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleDecision(duplicate, 'skip')}
                        disabled={isProcessing}
                      >
                        <SkipForward className="h-4 w-4 mr-1" />
                        {t('common.skip')}
                      </Button>

                      <Button
                        size="sm"
                        onClick={() => handleDecision(duplicate, 'merge')}
                        disabled={isProcessing}
                      >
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
          })}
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
