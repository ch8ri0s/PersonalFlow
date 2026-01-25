/**
 * DuplicatesList Component
 * Displays list of potential duplicate contacts found
 */
import React from 'react';
import { useTranslation } from 'react-i18next';
import { Badge } from '../../../../ui';
import { sanitizeText } from '../../../../../utils/sanitizer';
import { DuplicateContact } from '../types';

interface DuplicatesListProps {
  duplicates: DuplicateContact[];
  overallConfidence: number;
  getConfidenceColor: (confidence: number) => string;
}

export const DuplicatesList: React.FC<DuplicatesListProps> = ({
  duplicates,
  overallConfidence,
  getConfidenceColor,
}) => {
  const { t } = useTranslation();

  return (
    <div className="space-y-2" data-testid="duplicates-list">
      {duplicates.map((duplicate, index) => (
        <div
          key={duplicate.id || index}
          className="p-3 bg-white rounded border flex justify-between items-center"
          data-testid={`duplicate-item-${index}`}
        >
          <div>
            <p className="font-medium">
              {sanitizeText(duplicate.firstName ?? '')}{' '}
              {sanitizeText(duplicate.lastName ?? '')}
            </p>
            <p className="text-sm text-gray-600">
              {sanitizeText(duplicate.email ?? '')}
            </p>
            {duplicate.company && (
              <p className="text-sm text-gray-500">
                {sanitizeText(duplicate.company)}
              </p>
            )}
          </div>
          <div className="flex flex-col items-end space-y-1">
            <Badge
              className={`${getConfidenceColor(duplicate.confidence || overallConfidence)} text-xs border`}
            >
              {duplicate.confidence || overallConfidence}% {t('contacts.match')}
            </Badge>
            {duplicate.matchReason && (
              <span className="text-xs text-gray-500">
                {sanitizeText(duplicate.matchReason)}
              </span>
            )}
          </div>
        </div>
      ))}
    </div>
  );
};
