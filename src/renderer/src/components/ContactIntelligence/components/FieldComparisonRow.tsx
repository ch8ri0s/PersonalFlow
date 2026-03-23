// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Badge } from '../../../ui';
import { getFieldIcon, getFieldValue } from '../utils/duplicateMergeHelpers';
import FieldSelectionCard from './FieldSelectionCard';
import SuggestedMergeCard from './SuggestedMergeCard';

interface Contact {
  name: string;
  email: string;
  phone?: string;
  company?: string;
  linkedin?: string;
  notes?: string;
  created_at: string;
  updated_at: string;
  [key: string]: any;
}

interface SuggestedMerge {
  name: string;
  email: string;
  phone?: string;
  company?: string;
  linkedin?: string;
  notes?: string;
  keepHistory: boolean;
  [key: string]: any;
}

interface FieldComparisonRowProps {
  field: string;
  primaryContact: Contact;
  duplicateContact: Contact;
  suggestedMerge: SuggestedMerge;
  conflictFields: string[];
  customMerge: any;
  onFieldSelection: (field: string, source: 'primary' | 'duplicate') => void;
  tIntelligence: (key: string, params?: any) => string;
}

const FieldComparisonRow: React.FC<FieldComparisonRowProps> = ({
  field,
  primaryContact,
  duplicateContact,
  suggestedMerge,
  conflictFields,
  customMerge,
  onFieldSelection,
  tIntelligence,
}) => {
  const Icon = getFieldIcon(field);
  const primaryValue = getFieldValue(primaryContact, field);
  const duplicateValue = getFieldValue(duplicateContact, field);
  const isConflict = conflictFields.includes(field);
  const selectedValue =
    customMerge?.[field] || getFieldValue(suggestedMerge, field);

  if (!primaryValue && !duplicateValue) {
    return null;
  }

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
      </div>

      <div
        className="grid grid-cols-1 md:grid-cols-3 gap-3"
        data-testid={`modal-duplicate-merge-field-${field}-cards`}
      >
        <FieldSelectionCard
          field={field}
          value={primaryValue}
          label={tIntelligence('primaryContact')}
          date={tIntelligence('createdDate', {
            date: new Date(primaryContact.created_at).toLocaleDateString(),
          })}
          isSelected={selectedValue === primaryValue}
          onClick={() => onFieldSelection(field, 'primary')}
          testId={`modal-duplicate-merge-field-${field}-primary-card`}
        />

        <FieldSelectionCard
          field={field}
          value={duplicateValue}
          label={tIntelligence('duplicateContact')}
          date={tIntelligence('createdDate', {
            date: new Date(duplicateContact.created_at).toLocaleDateString(),
          })}
          isSelected={selectedValue === duplicateValue}
          onClick={() => onFieldSelection(field, 'duplicate')}
          testId={`modal-duplicate-merge-field-${field}-duplicate-card`}
        />

        <SuggestedMergeCard
          field={field}
          value={selectedValue}
          label={tIntelligence('suggested')}
          hint={tIntelligence('aiSuggestion')}
          isCustom={!!customMerge?.[field]}
          testId={`modal-duplicate-merge-field-${field}-suggested-card`}
        />
      </div>
    </div>
  );
};

export default FieldComparisonRow;
