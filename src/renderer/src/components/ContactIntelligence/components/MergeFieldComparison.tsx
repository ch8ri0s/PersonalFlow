// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Check } from 'lucide-react';
import { Card, CardContent, Badge } from '../../../ui';
import {
  getFieldIcon,
  getFieldValue,
  formatDate,
} from '../utils/mergeModalHelpers';
import { SourceProvenanceBadge } from './SourceProvenanceBadge';
import { PreAuditMarker } from './PreAuditMarker';
import type { FieldProvenanceRow } from '../../../../../types/merge-source';

interface MergeFieldComparisonProps {
  field: string;
  primaryContact: any;
  duplicateContact: any;
  suggestedMerge: any;
  conflictFields: string[];
  customMerge: any;
  onFieldSelection: (field: string, source: 'primary' | 'duplicate') => void;
  tIntelligence: (key: string, params?: any) => string;
  provenance?: FieldProvenanceRow[];
}

export const MergeFieldComparison: React.FC<MergeFieldComparisonProps> = ({
  field,
  primaryContact,
  duplicateContact,
  suggestedMerge,
  conflictFields,
  customMerge,
  onFieldSelection,
  tIntelligence,
  provenance,
}) => {
  const Icon = getFieldIcon(field);
  const primaryValue = getFieldValue(primaryContact, field);
  const duplicateValue = getFieldValue(duplicateContact, field);
  const isConflict = conflictFields.includes(field);
  const selectedValue =
    customMerge?.[field] || getFieldValue(suggestedMerge, field);
  const fieldProvenance = provenance?.find((p) => p.field === field);
  const showPreAuditMarker = provenance !== undefined && !fieldProvenance;

  if (!primaryValue && !duplicateValue) return null;

  return (
    <div
      key={field}
      className="space-y-3"
      data-testid={`modal-duplicate-merge-field-${field}-container`}
    >
      <div
        className="flex items-center gap-2"
        data-testid={`modal-duplicate-merge-field-${field}-header`}
      >
        <Icon
          className="h-4 w-4 text-[var(--color-gray-500)]"
          data-testid={`modal-duplicate-merge-field-${field}-icon`}
        />
        <span
          className="font-medium capitalize"
          data-testid={`modal-duplicate-merge-field-${field}-label`}
        >
          {field}
        </span>
        {isConflict && (
          <Badge
            variant="destructive"
            className="text-xs"
            data-testid={`modal-duplicate-merge-field-${field}-conflict-badge`}
          >
            {tIntelligence('conflictBadge')}
          </Badge>
        )}
        {fieldProvenance && (
          <SourceProvenanceBadge
            source={fieldProvenance.source}
            setAt={fieldProvenance.set_at}
            t={tIntelligence}
          />
        )}
        {showPreAuditMarker && <PreAuditMarker t={tIntelligence} />}
      </div>

      <div
        className="grid grid-cols-1 md:grid-cols-3 gap-3"
        data-testid={`modal-duplicate-merge-field-${field}-cards`}
      >
        <PrimaryContactCard
          field={field}
          primaryValue={primaryValue}
          primaryContact={primaryContact}
          onFieldSelection={onFieldSelection}
          tIntelligence={tIntelligence}
        />
        <DuplicateContactCard
          field={field}
          duplicateValue={duplicateValue}
          duplicateContact={duplicateContact}
          onFieldSelection={onFieldSelection}
          tIntelligence={tIntelligence}
        />
        <SuggestedMergeCard
          field={field}
          selectedValue={selectedValue}
          customMerge={customMerge}
          tIntelligence={tIntelligence}
        />
      </div>
    </div>
  );
};

const PrimaryContactCard: React.FC<{
  field: string;
  primaryValue: any;
  primaryContact: any;
  onFieldSelection: (field: string, source: 'primary') => void;
  tIntelligence: (key: string, params?: any) => string;
}> = ({
  field,
  primaryValue,
  primaryContact,
  onFieldSelection,
  tIntelligence,
}) => {
  const isSelected = primaryValue != null;
  const cardClass = isSelected
    ? 'ring-2 ring-[var(--color-brand-500)] bg-[var(--color-brand-50)] dark:bg-[var(--color-brand-950)]'
    : 'hover:bg-[var(--surface-subtle)] dark:hover:bg-[var(--surface-subtle-dark)]';

  return (
    <Card
      className={`cursor-pointer transition-all ${cardClass}`}
      onClick={() => onFieldSelection(field, 'primary')}
      data-testid={`modal-duplicate-merge-field-${field}-primary-card`}
    >
      <CardContent
        className="p-3"
        data-testid={`modal-duplicate-merge-field-${field}-primary-content`}
      >
        <div
          className="text-xs text-[var(--color-gray-500)] mb-1"
          data-testid={`modal-duplicate-merge-field-${field}-primary-label`}
        >
          {tIntelligence('primaryContact')}
        </div>
        <div
          className="text-sm font-medium truncate"
          data-testid={`modal-duplicate-merge-field-${field}-primary-value`}
        >
          {primaryValue || '—'}
        </div>
        <div
          className="text-xs text-[var(--color-gray-400)] mt-1"
          data-testid={`modal-duplicate-merge-field-${field}-primary-date`}
        >
          {tIntelligence('createdDate', {
            date: formatDate(primaryContact.created_at),
          })}
        </div>
      </CardContent>
    </Card>
  );
};

const DuplicateContactCard: React.FC<{
  field: string;
  duplicateValue: any;
  duplicateContact: any;
  onFieldSelection: (field: string, source: 'duplicate') => void;
  tIntelligence: (key: string, params?: any) => string;
}> = ({
  field,
  duplicateValue,
  duplicateContact,
  onFieldSelection,
  tIntelligence,
}) => {
  const isSelected = duplicateValue != null;
  const cardClass = isSelected
    ? 'ring-2 ring-[var(--color-brand-500)] bg-[var(--color-brand-50)] dark:bg-[var(--color-brand-950)]'
    : 'hover:bg-[var(--surface-subtle)] dark:hover:bg-[var(--surface-subtle-dark)]';

  return (
    <Card
      className={`cursor-pointer transition-all ${cardClass}`}
      onClick={() => onFieldSelection(field, 'duplicate')}
      data-testid={`modal-duplicate-merge-field-${field}-duplicate-card`}
    >
      <CardContent
        className="p-3"
        data-testid={`modal-duplicate-merge-field-${field}-duplicate-content`}
      >
        <div
          className="text-xs text-[var(--color-gray-500)] mb-1"
          data-testid={`modal-duplicate-merge-field-${field}-duplicate-label`}
        >
          {tIntelligence('duplicateContact')}
        </div>
        <div
          className="text-sm font-medium truncate"
          data-testid={`modal-duplicate-merge-field-${field}-duplicate-value`}
        >
          {duplicateValue || '—'}
        </div>
        <div
          className="text-xs text-[var(--color-gray-400)] mt-1"
          data-testid={`modal-duplicate-merge-field-${field}-duplicate-date`}
        >
          {tIntelligence('createdDate', {
            date: formatDate(duplicateContact.created_at),
          })}
        </div>
      </CardContent>
    </Card>
  );
};

const SuggestedMergeCard: React.FC<{
  field: string;
  selectedValue: any;
  customMerge: any;
  tIntelligence: (key: string, params?: any) => string;
}> = ({ field, selectedValue, customMerge, tIntelligence }) => {
  const isCustom = customMerge?.[field] != null;
  const cardClass = !isCustom
    ? 'ring-2 ring-[var(--color-success-600)] bg-[var(--color-success-50)]'
    : 'bg-[var(--surface-subtle)] dark:bg-[var(--surface-subtle-dark)]';

  return (
    <Card
      className={cardClass}
      data-testid={`modal-duplicate-merge-field-${field}-suggested-card`}
    >
      <CardContent
        className="p-3"
        data-testid={`modal-duplicate-merge-field-${field}-suggested-content`}
      >
        <div
          className="text-xs text-[var(--color-gray-500)] mb-1 flex items-center gap-1"
          data-testid={`modal-duplicate-merge-field-${field}-suggested-label`}
        >
          <Check className="h-3 w-3" />
          {tIntelligence('suggested')}
        </div>
        <div
          className="text-sm font-medium truncate"
          data-testid={`modal-duplicate-merge-field-${field}-suggested-value`}
        >
          {selectedValue || '—'}
        </div>
        <div
          className="text-xs text-[var(--color-gray-400)] mt-1"
          data-testid={`modal-duplicate-merge-field-${field}-suggested-hint`}
        >
          {tIntelligence('aiSuggestion')}
        </div>
      </CardContent>
    </Card>
  );
};
