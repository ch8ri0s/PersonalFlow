// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { Separator, Alert, AlertDescription, Button } from '../../../ui';
import { MergeFieldComparison } from './MergeFieldComparison';
import { MergeContactOverview } from './MergeContactOverview';
import AdvancedOptionsSection from './AdvancedOptionsSection';
import { MERGE_FIELDS } from '../utils/mergeModalHelpers';

interface MergeModalContentProps {
  primaryContact: any;
  duplicateContact: any;
  suggestedMerge: any;
  conflictFields: string[];
  customMerge: any;
  showAdvanced: boolean;
  onFieldSelection: (field: string, source: 'primary' | 'duplicate') => void;
  onToggleAdvanced: () => void;
  tIntelligence: (key: string, params?: any) => string;
  tContacts: (key: string) => string;
}

export const MergeModalContent: React.FC<MergeModalContentProps> = ({
  primaryContact,
  duplicateContact,
  suggestedMerge,
  conflictFields,
  customMerge,
  showAdvanced,
  onFieldSelection,
  onToggleAdvanced,
  tIntelligence,
  tContacts,
}) => (
  <div
    className="p-0 overflow-y-auto max-h-[calc(90vh-160px)]"
    data-testid="modal-duplicate-merge-content"
  >
    <ConflictAlert
      conflictFields={conflictFields}
      tIntelligence={tIntelligence}
    />

    <div className="space-y-6" data-testid="modal-duplicate-merge-body">
      <ContactOverviewSection
        primaryContact={primaryContact}
        duplicateContact={duplicateContact}
        tIntelligence={tIntelligence}
        tContacts={tContacts}
      />

      <Separator data-testid="modal-duplicate-merge-separator-1" />

      <FieldComparisonSection
        primaryContact={primaryContact}
        duplicateContact={duplicateContact}
        suggestedMerge={suggestedMerge}
        conflictFields={conflictFields}
        customMerge={customMerge}
        showAdvanced={showAdvanced}
        onFieldSelection={onFieldSelection}
        onToggleAdvanced={onToggleAdvanced}
        tIntelligence={tIntelligence}
      />

      {showAdvanced && (
        <>
          <Separator data-testid="modal-duplicate-merge-separator-2" />
          <AdvancedOptionsSection
            suggestedMerge={suggestedMerge}
            tIntelligence={tIntelligence}
          />
        </>
      )}
    </div>
  </div>
);

const ConflictAlert: React.FC<{
  conflictFields: string[];
  tIntelligence: (key: string, params?: any) => string;
}> = ({ conflictFields, tIntelligence }) => {
  if (conflictFields.length === 0) return null;

  return (
    <Alert className="mb-6" data-testid="modal-duplicate-merge-conflict-alert">
      <AlertTriangle className="h-4 w-4" />
      <AlertDescription data-testid="modal-duplicate-merge-conflict-description">
        {tIntelligence('foundConflictingFields', {
          count: conflictFields.length,
          s: conflictFields.length !== 1 ? 's' : '',
          fields: conflictFields.join(', '),
        })}{' '}
        {tIntelligence('reviewSelectCorrectValues')}
      </AlertDescription>
    </Alert>
  );
};

const ContactOverviewSection: React.FC<{
  primaryContact: any;
  duplicateContact: any;
  tIntelligence: (key: string, params?: any) => string;
  tContacts: (key: string) => string;
}> = ({ primaryContact, duplicateContact, tIntelligence, tContacts }) => (
  <div
    className="grid grid-cols-1 md:grid-cols-2 gap-4"
    data-testid="modal-duplicate-merge-contact-overview"
  >
    <MergeContactOverview
      contact={primaryContact}
      isPrimary={true}
      tIntelligence={tIntelligence}
      tContacts={tContacts}
    />
    <MergeContactOverview
      contact={duplicateContact}
      isPrimary={false}
      tIntelligence={tIntelligence}
      tContacts={tContacts}
    />
  </div>
);

const FieldComparisonSection: React.FC<{
  primaryContact: any;
  duplicateContact: any;
  suggestedMerge: any;
  conflictFields: string[];
  customMerge: any;
  showAdvanced: boolean;
  onFieldSelection: (field: string, source: 'primary' | 'duplicate') => void;
  onToggleAdvanced: () => void;
  tIntelligence: (key: string, params?: any) => string;
}> = ({
  primaryContact,
  duplicateContact,
  suggestedMerge,
  conflictFields,
  customMerge,
  showAdvanced,
  onFieldSelection,
  onToggleAdvanced,
  tIntelligence,
}) => (
  <div
    className="space-y-6"
    data-testid="modal-duplicate-merge-field-comparison-section"
  >
    <div
      className="flex items-center justify-between"
      data-testid="modal-duplicate-merge-field-comparison-header"
    >
      <h3
        className="text-lg font-medium"
        data-testid="modal-duplicate-merge-field-comparison-title"
      >
        {tIntelligence('fieldComparison')}
      </h3>
      <Button
        variant="outline"
        size="sm"
        onClick={onToggleAdvanced}
        data-testid="modal-duplicate-merge-advanced-toggle-button"
      >
        {showAdvanced
          ? tIntelligence('simpleView')
          : tIntelligence('advancedView')}
      </Button>
    </div>

    {MERGE_FIELDS.map((field: string) => (
      <MergeFieldComparison
        key={field}
        field={field}
        primaryContact={primaryContact}
        duplicateContact={duplicateContact}
        suggestedMerge={suggestedMerge}
        conflictFields={conflictFields}
        customMerge={customMerge}
        onFieldSelection={onFieldSelection}
        tIntelligence={tIntelligence}
      />
    ))}
  </div>
);
