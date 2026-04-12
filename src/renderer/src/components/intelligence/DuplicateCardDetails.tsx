// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { useTranslation } from 'react-i18next';
import { Badge } from '../ui';
import { Info, Mail, Phone, Building } from 'lucide-react';
import type { DuplicateContact } from './DeduplicationReviewPanel.types';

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

interface DuplicateCardDetailsProps {
  matchingFields: DuplicateContact['matching_fields'];
  vectorAnalysis: DuplicateContact['vector_analysis'];
  mergeConflicts: DuplicateContact['merge_conflicts'];
}

export const DuplicateCardDetails: React.FC<DuplicateCardDetailsProps> =
  React.memo(function DuplicateCardDetails({
    matchingFields,
    vectorAnalysis,
    mergeConflicts,
  }) {
    const { t } = useTranslation();

    const formatFieldValue = (value: string | undefined) => {
      return value || t('duplicates.review.empty');
    };

    return (
      <div className="pt-3 border-t space-y-4">
        {/* All Matching Fields */}
        <div>
          <h5 className="font-medium mb-2">
            {t('duplicates.review.fieldComparison')}
          </h5>
          <div className="space-y-2">
            {matchingFields.map((field) => (
              <div
                key={field.field}
                className="flex items-center justify-between text-sm bg-muted/50 p-2 rounded"
              >
                <div className="flex items-center gap-2">
                  {getFieldIcon(field.field)}
                  <span className="font-medium">{field.field}</span>
                </div>
                <div className="flex items-center gap-4">
                  <div className="text-right">
                    <div className="text-xs text-muted-foreground">
                      {t('duplicates.review.existing')}
                    </div>
                    <div>{formatFieldValue(field.existing_value)}</div>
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
        {vectorAnalysis && (
          <div>
            <h5 className="font-medium mb-2">
              {t('duplicates.review.aiAnalysis')}
            </h5>
            <div className="grid grid-cols-3 gap-4">
              <div className="text-center p-2 bg-muted/50 rounded">
                <div className="text-lg font-bold">
                  {(vectorAnalysis.embedding_similarity * 100).toFixed(0)}%
                </div>
                <div className="text-xs text-muted-foreground">
                  {t('duplicates.review.embeddingSimilarity')}
                </div>
              </div>
              <div className="text-center p-2 bg-muted/50 rounded">
                <div className="text-lg font-bold">
                  {(vectorAnalysis.semantic_closeness * 100).toFixed(0)}%
                </div>
                <div className="text-xs text-muted-foreground">
                  {t('duplicates.review.semanticCloseness')}
                </div>
              </div>
              <div className="text-center p-2 bg-muted/50 rounded">
                <div className="text-lg font-bold">
                  {(vectorAnalysis.contextual_match * 100).toFixed(0)}%
                </div>
                <div className="text-xs text-muted-foreground">
                  {t('duplicates.review.contextMatch')}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Merge Conflicts */}
        {mergeConflicts && mergeConflicts.length > 0 && (
          <div>
            <h5 className="font-medium mb-2">
              {t('duplicates.review.mergeConflicts')}
            </h5>
            <div className="space-y-2">
              {mergeConflicts.map((conflict) => (
                <div
                  key={conflict.field}
                  className="flex items-center justify-between text-sm bg-warning-50 p-2 rounded border border-warning-200"
                >
                  <div className="font-medium">{conflict.field}</div>
                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className="text-xs">
                      {t('duplicates.review.recommends')}{' '}
                      {conflict.recommendation.replace('_', ' ')}
                    </Badge>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  });

export default DuplicateCardDetails;
