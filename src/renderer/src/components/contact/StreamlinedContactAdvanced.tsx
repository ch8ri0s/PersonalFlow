// SPDX-License-Identifier: EUPL-1.2
import React, { useCallback } from 'react';
import { ExternalLink } from 'lucide-react';
import { Button, Input, Label, Textarea, Switch } from '../ui';
import type { UseStreamlinedContactFormReturn } from '../../hooks/domain/useStreamlinedContactForm';
import type {
  StreamlinedContactData,
  WorkflowOptions,
} from '../../types/streamlinedContact';

interface StreamlinedContactAdvancedProps {
  formHook: UseStreamlinedContactFormReturn;
}

// Helper components to reduce complexity
const ContactInfoSection: React.FC<{
  formData: any;
  updateFormField: (field: keyof StreamlinedContactData, value: any) => void;
  onLinkedInSearch: () => void;
  searchDisabled: boolean;
}> = ({
  formData,
  updateFormField,
  onLinkedInSearch,
  searchDisabled,
}) => (
  <>
    <div>
      <Label htmlFor="linkedinUrl">LinkedIn URL</Label>
      <div className="flex gap-2">
        <Input
          id="linkedinUrl"
          value={formData.linkedinUrl}
          onChange={(e) => updateFormField('linkedinUrl', e.target.value)}
          placeholder="https://linkedin.com/in/johndoe"
          className="bg-input-background"
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onLinkedInSearch}
          disabled={searchDisabled}
          aria-label="Search LinkedIn in browser"
        >
          <ExternalLink className="h-4 w-4" />
        </Button>
      </div>
    </div>

    <div>
      <Label htmlFor="notes">Notes</Label>
      <Textarea
        id="notes"
        value={formData.notes}
        onChange={(e) => updateFormField('notes', e.target.value)}
        placeholder="Additional notes about this contact..."
        rows={3}
        className="bg-input-background"
      />
    </div>
  </>
);

const ProcessingOptionsSection: React.FC<{
  workflowOptions: any;
  updateWorkflowOption: <K extends keyof WorkflowOptions>(
    key: K,
    value: WorkflowOptions[K]
  ) => void;
}> = ({ workflowOptions, updateWorkflowOption }) => (
  <div className="space-y-3">
    <Label className="text-sm font-medium">Processing Options</Label>

    {/* Simplified to only show duplicate detection toggle */}
    <div className="flex items-center justify-between">
      <div className="flex flex-col">
        <span className="text-sm">Skip duplicate check</span>
        <span className="text-xs text-gray-500">
          Create contact without checking for duplicates
        </span>
      </div>
      <Switch
        checked={workflowOptions.skipDuplicateCheck || false}
        onCheckedChange={(checked) =>
          updateWorkflowOption('skipDuplicateCheck', checked)
        }
      />
    </div>
  </div>
);

export const StreamlinedContactAdvanced: React.FC<
  StreamlinedContactAdvancedProps
> = ({ formHook }) => {
  const { formData, workflowOptions, updateFormField, updateWorkflowOption } =
    formHook;

  const handleLinkedInSearch = useCallback(async () => {
    const query = [
      formData.firstName,
      formData.lastName,
      formData.companyName,
    ]
      .filter(Boolean)
      .join(' ');
    if (!query.trim()) return;

    await window.kg.invoke('linkedin:searchWithManualSelection', { query });
  }, [formData.firstName, formData.lastName, formData.companyName]);

  return (
    <div className="space-y-4 pt-4 border-t">
      <ContactInfoSection
        formData={formData}
        updateFormField={updateFormField}
        onLinkedInSearch={handleLinkedInSearch}
        searchDisabled={!formData.firstName && !formData.lastName}
      />

      <ProcessingOptionsSection
        workflowOptions={workflowOptions}
        updateWorkflowOption={updateWorkflowOption}
      />
    </div>
  );
};

export default StreamlinedContactAdvanced;
